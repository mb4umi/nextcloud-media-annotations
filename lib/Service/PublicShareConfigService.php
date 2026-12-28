<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Service;

use OCA\MediaAnnotations\AppInfo\Application;
use OCA\MediaAnnotations\Db\ShareSettingsMapper;
use OCA\MediaAnnotations\Settings\AdminDeclarativeSettings;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\IAppConfig;
use OCP\Constants;

/**
 * Resolves effective public-share configuration, combining global defaults with per-share overrides.
 */
class PublicShareConfigService {
	public function __construct(
		private IAppConfig $appConfig,
		private ShareTokenResolver $shareTokenResolver,
		private ShareSettingsMapper $shareSettingsMapper,
	) {
	}

	private function getAppValue(string $key, string $default = '0'): string {
		return $this->appConfig->getValueString(Application::APP_ID, $key, $default);
	}

	/**
	 * @return array{enablePublicShareAnnotations: bool, allowPublicShareDeletions: bool, canModerateAnnotations: bool}
	 */
	public function getEffectiveForToken(string $token, ?array $resolved = null): array {
		$globalEnabled = $this->getAppValue(AdminDeclarativeSettings::CFG_ENABLE_PUBLIC_SHARE, '1') === '1';
		$globalAllowDeletions = $this->getAppValue(AdminDeclarativeSettings::CFG_PUBLIC_SHARE_ALLOW_DELETIONS, '0') === '1';

		$resolved ??= $this->shareTokenResolver->resolveFileId($token);
		$shareId = $resolved['shareId'];

		try {
			$row = $this->shareSettingsMapper->findByShareId($shareId);
			$enabledOverride = $row->getEnabled();
			$allowOverride = $row->getAllowDeletions();
		} catch (DoesNotExistException) {
			$enabledOverride = null;
			$allowOverride = null;
		}

		$enabled = $enabledOverride === null ? $globalEnabled : ($enabledOverride === 1);
		$allowDeletions = $allowOverride === null ? $globalAllowDeletions : ($allowOverride === 1);

		return [
			'enablePublicShareAnnotations' => $enabled,
			'allowPublicShareDeletions' => $allowDeletions,
			'canModerateAnnotations' => $enabled && $allowDeletions
				&& ($resolved['permissions'] & (Constants::PERMISSION_UPDATE | Constants::PERMISSION_DELETE)) !== 0,
		];
	}
}

