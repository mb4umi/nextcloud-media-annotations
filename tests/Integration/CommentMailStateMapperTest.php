<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Integration;

use OCA\MediaAnnotations\Db\CommentMailStateMapper;
use OCP\IDBConnection;
use OCP\IConfig;
use OCP\Server;
use PHPUnit\Framework\Attributes\Group;
use Test\TestCase;

#[Group('DB')]
final class CommentMailStateMapperTest extends TestCase {
	private IDBConnection $db;
	private CommentMailStateMapper $states;
	private int $fileId;

	protected function setUp(): void {
		parent::setUp();
		$this->db = Server::get(IDBConnection::class);
		$this->states = new CommentMailStateMapper($this->db);
		$this->fileId = random_int(1000000000, 2000000000);
	}

	protected function tearDown(): void {
		$qb = $this->db->getQueryBuilder();
		$qb->delete('ma_comment_mail_state')->where($qb->expr()->eq('file_id', $qb->createNamedParameter($this->fileId)))->executeStatement();
		parent::tearDown();
	}

	private function state(string $uid = 'owner'): array {
		return $this->states->withState($this->fileId, $uid, static fn (array &$state) => $state);
	}

	public function testExistingStateCanBeLockedAndUpdatedWithoutLosingPendingComments(): void {
		$this->states->withState($this->fileId, 'owner', static function (array &$state): void {
			$state['last_sent_at'] = 100;
			$state['pending_since'] = 200;
			$state['pending_ids'] = [11];
		});
		$result = $this->states->withState($this->fileId, 'owner', static function (array &$state): string {
			$state['pending_ids'][] = 12;
			return 'queued';
		});
		self::assertSame('queued', $result);
		$stored = $this->state();
		self::assertSame([11, 12], $stored['pending_ids']);
		self::assertSame(2, $stored['pending_count']);
		self::assertSame(200, $stored['pending_since']);
		self::assertSame(100, $stored['last_sent_at']);
	}

	public function testFailedCallbackRollsBackStateAndReleasesTheWriteLock(): void {
		$this->states->withState($this->fileId, 'owner', static function (array &$state): void { $state['pending_ids'] = [11]; });
		try {
			$this->states->withState($this->fileId, 'owner', static function (array &$state): void {
				$state['pending_ids'] = [99];
				$state['last_sent_at'] = 999;
				throw new \RuntimeException('Callback failed');
			});
			self::fail('Expected callback failure');
		} catch (\RuntimeException $e) {
			self::assertSame('Callback failed', $e->getMessage());
		}
		self::assertFalse($this->db->inTransaction());
		$stored = $this->state();
		self::assertSame([11], $stored['pending_ids']);
		self::assertSame(0, $stored['last_sent_at']);
	}

	public function testRecipientTransferPreservesNestedTransactionUpdates(): void {
		$this->states->withState($this->fileId, 'reviewer', static function (array &$state): void { $state['pending_ids'] = [11]; });
		$this->states->withState($this->fileId, 'reviewer', function (array &$source): void {
			$this->states->withState($this->fileId, 'owner', static function (array &$target) use ($source): void {
				$target['pending_ids'] = $source['pending_ids'];
			});
			$source['pending_ids'] = [];
		});
		self::assertSame([], $this->state('reviewer')['pending_ids']);
		self::assertSame([11], $this->state()['pending_ids']);
		self::assertFalse($this->db->inTransaction());
	}

	public function testSqliteCallbackOwnsWriteLockBeforeChangingState(): void {
		$this->states->withState($this->fileId, 'owner', function (array &$state): void {
			self::assertTrue($this->db->inTransaction());
			if ($this->db->getDatabaseProvider() === IDBConnection::PLATFORM_SQLITE) {
				$config = Server::get(IConfig::class);
				$path = $config->getSystemValueString('datadirectory') . '/' . $config->getSystemValueString('dbname', 'owncloud') . '.db';
				self::assertFileExists($path);
				$other = new \PDO('sqlite:' . $path, options: [\PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION]);
				$other->exec('PRAGMA busy_timeout = 0');
				$table = '"' . str_replace('"', '""', $config->getSystemValueString('dbtableprefix', 'oc_') . 'ma_comment_mail_state') . '"';
				$other->beginTransaction();
				try {
					$statement = $other->prepare('UPDATE ' . $table . ' SET pending_count = pending_count WHERE file_id = ? AND recipient_uid = ?');
					$statement->execute([$this->fileId, 'owner']);
					self::fail('A second SQLite writer entered while the callback owned the state');
				} catch (\PDOException $e) {
					self::assertSame(5, (int)$e->errorInfo[1], 'Expected SQLITE_BUSY from the reserved write transaction');
				} finally {
					if ($other->inTransaction()) $other->rollBack();
				}
			}
			$state['pending_ids'] = [11];
		});
		self::assertSame([11], $this->state()['pending_ids']);
	}
}
