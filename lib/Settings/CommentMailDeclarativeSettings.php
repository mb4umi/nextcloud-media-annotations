<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Settings;

use OCA\MediaAnnotations\AppInfo\Application;
use OCP\Settings\DeclarativeSettingsTypes;

final class CommentMailDeclarativeSettings extends AdminDeclarativeSettings {
	public function getSchema(): array {
		return [
			'id' => 'admin_settings',
			'priority' => 10,
			'section_type' => DeclarativeSettingsTypes::SECTION_TYPE_ADMIN,
			'section_id' => Application::APP_ID,
			'storage_type' => DeclarativeSettingsTypes::STORAGE_TYPE_EXTERNAL,
			'title' => $this->l10n->t('Comment email digests'),
			'fields' => [
				[
					'id' => self::CFG_COMMENT_MAIL_ENABLED,
					'title' => $this->l10n->t('Send comment digests'),
					'description' => $this->l10n->t('A signed-in user’s first comment on a file or first comment after a 24-hour break can trigger a digest. Comments from public links, the file owner and the recipient are excluded.'),
					'type' => DeclarativeSettingsTypes::CHECKBOX,
					'default' => true,
				],
				[
					'id' => self::CFG_COMMENT_MAIL_RECIPIENT,
					'title' => $this->l10n->t('Who receives the digest?'),
					'description' => $this->l10n->t('If there is no reviewer with read access, the digest goes to the file owner. The recipient’s email preferences still apply.'),
					'type' => DeclarativeSettingsTypes::RADIO,
					'default' => 'owner',
					'options' => [
						['name' => $this->l10n->t('File owner'), 'value' => 'owner'],
						['name' => $this->l10n->t('Assigned reviewer'), 'value' => 'reviewer'],
					],
				],
				[
					'id' => self::CFG_COMMENT_MAIL_COOLDOWN_HOURS,
					'title' => $this->l10n->t('Minimum interval (hours)'),
					'description' => $this->l10n->t('Enter 1 to 168 hours. For each file and recipient, eligible comments are collected during this wait and sent together in the next digest.'),
					'type' => DeclarativeSettingsTypes::NUMBER,
					'default' => 24,
				],
			],
		];
	}
}
