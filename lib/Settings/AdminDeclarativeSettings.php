<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Settings;

use OCA\MediaAnnotations\AppInfo\Application;
use OCP\IAppConfig;
use OCP\IL10N;
use OCP\IUser;
use OCP\Settings\IDeclarativeSettingsFormWithHandlers;

abstract class AdminDeclarativeSettings implements IDeclarativeSettingsFormWithHandlers {
	public const CFG_ENABLE_PUBLIC_SHARE = 'enable_public_share_annotations';
	public const CFG_PUBLIC_SHARE_ALLOW_DELETIONS = 'public_share_allow_deletions';
	public const CFG_COMMENT_MAIL_ENABLED = 'comment_mail_enabled';
	public const CFG_COMMENT_MAIL_COOLDOWN_HOURS = 'comment_mail_cooldown_hours';
	public const CFG_COMMENT_MAIL_RECIPIENT = 'comment_mail_recipient';

	public function __construct(private IAppConfig $appConfig, protected IL10N $l10n) {
	}

	public function getValue(string $fieldId, IUser $user): mixed {
		$default = $this->defaultFor($fieldId);
		$value = $this->appConfig->getValueString(Application::APP_ID, $fieldId, $default);
		return match ($fieldId) {
			self::CFG_COMMENT_MAIL_RECIPIENT => $value === 'reviewer' ? 'reviewer' : 'owner',
			self::CFG_COMMENT_MAIL_COOLDOWN_HOURS => max(1, min(168, (int)$value)),
			default => $value === '1',
		};
	}

	public function setValue(string $fieldId, mixed $value, IUser $user): void {
		$this->defaultFor($fieldId);
		if ($fieldId === self::CFG_COMMENT_MAIL_RECIPIENT) {
			if (!in_array($value, ['owner', 'reviewer'], true)) throw new \InvalidArgumentException('Expected owner or reviewer');
			$this->appConfig->setValueString(Application::APP_ID, $fieldId, $value);
			return;
		}
		if ($fieldId === self::CFG_COMMENT_MAIL_COOLDOWN_HOURS) {
			if ((!is_int($value) && !is_string($value)) || filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 168]]) === false) {
				throw new \InvalidArgumentException('Expected whole hours between 1 and 168');
			}
			$this->appConfig->setValueString(Application::APP_ID, $fieldId, (string)(int)$value);
			return;
		}
		if (!in_array($value, [true, false, 1, 0, '1', '0'], true)) {
			throw new \InvalidArgumentException('Expected a checkbox value');
		}
		// NC33's internal declarative storage passes integer checkbox values to
		// setValueString(), causing a TypeError. Normalize checkbox values explicitly.
		$this->appConfig->setValueString(Application::APP_ID, $fieldId, (bool)$value ? '1' : '0');
	}

	private function defaultFor(string $fieldId): string {
		return match ($fieldId) {
			self::CFG_ENABLE_PUBLIC_SHARE => '1',
			self::CFG_PUBLIC_SHARE_ALLOW_DELETIONS => '0',
			self::CFG_COMMENT_MAIL_ENABLED => '1',
			self::CFG_COMMENT_MAIL_COOLDOWN_HOURS => '24',
			self::CFG_COMMENT_MAIL_RECIPIENT => 'owner',
			default => throw new \InvalidArgumentException('Unknown settings field'),
		};
	}
}

