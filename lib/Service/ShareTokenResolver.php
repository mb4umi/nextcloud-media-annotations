<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Service;

use OCP\Constants;
use OCP\ISession;
use OCP\AppFramework\PublicShareController;
use OCP\Files\File;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;

class ShareTokenResolver {
	public function __construct(
		private IShareManager $shareManager,
		private ISession $session,
	) {
	}

	/**
	 * @return array{fileId: int, permissions: int, shareId: int}
	 */
	public function resolveFileId(string $token): array {
		$share = $this->shareManager->getShareByToken($token);

		// Only allow token-based public shares.
		// Nextcloud uses TYPE_LINK for standard public links and TYPE_EMAIL for
		// email shares that are still token-scoped.
		$type = $share->getShareType();
		if ($type !== IShare::TYPE_LINK && $type !== IShare::TYPE_EMAIL) {
			throw new \InvalidArgumentException('Invalid share token');
		}

		// Match Nextcloud 33's frontend share authentication. The current password
		// hash binds authentication to this token and invalidates it after a change.
		$password = $share->getPassword();
		if ($password !== null) {
			$raw = $this->session->get(PublicShareController::DAV_AUTHENTICATED_FRONTEND);
			$authenticated = is_string($raw) ? json_decode($raw, true) : null;
			if (!is_array($authenticated) || ($authenticated[$token] ?? null) !== $password) {
				throw new \InvalidArgumentException('Invalid share token');
			}
		}

		$expiration = $share->getExpirationDate();
		if ($expiration !== null && $expiration->getTimestamp() < time()) {
			throw new \InvalidArgumentException('Invalid share token');
		}

		$node = $share->getNode();
		if (!($node instanceof File)) {
			throw new \InvalidArgumentException('Shared item is not a file');
		}

		$shareId = (int)($share->getId() ?? 0);
		if ($shareId <= 0) {
			throw new \InvalidArgumentException('Invalid share');
		}

		$fileId = (int)($node->getId() ?? 0);
		if ($fileId <= 0) {
			throw new \InvalidArgumentException('Invalid share target');
		}

		$perms = (int)$share->getPermissions();
		// Public access requires read permissions (comment creation is gated by app/share policy, not share write perms).
		if (($perms & Constants::PERMISSION_READ) === 0) {
			throw new \InvalidArgumentException('Share does not allow access');
		}

		return ['fileId' => $fileId, 'permissions' => $perms, 'shareId' => $shareId, 'mediaVersion' => MediaVersion::of($node)];
	}
}

