<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Controller;

use OCA\MediaAnnotations\AppInfo\Application;
use OCA\MediaAnnotations\Service\MediaAnnotationsActivityService;
use OCA\MediaAnnotations\Service\MediaAnnotationsNotificationService;
use OCA\MediaAnnotations\Service\MediaStatusService;
use OCA\MediaAnnotations\Service\MediaVersion;
use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCP\Files\Folder;
use OCP\IUserManager;
use OCP\Share\IManager;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\Constants;
use OCP\Files\IRootFolder;
use OCP\IRequest;
use OCP\IUserSession;

class StatusApiController extends OCSController {

	public function __construct(
		IRequest $request,
		private MediaStatusService $service,
		private MediaAnnotationsNotificationService $notificationService,
		private MediaAnnotationsActivityService $activityService,
		private IUserSession $userSession,
		private IRootFolder $rootFolder,
		private AnnotationMapper $annotationMapper,
		private IUserManager $userManager,
		private IManager $shareManager,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	private function getAccessibleNodeForUser(string $uid, int $fileId): ?\OCP\Files\Node {
		try {
			$folder = $this->rootFolder->getUserFolder($uid);
			if (method_exists($folder, 'getFirstNodeById')) {
				/** @var mixed $n */
				$n = $folder->getFirstNodeById($fileId);
				return $n instanceof \OCP\Files\Node ? $n : null;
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

	#[NoAdminRequired]
	public function get(int $fileId, ?string $mediaVersion = null): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		}
		$node = $this->getAccessibleNodeForUser($user->getUID(), $fileId);
		if ($node === null || !$this->hasRead($node)) {
			return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		}

		$version = MediaVersion::tryOf($node);
		if ($version === null) return new DataResponse(['message' => 'File version unavailable'], Http::STATUS_CONFLICT);
		$status = $this->service->get($fileId, $mediaVersion ?? $version);
		$canManage = $this->hasWrite($node) && ($mediaVersion === null || $mediaVersion === $version);
		$owner = $node->getOwner();
		if (!$status->getEditorUid() && $owner !== null) $status->setEditorUid($owner->getUID());
		$editors = [];
		if ($canManage) {
			// Include inherited/group shares without enumerating every account.
			$uids = $this->shareManager->getAccessList($node, true, false)['users'] ?? [];
			$uids[] = $user->getUID();
			if ($owner !== null) $uids[] = $owner->getUID();
			if ($status->getEditorUid()) $uids[] = $status->getEditorUid();
			foreach (array_unique($uids) as $uid) {
				$candidate = $this->userManager->get($uid);
				if ($candidate === null) continue;
				$candidateNode = $this->getAccessibleNodeForUser($candidate->getUID(), $fileId);
				if ($candidateNode !== null && $this->hasWrite($candidateNode)) {
					$editors[] = ['uid' => $candidate->getUID(), 'displayName' => $candidate->getDisplayName()];
				}
			}
			usort($editors, fn ($a, $b) => strnatcasecmp($a['displayName'], $b['displayName']));
		} elseif ($status->getEditorUid()) {
			$editor = $this->userManager->get($status->getEditorUid());
			$editors[] = ['uid' => $status->getEditorUid(), 'displayName' => $editor?->getDisplayName() ?? $status->getEditorUid()];
		}
		return new DataResponse([...$status->jsonSerialize(), 'editors' => $editors, 'canManage' => $canManage, 'currentVersion' => $version]);
	}

	#[NoAdminRequired]
	public function update(int $fileId, string $status, ?string $mediaVersion = null): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		}

		$node = $this->getAccessibleNodeForUser($user->getUID(), $fileId);
		if ($node === null || !$this->hasWrite($node)) {
			return new DataResponse(['message' => 'Forbidden'], Http::STATUS_FORBIDDEN);
		}

		try {
			$version = MediaVersion::of($node);
			if ($mediaVersion !== null && $mediaVersion !== $version) return new DataResponse(['message' => 'Media version changed'], Http::STATUS_CONFLICT);
			$mediaStatus = $this->service->update($fileId, $status, $user->getUID(), $version, $user->getDisplayName());
			$this->notificationService->notifyStatusChanged($fileId, $status, $user->getUID());
			$this->activityService->statusChanged($fileId, $status, $user->getDisplayName(), $user->getUID());
			return new DataResponse($mediaStatus);
		} catch (\InvalidArgumentException $e) {
			return new DataResponse(['message' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		}
	}

	#[NoAdminRequired]
	public function assign(int $fileId, string $editorUid, string $mediaVersion): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		$node = $this->getAccessibleNodeForUser($user->getUID(), $fileId);
		if ($node === null || !$this->hasWrite($node)) return new DataResponse(['message' => 'Forbidden'], Http::STATUS_FORBIDDEN);
		$version = MediaVersion::tryOf($node);
		if ($version === null) return new DataResponse(['message' => 'File version unavailable'], Http::STATUS_CONFLICT);
		if ($mediaVersion !== $version) return new DataResponse(['message' => 'Media version changed'], Http::STATUS_CONFLICT);
		$editorUid = trim($editorUid);
		if ($editorUid !== '') {
			$editorNode = $this->getAccessibleNodeForUser($editorUid, $fileId);
			if (!$this->userManager->userExists($editorUid) || $editorNode === null || !$this->hasWrite($editorNode)) {
				return new DataResponse(['message' => 'Editor must have write access to this file'], Http::STATUS_BAD_REQUEST);
			}
		}
		return new DataResponse($this->service->assign($fileId, $mediaVersion, $editorUid, $user->getUID()));
	}

	/** Direct media children only; file access is checked individually, including shared mounts. */
	#[NoAdminRequired]
	public function overview(int $folderId): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		$folder = $this->getAccessibleNodeForUser($user->getUID(), $folderId);
		if (!$folder instanceof Folder || !$this->hasRead($folder)) return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		$media = [];
		foreach ($folder->getDirectoryListing() as $node) {
			if (!$node instanceof \OCP\Files\File || !$this->hasRead($node)) continue;
			$mime = $node->getMimeType();
			if (!str_starts_with($mime, 'video/') && !str_starts_with($mime, 'image/')) continue;
			// A node without an ETag cannot be versioned, so it can carry no review:
			// skip it rather than failing the whole folder listing.
			$version = MediaVersion::tryOf($node);
			if ($version === null) continue;
			$media[] = ['fileId' => (int)$node->getId(), 'name' => $node->getName(), 'mime' => $mime, 'version' => $version];
		}
		// One grouped query for the whole folder instead of one query per file.
		$openCounts = $this->annotationMapper->countOpenRootsByFileIds(array_column($media, 'fileId'));
		$commentCounts = $this->annotationMapper->countCommentsByFileIds(array_column($media, 'fileId'));
		$thumbCounts = $this->annotationMapper->countThumbsByFileIds(array_column($media, 'fileId'));
		$items = [];
		foreach ($media as $entry) {
			$items[] = [
				'fileId' => $entry['fileId'],
				'name' => $entry['name'],
				'mime' => $entry['mime'],
				'comments' => $commentCounts[$entry['fileId']][$entry['version']] ?? 0,
				'thumbsUp' => $thumbCounts[$entry['fileId']][$entry['version']] ?? 0,
				'openComments' => $openCounts[$entry['fileId']][$entry['version']] ?? 0,
				'review' => $this->service->get($entry['fileId'], $entry['version']),
			];
		}
		usort($items, fn ($a, $b) => strnatcasecmp($a['name'], $b['name']));
		return new DataResponse($items);
	}
}
