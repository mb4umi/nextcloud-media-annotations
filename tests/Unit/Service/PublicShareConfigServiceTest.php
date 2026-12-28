<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Service;

use OCA\MediaAnnotations\Db\ShareSettings;
use OCA\MediaAnnotations\Db\ShareSettingsMapper;
use OCA\MediaAnnotations\Service\PublicShareConfigService;
use OCA\MediaAnnotations\Service\ShareTokenResolver;
use OCP\Constants;
use OCP\IAppConfig;
use OCP\AppFramework\Db\DoesNotExistException;
use Test\TestCase;

final class PublicShareConfigServiceTest extends TestCase {
	public function testMissingGlobalSettingEnablesPublicAnnotations(): void {
		$out = $this->effectiveConfig(null, null);
		self::assertTrue($out['enablePublicShareAnnotations']);
		self::assertFalse($out['allowPublicShareDeletions']);
		self::assertFalse($out['canModerateAnnotations']);
	}

	public function testExplicitGlobalDisableIsPreserved(): void {
		self::assertFalse($this->effectiveConfig('0', null)['enablePublicShareAnnotations']);
	}

	public function testPerShareChoicesStillOverrideTheGlobalDefault(): void {
		self::assertFalse($this->effectiveConfig(null, 0)['enablePublicShareAnnotations']);
		self::assertTrue($this->effectiveConfig('0', 1)['enablePublicShareAnnotations']);
	}

	private function effectiveConfig(?string $savedEnabled, ?int $shareEnabled): array {
		$config = $this->createMock(IAppConfig::class);
		$config->method('getValueString')->willReturnCallback(
			static fn (string $app, string $key, string $default) => $key === 'enable_public_share_annotations' && $savedEnabled !== null ? $savedEnabled : $default
		);
		$mapper = $this->createMock(ShareSettingsMapper::class);
		if ($shareEnabled === null) {
			$mapper->method('findByShareId')->willThrowException(new DoesNotExistException('No override'));
		} else {
			$settings = new ShareSettings();
			$settings->setEnabled($shareEnabled);
			$mapper->method('findByShareId')->willReturn($settings);
		}
		$service = new PublicShareConfigService($config, $this->createMock(ShareTokenResolver::class), $mapper);
		return $service->getEffectiveForToken('token', ['fileId' => 1, 'shareId' => 10, 'permissions' => Constants::PERMISSION_READ]);
	}

	public function testModerationRequiresEnabledAnnotationsSettingAndSharePermission(): void {
		foreach ([
			[1, 1, Constants::PERMISSION_READ, false],
			[1, 1, Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE, true],
			[1, 1, Constants::PERMISSION_READ | Constants::PERMISSION_DELETE, true],
			[1, 0, Constants::PERMISSION_READ | Constants::PERMISSION_DELETE, false],
			[0, 1, Constants::PERMISSION_READ | Constants::PERMISSION_DELETE, false],
		] as [$enabled, $allow, $permissions, $expected]) {
			$settings = new ShareSettings();
			$settings->setEnabled($enabled);
			$settings->setAllowDeletions($allow);
			$mapper = $this->createMock(ShareSettingsMapper::class);
			$mapper->method('findByShareId')->with(10)->willReturn($settings);
			$resolver = $this->createMock(ShareTokenResolver::class);
			$resolver->expects(self::never())->method('resolveFileId');
			$config = $this->createMock(IAppConfig::class);
			$config->method('getValueString')->willReturn('0');
			$service = new PublicShareConfigService($config, $resolver, $mapper);
			$out = $service->getEffectiveForToken('token', ['fileId' => 1, 'shareId' => 10, 'permissions' => $permissions]);
			self::assertSame($expected, $out['canModerateAnnotations']);
		}
	}
}
