<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Controller;

use OCA\MediaAnnotations\AppInfo\Application;
use OCA\MediaAnnotations\Service\AnnotationService;
use OCA\MediaAnnotations\Service\PublicShareConfigService;
use OCA\MediaAnnotations\Service\MediaAnnotationsActivityService;
use OCA\MediaAnnotations\Service\MediaAnnotationsNotificationService;
use OCA\MediaAnnotations\Service\ShareTokenResolver;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\Attribute\AnonRateLimit;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\Constants;
use OCP\IRequest;
use OCP\AppFramework\Http\Attribute\UseSession;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\Share\Exceptions\ShareNotFound;
use Psr\Log\LoggerInterface;

class PublicAnnotationApiController extends OCSController {
	public function __construct(
		IRequest $request,
		private AnnotationService $service,
		private ShareTokenResolver $shareTokenResolver,
		private PublicShareConfigService $publicShareConfigService,
		private MediaAnnotationsNotificationService $notificationService,
		private MediaAnnotationsActivityService $activityService,
		private LoggerInterface $logger,
		private ?\OCA\MediaAnnotations\Service\MediaStatusService $statuses = null,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	#[PublicPage]
	#[UseSession]
	#[NoCSRFRequired]
	#[AnonRateLimit(limit: 120, period: 60)]
	#[UserRateLimit(limit: 120, period: 60)]
	public function index(string $token, bool $includeDeleted = false, ?int $updatedSince = null): DataResponse {
		try {
			$resolved = $this->shareTokenResolver->resolveFileId($token);
			$cfg = $this->publicShareConfigService->getEffectiveForToken($token, $resolved);
			if (!$cfg['enablePublicShareAnnotations']) {
				return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
			}

			$fileId = $resolved['fileId'];
			$perms = $resolved['permissions'];

			if (($perms & Constants::PERMISSION_READ) === 0) {
				return new DataResponse(['message' => 'Forbidden'], Http::STATUS_FORBIDDEN);
			}

			// Older clients can send includeDeleted, but public views always exclude deleted comments.
			$data = $this->service->findByFileIdForShareView($fileId, $token, $updatedSince, $resolved['mediaVersion'] ?? 'legacy');
			$data['annotations'] = array_map(fn ($annotation) => $annotation->forPublicShare($token), $data['annotations']);
			$data['threads'] = array_map(fn ($replies) => array_map(fn ($annotation) => $annotation->forPublicShare($token), $replies), $data['threads']);
			$data['mediaVersion'] = $resolved['mediaVersion'] ?? 'legacy';
			if ($this->statuses !== null) {
				$status = $this->statuses->get($fileId, $data['mediaVersion']);
				$data['review'] = ['status' => $status->getStatus(), 'mediaVersion' => $status->getMediaVersion(), 'approvalName' => $status->getApprovalName(), 'approvalAt' => $status->getApprovalAt()];
			}
			$response = new DataResponse($data);
			// Public share comments must not be cached; otherwise deletes/updates won't propagate.
			$response->addHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
			$response->addHeader('Pragma', 'no-cache');
			$response->addHeader('Expires', '0');
			return $response;
		} catch (\InvalidArgumentException | DoesNotExistException | ShareNotFound) {
			// Avoid leaking whether a token exists
			return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		} catch (\Throwable $e) {
			$this->logger->error('Public annotation request failed', ['exception' => $e]);
			return new DataResponse(['message' => 'Unable to process annotations'], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	#[PublicPage]
	#[UseSession]
	#[NoCSRFRequired]
	#[AnonRateLimit(limit: 10, period: 60)]
	#[UserRateLimit(limit: 10, period: 60)]
	public function create(
		string $token,
		string $content,
		?int $timestampMs = null,
		?int $parentId = null,
		?string $authorName = null,
		?string $overlayData = null,
		?string $mediaVersion = null,
	): DataResponse {
		if ($parentId !== null && $parentId <= 0) {
			return new DataResponse(['message' => 'Invalid parentId'], Http::STATUS_BAD_REQUEST);
		}

		$author = trim((string)$authorName);
		if ($author === '' || mb_strlen($author) > 255) {
			return new DataResponse(['message' => 'Invalid authorName'], Http::STATUS_BAD_REQUEST);
		}

		$text = trim($content);
		if ($text === '' || mb_strlen($text) > 5000) {
			return new DataResponse(['message' => 'Invalid content'], Http::STATUS_BAD_REQUEST);
		}

		$overlay = null;
		if ($overlayData !== null) {
			$raw = trim($overlayData);
			if ($raw !== '') {
				if (strlen($raw) > 20000) {
					return new DataResponse(['message' => 'Invalid overlayData'], Http::STATUS_BAD_REQUEST);
				}
				try {
					json_decode($raw, true, 64, JSON_THROW_ON_ERROR);
				} catch (\JsonException) {
					return new DataResponse(['message' => 'Invalid overlayData'], Http::STATUS_BAD_REQUEST);
				}
				$overlay = $raw;
			}
		}

		try {
			$resolved = $this->shareTokenResolver->resolveFileId($token);
			$cfg = $this->publicShareConfigService->getEffectiveForToken($token, $resolved);
			if (!$cfg['enablePublicShareAnnotations']) {
				return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
			}

			$fileId = $resolved['fileId'];
			$perms = $resolved['permissions'];

			if (($perms & Constants::PERMISSION_READ) === 0) {
				return new DataResponse(['message' => 'Forbidden'], Http::STATUS_FORBIDDEN);
			}

			if ($mediaVersion !== null && $mediaVersion !== ($resolved['mediaVersion'] ?? 'legacy')) return new DataResponse(['message' => 'Media version changed'], Http::STATUS_CONFLICT);
			// A stored comment and its guest receipt must share the same insert.
			$deleteSecret = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
			$annotation = $this->service->create(
				$fileId,
				$text,
				null,
				$author,
				$timestampMs,
				$parentId,
				$token,
				$overlay,
				$resolved['mediaVersion'] ?? 'legacy',
				password_hash($deleteSecret, PASSWORD_DEFAULT),
			);

			// Return the receipt once; clients can store it to allow "delete own" later.
			$payload = $annotation->forPublicShare($token);
			$payload['deleteSecret'] = $deleteSecret;

			$this->notificationService->notifyAnnotationCreated($fileId, (int)($annotation->getId() ?? 0), null, $author);
			$this->activityService->annotationCreated($fileId, $author, null);
			return new DataResponse($payload, Http::STATUS_CREATED);
		} catch (\InvalidArgumentException | DoesNotExistException | ShareNotFound) {
			return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		} catch (\Throwable $e) {
			$this->logger->error('Public annotation request failed', ['exception' => $e]);
			return new DataResponse(['message' => 'Unable to process annotations'], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	#[PublicPage]
	#[UseSession]
	#[NoCSRFRequired]
	#[AnonRateLimit(limit: 10, period: 60)]
	#[UserRateLimit(limit: 10, period: 60)]
	public function destroy(string $token, int $id, ?string $deleteSecret = null): DataResponse {
		try {
			$resolved = $this->shareTokenResolver->resolveFileId($token);
			$cfg = $this->publicShareConfigService->getEffectiveForToken($token, $resolved);
			if (!$cfg['enablePublicShareAnnotations']) {
				return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
			}

			$perms = $resolved['permissions'];

			$canDelete = (($perms & Constants::PERMISSION_DELETE) !== 0) || (($perms & Constants::PERMISSION_UPDATE) !== 0);

			// Scope the delete to the share token so other shares/files can't be targeted.
			$annotation = $this->service->findByIdAndShareToken($id, $token);
			if ($annotation->getFileId() !== $resolved['fileId']) return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);

			// Older clients supplied deleteSecret as a request parameter.
			$secret = trim($this->request->getHeader('X-MediaAnnotations-Receipt') ?: (string)$deleteSecret);
			$hasReceipt = ($secret !== '');

			// If the share disables deletions, only allow receipt-based self-deletes.
			if (!$cfg['allowPublicShareDeletions'] && !$hasReceipt) {
				return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
			}

			// A caller who may delete through the share (share allows deletions and grants
			// delete permission) deletes without a receipt. A supplied secret must never
			// *remove* that permission, so this branch is not conditioned on $hasReceipt.
			$canDeleteWithoutReceipt = $cfg['allowPublicShareDeletions'] && $canDelete;
			if (!$canDeleteWithoutReceipt) {
				if (mb_strlen($secret) > 255) {
					return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
				}
				$hash = $annotation->getDeleteSecretHash();
				if (!$hash || !password_verify($secret, $hash)) {
					return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
				}

			}

			if ($annotation->getMediaVersion() !== ($resolved['mediaVersion'] ?? 'legacy')) return new DataResponse(['message' => 'Review is archived'], Http::STATUS_CONFLICT);
			$this->service->delete($id);
			$this->activityService->annotationDeleted($annotation->getFileId(), $annotation->getAuthorName(), null);
			return new DataResponse(null, Http::STATUS_NO_CONTENT);
		} catch (\InvalidArgumentException | DoesNotExistException | ShareNotFound) {
			// Avoid leaking whether a token or id exists
			return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		} catch (\Throwable $e) {
			$this->logger->error('Public annotation request failed', ['exception' => $e]);
			return new DataResponse(['message' => 'Unable to process annotations'], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}

	#[PublicPage]
	#[UseSession]
	#[NoCSRFRequired]
	#[AnonRateLimit(limit: 10, period: 60)]
	#[UserRateLimit(limit: 10, period: 60)]
	public function update(string $token, int $id, string $content, string $deleteSecret): DataResponse {
		$text = trim($content);
		if ($text === '' || mb_strlen($text) > 5000) return new DataResponse(['message' => 'Invalid content'], Http::STATUS_BAD_REQUEST);
		try {
			$resolved = $this->shareTokenResolver->resolveFileId($token);
			$cfg = $this->publicShareConfigService->getEffectiveForToken($token, $resolved);
			$annotation = $this->service->findByIdAndShareToken($id, $token);
			if (!$cfg['enablePublicShareAnnotations'] || $annotation->getFileId() !== $resolved['fileId']
				|| $annotation->getStatus() === 'deleted' || strlen($deleteSecret) > 255
				|| !$annotation->getDeleteSecretHash() || !password_verify($deleteSecret, $annotation->getDeleteSecretHash())) {
				return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
			}
			if ($annotation->getMediaVersion() !== ($resolved['mediaVersion'] ?? 'legacy')) return new DataResponse(['message' => 'Review is archived'], Http::STATUS_CONFLICT);
			return new DataResponse($this->service->update($id, $text)->forPublicShare($token));
		} catch (\InvalidArgumentException | DoesNotExistException | ShareNotFound) {
			return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		}
	}
}
