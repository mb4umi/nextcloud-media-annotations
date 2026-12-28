<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Repair;

use OCA\MediaAnnotations\Repair\OrphanedAnnotationsRepairStep;
use OCA\MediaAnnotations\Service\OrphanCleanupService;
use OCP\Migration\IOutput;
use PHPUnit\Framework\Attributes\CoversClass;
use Psr\Log\LoggerInterface;
use Test\TestCase;

#[CoversClass(OrphanedAnnotationsRepairStep::class)]
final class OrphanedAnnotationsRepairStepTest extends TestCase {

	public function testReportsOrphansThroughTheRepairOutput(): void {
		$cleanup = $this->createMock(OrphanCleanupService::class);
		$cleanup->expects(self::once())->method('inspect')->willReturn([
			'fileIds' => [671],
			'annotationCount' => 1,
			'statusCount' => 0,
		]);

		// `occ maintenance:repair` hands over the console `IOutput`, which has no
		// `writeln()`; a mock of the interface fails on any method outside it, so this
		// also pins that the step only uses `info()`/`warning()`.
		$output = $this->createMock(IOutput::class);
		$output->expects(self::exactly(2))->method('info');

		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects(self::once())->method('warning');

		$step = new OrphanedAnnotationsRepairStep($cleanup, $logger);
		self::assertSame('Report annotations whose media file no longer exists', $step->getName());
		$step->run($output);
	}

	public function testSilentWhenThereAreNoOrphans(): void {
		$cleanup = $this->createMock(OrphanCleanupService::class);
		$cleanup->method('inspect')->willReturn([
			'fileIds' => [],
			'annotationCount' => 0,
			'statusCount' => 0,
		]);

		$output = $this->createMock(IOutput::class);
		$output->expects(self::never())->method('info');

		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects(self::never())->method('warning');

		(new OrphanedAnnotationsRepairStep($cleanup, $logger))->run($output);
	}
}
