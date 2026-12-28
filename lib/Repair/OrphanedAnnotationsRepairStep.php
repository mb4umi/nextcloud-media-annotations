<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Repair;

use OCA\MediaAnnotations\Service\OrphanCleanupService;
use OCP\Migration\IOutput;
use OCP\Migration\IRepairStep;
use Psr\Log\LoggerInterface;

/**
 * Runs on app upgrade and on `occ maintenance:repair`.
 *
 * A Nextcloud All-in-One re-initialisation imports the database dump but not the data
 * volume, which leaves every comment pointing at a file id that does not exist. A
 * repair step must not delete user data silently, so this only reports;
 * `occ mediaannotations:cleanup-orphaned-annotations` removes them.
 */
class OrphanedAnnotationsRepairStep implements IRepairStep {

	public function __construct(
		private OrphanCleanupService $cleanup,
		private LoggerInterface $logger,
	) {
	}

	public function getName(): string {
		return 'Report annotations whose media file no longer exists';
	}

	public function run(IOutput $output): void {
		$result = $this->cleanup->inspect();
		if ($result['fileIds'] === []) {
			return;
		}

		$message = sprintf(
			'%d file id(s) with annotations but no media file: %s',
			count($result['fileIds']),
			implode(', ', $result['fileIds'])
		);
		// `IOutput` here is the `occ maintenance:repair` console, which has no
		// `writeln()`; `info()`/`warning()` are the only writers it guarantees.
		$output->info($message);
		$output->info('Run `occ mediaannotations:cleanup-orphaned-annotations` to soft-delete them.');
		$this->logger->warning('mediaannotations: ' . $message, ['app' => 'mediaannotations']);
	}
}
