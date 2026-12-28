<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Controller;

use OCA\MediaAnnotations\AppInfo\Application;
use OCA\MediaAnnotations\Service\AnnotationService;
use OCA\MediaAnnotations\Service\AnnotationBatchService;
use OCA\MediaAnnotations\Service\MediaVersion;
use OCA\MediaAnnotations\Service\MediaAnnotationsActivityService;
use OCA\MediaAnnotations\Service\MediaAnnotationsNotificationService;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\Constants;
use OCP\Files\IRootFolder;
use OCP\IRequest;
use OCP\IUserSession;

class AnnotationApiController extends OCSController {

	public function __construct(
		IRequest $request,
		private AnnotationService $service,
		private MediaAnnotationsNotificationService $notificationService,
		private MediaAnnotationsActivityService $activityService,
		private IUserSession $userSession,
		private IRootFolder $rootFolder,
		private AnnotationBatchService $batches,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	private function getAccessibleNodeForUser(string $uid, int $fileId): ?\OCP\Files\Node {
		try {
			$folder = $this->rootFolder->getUserFolder($uid);
			if (method_exists($folder, 'getFirstNodeById')) {
				/** @var mixed $n */
				$n = $folder->getFirstNodeById($fileId);
				if ($n instanceof \OCP\Files\Node) {
					return $n;
				}
				// Some Nextcloud versions expose `getFirstNodeById()` but return null for
				// inaccessible nodes or when file caches are out of sync; fall back to `getById()`
				// to keep permission checks consistent across stable31/32/33.
			}

			$nodes = $folder->getById($fileId);
			return ($nodes && isset($nodes[0]) && $nodes[0] instanceof \OCP\Files\Node) ? $nodes[0] : null;
		} catch (\Throwable) {
			return null;
		}
	}

	private function hasRead(\OCP\Files\Node $node): bool {
		return (($node->getPermissions() & Constants::PERMISSION_READ) !== 0);
	}

	private function hasWrite(\OCP\Files\Node $node): bool {
		$perms = $node->getPermissions();
		return (($perms & Constants::PERMISSION_UPDATE) !== 0) || (($perms & Constants::PERMISSION_CREATE) !== 0) || (($perms & Constants::PERMISSION_DELETE) !== 0);
	}

	private function canDeleteAnnotations(\OCP\Files\Node $node): bool {
		$perms = $node->getPermissions();
		return (($perms & Constants::PERMISSION_UPDATE) !== 0) || (($perms & Constants::PERMISSION_DELETE) !== 0);
	}

	private function normalizeAndValidateOverlayData(?string $overlayData): ?string {
		if ($overlayData === null) return null;
		$raw = trim($overlayData);
		if ($raw === '') return null;
		// Keep payloads bounded: this is stored in a TEXT column.
		if (strlen($raw) > 20000) {
			throw new \InvalidArgumentException('Invalid overlayData');
		}
		try {
			// Validate JSON; store the original string.
			json_decode($raw, true, 64, JSON_THROW_ON_ERROR);
		} catch (\Throwable) {
			throw new \InvalidArgumentException('Invalid overlayData');
		}
		return $raw;
	}

	#[NoAdminRequired]
	public function index(int $fileId, bool $includeDeleted = false, ?int $updatedSince = null, ?string $mediaVersion = null): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		}
		$node = $this->getAccessibleNodeForUser($user->getUID(), $fileId);
		if ($node === null || !$this->hasRead($node)) {
			return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		}

		$currentVersion = MediaVersion::tryOf($node);
		if ($currentVersion === null) return new DataResponse(['message' => 'File version unavailable'], Http::STATUS_CONFLICT);
		$data = $this->service->findByFileId($fileId, $includeDeleted, $updatedSince, $mediaVersion ?? $currentVersion);
		$data['mediaVersion'] = $mediaVersion ?? $currentVersion;
		$data['currentVersion'] = $currentVersion;
		$data['versions'] = array_values(array_unique([$currentVersion, ...$this->service->versions($fileId)]));
		$data['currentUserId'] = $user->getUID();
		$data['canWrite'] = $this->hasWrite($node);
		return new DataResponse($data);
	}

	private function batchAccess(int $fileId, string $mediaVersion, bool $undo): \OCP\IUser|DataResponse {
		$user = $this->userSession->getUser();
		if (!$user) return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		$node = $this->getAccessibleNodeForUser($user->getUID(), $fileId);
		if (!$node || !$this->hasRead($node) || !$this->hasWrite($node) || ($undo && !$this->canDeleteAnnotations($node))) {
			return new DataResponse(['message' => 'Forbidden'], Http::STATUS_FORBIDDEN);
		}
		if (!str_starts_with($node->getMimetype(), 'video/')) {
			return new DataResponse(['message' => 'Video required'], Http::STATUS_BAD_REQUEST);
		}
		if (MediaVersion::tryOf($node) !== $mediaVersion) {
			return new DataResponse(['message' => 'Media version changed'], Http::STATUS_CONFLICT);
		}
		return $user;
	}

	#[NoAdminRequired]
	public function batch(int $fileId, string $mediaVersion, array $annotations, ?int $durationMs = null): DataResponse {
		$user = $this->batchAccess($fileId, $mediaVersion, false);
		if ($user instanceof DataResponse) return $user;
		$uid = $user->getUID();
		$name = $user->getDisplayName();
		try {
			$result = $this->batches->import($fileId, $mediaVersion, $uid, $name, $annotations, $durationMs);
		} catch (\InvalidArgumentException $e) {
			return new DataResponse(['message' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		} catch (\DomainException) {
			return new DataResponse(['message' => 'File unavailable'], Http::STATUS_CONFLICT);
		}
		$count = count($result['ids']);
		if ($count) {
			$this->notificationService->notifyAnnotationCreated($fileId, $result['ids'][0], $uid, $name, $count);
			$this->activityService->annotationCreated($fileId, $name, $uid, $count);
		}
		return new DataResponse($result, $count ? Http::STATUS_CREATED : Http::STATUS_OK);
	}

	#[NoAdminRequired]
	public function undoBatch(int $fileId, string $mediaVersion, array $ids, string $receipt): DataResponse {
		$user = $this->batchAccess($fileId, $mediaVersion, true);
		if ($user instanceof DataResponse) return $user;
		try {
			$result = $this->batches->undo($fileId, $mediaVersion, $user->getUID(), $ids, $receipt);
			$this->activityService->importUndone($fileId, $user->getDisplayName(), $user->getUID());
			return new DataResponse($result);
		} catch (\InvalidArgumentException) {
			return new DataResponse(['message' => 'Invalid batch receipt'], Http::STATUS_BAD_REQUEST);
		} catch (\DomainException) {
			return new DataResponse(['message' => 'Cannot undo this import'], Http::STATUS_CONFLICT);
		}
	}

	#[NoAdminRequired]
	public function create(
		int $fileId,
		string $content,
		?int $timestampMs = null,
		?int $parentId = null,
		?string $authorName = null,
		?string $overlayData = null,
		?string $mediaVersion = null,
	): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		}
		$userId = $user->getUID();
		// Ignore the legacy authorName parameter for signed-in accounts.
		$displayName = $user->getDisplayName();

		$text = trim($content);
		if ($text === '' || mb_strlen($text) > 5000) {
			return new DataResponse(['message' => 'Invalid content'], Http::STATUS_BAD_REQUEST);
		}

		if ($parentId !== null && $parentId <= 0) {
			return new DataResponse(['message' => 'Invalid parentId'], Http::STATUS_BAD_REQUEST);
		}

		$node = $this->getAccessibleNodeForUser($userId, $fileId);
		if ($node === null || !$this->hasWrite($node)) {
			return new DataResponse(['message' => 'Forbidden'], Http::STATUS_FORBIDDEN);
		}

		// Resolve once: an ETag-less node cannot be versioned, so the request cannot
		// be answered meaningfully (review 2026-10-24, finding 7).
		$version = MediaVersion::tryOf($node);
		if ($version === null) return new DataResponse(['message' => 'File version unavailable'], Http::STATUS_CONFLICT);
		if ($mediaVersion !== null && $mediaVersion !== $version) return new DataResponse(['message' => 'Media version changed'], Http::STATUS_CONFLICT);
		try {
			$overlay = $this->normalizeAndValidateOverlayData($overlayData);
			$annotation = $this->service->create(
				$fileId,
				$text,
				$userId,
				$displayName,
				$timestampMs,
				$parentId,
				null,
				$overlay,
				$version,
			);

			$this->notificationService->notifyAnnotationCreated($fileId, (int)($annotation->getId() ?? 0), $userId, $displayName);
			$this->activityService->annotationCreated($fileId, $displayName, $userId);
			return new DataResponse($annotation, Http::STATUS_CREATED);
		} catch (\InvalidArgumentException) {
			return new DataResponse(['message' => 'Invalid request'], Http::STATUS_BAD_REQUEST);
		}
	}

	#[NoAdminRequired]
	public function update(int $id, string $content): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		}

		$text = trim($content);
		if ($text === '' || mb_strlen($text) > 5000) {
			return new DataResponse(['message' => 'Invalid content'], Http::STATUS_BAD_REQUEST);
		}

		try {
			$current = $this->service->findById($id);
			$node = $this->getAccessibleNodeForUser($user->getUID(), $current->getFileId());
			if ($node === null || !$this->hasWrite($node)) {
				return new DataResponse(['message' => 'Forbidden'], Http::STATUS_FORBIDDEN);
			}
			if ($current->getUserId() === null || $current->getUserId() !== $user->getUID()) {
				return new DataResponse(['message' => 'Forbidden'], Http::STATUS_FORBIDDEN);
			}

			$version = MediaVersion::tryOf($node);
			if ($version === null) return new DataResponse(['message' => 'File version unavailable'], Http::STATUS_CONFLICT);
			if ($current->getMediaVersion() !== $version || $current->getStatus() === 'deleted') return new DataResponse(['message' => 'Review is archived'], Http::STATUS_CONFLICT);
			$annotation = $this->service->update($id, $text);
			return new DataResponse($annotation);
		} catch (\OCP\AppFramework\Db\DoesNotExistException) {
			return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		}
	}

	#[NoAdminRequired]
	public function destroy(int $id): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		}

		try {
			$current = $this->service->findById($id);
			$node = $this->getAccessibleNodeForUser($user->getUID(), $current->getFileId());
			if ($node === null || !$this->canDeleteAnnotations($node)) {
				return new DataResponse(['message' => 'Forbidden'], Http::STATUS_FORBIDDEN);
			}

			$version = MediaVersion::tryOf($node);
			if ($version === null) return new DataResponse(['message' => 'File version unavailable'], Http::STATUS_CONFLICT);
			if ($current->getMediaVersion() !== $version) return new DataResponse(['message' => 'Review is archived'], Http::STATUS_CONFLICT);
			$this->service->delete($id);
			$this->activityService->annotationDeleted($current->getFileId(), $user->getDisplayName(), $user->getUID());
			return new DataResponse(null, Http::STATUS_NO_CONTENT);
		} catch (\OCP\AppFramework\Db\DoesNotExistException) {
			return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		}
	}

	#[NoAdminRequired]
	public function resolve(int $id): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		}

		try {
			$current = $this->service->findById($id);
			$node = $this->getAccessibleNodeForUser($user->getUID(), $current->getFileId());
			if ($node === null || !$this->hasWrite($node)) {
				return new DataResponse(['message' => 'Forbidden'], Http::STATUS_FORBIDDEN);
			}

			$version = MediaVersion::tryOf($node);
			if ($version === null) return new DataResponse(['message' => 'File version unavailable'], Http::STATUS_CONFLICT);
			if ($current->getMediaVersion() !== $version || $current->getStatus() === 'deleted') return new DataResponse(['message' => 'Review is archived'], Http::STATUS_CONFLICT);
			$annotation = $this->service->accept($id, $user->getUID());
			$this->activityService->annotationAccepted($current->getFileId(), $user->getDisplayName(), $user->getUID());
			return new DataResponse($annotation);
		} catch (\DomainException) {
			return new DataResponse(['message' => 'Comment changed'], Http::STATUS_CONFLICT);
		} catch (\OCP\AppFramework\Db\DoesNotExistException) {
			return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		}
	}

	#[NoAdminRequired]
	public function accept(int $id): DataResponse {
		// Explicit accept endpoint (preferred)
		return $this->resolve($id);
	}

	#[NoAdminRequired]
	public function reopen(int $id): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		}

		try {
			$current = $this->service->findById($id);
			$node = $this->getAccessibleNodeForUser($user->getUID(), $current->getFileId());
			if ($node === null || !$this->hasWrite($node)) {
				return new DataResponse(['message' => 'Forbidden'], Http::STATUS_FORBIDDEN);
			}

			$version = MediaVersion::tryOf($node);
			if ($version === null) return new DataResponse(['message' => 'File version unavailable'], Http::STATUS_CONFLICT);
			if ($current->getMediaVersion() !== $version || $current->getStatus() === 'deleted') return new DataResponse(['message' => 'Review is archived'], Http::STATUS_CONFLICT);
			$annotation = $this->service->reopen($id);
			$this->activityService->annotationReopened($current->getFileId(), $user->getDisplayName(), $user->getUID());
			return new DataResponse($annotation);
		} catch (\DomainException) {
			return new DataResponse(['message' => 'Comment changed'], Http::STATUS_CONFLICT);
		} catch (\OCP\AppFramework\Db\DoesNotExistException) {
			return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		}
	}
}
