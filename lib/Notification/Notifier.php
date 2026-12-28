<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Notification;

use OCA\MediaAnnotations\AppInfo\Application;
use OCP\L10N\IFactory;
use OCP\Notification\INotification;
use OCP\Notification\INotifier;

class Notifier implements INotifier {
	public const SUBJECT_ANNOTATION_CREATED = 'annotation_created';
	public const SUBJECT_STATUS_CHANGED = 'status_changed';

	public function __construct(
		private IFactory $l10nFactory,
	) {
	}

	public function getID(): string {
		return Application::APP_ID;
	}

	public function getName(): string {
		return 'Media Annotations';
	}

	public function prepare(INotification $notification, string $languageCode): INotification {
		if ($notification->getApp() !== Application::APP_ID) {
			throw new \InvalidArgumentException('Notification not for this app');
		}

		$l10n = $this->l10nFactory->get(Application::APP_ID, $languageCode);
		$subject = $notification->getSubject();
		$params = $notification->getSubjectParameters();

		if ($subject === self::SUBJECT_ANNOTATION_CREATED) {
			$actor = (string)($params['actorName'] ?? $params['actorUid'] ?? '');
			$text = $actor
				? $l10n->t('%s left a new comment', [$actor])
				: $l10n->t('New comment');
			if (isset($params['importCount'])) {
				$text = $l10n->t('%s imported comments (%d)', [$actor, (int)$params['importCount']]);
			}
			$notification->setParsedSubject($text);
		} elseif ($subject === self::SUBJECT_STATUS_CHANGED) {
			$status = (string)($params['status'] ?? '');
			$notification->setParsedSubject($l10n->t('Media status changed to %s', [$status]));
		} else {
			$notification->setParsedSubject($l10n->t('Media annotations update'));
		}

		return $notification;
	}
}

