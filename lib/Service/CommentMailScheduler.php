<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Service;

use OCA\MediaAnnotations\BackgroundJob\CommentMailJob;
use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCA\MediaAnnotations\Db\CommentMailStateMapper;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use Psr\Log\LoggerInterface;

class CommentMailScheduler {
	public function __construct(
		private AnnotationMapper $annotations,
		private CommentMailStateMapper $states,
		private NotificationRecipientResolver $recipients,
		private CommentMailSettings $settings,
		private IJobList $jobs,
		private ITimeFactory $time,
		private LoggerInterface $logger,
	) {
	}

	public function recipientUid(int $fileId): ?string {
		return $this->settings->recipientMode() === 'reviewer'
			? $this->recipients->getReviewRecipientUid($fileId)
			: $this->recipients->getFileOwnerUid($fileId);
	}

	/** Never let scheduling errors invalidate an already persisted comment. */
	public function onNewAnnotation(int $fileId, ?string $actorUid, int $annotationId): void {
		try {
			if (!$actorUid || !$this->settings->enabled()) return;
			$annotation = $this->annotations->findById($annotationId);
			if ($annotation->getFileId() !== $fileId || $annotation->getUserId() !== $actorUid || $annotation->getShareToken() !== null || $annotation->getStatus() === 'deleted') return;
			if ($actorUid === $this->recipients->getFileOwnerUid($fileId)) return;
			$uid = $this->recipientUid($fileId);
			if (!$uid || $uid === $actorUid || !$this->settings->allowsMail($uid)) return;
			$previous = $this->annotations->lastCommentBefore($fileId, $actorUid, $annotationId);
			if ($previous !== null && $annotation->getCreatedAt() - $previous < 86400) return;
			$this->states->withState($fileId, $uid, function (array &$state) use ($annotation, $annotationId, $fileId, $uid): void {
				if (!in_array($annotationId, $state['pending_ids'], true)) {
					$state['pending_ids'][] = $annotationId;
					if ($state['pending_since'] === 0) $state['pending_since'] = $annotation->getCreatedAt();
				}
				$argument = ['fileId' => $fileId, 'recipientUid' => $uid];
				if (!$this->jobs->has(CommentMailJob::class, $argument)) {
					$this->jobs->scheduleAfter(CommentMailJob::class, max($this->time->getTime() + 300, $state['last_sent_at'] + $this->settings->cooldownSeconds()), $argument);
				}
			});
		} catch (\Throwable $e) {
			$this->logger->warning('Unable to schedule comment email digest', ['exception' => $e]);
		}
	}
}
