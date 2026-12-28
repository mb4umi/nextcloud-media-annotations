<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

class Version000101Date20260416000000 extends SimpleMigrationStep {

	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if (!$schema->hasTable('ma_share_settings')) {
			$table = $schema->createTable('ma_share_settings');

			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
				'length' => 8,
			]);
			$table->addColumn('share_id', Types::BIGINT, [
				'notnull' => true,
			]);

			// Tri-state overrides: NULL = inherit global; 0 = forced off; 1 = forced on.
			$table->addColumn('enabled', Types::SMALLINT, [
				'notnull' => false,
			]);
			$table->addColumn('allow_deletions', Types::SMALLINT, [
				'notnull' => false,
			]);

			$table->addColumn('updated_by', Types::STRING, [
				'notnull' => true,
				'length' => 64,
				'default' => '',
			]);
			$table->addColumn('updated_at', Types::BIGINT, [
				'notnull' => true,
			]);

			$table->setPrimaryKey(['id']);
			$table->addUniqueIndex(['share_id'], 'ma_shareset_sid_uq');
		}

		return $schema;
	}
}

