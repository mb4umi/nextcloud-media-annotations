<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Listener;

use OCA\Files\Event\LoadAdditionalScriptsEvent;
use OCA\MediaAnnotations\AppInfo\Application;
use OCP\AppFramework\Services\IInitialState;
use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventListener;
use OCP\IUserSession;
use OCP\Util;

/** @template-implements IEventListener<LoadAdditionalScriptsEvent> */
class LoadAdditionalScriptsListener implements IEventListener {

	public function __construct(
		private IInitialState $initialState,
		private IUserSession $userSession,
	) {
	}

	public function handle(Event $event): void {
		if (!($event instanceof LoadAdditionalScriptsEvent)) {
			return;
		}

		$user = $this->userSession->getUser();
		if ($user !== null) {
			$this->initialState->provideInitialState('user', [
				'uid' => $user->getUID(),
				'displayName' => $user->getDisplayName(),
			]);
		}

		Util::addScript(Application::APP_ID, 'mediaannotations-init');
	}
}
