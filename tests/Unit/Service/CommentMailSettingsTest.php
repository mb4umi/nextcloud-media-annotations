<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Service;

use OCA\MediaAnnotations\Service\CommentMailSettings;
use OCP\IAppConfig;
use OCP\IConfig;
use Test\TestCase;

final class CommentMailSettingsTest extends TestCase {
	public function testNativeActivityPreferencesAndAdminDefaultAreRespected(): void {
		$app = $this->createMock(IAppConfig::class);
		foreach ([['yes', '1', '0', false], ['no', '1', '1', false], ['yes', '0', null, false], ['yes', '1', null, true], ['yes', '0', '1', true]] as [$global, $default, $saved, $expected]) {
			$config = $this->createMock(IConfig::class);
			$config->method('getAppValue')->willReturnCallback(static fn ($app, $key) => $key === 'enable_email' ? $global : $default);
			$config->method('getUserValue')->willReturnCallback(static fn ($uid, $app, $key, $fallback) => $saved ?? $fallback);
			self::assertSame($expected, (new CommentMailSettings($app, $config))->allowsMail('owner'));
		}
	}

	public function testDefaultsAndBoundsAlsoApplyToOccConfiguration(): void {
		$config = $this->createMock(IConfig::class);
		$app = $this->createMock(IAppConfig::class);
		$app->method('getValueString')->willReturnCallback(static fn ($app, $key, $default) => $default);
		$settings = new CommentMailSettings($app, $config);
		self::assertTrue($settings->enabled());
		self::assertSame('owner', $settings->recipientMode());
		self::assertSame(86400, $settings->cooldownSeconds());
		foreach (['0' => 3600, '999' => 604800] as $saved => $expected) {
			$app = $this->createMock(IAppConfig::class);
			$app->method('getValueString')->willReturn((string)$saved);
			self::assertSame($expected, (new CommentMailSettings($app, $config))->cooldownSeconds());
		}
	}
}
