<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Service;

use OCP\Files\IRootFolder;
use OCP\Files\Node;

class NotificationRecipientResolver {
	public function __construct(
		private IRootFolder $rootFolder,
		private ?\OCA\MediaAnnotations\Db\MediaStatusMapper $statuses = null,
		private ?\OCP\IUserManager $users = null,
	) {
	}

	public function getFileOwnerUid(int $fileId): ?string {
		try {
			$node = null;
			if (method_exists($this->rootFolder, 'getFirstNodeById')) {
				/** @var mixed $n */
				$n = $this->rootFolder->getFirstNodeById($fileId);
				$node = $n instanceof Node ? $n : null;
			}
			if ($node === null) {
				$nodes = $this->rootFolder->getById($fileId);
				if (!$nodes || !isset($nodes[0]) || !($nodes[0] instanceof Node)) {
					return null;
				}
				$node = $nodes[0];
			}

			$owner = $node->getOwner();
			return $owner ? $owner->getUID() : null;
		} catch (\Throwable) {
			return null;
		}
	}

	public function getReviewRecipientUid(int $fileId): ?string {
		$uid = $this->statuses?->latestEditor($fileId) ?? '';
		if ($uid !== '') {
			try {
				if ($this->users !== null && !$this->users->userExists($uid)) return $this->getFileOwnerUid($fileId);
				$nodes = $this->rootFolder->getUserFolder($uid)->getById($fileId);
				foreach ($nodes as $node) {
					if (($node->getPermissions() & \OCP\Constants::PERMISSION_READ) !== 0) return $uid;
				}
			} catch (\Throwable) { /* Removed user or revoked access: notify the owner instead. */ }
		}
		return $this->getFileOwnerUid($fileId);
	}
}
