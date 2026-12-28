<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Db;

use JsonSerializable;
use OCP\AppFramework\Db\Entity;

/**
 * @method string getMediaVersion()
 * @method void setMediaVersion(string $version)
 * @method ?string getEditorUid()
 * @method void setEditorUid(string $uid)
 * @method ?string getApprovalName()
 * @method void setApprovalName(string $name)
 * @method int getApprovalAt()
 * @method void setApprovalAt(int $at)
 * @method int getFileId()
 * @method void setFileId(int $fileId)
 * @method string getStatus()
 * @method void setStatus(string $status)
 * @method string getUpdatedBy()
 * @method void setUpdatedBy(string $updatedBy)
 * @method int getUpdatedAt()
 * @method void setUpdatedAt(int $updatedAt)
 */
class MediaStatus extends Entity implements JsonSerializable {

	public const STATUS_NONE = 'none';
	public const STATUS_IN_REVIEW = 'in_review';
	public const STATUS_REVIEWED = 'reviewed';
	public const STATUS_OLD_VERSION = 'old_version';

	public const VALID_STATUSES = [
		self::STATUS_NONE,
		self::STATUS_IN_REVIEW,
		self::STATUS_REVIEWED,
		'approved',
		self::STATUS_OLD_VERSION,
	];

	protected string $mediaVersion = 'legacy';
	protected int $fileId = 0;
	protected string $status = self::STATUS_NONE;
	protected string $updatedBy = '';
	protected int $updatedAt = 0;
	protected ?string $editorUid = '';
	protected ?string $approvalName = '';
	protected int $approvalAt = 0;

	public function __construct() {
		$this->addType('fileId', 'integer');
		$this->addType('updatedAt', 'integer');
		$this->addType('approvalAt', 'integer');
	}

	public function jsonSerialize(): array {
		return [
			'id' => $this->id,
			'fileId' => $this->fileId,
			'mediaVersion' => $this->mediaVersion,
			'status' => $this->status,
			'updatedBy' => $this->updatedBy,
			'updatedAt' => $this->updatedAt,
			'editorUid' => $this->editorUid ?? '',
			'approvalName' => $this->approvalName ?? '',
			'approvalAt' => $this->approvalAt,
		];
	}
}
