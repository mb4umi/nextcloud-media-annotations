<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Db;

use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Db\QBMapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** @template-extends QBMapper<Annotation> */
class AnnotationMapper extends QBMapper {

	public function __construct(IDBConnection $db) {
		parent::__construct($db, 'ma_annotations', Annotation::class);
	}

	/** Serialize writers on a stable row without changing the file or its ETag. */
	public function lockReview(int $fileId, bool $requireFile): void {
		$qb = $this->db->getQueryBuilder();
		if ($this->db->getDatabaseProvider() === IDBConnection::PLATFORM_SQLITE) {
			// Start a SQLite write transaction before reading the duplicate set.
			$qb->update($this->getTableName())
				->set('updated_at', $qb->createFunction($qb->getColumnName('updated_at')))
				->where($qb->expr()->eq('id', $qb->createNamedParameter(-1)))->executeStatement();
			return;
		}
		$result = $qb->select('fileid')->from('filecache')
			->where($qb->expr()->eq('fileid', $qb->createNamedParameter($fileId)))
			->forUpdate()->executeQuery();
		$file = $result->fetch();
		$result->closeCursor();
		if ($requireFile && !$file) throw new \DomainException('File unavailable');
	}

	/** Include deleted history: deleting a comment must not reset the first-comment trigger. */
	public function lastCommentBefore(int $fileId, string $actorUid, int $annotationId): ?int {
		$qb = $this->db->getQueryBuilder();
		$result = $qb->selectAlias($qb->func()->max('created_at'), 'last_created')->from($this->getTableName())
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)))
			->andWhere($qb->expr()->eq('user_id', $qb->createNamedParameter($actorUid)))
			->andWhere($qb->expr()->isNull('share_token'))
			->andWhere($qb->expr()->lt('id', $qb->createNamedParameter($annotationId)))
			->executeQuery();
		$row = $result->fetch();
		$result->closeCursor();
		return $row === false || $row['last_created'] === null ? null : (int)$row['last_created'];
	}

	/** @param int[] $ids @return Annotation[] */
	public function findMailComments(int $fileId, array $ids): array {
		if ($ids === []) return [];
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)))
			->andWhere($qb->expr()->in('id', $qb->createNamedParameter($ids, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($qb->expr()->isNull('share_token'))
			->andWhere($qb->expr()->isNotNull('user_id'))
			->andWhere($qb->expr()->neq('status', $qb->createNamedParameter('deleted')))
			->orderBy('created_at', 'ASC')->addOrderBy('id', 'ASC');
		return $this->findEntities($qb);
	}

	/** @return Annotation[] */
	public function findByFileId(int $fileId, bool $includeDeleted = false, ?int $updatedSince = null, ?string $mediaVersion = null, bool $lock = false): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)));
		if ($mediaVersion !== null) $qb->andWhere($qb->expr()->eq('media_version', $qb->createNamedParameter($mediaVersion)));
		if (!$includeDeleted) {
			$qb->andWhere($qb->expr()->neq('status', $qb->createNamedParameter('deleted')));
		}
		if ($updatedSince !== null && $updatedSince > 0) {
			$qb->andWhere($qb->expr()->gte('updated_at', $qb->createNamedParameter($updatedSince)));
		}
		$qb
			->orderBy('created_at', 'ASC');
		if ($lock && $this->db->getDatabaseProvider() !== IDBConnection::PLATFORM_SQLITE) $qb->forUpdate();
		return $this->findEntities($qb);
	}

	/** @return Annotation[] */
	public function findByFileIdAndShareToken(int $fileId, string $shareToken, bool $includeDeleted = false, ?int $updatedSince = null, ?string $mediaVersion = null): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)))
			->andWhere($qb->expr()->eq('share_token', $qb->createNamedParameter($shareToken)));
		if ($mediaVersion !== null) $qb->andWhere($qb->expr()->eq('media_version', $qb->createNamedParameter($mediaVersion)));
		if (!$includeDeleted) {
			$qb->andWhere($qb->expr()->neq('status', $qb->createNamedParameter('deleted')));
		}
		if ($updatedSince !== null && $updatedSince > 0) {
			$qb->andWhere($qb->expr()->gte('updated_at', $qb->createNamedParameter($updatedSince)));
		}
		$qb
			->orderBy('created_at', 'ASC');
		return $this->findEntities($qb);
	}

	/**
	 * Public views include active internal comments and active comments from this share.
	 *
	 * @return Annotation[]
	 */
	public function findByFileIdForShareView(int $fileId, string $shareToken, ?int $updatedSince = null, ?string $mediaVersion = null): array {
		$qb = $this->db->getQueryBuilder();
		// A reply still needs a visible root, including when it was inserted during root deletion.
		$visibleRoot = $qb->expr()->andX(
			$qb->expr()->eq('annotation.parent_id', 'thread_root.id'),
			$qb->expr()->eq('annotation.file_id', 'thread_root.file_id'),
			$qb->expr()->eq('annotation.media_version', 'thread_root.media_version'),
			$qb->expr()->isNull('thread_root.parent_id'),
			$qb->expr()->neq('thread_root.status', $qb->createNamedParameter('deleted')),
			$qb->expr()->orX(
				$qb->expr()->isNull('thread_root.share_token'),
				$qb->expr()->eq('thread_root.share_token', $qb->createNamedParameter($shareToken)),
			),
		);
		$qb->select('annotation.*')
			->from($this->getTableName(), 'annotation')
			->leftJoin('annotation', $this->getTableName(), 'thread_root', $visibleRoot)
			->where($qb->expr()->eq('annotation.file_id', $qb->createNamedParameter($fileId)))
			->andWhere($qb->expr()->neq('annotation.status', $qb->createNamedParameter('deleted')))
			->andWhere($qb->expr()->orX(
				$qb->expr()->isNull('annotation.parent_id'),
				$qb->expr()->isNotNull('thread_root.id'),
			));

		$or = $qb->expr()->orX(
			$qb->expr()->isNull('annotation.share_token'),
			$qb->expr()->eq('annotation.share_token', $qb->createNamedParameter($shareToken)),
		);
		$qb->andWhere($or);
		if ($mediaVersion !== null) $qb->andWhere($qb->expr()->eq('annotation.media_version', $qb->createNamedParameter($mediaVersion)));
		if ($updatedSince !== null && $updatedSince > 0) {
			$qb->andWhere($qb->expr()->gte('annotation.updated_at', $qb->createNamedParameter($updatedSince)));
		}
		$qb->orderBy('annotation.created_at', 'ASC');

		return $this->findEntities($qb);
	}

	/** @return Annotation[] */
	public function findRootByFileId(int $fileId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)))
			->andWhere($qb->expr()->isNull('parent_id'))
			->orderBy('created_at', 'ASC');
		return $this->findEntities($qb);
	}

	/** @return Annotation[] */
	public function findReplies(int $parentId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('parent_id', $qb->createNamedParameter($parentId)))
			->orderBy('created_at', 'ASC');
		return $this->findEntities($qb);
	}

	/** @throws DoesNotExistException */
	public function findById(int $id): Annotation {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id)));
		return $this->findEntity($qb);
	}

	/** @throws DoesNotExistException */
	public function findByIdAndShareToken(int $id, string $shareToken): Annotation {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id)))
			->andWhere($qb->expr()->eq('share_token', $qb->createNamedParameter($shareToken)));
		return $this->findEntity($qb);
	}

	/**
	 * Count open root comments for many files in one grouped query.
	 *
	 * A folder holds files with distinct media versions (one ETag hash per file),
	 * so the result is keyed by file id and then by media version; callers pick the
	 * count for the version they resolved. Listing a folder must never issue one
	 * query per file.
	 *
	 * @param int[] $fileIds
	 * @return array<int, array<string, int>> [fileId => [mediaVersion => count]]
	 */
	public function countOpenRootsByFileIds(array $fileIds): array {
		$fileIds = array_values(array_unique(array_map('intval', $fileIds)));
		if ($fileIds === []) {
			return [];
		}
		$qb = $this->db->getQueryBuilder();
		$qb->select('file_id', 'media_version')
			->selectAlias($qb->func()->count('id'), 'open_count')
			->from($this->getTableName())
			->where($qb->expr()->in('file_id', $qb->createNamedParameter($fileIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($qb->expr()->isNull('parent_id'))
			->andWhere($qb->expr()->eq('status', $qb->createNamedParameter('open')))
			->groupBy('file_id')
			->addGroupBy('media_version');
		$counts = [];
		foreach ($qb->executeQuery()->fetchAll() as $row) {
			$counts[(int)$row['file_id']][(string)$row['media_version']] = (int)$row['open_count'];
		}
		return $counts;
	}

	/** @param int[] $fileIds @return array<int, array<string, int>> */
	public function countThumbsByFileIds(array $fileIds): array {
		if ($fileIds === []) return [];
		$qb = $this->db->getQueryBuilder();
		$qb->select('file_id', 'media_version')->selectAlias($qb->func()->count('id'), 'thumb_count')
			->from($this->getTableName())
			->where($qb->expr()->in('file_id', $qb->createNamedParameter($fileIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($qb->expr()->isNull('parent_id'))
			->andWhere($qb->expr()->neq('status', $qb->createNamedParameter('deleted')))
			->andWhere($qb->expr()->in('content', $qb->createNamedParameter(['👍', '👍🏻'], IQueryBuilder::PARAM_STR_ARRAY)))
			->groupBy('file_id')->addGroupBy('media_version');
		$counts = [];
		foreach ($qb->executeQuery()->fetchAll() as $row) {
			$counts[(int)$row['file_id']][(string)$row['media_version']] = (int)$row['thumb_count'];
		}
		return $counts;
	}

	/** @param int[] $fileIds @return array<int, array<string, int>> */
	public function countCommentsByFileIds(array $fileIds): array {
		if ($fileIds === []) return [];
		$qb = $this->db->getQueryBuilder();
		$qb->select('file_id', 'media_version')->selectAlias($qb->func()->count('id'), 'thumb_count')
			->from($this->getTableName())
			->where($qb->expr()->in('file_id', $qb->createNamedParameter($fileIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($qb->expr()->neq('status', $qb->createNamedParameter('deleted')))
			->groupBy('file_id')->addGroupBy('media_version');
		$counts = [];
		foreach ($qb->executeQuery()->fetchAll() as $row) {
			$counts[(int)$row['file_id']][(string)$row['media_version']] = (int)$row['thumb_count'];
		}
		return $counts;
	}

	/** @return string[] */
	public function versions(int $fileId): array {
		$qb = $this->db->getQueryBuilder();
		$rows = $qb->select('media_version')->selectAlias($qb->func()->max('created_at'), 'last_created')->from($this->getTableName())
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)))
			->groupBy('media_version')->orderBy('last_created', 'DESC')->executeQuery()->fetchAll();
		$qb = $this->db->getQueryBuilder();
		$statusRows = $qb->select('media_version')->selectAlias('updated_at', 'last_created')->from('ma_media_statuses')
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)))->executeQuery()->fetchAll();
		$rows = [...$rows, ...$statusRows];
		usort($rows, fn ($a, $b) => (int)$b['last_created'] <=> (int)$a['last_created']);
		return array_values(array_unique(array_column($rows, 'media_version')));
	}


	/** Atomic predicate prevents a concurrent delete from being undone by moderation. */
	public function transitionIfActive(int $id, string $status, ?string $userId, int $now): Annotation {
		$qb = $this->db->getQueryBuilder();
		$qb->update($this->getTableName())
			->set('status', $qb->createNamedParameter($status))
			->set('resolved_by', $qb->createNamedParameter($userId))
			->set('resolved_at', $qb->createNamedParameter($status === 'accepted' ? $now : null))
			->set('updated_at', $qb->createNamedParameter($now))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id)))
			->andWhere($qb->expr()->in('status', [
				$qb->createNamedParameter('open'), $qb->createNamedParameter('accepted'),
			]));
		$qb->executeStatement();
		// Also supports repeated, idempotent transitions on databases reporting zero changed rows.
		$annotation = $this->findById($id);
		if ($annotation->getStatus() === 'deleted') throw new \DomainException('Deleted comment');
		return $annotation;
	}

	public function softDeleteByParentId(int $parentId, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update($this->getTableName())
			->set('status', $qb->createNamedParameter('deleted'))
			->set('delete_secret_hash', $qb->createNamedParameter(null))
			->set('resolved_by', $qb->createNamedParameter(null))
			->set('resolved_at', $qb->createNamedParameter(null))
			->set('updated_at', $qb->createNamedParameter($now))
			->where($qb->expr()->eq('parent_id', $qb->createNamedParameter($parentId)));
		$qb->executeStatement();
	}

	public function deleteByFileId(int $fileId): void {
		$qb = $this->db->getQueryBuilder();
		$qb->delete($this->getTableName())
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)));
		$qb->executeStatement();
	}

	/**
	 * File ids that carry annotations but no longer exist in the file cache.
	 *
	 * Moving a file to the trashbin keeps its file id — only the path is rewritten
	 * to `files_trashbin/...` — so an id missing from the file cache means the file
	 * is gone for good: deleted permanently, or the data volume was restored
	 * without the database. Annotations on such ids can never be opened again, are
	 * never cleaned up and keep the sidebar and the folder overview pointing at
	 * nothing, so callers report them and soft-delete them. Already soft-deleted
	 * annotations do not count: they are unreachable but no longer live, so a second
	 * cleanup run stays quiet.
	 *
	 * @return int[]
	 */
	public function findOrphanedFileIds(): array {
		$qb = $this->db->getQueryBuilder();
		$rows = $qb->selectDistinct('annotations.file_id')
			->from($this->getTableName(), 'annotations')
			->leftJoin('annotations', 'filecache', 'filecache', $qb->expr()->eq('annotations.file_id', 'filecache.fileid'))
			->where($qb->expr()->isNull('filecache.fileid'))
			->andWhere($qb->expr()->neq('status', $qb->createNamedParameter('deleted')))
			->executeQuery()->fetchAll();
		return array_values(array_map('intval', array_column($rows, 'file_id')));
	}

	/** Live annotations for the given file ids, i.e. what a cleanup would touch. @param int[] $fileIds */
	public function countByFileIds(array $fileIds): int {
		$fileIds = array_values(array_unique(array_map('intval', $fileIds)));
		if ($fileIds === []) {
			return 0;
		}
		$qb = $this->db->getQueryBuilder();
		$row = $qb->selectAlias($qb->func()->count('*'), 'total')
			->from($this->getTableName())
			->where($qb->expr()->in('file_id', $qb->createNamedParameter($fileIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($qb->expr()->neq('status', $qb->createNamedParameter('deleted')))
			->executeQuery()->fetch();
		return $row === false ? 0 : (int)$row['total'];
	}

	/** Soft-delete every annotation of a file — roots and replies — in one statement. */
	public function softDeleteByFileId(int $fileId, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update($this->getTableName())
			->set('status', $qb->createNamedParameter('deleted'))
			->set('delete_secret_hash', $qb->createNamedParameter(null))
			->set('resolved_by', $qb->createNamedParameter(null))
			->set('resolved_at', $qb->createNamedParameter(null))
			->set('updated_at', $qb->createNamedParameter($now))
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)))
			->andWhere($qb->expr()->neq('status', $qb->createNamedParameter('deleted')));
		$qb->executeStatement();
	}
}
