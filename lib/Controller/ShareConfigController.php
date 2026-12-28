<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Controller;

use OCA\MediaAnnotations\AppInfo\Application;
use OCA\MediaAnnotations\Service\ShareSettingsService;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\IRequest;
use OCP\IUserSession;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;

class ShareConfigController extends OCSController {
	public function __construct(
		IRequest $request,
		private IUserSession $userSession,
		private IShareManager $shareManager,
		private ShareSettingsService $shareSettingsService,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	private function requireUserUid(): ?string {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return null;
		}
		return $user->getUID();
	}

	private function ensureShareOwner(int $shareId, string $uid): bool {
		try {
			$share = $this->shareManager->getShareById('ocinternal:' . $shareId);
		} catch (\Throwable) {
			return false;
		}

		try {
			if ($share->getShareType() !== IShare::TYPE_LINK) {
				return false;
			}
			return $share->getSharedBy() === $uid;
		} catch (\Throwable) {
			return false;
		}
	}

	#[NoAdminRequired]
	public function get(int $shareId): DataResponse {
		$uid = $this->requireUserUid();
		if ($uid === null) {
			return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		}
		if (!$this->ensureShareOwner($shareId, $uid)) {
			return new DataResponse(['message' => 'Forbidden'], Http::STATUS_FORBIDDEN);
		}

		return $this->readSettings($shareId);
	}

	private function readSettings(int $shareId): DataResponse {
		$row = $this->shareSettingsService->getByShareId($shareId);
		return new DataResponse([
			'shareId' => $shareId,
			'enabled' => $row?->getEnabled(),
			'allowDeletions' => $row?->getAllowDeletions(),
			'updatedBy' => $row?->getUpdatedBy(),
			'updatedAt' => $row?->getUpdatedAt(),
		]);
	}

	#[NoAdminRequired]
	public function update(int $shareId, $enabled = null, $allowDeletions = null): DataResponse {
		$uid = $this->requireUserUid();
		if ($uid === null) {
			return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		}
		if (!$this->ensureShareOwner($shareId, $uid)) {
			return new DataResponse(['message' => 'Forbidden'], Http::STATUS_FORBIDDEN);
		}

		return $this->writeSettings($shareId, $enabled, $allowDeletions, $uid);
	}

	private function writeSettings(int $shareId, $enabled, $allowDeletions, string $uid): DataResponse {
		$en = $this->normalizeTriState($enabled);
		$del = $this->normalizeTriState($allowDeletions);
		if ($en === 'invalid' || $del === 'invalid') {
			return new DataResponse(['message' => 'Invalid settings'], Http::STATUS_BAD_REQUEST);
		}

		$row = $this->shareSettingsService->upsert($shareId, $en, $del, $uid);
		return new DataResponse([
			'shareId' => $shareId,
			'enabled' => $row->getEnabled(),
			'allowDeletions' => $row->getAllowDeletions(),
			'updatedBy' => $row->getUpdatedBy(),
			'updatedAt' => $row->getUpdatedAt(),
		]);
	}

	#[NoAdminRequired]
	public function getByToken(string $token): DataResponse {
		$uid = $this->requireUserUid();
		if ($uid === null) {
			return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		}

		try {
			$share = $this->shareManager->getShareByToken($token);
			$shareId = (int)$share->getId();
			// Avoid leaking whether a token exists to non-owners.
			if ($shareId <= 0 || $share->getShareType() !== IShare::TYPE_LINK || $share->getSharedBy() !== $uid) {
				return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
			}
			return $this->readSettings($shareId);
		} catch (\Throwable) {
			return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		}
	}

	#[NoAdminRequired]
	public function updateByToken(string $token, $enabled = null, $allowDeletions = null): DataResponse {
		$uid = $this->requireUserUid();
		if ($uid === null) {
			return new DataResponse(['message' => 'Authentication required'], Http::STATUS_UNAUTHORIZED);
		}

		try {
			$share = $this->shareManager->getShareByToken($token);
			$shareId = (int)$share->getId();
			// Avoid leaking whether a token exists to non-owners.
			if ($shareId <= 0 || $share->getShareType() !== IShare::TYPE_LINK || $share->getSharedBy() !== $uid) {
				return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
			}
			return $this->writeSettings($shareId, $enabled, $allowDeletions, $uid);
		} catch (\Throwable) {
			return new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		}
	}

	/**
	 * @return int|null|'invalid'
	 */
	private function normalizeTriState($value) {
		if ($value === null || $value === '') return null;
		if ($value === true || $value === 1 || $value === '1' || $value === 'true') return 1;
		if ($value === false || $value === 0 || $value === '0' || $value === 'false') return 0;
		return 'invalid';
	}
}

