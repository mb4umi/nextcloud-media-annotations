<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

class Version000100Date20260415000000 extends SimpleMigrationStep {

	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if (!$schema->hasTable('ma_annotations')) {
			$table = $schema->createTable('ma_annotations');

			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
				'length' => 8,
			]);
			$table->addColumn('file_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('user_id', Types::STRING, [
				'notnull' => false,
				'length' => 64,
			]);
			$table->addColumn('author_name', Types::STRING, [
				'notnull' => true,
				'length' => 255,
				'default' => '',
			]);
			$table->addColumn('content', Types::TEXT, [
				'notnull' => true,
			]);
			$table->addColumn('timestamp_ms', Types::BIGINT, [
				'notnull' => false,
			]);
			$table->addColumn('parent_id', Types::BIGINT, [
				'notnull' => false,
			]);
			$table->addColumn('status', Types::STRING, [
				'notnull' => true,
				'length' => 32,
				'default' => 'open',
			]);
			$table->addColumn('overlay_data', Types::TEXT, [
				'notnull' => false,
			]);
			$table->addColumn('share_token', Types::STRING, [
				'notnull' => false,
				'length' => 64,
			]);
			$table->addColumn('created_at', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('updated_at', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('resolved_by', Types::STRING, [
				'notnull' => false,
				'length' => 64,
			]);
			$table->addColumn('resolved_at', Types::BIGINT, [
				'notnull' => false,
			]);

			$table->setPrimaryKey(['id']);
			$table->addIndex(['file_id'], 'ma_ann_file_id_idx');
			$table->addIndex(['file_id', 'parent_id'], 'ma_ann_file_parent_idx');
			$table->addIndex(['share_token'], 'ma_ann_share_token_idx');
		}

		if (!$schema->hasTable('ma_media_statuses')) {
			$table = $schema->createTable('ma_media_statuses');

			$table->addColumn('id', Types::BIGINT, [
				'autoincrement' => true,
				'notnull' => true,
				'length' => 8,
			]);
			$table->addColumn('file_id', Types::BIGINT, [
				'notnull' => true,
			]);
			$table->addColumn('status', Types::STRING, [
				'notnull' => true,
				'length' => 32,
				'default' => 'none',
			]);
			$table->addColumn('updated_by', Types::STRING, [
				'notnull' => true,
				'length' => 64,
			]);
			$table->addColumn('updated_at', Types::BIGINT, [
				'notnull' => true,
			]);

			$table->setPrimaryKey(['id']);
			$table->addUniqueIndex(['file_id'], 'ma_status_file_id_uniq');
		}

		return $schema;
	}
}
