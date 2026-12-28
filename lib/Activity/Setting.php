<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Activity;

use OCA\MediaAnnotations\AppInfo\Application;
use OCP\Activity\ISetting;
use OCP\IL10N;

class Setting implements ISetting {
	public function __construct(
		private IL10N $l10n,
	) {
	}

	public function getIdentifier(): string {
		return Application::APP_ID;
	}

	public function getName(): string {
		return $this->l10n->t('Media Annotations');
	}

	public function getPriority(): int {
		return 50;
	}

	public function canChangeMail(): bool {
		return true;
	}

	public function isDefaultEnabledMail(): bool {
		return true;
	}

	public function canChangeStream(): bool {
		return true;
	}

	public function isDefaultEnabledStream(): bool {
		return true;
	}
}

