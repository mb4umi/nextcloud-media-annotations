<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Activity;

use OCA\MediaAnnotations\AppInfo\Application;
use OCP\Activity\IEvent;
use OCP\Activity\IProvider;
use OCP\L10N\IFactory;
use OCP\Activity\Exceptions\UnknownActivityException;
use OCP\IL10N;

class Provider implements IProvider {
	public function __construct(
		private IFactory $l10nFactory,
	) {
	}

	public function parse($language, IEvent $event, ?IEvent $previousEvent = null): IEvent {
		if ($event->getApp() !== Application::APP_ID || $event->getType() !== Application::APP_ID) {
			throw new UnknownActivityException();
		}

		/** @var IL10N $l */
		$l = $this->l10nFactory->get(Application::APP_ID, $language);

		$subject = $event->getSubject();
		$params = $event->getSubjectParameters();

		$author = (string)($params['author'] ?? '');
		$when = (string)($params['when'] ?? '');

		$render = match ($subject) {
			'import_undone' => $l->t('%s undid a comment import', [$author]),
			'annotation_created' => isset($params['importCount'])
				? $l->t('%s imported comments (%d)', [$author, (int)$params['importCount']])
				: $l->t('%s added an annotation', [$author ?: $l->t('Someone')]),
			'annotation_deleted' => $l->t('%s deleted an annotation', [$author ?: $l->t('Someone')]),
			'annotation_accepted' => $l->t('%s marked a comment as done', [$author ?: $l->t('Someone')]),
			'annotation_reopened' => $l->t('%s reopened an annotation', [$author ?: $l->t('Someone')]),
			'status_changed' => $l->t('%s changed the review status to %s', [$author ?: $l->t('Someone'), $when]),
			default => $l->t('Media annotation updated'),
		};

		$event->setParsedSubject($render);
		return $event;
	}
}

