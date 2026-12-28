<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

class Version000103Date20260416020000 extends SimpleMigrationStep {

	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if ($schema->hasTable('ma_annotations')) {
			$table = $schema->getTable('ma_annotations');

			// Optimizes the common query pattern:
			// WHERE file_id = ? AND status != 'deleted' ORDER BY created_at ASC
			// (or the `includeDeleted` variant).
			if (!$table->hasIndex('ma_ann_file_status_idx')) {
				$table->addIndex(['file_id', 'status'], 'ma_ann_file_status_idx');
			}
		}

		return $schema;
	}
}

