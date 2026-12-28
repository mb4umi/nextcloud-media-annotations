<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Service;

use OCA\MediaAnnotations\Db\Annotation;
use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCA\MediaAnnotations\Service\AnnotationService;
use OCP\AppFramework\Db\DoesNotExistException;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;

#[CoversClass(AnnotationService::class)]
final class AnnotationServiceTest extends TestCase {

	public function testReceiptIsOnTheInitialInsertAndExcludedFromResponses(): void {
		$mapper = $this->createMock(AnnotationMapper::class);
		$mapper->expects(self::once())->method('insert')->willReturnCallback(static function (Annotation $row): Annotation {
			self::assertSame('receipt-hash', $row->getDeleteSecretHash());
			self::assertArrayHasKey('deleteSecretHash', $row->getUpdatedFields());
			return $row;
		});
		$mapper->expects(self::never())->method('update');
		$service = new AnnotationService($mapper, $this->createMock(\OCP\IDBConnection::class));
		$row = $service->create(1, 'Hello', null, 'Guest', shareToken: 'link', deleteSecretHash: 'receipt-hash');
		self::assertArrayNotHasKey('deleteSecretHash', $row->forPublicShare('link'));
		self::assertArrayNotHasKey('deleteSecretHash', $row->jsonSerialize());
	}

	public function testReplyInheritsParentsShareTokenWhenShareTokenNull(): void {
		$mapper = $this->createMock(AnnotationMapper::class);
		$service = new AnnotationService($mapper, $this->createMock(\OCP\IDBConnection::class));

		$parent = new Annotation();
		$parent->setId(5);
		$parent->setFileId(1);
		$parent->setShareToken('tok-parent');

		$mapper->method('findById')->with(5)->willReturn($parent);

		$mapper->expects(self::once())
			->method('insert')
			->willReturnCallback(function (Annotation $child): Annotation {
				self::assertSame(1, $child->getFileId());
				self::assertSame(5, $child->getParentId());
				self::assertSame('tok-parent', $child->getShareToken());
				return $child;
			});

		$service->create(
			fileId: 1,
			content: 'c',
			userId: 'u1',
			authorName: 'A',
			timestampMs: null,
			parentId: 5,
			shareToken: null,
			overlayData: null,
		);
	}

	public function testReplyCannotCrossBetweenTwoDifferentShareTokens(): void {
		$mapper = $this->createMock(AnnotationMapper::class);
		$service = new AnnotationService($mapper, $this->createMock(\OCP\IDBConnection::class));

		$parent = new Annotation();
		$parent->setId(5);
		$parent->setFileId(1);
		$parent->setShareToken('tok-a');

		$mapper->method('findById')->with(5)->willReturn($parent);

		$this->expectException(\InvalidArgumentException::class);
		$service->create(
			fileId: 1,
			content: 'c',
			userId: null,
			authorName: 'Anon',
			timestampMs: null,
			parentId: 5,
			shareToken: 'tok-b',
			overlayData: null,
		);
	}

	public function testPublicShareReplyMayTargetInternalThreadParentShareTokenNull(): void {
		$mapper = $this->createMock(AnnotationMapper::class);
		$service = new AnnotationService($mapper, $this->createMock(\OCP\IDBConnection::class));

		$parent = new Annotation();
		$parent->setId(5);
		$parent->setFileId(1);
		$parent->setShareToken(null);

		$mapper->method('findById')->with(5)->willReturn($parent);

		$mapper->expects(self::once())
			->method('insert')
			->willReturnCallback(function (Annotation $child): Annotation {
				self::assertSame('tok-public', $child->getShareToken());
				return $child;
			});

		$service->create(
			fileId: 1,
			content: 'c',
			userId: null,
			authorName: 'Anon',
			timestampMs: null,
			parentId: 5,
			shareToken: 'tok-public',
			overlayData: null,
		);
	}

	public function testReplyWithMissingParentThrowsInvalidArgumentException(): void {
		$mapper = $this->createMock(AnnotationMapper::class);
		$service = new AnnotationService($mapper, $this->createMock(\OCP\IDBConnection::class));

		$mapper->method('findById')->with(5)->willThrowException(new DoesNotExistException('no'));

		$this->expectException(\InvalidArgumentException::class);
		$service->create(
			fileId: 1,
			content: 'c',
			userId: 'u1',
			authorName: 'A',
			timestampMs: null,
			parentId: 5,
			shareToken: null,
			overlayData: null,
		);
	}
	public function testRejectsDeletedAndNestedParents(): void {
		foreach (['deleted', 'nested'] as $kind) {
			$mapper = $this->createMock(AnnotationMapper::class);
			$parent = new Annotation();
			$parent->setFileId(1);
			$parent->setStatus($kind === 'deleted' ? 'deleted' : 'open');
			$parent->setParentId($kind === 'nested' ? 10 : null);
			$mapper->method('findById')->willReturn($parent);
			$mapper->expects(self::never())->method('insert');
			$service = new AnnotationService($mapper, $this->createMock(\OCP\IDBConnection::class));
			try {
				$service->create(1, 'reply', 'user', 'User', parentId: 5);
				self::fail('Invalid parent was accepted');
			} catch (\InvalidArgumentException $e) {
				self::assertSame('Invalid parentId', $e->getMessage());
			}
		}
	}

	public function testDeletionFailureRollsBackAndDoesNotCommit(): void {
		$mapper = $this->createMock(AnnotationMapper::class);
		$db = $this->createMock(\OCP\IDBConnection::class);
		$annotation = new Annotation();
		$annotation->setId(5);
		$annotation->setDeleteSecretHash('receipt-hash');
		$mapper->method('findById')->willReturn($annotation);
		$mapper->expects(self::once())->method('softDeleteByParentId');
		$mapper->method('update')->willThrowException(new \RuntimeException('write failed'));
		$db->expects(self::once())->method('beginTransaction');
		$db->expects(self::once())->method('rollBack');
		$db->expects(self::never())->method('commit');
		$this->expectException(\RuntimeException::class);
		(new AnnotationService($mapper, $db))->delete(5);
	}

}

