<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

class Version000102Date20260416010000 extends SimpleMigrationStep {

	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if ($schema->hasTable('ma_annotations')) {
			$table = $schema->getTable('ma_annotations');
			if (!$table->hasColumn('delete_secret_hash')) {
				$table->addColumn('delete_secret_hash', Types::STRING, [
					'notnull' => false,
					'length' => 255,
				]);
			}
		}

		return $schema;
	}
}

