<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Service;

use OCA\MediaAnnotations\Db\ShareSettings;
use OCA\MediaAnnotations\Db\ShareSettingsMapper;
use OCP\AppFramework\Db\DoesNotExistException;

class ShareSettingsService {
	public function __construct(
		private ShareSettingsMapper $mapper,
	) {
	}

	public function getByShareId(int $shareId): ?ShareSettings {
		try {
			return $this->mapper->findByShareId($shareId);
		} catch (DoesNotExistException) {
			return null;
		}
	}

	/**
	 * @param int|null $enabled NULL=inherit, 0=off, 1=on
	 * @param int|null $allowDeletions NULL=inherit, 0=off, 1=on
	 */
	public function upsert(int $shareId, ?int $enabled, ?int $allowDeletions, string $updatedBy): ShareSettings {
		$now = time();

		$row = $this->getByShareId($shareId);
		if ($row === null) {
			$row = new ShareSettings();
			$row->setShareId($shareId);
		}

		$row->setEnabled($enabled);
		$row->setAllowDeletions($allowDeletions);
		$row->setUpdatedBy($updatedBy);
		$row->setUpdatedAt($now);

		// If entity is new, id is null; QBMapper will decide insert vs update.
		return $row->getId() === null ? $this->mapper->insert($row) : $this->mapper->update($row);
	}
}

