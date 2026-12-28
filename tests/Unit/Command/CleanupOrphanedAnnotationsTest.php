<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Command;

use OCA\MediaAnnotations\Command\CleanupOrphanedAnnotations;
use OCA\MediaAnnotations\Service\OrphanCleanupService;
use PHPUnit\Framework\Attributes\CoversClass;
use Symfony\Component\Console\Tester\CommandTester;
use Test\TestCase;

#[CoversClass(CleanupOrphanedAnnotations::class)]
final class CleanupOrphanedAnnotationsTest extends TestCase {

	private OrphanCleanupService $service;
	private CleanupOrphanedAnnotations $command;

	protected function setUp(): void {
		parent::setUp();
		$this->service = $this->createMock(OrphanCleanupService::class);
		$this->command = new CleanupOrphanedAnnotations($this->service);
	}

	public function testDryRunReportsWithoutCleaning(): void {
		$this->service->expects(self::once())->method('inspect')->willReturn([
			'fileIds' => [42],
			'annotationCount' => 3,
			'statusCount' => 1,
		]);
		$this->service->expects(self::never())->method('cleanup');

		$tester = new CommandTester($this->command);
		$tester->execute(['--dry-run' => true]);

		$display = $tester->getDisplay();
		self::assertStringContainsString('[dry-run] 1 orphaned file id(s): 42', $display);
		self::assertStringContainsString('annotations: 3, media statuses: 1', $display);
		self::assertStringContainsString('Re-run without --dry-run', $display);
	}

	public function testCleanupReportsWhatItRemoved(): void {
		$this->service->expects(self::once())->method('cleanup')->willReturn([
			'fileIds' => [42, 43],
			'annotationCount' => 7,
			'statusCount' => 2,
		]);
		$this->service->expects(self::never())->method('inspect');

		$tester = new CommandTester($this->command);
		$tester->execute([]);

		$display = $tester->getDisplay();
		self::assertStringContainsString('Cleaned 2 orphaned file id(s): 42, 43', $display);
		self::assertStringNotContainsString('[dry-run]', $display);
	}

	public function testCleanInstallationReportsNothingToDo(): void {
		$this->service->method('inspect')->willReturn([
			'fileIds' => [],
			'annotationCount' => 0,
			'statusCount' => 0,
		]);

		$tester = new CommandTester($this->command);
		$tester->execute(['--dry-run' => true]);

		self::assertSame('No orphaned annotations found.' . PHP_EOL, $tester->getDisplay());
	}
}
