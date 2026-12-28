<?php
declare(strict_types=1);
namespace OCA\MediaAnnotations\Tests\Integration;

use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCA\MediaAnnotations\Db\MediaStatusMapper;
use OCA\MediaAnnotations\Service\AnnotationService;
use OCA\MediaAnnotations\Service\MediaStatusService;
use OCP\IDBConnection;
use OCP\Server;
use Test\TestCase;
use PHPUnit\Framework\Attributes\Group;

#[Group('DB')]
final class VersionedReviewTest extends TestCase {
 private int $fileId;
 private IDBConnection $db;
 private AnnotationMapper $annotations;
 protected function setUp(): void {
  parent::setUp();
  $this->db = Server::get(IDBConnection::class);
  $this->fileId = random_int(1000000000, 2000000000);
  $this->annotations = new AnnotationMapper($this->db);
 }
 protected function tearDown(): void {
  $this->annotations->deleteByFileId($this->fileId);
  $qb = $this->db->getQueryBuilder();
  $qb->delete('ma_media_statuses')->where($qb->expr()->eq('file_id', $qb->createNamedParameter($this->fileId)))->executeStatement();
  parent::tearDown();
 }
 public function testReplacementKeepsOldReviewAndApprovalSeparate(): void {
  $comments = new AnnotationService($this->annotations, $this->db);
  $statuses = new MediaStatusService(new MediaStatusMapper($this->db));
  $first = $comments->create($this->fileId, 'first cut', 'editor', 'Editor', mediaVersion: 'cut-a');
  $statuses->assign($this->fileId, 'cut-a', 'editor', 'owner');
  $statuses->update($this->fileId, 'approved', 'client', 'cut-a', 'Client');
  $comments->create($this->fileId, 'second cut', 'editor', 'Editor', mediaVersion: 'cut-b');
  self::assertSame([$first->getId()], array_map(fn ($a) => $a->getId(), $this->annotations->findByFileId($this->fileId, mediaVersion: 'cut-a')));
  self::assertSame('approved', $statuses->get($this->fileId, 'cut-a')->getStatus());
  self::assertSame('Client', $statuses->get($this->fileId, 'cut-a')->getApprovalName());
  self::assertSame('none', $statuses->get($this->fileId, 'cut-b')->getStatus());
  self::assertSame(0, $statuses->get($this->fileId, 'cut-b')->getApprovalAt());
  self::assertSame('editor', $statuses->get($this->fileId, 'cut-b')->getEditorUid());
  $this->expectException(\InvalidArgumentException::class);
  $comments->create($this->fileId, 'wrong reply', 'editor', 'Editor', parentId: $first->getId(), mediaVersion: 'cut-b');
 }
 public function testDoneCommentDoesNotApproveVideoAndRevokingApprovalClearsReceipt(): void {
  $comments = new AnnotationService($this->annotations, $this->db);
  $statuses = new MediaStatusService(new MediaStatusMapper($this->db));
  $comment = $comments->create($this->fileId, 'feedback', 'editor', 'Editor', mediaVersion: 'cut-a');
  $comments->accept($comment->getId(), 'editor');
  self::assertSame('none', $statuses->get($this->fileId, 'cut-a')->getStatus());
  $statuses->update($this->fileId, 'approved', 'client', 'cut-a', 'Client');
  $status = $statuses->update($this->fileId, 'in_review', 'editor', 'cut-a');
  self::assertSame('', $status->getApprovalName());
  self::assertSame(0, $status->getApprovalAt());
 }
}
