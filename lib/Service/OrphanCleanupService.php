<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Service;

use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCA\MediaAnnotations\Db\MediaStatusMapper;
use OCP\IDBConnection;

/**
 * Annotations are keyed by the file id of the media they belong to, so they outlive
 * the file whenever the file disappears while the database stays behind: a permanent
 * deletion, or a data volume restored without the database — the Nextcloud All-in-One
 * re-initialisation imports the database dump only.
 *
 * Those comments can never be opened again, are never cleaned up, and keep the
 * sidebar and the folder overview pointing at nothing. This service finds them and
 * soft-deletes them.
 */
class OrphanCleanupService {

	public function __construct(
		private AnnotationMapper $annotationMapper,
		private MediaStatusMapper $mediaStatusMapper,
		private IDBConnection $db,
	) {
	}

	/**
	 * Report file ids whose annotations and media statuses have no media file.
	 *
	 * @return array{fileIds: int[], annotationCount: int, statusCount: int}
	 */
	public function inspect(): array {
		$fileIds = $this->orphanedFileIds();
		return [
			'fileIds' => $fileIds,
			'annotationCount' => $this->annotationMapper->countByFileIds($fileIds),
			'statusCount' => $this->mediaStatusMapper->countByFileIds($fileIds),
		];
	}

	/**
	 * Soft-delete the annotations and drop the media statuses of orphaned files.
	 *
	 * Soft-deleting keeps the same semantics as a normal comment deletion: the
	 * folder overview stops counting them, but the rows stay auditable.
	 *
	 * @return array{fileIds: int[], annotationCount: int, statusCount: int}
	 */
	public function cleanup(): array {
		$result = $this->inspect();
		$this->cleanupFileIds($result['fileIds']);
		return $result;
	}

	/**
	 * Soft-delete the annotations and drop the media statuses of the given files.
	 *
	 * Scoped on purpose: `cleanup()` cleans up every orphan of the instance, while
	 * callers that already know which files they mean (a command, a test) can pass
	 * them and leave the rest of the instance alone.
	 *
	 * @param int[] $fileIds
	 */
	public function cleanupFileIds(array $fileIds): void {
		$fileIds = array_values(array_unique(array_map('intval', $fileIds)));
		if ($fileIds === []) {
			return;
		}

		$now = time();
		$this->db->beginTransaction();
		try {
			foreach ($fileIds as $fileId) {
				$this->annotationMapper->softDeleteByFileId($fileId, $now);
			}
			$this->mediaStatusMapper->deleteByFileIds($fileIds);
			$this->db->commit();
		} catch (\Throwable $e) {
			$this->db->rollBack();
			throw $e;
		}
	}

	/** @return int[] */
	private function orphanedFileIds(): array {
		$fileIds = array_merge(
			$this->annotationMapper->findOrphanedFileIds(),
			$this->mediaStatusMapper->findOrphanedFileIds(),
		);
		return array_values(array_unique($fileIds));
	}
}
