<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Integration;

use OCA\MediaAnnotations\Db\Annotation;
use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCA\MediaAnnotations\Db\MediaStatus;
use OCA\MediaAnnotations\Db\MediaStatusMapper;
use OCA\MediaAnnotations\Service\OrphanCleanupService;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use OCP\Server;
use PHPUnit\Framework\Attributes\Group;
use Test\TestCase;

/**
 * Pins the orphan detection against the real file cache.
 *
 * Annotations are keyed by file id, so they outlive the file whenever the file
 * disappears while the database stays behind — a permanent deletion, or a data
 * volume restored without the database (the Nextcloud All-in-One re-initialisation
 * imports the database dump only). A file moved to the trashbin keeps its id, which
 * is why a missing id, and not a missing path, is the signal.
 *
 * Runs against the installed Nextcloud 33 database in CI.
 */
#[Group('DB')]
final class OrphanedAnnotationsTest extends TestCase {

	private AnnotationMapper $annotations;
	private MediaStatusMapper $statuses;
	private OrphanCleanupService $service;
	private IDBConnection $db;
	private int $orphanFileId;
	private int $existingFileId = 0;

	protected function setUp(): void {
		parent::setUp();
		$this->db = Server::get(IDBConnection::class);
		$this->annotations = new AnnotationMapper($this->db);
		$this->statuses = new MediaStatusMapper($this->db);
		$this->service = new OrphanCleanupService($this->annotations, $this->statuses, $this->db);

		// File ids come from a sequence far below this, so this one cannot exist.
		$this->orphanFileId = random_int(2000000000, 3000000000);
	}

	protected function tearDown(): void {
		$this->annotations->deleteByFileId($this->orphanFileId);
		if ($this->existingFileId > 0) {
			$qb = $this->db->getQueryBuilder();
			$this->annotations->deleteByFileId($this->existingFileId);
			$this->statuses->deleteByFileIds([$this->existingFileId]);
			$qb->delete('filecache')
				->where($qb->expr()->eq('fileid', $qb->createNamedParameter($this->existingFileId, IQueryBuilder::PARAM_INT)))
				->executeStatement();
		}
		parent::tearDown();
	}

	/**
	 * The orphan detection compares against the file cache, so the "not orphaned"
	 * direction needs a file id that is in it. The row is inserted directly: that
	 * keeps the test independent of the instance's files, mounts and permissions.
	 *
	 * The storage and mime type columns are set to their defaults because the
	 * detection only compares file ids — a freshly restored instance can have an
	 * empty `oc_storages` without making the row meaningless here.
	 */
	private function createExistingFile(): int {
		$name = 'orphan-test-' . $this->orphanFileId . '.txt';
		$path = 'files/' . $name;
		$qb = $this->db->getQueryBuilder();
		$qb->insert('filecache')
			->values([
				'storage' => $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT),
				'path' => $qb->createNamedParameter($path),
				'path_hash' => $qb->createNamedParameter(md5($path)),
				'parent' => $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT),
				'name' => $qb->createNamedParameter($name),
				'mimetype' => $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT),
				'mimepart' => $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT),
				'size' => $qb->createNamedParameter(1, IQueryBuilder::PARAM_INT),
				'mtime' => $qb->createNamedParameter(time(), IQueryBuilder::PARAM_INT),
				'storage_mtime' => $qb->createNamedParameter(time(), IQueryBuilder::PARAM_INT),
				'encrypted' => $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT),
				'unencrypted_size' => $qb->createNamedParameter(1, IQueryBuilder::PARAM_INT),
			])
			->executeStatement();

		$this->existingFileId = (int)$this->db->lastInsertId('filecache_fileid_seq');
		self::assertGreaterThan(0, $this->existingFileId);
		return $this->existingFileId;
	}

	private function statusFor(int $fileId): MediaStatus {
		$status = new MediaStatus();
		$status->setFileId($fileId);
		$status->setStatus(MediaStatus::STATUS_IN_REVIEW);
		$status->setUpdatedBy('editor');
		$status->setUpdatedAt(time());
		$status->setMediaVersion('v1');
		return $status;
	}

	private function annotationFor(int $fileId, string $content, ?int $parentId = null): Annotation {
		$annotation = new Annotation();
		$annotation->setFileId($fileId);
		$annotation->setContent($content);
		$annotation->setUserId('editor');
		$annotation->setAuthorName('Editor');
		$annotation->setStatus('open');
		$annotation->setCreatedAt(time());
		$annotation->setUpdatedAt(time());
		$annotation->setMediaVersion('v1');
		if ($parentId !== null) {
			$annotation->setParentId($parentId);
		}
		return $annotation;
	}

	/** An annotation on an existing file is not an orphan; one without a file is. */
	public function testOnlyFileIdsMissingFromTheFileCacheAreOrphans(): void {
		$existingFileId = $this->createExistingFile();
		$this->annotations->insert($this->annotationFor($existingFileId, 'still here'));
		$this->annotations->insert($this->annotationFor($this->orphanFileId, 'gone'));

		$found = $this->annotations->findOrphanedFileIds();

		self::assertContains($this->orphanFileId, $found);
		self::assertNotContains($existingFileId, $found);
	}

	/** A reply of an orphaned root is orphaned as well, and soft-deleted with it. */
	public function testCleanupSoftDeletesRootAndReplyAndDropsTheStatus(): void {
		$this->createExistingFile();
		$root = $this->annotations->insert($this->annotationFor($this->orphanFileId, 'root'));
		$reply = $this->annotations->insert($this->annotationFor($this->orphanFileId, 'reply', $root->getId()));
		$this->statuses->insert($this->statusFor($this->orphanFileId));

		// Scoped to the test's own file: cleanup() cleans up the whole instance,
		// which is not what a test should do to the data around it.
		$this->service->cleanupFileIds([$this->orphanFileId]);

		foreach ([$root->getId(), $reply->getId()] as $id) {
			$stored = $this->annotations->findById($id);
			self::assertSame('deleted', $stored->getStatus(), "Annotation $id was not soft-deleted");
			self::assertNull($stored->getDeleteSecretHash());
		}
		// Nothing live is left for the orphan file, and the file that exists is untouched.
		self::assertSame(0, $this->annotations->countByFileIds([$this->orphanFileId]));
		self::assertSame(0, $this->statuses->countByFileIds([$this->orphanFileId]));
		self::assertNotContains($this->orphanFileId, $this->annotations->findOrphanedFileIds());
		self::assertNotContains($this->existingFileId, $this->annotations->findOrphanedFileIds());
	}

	/** Cleaning twice is a no-op and never touches annotations of existing files. */
	public function testCleanupIsIdempotentAndScopedToOrphans(): void {
		$existingFileId = $this->createExistingFile();
		$kept = $this->annotations->insert($this->annotationFor($existingFileId, 'keep me'));
		$this->annotations->insert($this->annotationFor($this->orphanFileId, 'drop me'));

		$this->service->cleanupFileIds([$this->orphanFileId]);
		$this->service->cleanupFileIds([$this->orphanFileId]);

		self::assertSame('open', $this->annotations->findById($kept->getId())->getStatus());
		self::assertSame(0, $this->annotations->countByFileIds([$this->orphanFileId]));
		self::assertSame(1, $this->annotations->countByFileIds([$existingFileId]));
		self::assertNotContains($this->orphanFileId, $this->annotations->findOrphanedFileIds());
	}
}
