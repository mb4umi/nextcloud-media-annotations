<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Service;

use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCA\MediaAnnotations\Db\MediaStatusMapper;
use OCA\MediaAnnotations\Service\OrphanCleanupService;
use OCP\IDBConnection;
use PHPUnit\Framework\Attributes\CoversClass;
use Test\TestCase;

#[CoversClass(OrphanCleanupService::class)]
final class OrphanCleanupServiceTest extends TestCase {

	private AnnotationMapper $annotations;
	private MediaStatusMapper $statuses;
	private IDBConnection $db;

	protected function setUp(): void {
		parent::setUp();
		$this->annotations = $this->createMock(AnnotationMapper::class);
		$this->statuses = $this->createMock(MediaStatusMapper::class);
		$this->db = $this->createMock(IDBConnection::class);
	}

	private function service(): OrphanCleanupService {
		return new OrphanCleanupService($this->annotations, $this->statuses, $this->db);
	}

	public function testInspectUnifiesFileIdsFromAnnotationsAndStatuses(): void {
		$this->annotations->method('findOrphanedFileIds')->willReturn([7, 3]);
		$this->statuses->method('findOrphanedFileIds')->willReturn([9]);
		$this->annotations->method('countByFileIds')->with([7, 3, 9])->willReturn(5);
		$this->statuses->method('countByFileIds')->with([7, 3, 9])->willReturn(2);

		$result = $this->service()->inspect();

		self::assertSame([7, 3, 9], $result['fileIds']);
		self::assertSame(5, $result['annotationCount']);
		self::assertSame(2, $result['statusCount']);
	}

	public function testInspectWithoutOrphansTouchesNothing(): void {
		$this->annotations->method('findOrphanedFileIds')->willReturn([]);
		$this->statuses->method('findOrphanedFileIds')->willReturn([]);

		$result = $this->service()->inspect();

		self::assertSame([], $result['fileIds']);
		self::assertSame(0, $result['annotationCount']);
		self::assertSame(0, $result['statusCount']);
	}

	public function testCleanupSoftDeletesAnnotationsAndDropsStatusesInOneTransaction(): void {
		$this->annotations->method('findOrphanedFileIds')->willReturn([7]);
		$this->statuses->method('findOrphanedFileIds')->willReturn([]);
		$this->annotations->method('countByFileIds')->willReturn(4);
		$this->statuses->method('countByFileIds')->willReturn(1);

		$deletedFileIds = [];
		$this->annotations->expects(self::once())
			->method('softDeleteByFileId')
			->willReturnCallback(function (int $fileId) use (&$deletedFileIds): void {
				$deletedFileIds[] = $fileId;
			});
		$this->statuses->expects(self::once())->method('deleteByFileIds')->with([7]);
		$this->db->expects(self::once())->method('beginTransaction');
		$this->db->expects(self::once())->method('commit');
		$this->db->expects(self::never())->method('rollBack');

		$result = $this->service()->cleanup();

		self::assertSame([7], $deletedFileIds);
		self::assertSame([7], $result['fileIds']);
	}

	public function testCleanupWithoutOrphansLeavesTheDatabaseAlone(): void {
		$this->annotations->method('findOrphanedFileIds')->willReturn([]);
		$this->statuses->method('findOrphanedFileIds')->willReturn([]);

		$service = $this->service();
		$this->db->expects(self::never())->method('beginTransaction');
		$this->annotations->expects(self::never())->method('softDeleteByFileId');
		$this->statuses->expects(self::never())->method('deleteByFileIds');

		self::assertSame([], $service->cleanup()['fileIds']);
		$service->cleanupFileIds([]);
	}

	/** A caller that already knows the files must not clean up the rest of the instance. */
	public function testCleanupFileIdsOnlyTouchesTheGivenFiles(): void {
		$this->annotations->expects(self::once())->method('softDeleteByFileId')->with(self::equalTo(7));
		$this->statuses->expects(self::once())->method('deleteByFileIds')->with([7]);
		$this->db->expects(self::once())->method('beginTransaction');
		$this->db->expects(self::once())->method('commit');

		$this->service()->cleanupFileIds([7, 7]);
	}

	public function testCleanupRollsBackWhenTheDatabaseFails(): void {
		$this->annotations->expects(self::once())->method('softDeleteByFileId');
		$this->db->method('beginTransaction');
		$this->db->expects(self::once())->method('rollBack');
		$this->statuses->method('deleteByFileIds')->willThrowException(new \RuntimeException('db down'));

		$this->expectException(\RuntimeException::class);
		$this->service()->cleanupFileIds([7]);
	}
}
