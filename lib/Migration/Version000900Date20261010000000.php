<?php

declare(strict_types=1);
namespace OCA\MediaAnnotations\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;
use OCP\IDBConnection;
use OCP\Files\IRootFolder;
use OCA\MediaAnnotations\Service\MediaVersion;

class Version000900Date20261010000000 extends SimpleMigrationStep {
	public function __construct(private IDBConnection $db, private IRootFolder $rootFolder) {}

	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		foreach (['ma_annotations', 'ma_media_statuses'] as $name) {
			$table = $schema->getTable($name);
			if (!$table->hasColumn('media_version')) {
				$table->addColumn('media_version', Types::STRING, ['notnull' => true, 'length' => 64, 'default' => 'legacy']);
			}
		}
		$table = $schema->getTable('ma_annotations');
		if (!$table->hasIndex('ma_ann_version_idx')) $table->addIndex(['file_id', 'media_version'], 'ma_ann_version_idx');
		$table = $schema->getTable('ma_media_statuses');
		if ($table->hasIndex('ma_status_file_id_uniq')) $table->dropIndex('ma_status_file_id_uniq');
		if (!$table->hasIndex('ma_status_version_uq')) $table->addUniqueIndex(['file_id', 'media_version'], 'ma_status_version_uq');
		foreach (['editor_uid' => 64, 'approval_name' => 255] as $column => $length) {
			if (!$table->hasColumn($column)) $table->addColumn($column, Types::STRING, ['notnull' => false, 'length' => $length, 'default' => null]);
		}
		if (!$table->hasColumn('approval_at')) $table->addColumn('approval_at', Types::BIGINT, ['notnull' => true, 'default' => 0]);
		return $schema;
	}

	/** Preserve existing reviews against the file content present during upgrade. */
	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		foreach (['ma_annotations', 'ma_media_statuses'] as $table) {
			$qb = $this->db->getQueryBuilder();
			$ids = $qb->selectDistinct('file_id')->from($table)->executeQuery()->fetchAll();
			foreach ($ids as $row) {
				try { $nodes = $this->rootFolder->getById((int)$row['file_id']); }
				catch (\OCP\Files\StorageNotAvailableException) { continue; }
				if (!$nodes) continue; // Unavailable storage stays in the explicitly labelled legacy archive.
				try { $version = MediaVersion::of($nodes[0]); } catch (\InvalidArgumentException) { continue; }
				$update = $this->db->getQueryBuilder();
				$update->update($table)->set('media_version', $update->createNamedParameter($version))
					->where($update->expr()->eq('file_id', $update->createNamedParameter((int)$row['file_id'])))
					->andWhere($update->expr()->eq('media_version', $update->createNamedParameter('legacy')))->executeStatement();
			}
		}
	}
}
