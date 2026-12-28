<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Listener;

use OCA\MediaAnnotations\AppInfo\Application;
use OCA\Files_Sharing\Event\BeforeTemplateRenderedEvent;
use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventListener;
use OCP\Util;

/** @template-implements IEventListener<BeforeTemplateRenderedEvent> */
class LoadPublicShareScriptsListener implements IEventListener {
	public function handle(Event $event): void {
		if (!($event instanceof BeforeTemplateRenderedEvent)) {
			return;
		}

		// Avoid injecting on the password/auth screen of a public share.
		try {
			if (method_exists($event, 'isShareAuth') && $event->isShareAuth()) {
				return;
			}
		} catch (\Throwable) {
			// ignore and proceed
		}

		Util::addScript(Application::APP_ID, 'mediaannotations-init');
		// CSS is injected by style-loader inside the JS bundle; no separate stylesheet needed.
	}
}

