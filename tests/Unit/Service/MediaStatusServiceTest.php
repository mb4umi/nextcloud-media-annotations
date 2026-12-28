<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Service;

use OCA\MediaAnnotations\Db\MediaStatus;
use OCA\MediaAnnotations\Db\MediaStatusMapper;
use OCA\MediaAnnotations\Service\MediaStatusService;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\DB\Exception as DatabaseException;
use PHPUnit\Framework\TestCase;

final class MediaStatusServiceTest extends TestCase {
	public function testConcurrentFirstAssignmentAndApprovalPreserveBothChanges(): void {
		foreach (['assign', 'approve'] as $command) {
			$existing = new MediaStatus();
			$existing->setId(123);
			$existing->setFileId(42);
			$existing->setMediaVersion('version');
			if ($command === 'assign') {
				$existing->setStatus('approved');
				$existing->setApprovalName('Sam');
				$existing->setApprovalAt(100);
			} else {
				$existing->setEditorUid('editor');
			}
			$existing->resetUpdatedFields();
			$mapper = $this->createMock(MediaStatusMapper::class);
			$mapper->expects(self::exactly(2))->method('findByFileId')->with(42, 'version')
				->willReturnOnConsecutiveCalls(self::throwException(new DoesNotExistException('absent')), $existing);
			$mapper->expects(self::once())->method('insert')->willThrowException(new class extends DatabaseException {
				public function getReason(): ?int { return self::REASON_UNIQUE_CONSTRAINT_VIOLATION; }
			});
			$mapper->expects(self::once())->method('update')->with(self::identicalTo($existing))->willReturnArgument(0);
			$service = new MediaStatusService($mapper);
			$result = $command === 'assign'
				? $service->assign(42, 'version', 'editor', 'actor')
				: $service->update(42, 'approved', 'actor', 'version', 'Sam');
			self::assertSame('editor', $result->getEditorUid());
			self::assertSame('approved', $result->getStatus());
			self::assertSame('Sam', $result->getApprovalName());
			self::assertGreaterThan(0, $result->getApprovalAt());
			self::assertSame('actor', $result->getUpdatedBy());
		}
	}

	public function testOtherDatabaseErrorsAreNeverRetried(): void {
		$mapper = $this->createMock(MediaStatusMapper::class);
		$mapper->expects(self::once())->method('findByFileId')->willThrowException(new DoesNotExistException('absent'));
		$mapper->expects(self::once())->method('insert')->willThrowException(new DatabaseException('failed'));
		$mapper->expects(self::never())->method('update');
		$this->expectException(DatabaseException::class);
		(new MediaStatusService($mapper))->assign(42, 'version', 'editor', 'actor');
	}
}
