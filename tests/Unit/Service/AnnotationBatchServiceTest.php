<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Service;

use OCA\MediaAnnotations\Db\Annotation;
use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCA\MediaAnnotations\Service\AnnotationBatchService;
use OCA\MediaAnnotations\Service\AnnotationService;
use OCA\MediaAnnotations\Service\CommentMailScheduler;
use OCP\IDBConnection;
use OCP\Security\ICrypto;
use PHPUnit\Framework\TestCase;

final class AnnotationBatchServiceTest extends TestCase {
	private const ROW = ['timestampMs' => 100, 'content' => 'A'];
	private AnnotationMapper $mapper;
	private IDBConnection $db;
	private CommentMailScheduler $mail;
	private AnnotationBatchService $batch;

	protected function setUp(): void {
		$this->mapper = $this->createMock(AnnotationMapper::class);
		$this->db = $this->createMock(IDBConnection::class);
		$this->mail = $this->createMock(CommentMailScheduler::class);
		$crypto = $this->createMock(ICrypto::class);
		$crypto->method('calculateHMAC')->willReturnCallback(static fn ($message) => "\xff" . $message);
		$this->batch = new AnnotationBatchService($this->mapper, new AnnotationService($this->mapper, $this->db, $this->mail), $crypto, $this->mail);
	}

	public function testValidationBeforeTransaction(): void {
		$this->db->expects(self::never())->method('beginTransaction');
		$this->mapper->expects(self::never())->method('insert');
		$this->expectException(\InvalidArgumentException::class);
		$this->batch->import(1, 'v1', 'user', 'Name', [self::ROW, ['timestampMs' => 200, 'content' => 'B']], 200);
	}

	public function testFailureRollsBackAndDoesNotScheduleMail(): void {
		$this->db->expects(self::once())->method('rollBack');
		$this->db->expects(self::never())->method('commit');
		$this->mail->expects(self::never())->method('onNewAnnotation');
		$this->mapper->expects(self::exactly(2))->method('insert')->willReturnCallback(static function (Annotation $row) {
			if ($row->getTimestampMs() === 200) throw new \RuntimeException('Insert failed');
			$row->setId(1);
			return $row;
		});
		$this->expectExceptionMessage('Insert failed');
		$this->batch->import(1, 'v1', 'user', 'Name', [self::ROW, ['timestampMs' => 200, 'content' => 'B']], 201);
	}

	public function testUndoRefusesChangedRowsAndNoPartialDeletion(): void {
		$stored = [];
		$this->mapper->method('findByFileId')->willReturnCallback(static function () use (&$stored) { return $stored; });
		$this->mapper->method('insert')->willReturnCallback(static function (Annotation $item) use (&$stored) {
			$item->setId(count($stored) + 1);
			$stored[] = $item;
			return $item;
		});
		$this->mail->expects(self::once())->method('onNewAnnotation')->with(1, 'user', 1);
		$this->mapper->expects(self::never())->method('update');
		$this->db->expects(self::once())->method('commit');
		$this->db->expects(self::once())->method('rollBack');
		$result = $this->batch->import(1, 'v1', 'user', 'Name', [self::ROW, self::ROW, ['timestampMs' => 200, 'content' => 'B']], null);
		self::assertSame([1, 2], $result['ids']);
		self::assertSame([1], $result['skipped']);
		self::assertJson(json_encode($result, JSON_THROW_ON_ERROR));
		$stored[1]->setContent('Edited');
		$this->expectException(\DomainException::class);
		$this->batch->undo(1, 'v1', 'user', $result['ids'], $result['receipt']);
	}
}
