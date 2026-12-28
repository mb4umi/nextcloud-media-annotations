<?php

declare(strict_types=1);
namespace OCA\MediaAnnotations\Service;

use OCA\MediaAnnotations\Db\MediaStatus;
use OCA\MediaAnnotations\Db\MediaStatusMapper;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\DB\Exception as DatabaseException;

class MediaStatusService {
	public function __construct(private MediaStatusMapper $mapper) {}

	public function get(int $fileId, string $mediaVersion = 'legacy'): MediaStatus {
		try {
			return $this->mapper->findByFileId($fileId, $mediaVersion);
		} catch (DoesNotExistException) {
			$status = new MediaStatus();
			$status->setFileId($fileId);
			$status->setMediaVersion($mediaVersion);
			$status->setEditorUid($this->mapper->latestEditor($fileId));
			return $status;
		}
	}

	public function update(int $fileId, string $newStatus, string $userId, string $mediaVersion = 'legacy', string $approvalName = ''): MediaStatus {
		if (!in_array($newStatus, MediaStatus::VALID_STATUSES, true)) throw new \InvalidArgumentException('Invalid status');
		return $this->change($fileId, $mediaVersion, $userId, static function (MediaStatus $status, int $now) use ($newStatus, $approvalName): void {
			$status->setStatus($newStatus);
			$status->setApprovalName($newStatus === 'approved' ? $approvalName : '');
			$status->setApprovalAt($newStatus === 'approved' ? $now : 0);
		});
	}

	public function assign(int $fileId, string $mediaVersion, string $editorUid, string $actorUid): MediaStatus {
		return $this->change($fileId, $mediaVersion, $actorUid, static function (MediaStatus $status) use ($editorUid): void {
			$status->setEditorUid($editorUid);
		});
	}

	/** @param callable(MediaStatus, int): void $apply */
	private function change(int $fileId, string $version, string $actor, callable $apply): MediaStatus {
		$status = $this->get($fileId, $version);
		$now = time();
		$apply($status, $now);
		$status->setUpdatedBy($actor);
		$status->setUpdatedAt($now);
		if ($status->getId() !== null) return $this->mapper->update($status);

		try {
			return $this->mapper->insert($status);
		} catch (DatabaseException $e) {
			if ($e->getReason() !== DatabaseException::REASON_UNIQUE_CONSTRAINT_VIOLATION) throw $e;
			// A concurrent first write won. Reapply just this command to its row once.
			$existing = $this->mapper->findByFileId($fileId, $version);
			$apply($existing, $now);
			$existing->setUpdatedBy($actor);
			$existing->setUpdatedAt($now);
			return $this->mapper->update($existing);
		}
	}
}
