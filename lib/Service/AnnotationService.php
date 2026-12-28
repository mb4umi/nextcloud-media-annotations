<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Service;

use OCA\MediaAnnotations\Db\Annotation;
use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\IDBConnection;

class AnnotationService {

	public function __construct(
		private AnnotationMapper $mapper,
		private IDBConnection $db,
		private ?CommentMailScheduler $commentMailScheduler = null,
	) {
	}

	/** @return array{annotations: Annotation[], threads: array<int, Annotation[]>} */
	public function findByFileId(int $fileId, bool $includeDeleted = false, ?int $updatedSince = null, ?string $mediaVersion = null): array {
		$all = $this->mapper->findByFileId($fileId, $includeDeleted, $updatedSince, $mediaVersion);
		return $this->buildThreads($all);
	}

	/** @return array{annotations: Annotation[], threads: array<int, Annotation[]>} */
	public function findByFileIdAndShareToken(int $fileId, string $shareToken, bool $includeDeleted = false, ?int $updatedSince = null, ?string $mediaVersion = null): array {
		$all = $this->mapper->findByFileIdAndShareToken($fileId, $shareToken, $includeDeleted, $updatedSince, $mediaVersion);
		return $this->buildThreads($all);
	}

	/** @return array{annotations: Annotation[], threads: array<int, Annotation[]>} */
	public function findByFileIdForShareView(int $fileId, string $shareToken, ?int $updatedSince = null, ?string $mediaVersion = null): array {
		$all = $this->mapper->findByFileIdForShareView($fileId, $shareToken, $updatedSince, $mediaVersion);
		return $this->buildThreads($all);
	}

	/** @param Annotation[] $all
	 *  @return array{annotations: Annotation[], threads: array<int, Annotation[]>}
	 */
	private function buildThreads(array $all): array {

		$roots = [];
		$threads = [];
		foreach ($all as $annotation) {
			if ($annotation->getParentId() === null) {
				$roots[] = $annotation;
			} else {
				$parentId = $annotation->getParentId();
				if (!isset($threads[$parentId])) {
					$threads[$parentId] = [];
				}
				$threads[$parentId][] = $annotation;
			}
		}

		return [
			'annotations' => $roots,
			'threads' => $threads,
		];
	}

	/** Keep reply validation and insertion serialized with batch import and undo. */
	public function withReviewLock(int $fileId, callable $work, bool $requireFile = true): mixed {
		$this->db->beginTransaction();
		try {
			$this->mapper->lockReview($fileId, $requireFile);
			$result = $work();
			$this->db->commit();
			return $result;
		} catch (\Throwable $e) {
			$this->db->rollBack();
			throw $e;
		}
	}

	public function create(
		int $fileId,
		string $content,
		?string $userId,
		string $authorName,
		?int $timestampMs = null,
		?int $parentId = null,
		?string $shareToken = null,
		?string $overlayData = null,
		string $mediaVersion = 'legacy',
		?string $deleteSecretHash = null,
		bool $scheduleMail = true,
	): Annotation {
		$now = time();
		$annotation = new Annotation();
		$annotation->setFileId($fileId);
		$annotation->setMediaVersion($mediaVersion);
		$annotation->setContent($content);
		$annotation->setUserId($userId);
		$annotation->setAuthorName($authorName);
		$annotation->setTimestampMs($timestampMs);
		$annotation->setParentId($parentId);
		$annotation->setShareToken($shareToken);
		$annotation->setDeleteSecretHash($deleteSecretHash);
		$annotation->setOverlayData($overlayData);
		$annotation->setStatus('open');
		$annotation->setCreatedAt($now);
		$annotation->setUpdatedAt($now);

		if ($parentId !== null) {
			$annotation = $this->withReviewLock($fileId, function () use ($annotation, $parentId, $fileId, $mediaVersion, $shareToken) {
				if ($parentId <= 0) {
					throw new \InvalidArgumentException('Invalid parentId');
				}
				try {
					$parent = $this->mapper->findById($parentId);
				} catch (DoesNotExistException) {
					throw new \InvalidArgumentException('Invalid parentId');
				}

				if ($parent->getFileId() !== $fileId || $parent->getParentId() !== null || $parent->getStatus() === 'deleted' || $parent->getMediaVersion() !== $mediaVersion) {
					throw new \InvalidArgumentException('Invalid parentId');
				}
				// If an authenticated user replies to a public-thread comment, inherit the parent's
				// share token so the reply stays in the same scope.
				if ($shareToken === null && $parent->getShareToken() !== null) {
					$shareToken = $parent->getShareToken();
				}
				// Public share replies may target internal threads (parent share_token is NULL),
				// but cannot cross between two different share tokens.
				if ($parent->getShareToken() !== null && $parent->getShareToken() !== $shareToken) {
					throw new \InvalidArgumentException('Invalid parentId');
				}
				$annotation->setShareToken($shareToken);
				return $this->mapper->insert($annotation);
			}, requireFile: false);
		} else {
			$annotation = $this->mapper->insert($annotation);
		}
		if ($scheduleMail && $annotation->getShareToken() === null && $userId !== null) {
			$this->commentMailScheduler?->onNewAnnotation($fileId, $userId, $annotation->getId());
		}
		return $annotation;
	}

	/** @throws DoesNotExistException */
	public function update(int $id, string $content): Annotation {
		$annotation = $this->mapper->findById($id);
		if ($annotation->getStatus() === 'deleted') throw new \InvalidArgumentException('Deleted comment');
		$annotation->setContent($content);
		$annotation->setUpdatedAt(time());
		return $this->mapper->update($annotation);
	}

	/** @throws DoesNotExistException */
	public function accept(int $id, string $userId): Annotation {
		return $this->mapper->transitionIfActive($id, 'accepted', $userId, time());
	}

	/** @throws DoesNotExistException */
	public function reopen(int $id): Annotation {
		return $this->mapper->transitionIfActive($id, 'open', null, time());
	}

	/** @throws DoesNotExistException */
	public function resolve(int $id, string $userId): Annotation {
		// Backward-compatible alias
		return $this->accept($id, $userId);
	}

	/** @throws DoesNotExistException */
	public function delete(int $id): Annotation {
		$annotation = $this->mapper->findById($id);
		$this->db->beginTransaction();
		try {
			$now = time();
			if ($annotation->getParentId() === null) {
				$this->mapper->softDeleteByParentId($id, $now);
			}
			$annotation->setStatus('deleted');
			$annotation->setResolvedBy(null);
			$annotation->setResolvedAt(null);
			$annotation->setDeleteSecretHash(null);
			$annotation->setUpdatedAt($now);
			$result = $this->mapper->update($annotation);
			$this->db->commit();
			return $result;
		} catch (\Throwable $e) {
			$this->db->rollBack();
			throw $e;
		}
	}

	public function versions(int $fileId): array { return $this->mapper->versions($fileId); }

	/** @throws DoesNotExistException */
	public function findById(int $id): Annotation {
		return $this->mapper->findById($id);
	}

	/** @throws DoesNotExistException */
	public function findByIdAndShareToken(int $id, string $shareToken): Annotation {
		return $this->mapper->findByIdAndShareToken($id, $shareToken);
	}
}
