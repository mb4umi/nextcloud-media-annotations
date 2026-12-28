<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Db;

use OCP\IDBConnection;

class CommentMailStateMapper {
	public function __construct(private IDBConnection $db) {
	}

	/**
	 * Serialize updates and delivery for a file/recipient, including concurrent workers.
	 * The callback mutates the row; its return value is forwarded to the caller.
	 */
	public function withState(int $fileId, string $recipientUid, callable $callback): mixed {
		$this->db->insertIfNotExist('*PREFIX*ma_comment_mail_state', [
			'file_id' => $fileId, 'recipient_uid' => $recipientUid,
			'last_sent_at' => 0, 'pending_count' => 0, 'pending_since' => 0,
			'pending_ids' => '[]', 'attempts' => 0,
		], ['file_id', 'recipient_uid']);
		$this->db->beginTransaction();
		try {
			$sqlite = $this->db->getDatabaseProvider() === IDBConnection::PLATFORM_SQLITE;
			if ($sqlite) {
				// SQLite has no FOR UPDATE. Start a write transaction before reading,
				// so another worker cannot read the same state and upgrade a stale snapshot.
				$lock = $this->db->getQueryBuilder();
				$lock->update('ma_comment_mail_state')
					->set('pending_count', $lock->createFunction($lock->getColumnName('pending_count')))
					->where($lock->expr()->eq('file_id', $lock->createNamedParameter($fileId)))
					->andWhere($lock->expr()->eq('recipient_uid', $lock->createNamedParameter($recipientUid)))
					->executeStatement();
			}
			$qb = $this->db->getQueryBuilder();
			$qb->select('*')->from('ma_comment_mail_state')
				->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)))
				->andWhere($qb->expr()->eq('recipient_uid', $qb->createNamedParameter($recipientUid)));
			if (!$sqlite) $qb->forUpdate();
			$result = $qb->executeQuery();
			$state = $result->fetch();
			$result->closeCursor();
			if ($state === false) throw new \RuntimeException('Comment mail state missing');
			foreach (['file_id', 'last_sent_at', 'pending_count', 'pending_since', 'attempts'] as $key) $state[$key] = (int)$state[$key];
			$state['pending_ids'] = json_decode($state['pending_ids'], true, 512, JSON_THROW_ON_ERROR);
			$return = $callback($state);
			$qb = $this->db->getQueryBuilder();
			$qb->update('ma_comment_mail_state')
				->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)))
				->andWhere($qb->expr()->eq('recipient_uid', $qb->createNamedParameter($recipientUid)));
			$state['pending_count'] = count($state['pending_ids']);
			if ($state['pending_count'] === 0) $state['pending_since'] = 0;
			foreach (['last_sent_at', 'pending_count', 'pending_since', 'attempts'] as $key) $qb->set($key, $qb->createNamedParameter($state[$key]));
			$qb->set('pending_ids', $qb->createNamedParameter(json_encode($state['pending_ids'], JSON_THROW_ON_ERROR)))->executeStatement();
			$this->db->commit();
			return $return;
		} catch (\Throwable $e) {
			$this->db->rollBack();
			throw $e;
		}
	}
}
