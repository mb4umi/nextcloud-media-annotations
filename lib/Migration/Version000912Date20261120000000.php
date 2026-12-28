<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

class Version000912Date20261120000000 extends SimpleMigrationStep {
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if (!$schema->hasTable('ma_comment_mail_state')) {
			$table = $schema->createTable('ma_comment_mail_state');
			$table->addColumn('file_id', Types::BIGINT, ['notnull' => true]);
			$table->addColumn('recipient_uid', Types::STRING, ['notnull' => true, 'length' => 64]);
			foreach (['last_sent_at', 'pending_since'] as $column) {
				$table->addColumn($column, Types::BIGINT, ['notnull' => true, 'default' => 0]);
			}
			foreach (['pending_count', 'attempts'] as $column) {
				$table->addColumn($column, Types::INTEGER, ['notnull' => true, 'default' => 0]);
			}
			// Exact membership avoids including non-triggering, public or already sent comments.
			$table->addColumn('pending_ids', Types::TEXT, ['notnull' => true]);
			$table->setPrimaryKey(['file_id', 'recipient_uid']);
		}
		$table = $schema->getTable('ma_annotations');
		if (!$table->hasIndex('ma_ann_actor_idx')) {
			$table->addIndex(['file_id', 'user_id', 'created_at'], 'ma_ann_actor_idx');
		}
		return $schema;
	}
}
