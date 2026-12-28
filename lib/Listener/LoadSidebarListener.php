<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Listener;

use OCA\Files\Event\LoadSidebar;
use OCA\MediaAnnotations\AppInfo\Application;
use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventListener;
use OCP\Util;

/** @template-implements IEventListener<LoadSidebar> */
class LoadSidebarListener implements IEventListener {
	public function handle(Event $event): void {
		if (!($event instanceof LoadSidebar)) {
			return;
		}

		Util::addScript(Application::APP_ID, 'mediaannotations-init');
		// CSS is injected by style-loader inside the JS bundle; no separate stylesheet needed.
	}
}

