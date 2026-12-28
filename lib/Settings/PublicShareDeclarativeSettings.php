<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Settings;

use OCA\MediaAnnotations\AppInfo\Application;
use OCP\Settings\DeclarativeSettingsTypes;

final class PublicShareDeclarativeSettings extends AdminDeclarativeSettings {
	public function getSchema(): array {
		return [
			'id' => 'public_share_settings',
			'priority' => 20,
			'section_type' => DeclarativeSettingsTypes::SECTION_TYPE_ADMIN,
			'section_id' => Application::APP_ID,
			'storage_type' => DeclarativeSettingsTypes::STORAGE_TYPE_EXTERNAL,
			'title' => $this->l10n->t('Public share links'),
			'description' => $this->l10n->t('The person who shared a link can change these defaults for that link in its sharing settings.'),
			'fields' => [
				[
					'id' => self::CFG_ENABLE_PUBLIC_SHARE,
					'title' => $this->l10n->t('Enable annotations on public links'),
					'description' => $this->l10n->t('Visitors can read and add comments on shared media without signing in, including on view-only links.'),
					'type' => DeclarativeSettingsTypes::CHECKBOX,
					'default' => true,
				],
				[
					'id' => self::CFG_PUBLIC_SHARE_ALLOW_DELETIONS,
					'title' => $this->l10n->t('Let visitors delete other visitors’ comments'),
					'description' => $this->l10n->t('Visitors can delete comments posted through the same link if annotations are enabled and the link allows editing or deleting. They can still delete their own comments from the browser they posted with.'),
					'type' => DeclarativeSettingsTypes::CHECKBOX,
					'default' => false,
				],
			],
		];
	}
}
