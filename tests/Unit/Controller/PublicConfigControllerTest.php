<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Controller;

use OCA\MediaAnnotations\Controller\PublicConfigController;
use OCA\MediaAnnotations\Service\PublicShareConfigService;
use OCP\IAppConfig;
use OCP\IConfig;
use OCP\IRequest;
use Psr\Log\LoggerInterface;
use Test\TestCase;

final class PublicConfigControllerTest extends TestCase {
	public function testGlobalEndpointEnablesUnconfiguredSharesButPreservesAnExplicitDisable(): void {
		foreach ([[null, true], ['0', false], ['1', true]] as [$saved, $expected]) {
			$config = $this->createMock(IAppConfig::class);
			$config->method('getValueString')->willReturnCallback(
				static fn (string $app, string $key, string $default) => $key === 'enable_public_share_annotations' && $saved !== null ? $saved : $default
			);
			$controller = new PublicConfigController(
				$this->createMock(IRequest::class), $this->createMock(IConfig::class), $config,
				$this->createMock(PublicShareConfigService::class), $this->createMock(LoggerInterface::class),
			);
			$data = $controller->get()->getData();
			self::assertSame($expected, $data['enablePublicShareAnnotations']);
			self::assertFalse($data['allowPublicShareDeletions']);
			self::assertFalse($data['canModerateAnnotations']);
		}
	}
}
