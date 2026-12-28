<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Db;

use JsonSerializable;
use OCP\AppFramework\Db\Entity;

/**
 * @method int getShareId()
 * @method void setShareId(int $shareId)
 * @method int|null getEnabled()
 * @method void setEnabled(?int $enabled)
 * @method int|null getAllowDeletions()
 * @method void setAllowDeletions(?int $allowDeletions)
 * @method string getUpdatedBy()
 * @method void setUpdatedBy(string $updatedBy)
 * @method int getUpdatedAt()
 * @method void setUpdatedAt(int $updatedAt)
 */
class ShareSettings extends Entity implements JsonSerializable {
	protected int $shareId = 0;
	protected ?int $enabled = null;
	protected ?int $allowDeletions = null;
	protected string $updatedBy = '';
	protected int $updatedAt = 0;

	public function __construct() {
		$this->addType('shareId', 'integer');
		$this->addType('enabled', 'integer');
		$this->addType('allowDeletions', 'integer');
		$this->addType('updatedAt', 'integer');
	}

	public function jsonSerialize(): array {
		return [
			'id' => $this->id,
			'shareId' => $this->shareId,
			'enabled' => $this->enabled,
			'allowDeletions' => $this->allowDeletions,
			'updatedBy' => $this->updatedBy,
			'updatedAt' => $this->updatedAt,
		];
	}
}

