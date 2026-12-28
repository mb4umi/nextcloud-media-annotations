<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Integration;

use OCA\MediaAnnotations\Db\Annotation;
use OCA\MediaAnnotations\Db\MediaStatus;
use OCA\MediaAnnotations\Db\ShareSettings;
use OCP\IDBConnection;
use OCP\Server;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use Test\TestCase;

/**
 * Pins the contract between the database schema and the entity classes.
 *
 * `Entity::fromRow()` maps every column of a `SELECT *` row onto a property and
 * throws `BadFunctionCallException` ("X is not a valid attribute") when the
 * property is missing. A migration that adds a column without a matching entity
 * property therefore turns every read of that table into an HTTP 500 — the exact
 * failure a stale 0.8.6 runtime produced against a 0.9.x database.
 *
 * Runs against the installed database so it sees the real, migrated schema.
 */
#[Group('DB')]
final class EntitySchemaTest extends TestCase {

	/** @return array<string, array{string, class-string}> */
	public static function tables(): array {
		return [
			'ma_annotations' => ['ma_annotations', Annotation::class],
			'ma_media_statuses' => ['ma_media_statuses', MediaStatus::class],
			'ma_share_settings' => ['ma_share_settings', ShareSettings::class],
		];
	}

	/**
	 * Every column the mapper can select must be settable on the entity, or
	 * reading the table fails at runtime instead of at test time.
	 */
	#[DataProvider('tables')]
	public function testEveryColumnCanBeMappedOntoTheEntity(string $table, string $entityClass): void {
		$columns = $this->columns($table);
		self::assertNotSame([], $columns, "Table $table has no columns");

		$row = [];
		foreach (array_keys($columns) as $column) {
			$row[$column] = $this->sampleValueFor($columns[$column]);
		}

		// Throws BadFunctionCallException when a column has no entity property.
		$entity = $entityClass::fromRow($row);
		self::assertInstanceOf($entityClass, $entity);

		$reflection = new \ReflectionClass($entityClass);
		foreach (array_keys($columns) as $column) {
			$property = $reflection->getMethod('columnToProperty')->invoke($entity, $column);
			self::assertTrue(
				$reflection->hasProperty($property),
				"$entityClass has no property \$$property for column $table.$column"
			);
		}
	}

	/**
	 * The reverse direction: a property without a column would make `insert()`
	 * write an unknown column name.
	 */
	#[DataProvider('tables')]
	public function testEveryEntityPropertyHasAColumn(string $table, string $entityClass): void {
		$columns = array_keys($this->columns($table));
		$reflection = new \ReflectionClass($entityClass);

		foreach ($reflection->getProperties() as $property) {
			if ($property->getDeclaringClass()->getName() !== $entityClass) {
				continue; // `id` and the internal field maps live on Entity.
			}
			// Mirrors Entity::propertyToColumn().
			$column = strtolower(preg_replace('/(?<!^)[A-Z]/', '_$0', $property->getName()));

			self::assertContains(
				$column,
				$columns,
				"$entityClass::\${$property->getName()} has no column $table.$column"
			);
		}
	}

	/** @return array<string, \Doctrine\DBAL\Schema\Column> */
	private function columns(string $table): array {
		// createSchema() reports physical, prefixed table names.
		$prefix = Server::get(\OCP\IConfig::class)->getSystemValueString('dbtableprefix', 'oc_');
		$schema = Server::get(IDBConnection::class)->createSchema();
		$physical = $prefix . $table;
		self::assertTrue($schema->hasTable($physical), "Missing table $physical");
		return $schema->getTable($physical)->getColumns();
	}

	private function sampleValueFor(\Doctrine\DBAL\Schema\Column $column): mixed {
		return match ($column->getType()->getName()) {
			'bigint', 'integer', 'smallint' => 1,
			'string', 'text' => 'sample',
			'boolean' => true,
			default => null,
		};
	}
}
