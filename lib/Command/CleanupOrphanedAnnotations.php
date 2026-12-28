<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Command;

use OCA\MediaAnnotations\Service\OrphanCleanupService;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

class CleanupOrphanedAnnotations extends Command {

	public function __construct(private OrphanCleanupService $cleanup) {
		parent::__construct();
	}

	protected function configure(): void {
		$this->setName('mediaannotations:cleanup-orphaned-annotations')
			->setDescription('Report and soft-delete annotations whose media file no longer exists')
			->addOption('dry-run', null, InputOption::VALUE_NONE, 'Only report, do not delete anything');
	}

	protected function execute(InputInterface $input, OutputInterface $output): int {
		$dryRun = (bool)$input->getOption('dry-run');
		$result = $dryRun ? $this->cleanup->inspect() : $this->cleanup->cleanup();

		if ($result['fileIds'] === []) {
			$output->writeln('No orphaned annotations found.');
			return 0;
		}

		$output->writeln(sprintf(
			'%s %d orphaned file id(s): %s',
			$dryRun ? '[dry-run]' : 'Cleaned',
			count($result['fileIds']),
			implode(', ', $result['fileIds'])
		));
		$output->writeln(sprintf(
			'  annotations: %d, media statuses: %d',
			$result['annotationCount'],
			$result['statusCount']
		));
		if ($dryRun) {
			$output->writeln('Re-run without --dry-run to soft-delete them.');
		}
		return 0;
	}
}
