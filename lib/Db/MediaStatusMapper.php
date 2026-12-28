<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Db;

use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Db\QBMapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** @template-extends QBMapper<MediaStatus> */
class MediaStatusMapper extends QBMapper {

	public function __construct(IDBConnection $db) {
		parent::__construct($db, 'ma_media_statuses', MediaStatus::class);
	}

	/** @throws DoesNotExistException */
	public function findByFileId(int $fileId, string $mediaVersion = 'legacy'): MediaStatus {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)))
			->andWhere($qb->expr()->eq('media_version', $qb->createNamedParameter($mediaVersion)));
		return $this->findEntity($qb);
	}

	public function latestEditor(int $fileId): string {
		$qb = $this->db->getQueryBuilder();
		$row = $qb->select('editor_uid')->from($this->getTableName())
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)))
			->orderBy('updated_at', 'DESC')->addOrderBy('id', 'DESC')->setMaxResults(1)->executeQuery()->fetch();
		return $row ? (string)$row['editor_uid'] : '';
	}

	/**
	 * File ids that carry a media status but no longer exist in the file cache.
	 *
	 * See {@see AnnotationMapper::findOrphanedFileIds()} for why a missing id, and
	 * not a missing path, is the signal.
	 *
	 * @return int[]
	 */
	public function findOrphanedFileIds(): array {
		$qb = $this->db->getQueryBuilder();
		$rows = $qb->selectDistinct('statuses.file_id')
			->from($this->getTableName(), 'statuses')
			->leftJoin('statuses', 'filecache', 'filecache', $qb->expr()->eq('statuses.file_id', 'filecache.fileid'))
			->where($qb->expr()->isNull('filecache.fileid'))
			->executeQuery()->fetchAll();
		return array_values(array_map('intval', array_column($rows, 'file_id')));
	}

	/** @param int[] $fileIds */
	public function countByFileIds(array $fileIds): int {
		$fileIds = array_values(array_unique(array_map('intval', $fileIds)));
		if ($fileIds === []) {
			return 0;
		}
		$qb = $this->db->getQueryBuilder();
		$row = $qb->selectAlias($qb->func()->count('*'), 'total')
			->from($this->getTableName())
			->where($qb->expr()->in('file_id', $qb->createNamedParameter($fileIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->executeQuery()->fetch();
		return $row === false ? 0 : (int)$row['total'];
	}

	/** @param int[] $fileIds */
	public function deleteByFileIds(array $fileIds): void {
		$fileIds = array_values(array_unique(array_map('intval', $fileIds)));
		if ($fileIds === []) {
			return;
		}
		$qb = $this->db->getQueryBuilder();
		$qb->delete($this->getTableName())
			->where($qb->expr()->in('file_id', $qb->createNamedParameter($fileIds, IQueryBuilder::PARAM_INT_ARRAY)));
		$qb->executeStatement();
	}
}
