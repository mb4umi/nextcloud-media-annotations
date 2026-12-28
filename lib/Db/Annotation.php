<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Db;

use JsonSerializable;
use OCP\AppFramework\Db\Entity;

/**
 * @method string getMediaVersion()
 * @method void setMediaVersion(string $version)
 * @method int getFileId()
 * @method void setFileId(int $fileId)
 * @method string|null getUserId()
 * @method void setUserId(?string $userId)
 * @method string getAuthorName()
 * @method void setAuthorName(string $authorName)
 * @method string getContent()
 * @method void setContent(string $content)
 * @method int|null getTimestampMs()
 * @method void setTimestampMs(?int $timestampMs)
 * @method int|null getParentId()
 * @method void setParentId(?int $parentId)
 * @method string getStatus()
 * @method void setStatus(string $status)
 * @method string|null getOverlayData()
 * @method void setOverlayData(?string $overlayData)
 * @method string|null getShareToken()
 * @method void setShareToken(?string $shareToken)
 * @method int getCreatedAt()
 * @method void setCreatedAt(int $createdAt)
 * @method int getUpdatedAt()
 * @method void setUpdatedAt(int $updatedAt)
 * @method string|null getResolvedBy()
 * @method void setResolvedBy(?string $resolvedBy)
 * @method int|null getResolvedAt()
 * @method void setResolvedAt(?int $resolvedAt)
 * @method string|null getDeleteSecretHash()
 * @method void setDeleteSecretHash(?string $deleteSecretHash)
 */
class Annotation extends Entity implements JsonSerializable {

	protected string $mediaVersion = 'legacy';
	protected int $fileId = 0;
	protected ?string $userId = null;
	protected string $authorName = '';
	protected string $content = '';
	protected ?int $timestampMs = null;
	protected ?int $parentId = null;
	protected string $status = 'open';
	protected ?string $overlayData = null;
	protected ?string $shareToken = null;
	protected int $createdAt = 0;
	protected int $updatedAt = 0;
	protected ?string $resolvedBy = null;
	protected ?int $resolvedAt = null;
	protected ?string $deleteSecretHash = null;

	public function __construct() {
		$this->addType('fileId', 'integer');
		$this->addType('timestampMs', 'integer');
		$this->addType('parentId', 'integer');
		$this->addType('createdAt', 'integer');
		$this->addType('updatedAt', 'integer');
		$this->addType('resolvedAt', 'integer');
	}

	/** Public responses have a separate field allowlist from authenticated ones. */
	public function forPublicShare(string $token): array {
		return [
			'id' => $this->id,
			'authorName' => $this->authorName,
			'content' => $this->content,
			'timestampMs' => $this->timestampMs,
			'parentId' => $this->parentId,
			'status' => $this->status,
			'overlayData' => $this->overlayData,
			'createdAt' => $this->createdAt,
			'updatedAt' => $this->updatedAt,
			'belongsToCurrentShare' => $this->shareToken === $token,
			'isGuest' => $this->userId === null,
		];
	}

	public function jsonSerialize(): array {
		return [
			'id' => $this->id,
			'fileId' => $this->fileId,
			'mediaVersion' => $this->mediaVersion,
			'userId' => $this->userId,
			'authorName' => $this->authorName,
			'content' => $this->content,
			'timestampMs' => $this->timestampMs,
			'parentId' => $this->parentId,
			'status' => $this->status,
			'overlayData' => $this->overlayData,
			'createdAt' => $this->createdAt,
			'updatedAt' => $this->updatedAt,
			'resolvedBy' => $this->resolvedBy,
			'resolvedAt' => $this->resolvedAt,
		];
	}
}
