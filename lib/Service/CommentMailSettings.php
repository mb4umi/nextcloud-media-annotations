<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Service;

use OCA\MediaAnnotations\AppInfo\Application;
use OCA\MediaAnnotations\Settings\AdminDeclarativeSettings as Settings;
use OCP\IAppConfig;
use OCP\IConfig;

class CommentMailSettings {
	public function __construct(private IAppConfig $appConfig, private IConfig $config) {
	}

	public function enabled(): bool {
		return $this->appConfig->getValueString(Application::APP_ID, Settings::CFG_COMMENT_MAIL_ENABLED, '1') === '1';
	}

	public function cooldownSeconds(): int {
		return max(1, min(168, (int)$this->appConfig->getValueString(Application::APP_ID, Settings::CFG_COMMENT_MAIL_COOLDOWN_HOURS, '24'))) * 3600;
	}

	public function recipientMode(): string {
		return $this->appConfig->getValueString(Application::APP_ID, Settings::CFG_COMMENT_MAIL_RECIPIENT, 'owner') === 'reviewer' ? 'reviewer' : 'owner';
	}

	public function allowsMail(string $uid): bool {
		// Reuse the existing Media Annotations email switch in Nextcloud Activity.
		if ($this->config->getAppValue('activity', 'enable_email', 'yes') === 'no') return false;
		$default = $this->config->getAppValue('activity', 'notify_email_' . Application::APP_ID, '1');
		return (bool)$this->config->getUserValue($uid, 'activity', 'notify_email_' . Application::APP_ID, $default);
	}
}
