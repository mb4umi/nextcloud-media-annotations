<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\AppInfo;

use OCA\Files\Event\LoadAdditionalScriptsEvent;
use OCA\Files\Event\LoadSidebar;
use OCA\MediaAnnotations\Listener\LoadAdditionalScriptsListener;
use OCA\MediaAnnotations\Listener\LoadPublicShareScriptsListener;
use OCA\MediaAnnotations\Listener\LoadSidebarListener;
use OCA\MediaAnnotations\Notification\Notifier;
use OCA\MediaAnnotations\Settings\CommentMailDeclarativeSettings;
use OCA\MediaAnnotations\Settings\PublicShareDeclarativeSettings;
use OCP\AppFramework\App;
use OCP\AppFramework\Bootstrap\IBootContext;
use OCP\AppFramework\Bootstrap\IBootstrap;
use OCP\AppFramework\Bootstrap\IRegistrationContext;
use OCA\Files_Sharing\Event\BeforeTemplateRenderedEvent;

class Application extends App implements IBootstrap {

	public const APP_ID = 'mediaannotations';

	public function __construct() {
		parent::__construct(self::APP_ID);
	}

	public function register(IRegistrationContext $context): void {
		$context->registerEventListener(
			LoadAdditionalScriptsEvent::class,
			LoadAdditionalScriptsListener::class
		);

		// Ensures our sidebar tab code is available when the Files sidebar loads.
		$context->registerEventListener(
			LoadSidebar::class,
			LoadSidebarListener::class
		);

		// Ensure the public-share page (/s/<token>) loads our bundle and CSS so external users
		// can see and open the annotations UI.
		$context->registerEventListener(
			BeforeTemplateRenderedEvent::class,
			LoadPublicShareScriptsListener::class
		);

		// Admin settings (stored in appconfig, UI provided by core).
		$context->registerDeclarativeSettings(CommentMailDeclarativeSettings::class);
		$context->registerDeclarativeSettings(PublicShareDeclarativeSettings::class);

		// Notifications: allow this app to render notifications it emits.
		$context->registerNotifierService(Notifier::class);
	}

	public function boot(IBootContext $context): void {
	}
}
