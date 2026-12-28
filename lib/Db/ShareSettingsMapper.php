<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Db;

use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Db\QBMapper;
use OCP\IDBConnection;

/** @template-extends QBMapper<ShareSettings> */
class ShareSettingsMapper extends QBMapper {

	public function __construct(IDBConnection $db) {
		parent::__construct($db, 'ma_share_settings', ShareSettings::class);
	}

	/** @throws DoesNotExistException */
	public function findByShareId(int $shareId): ShareSettings {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('share_id', $qb->createNamedParameter($shareId)));
		return $this->findEntity($qb);
	}
}

