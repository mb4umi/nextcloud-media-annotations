<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Service;

use OCA\MediaAnnotations\AppInfo\Application;
use Psr\Log\LoggerInterface;
use OCA\MediaAnnotations\Notification\Notifier;
use OCP\Notification\IManager as INotificationManager;

class MediaAnnotationsNotificationService {
	public function __construct(
		private INotificationManager $notificationManager,
		private NotificationRecipientResolver $recipientResolver,
		private LoggerInterface $logger,
	) {
	}

	public function notifyAnnotationCreated(int $fileId, int $annotationId, ?string $actorUid, string $actorName, ?int $importCount = null): void {
		$this->notify($fileId, $actorUid, Notifier::SUBJECT_ANNOTATION_CREATED, [
			'fileId' => $fileId,
			'annotationId' => $annotationId,
			...($importCount === null ? [] : ['importCount' => $importCount]),
			'actorUid' => $actorUid,
			'actorName' => $actorName,
		]);
	}

	public function notifyStatusChanged(int $fileId, string $newStatus, string $actorUid): void {
		$this->notify($fileId, $actorUid, Notifier::SUBJECT_STATUS_CHANGED, [
			'fileId' => $fileId,
			'status' => $newStatus,
			'actorUid' => $actorUid,
		]);
	}

	/** Delivery, including recipient discovery, is optional after persistence. */
	private function notify(int $fileId, ?string $actorUid, string $subject, array $parameters): void {
		try {
			$recipient = $this->recipientResolver->getReviewRecipientUid($fileId);
			if (!$recipient || $actorUid === $recipient) return;

			$n = $this->notificationManager->createNotification();
			$n->setApp(Application::APP_ID);
			$n->setUser($recipient);
			$n->setDateTime(new \DateTime());
			$n->setObject('file', (string)$fileId);
			$n->setSubject($subject, $parameters);
			$this->notificationManager->notify($n);
		} catch (\Throwable $e) {
			$this->logger->warning('Unable to deliver review notification', ['exception' => $e]);
		}
	}
}
