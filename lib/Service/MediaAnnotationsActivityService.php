<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Service;

use OCA\MediaAnnotations\AppInfo\Application;
use OCA\MediaAnnotations\Activity\CommentSetting;
use Psr\Log\LoggerInterface;
use OCP\Activity\IManager as ActivityManager;
use OCP\App\IAppManager;

class MediaAnnotationsActivityService {
	public function __construct(
		private IAppManager $appManager,
		private ActivityManager $activityManager,
		private NotificationRecipientResolver $recipientResolver,
		private LoggerInterface $logger,
		private CommentSetting $commentSetting,
	) {
	}

	private function publish(int $fileId, string $subject, array $params, ?string $actorUid): void {
		try {
			if (!$this->appManager->isEnabledForUser('activity')) {
				return;
			}
			$ownerUid = $this->recipientResolver->getFileOwnerUid($fileId);
			if ($ownerUid === null || $ownerUid === '') {
				return;
			}

			$event = $this->activityManager->generateEvent();
			$event->setApp(Application::APP_ID);
			$event->setType(Application::APP_ID);
			$event->setAffectedUser($ownerUid);
			$event->setSubject($subject, $params);
			$event->setObject('files', $fileId, '');
			if ($actorUid) {
				$event->setAuthor($actorUid);
			}
			if ($subject === 'annotation_created') {
				// Avoid a second, independently scheduled Activity email for every comment.
				$this->activityManager->bulkPublish($event, [$ownerUid], $this->commentSetting);
			} else {
				$this->activityManager->publish($event);
			}
		} catch (\Throwable $e) {
			$this->logger->warning('Unable to publish annotation activity', ['exception' => $e]);
		}
	}

	public function annotationCreated(int $fileId, string $authorName, ?string $actorUid, ?int $importCount = null): void {
		$params = ['author' => $authorName];
		if ($importCount !== null) $params['importCount'] = $importCount;
		$this->publish($fileId, 'annotation_created', $params, $actorUid);
	}

	public function importUndone(int $fileId, string $authorName, string $actorUid): void {
		$this->publish($fileId, 'import_undone', ['author' => $authorName], $actorUid);
	}

	public function annotationDeleted(int $fileId, string $authorName, ?string $actorUid): void {
		$this->publish($fileId, 'annotation_deleted', ['author' => $authorName], $actorUid);
	}

	public function annotationAccepted(int $fileId, string $authorName, ?string $actorUid): void {
		$this->publish($fileId, 'annotation_accepted', ['author' => $authorName], $actorUid);
	}

	public function annotationReopened(int $fileId, string $authorName, ?string $actorUid): void {
		$this->publish($fileId, 'annotation_reopened', ['author' => $authorName], $actorUid);
	}

	public function statusChanged(int $fileId, string $newStatus, string $actorName, string $actorUid): void {
		$this->publish($fileId, 'status_changed', ['author' => $actorName, 'when' => $newStatus], $actorUid);
	}
}

