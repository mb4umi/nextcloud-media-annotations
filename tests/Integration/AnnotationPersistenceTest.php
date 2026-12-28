<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Integration;

use OCA\MediaAnnotations\Controller\PublicAnnotationApiController;
use OCA\MediaAnnotations\Db\Annotation;
use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCA\MediaAnnotations\Service\AnnotationService;
use OCA\MediaAnnotations\Service\MediaAnnotationsActivityService;
use OCA\MediaAnnotations\Service\MediaAnnotationsNotificationService;
use OCA\MediaAnnotations\Service\PublicShareConfigService;
use OCA\MediaAnnotations\Service\ShareTokenResolver;
use OCP\AppFramework\Http;
use OCP\Constants;
use OCP\IDBConnection;
use OCP\IRequest;
use OCP\Server;
use Psr\Log\LoggerInterface;
use Test\TestCase;
use PHPUnit\Framework\Attributes\Group;

/** Runs against the installed Nextcloud 33 database in CI. */
#[Group('DB')]
final class AnnotationPersistenceTest extends TestCase {
	private AnnotationMapper $mapper;
	private AnnotationService $service;
	private IDBConnection $db;
	private int $fileId;

	protected function setUp(): void {
		parent::setUp();
		$this->db = Server::get(IDBConnection::class);
		$this->mapper = new AnnotationMapper($this->db);
		$this->service = new AnnotationService($this->mapper, $this->db);
		$this->fileId = random_int(1000000000, 2000000000);
	}

	protected function tearDown(): void {
		$this->mapper->deleteByFileId($this->fileId);
		$this->mapper->deleteByFileId($this->fileId + 1);
		parent::tearDown();
	}

	/**
	 * The folder overview counts open comments with one grouped query; this pins
	 * the real SQL (open-only, roots-only, per media version) against a database
	 * (review 2026-10-24, finding 1).
	 */
	public function testCountOpenRootsByFileIdsGroupsByVersionAndStatus(): void {
		$otherFileId = $this->fileId + 1;
		$root = $this->service->create($this->fileId, 'root', null, 'Guest', mediaVersion: 'v1');
		$this->service->create($this->fileId, 'reply', null, 'Guest', parentId: $root->getId(), mediaVersion: 'v1');
		$accepted = $this->service->create($this->fileId, 'accepted', null, 'Guest', mediaVersion: 'v1');
		$this->service->accept($accepted->getId(), 'editor');
		$this->service->create($this->fileId, 'other-version', null, 'Guest', mediaVersion: 'v2');
		$this->service->create($otherFileId, 'other-file', null, 'Guest', mediaVersion: 'v1');

		$counts = $this->mapper->countOpenRootsByFileIds([$this->fileId, $otherFileId]);

		// The reply is not a root and the accepted root is not open.
		self::assertSame(1, $counts[$this->fileId]['v1']);
		self::assertSame(1, $counts[$this->fileId]['v2']);
		self::assertSame(1, $counts[$otherFileId]['v1']);
		self::assertSame([], $this->mapper->countOpenRootsByFileIds([]));
	}

	public function testPhotoSelectionCountsExcludeRepliesDeletedAndOldVersions(): void {
		$root = $this->service->create($this->fileId, '👍🏻', null, 'Guest', mediaVersion: 'v1');
		$this->service->create($this->fileId, '👍🏻', null, 'Guest', parentId: $root->getId(), mediaVersion: 'v1');
		$accepted = $this->service->create($this->fileId, '👍', null, 'Guest', mediaVersion: 'v1');
		$this->service->accept($accepted->getId(), 'editor');
		$deleted = $this->service->create($this->fileId, '👍🏻', null, 'Guest', mediaVersion: 'v1');
		$this->service->delete($deleted->getId());
		$this->service->create($this->fileId, '👍🏻', null, 'Guest', mediaVersion: 'v2');
		$thumbs = $this->mapper->countThumbsByFileIds([$this->fileId]);
		self::assertSame(2, $thumbs[$this->fileId]['v1']);
		self::assertSame(1, $thumbs[$this->fileId]['v2']);
		$comments = $this->mapper->countCommentsByFileIds([$this->fileId]);
		self::assertSame(3, $comments[$this->fileId]['v1']);
		self::assertSame([], $this->mapper->countThumbsByFileIds([]));
	}

	public function testInclusiveDeltaAndTransactionalRootDeletion(): void {
		$root = $this->service->create($this->fileId, 'root', null, 'Guest', shareToken: 'test-token', deleteSecretHash: 'root-receipt');
		$reply = $this->service->create($this->fileId, 'reply', null, 'Guest', parentId: $root->getId(), shareToken: 'test-token', deleteSecretHash: 'reply-receipt');
		self::assertSame('root-receipt', $this->mapper->findById($root->getId())->getDeleteSecretHash());
		self::assertSame('reply-receipt', $this->mapper->findById($reply->getId())->getDeleteSecretHash());
		$root->setUpdatedAt(123);
		$this->mapper->update($root);
		foreach ([
			$this->mapper->findByFileId($this->fileId, true, 123),
			$this->mapper->findByFileIdAndShareToken($this->fileId, 'test-token', true, 123),
			$this->mapper->findByFileIdForShareView($this->fileId, 'test-token', 123),
		] as $results) {
			self::assertContains($root->getId(), array_map(fn ($annotation) => $annotation->getId(), $results));
		}
		$this->service->delete($root->getId());
		foreach ([$root->getId(), $reply->getId()] as $id) {
			$stored = $this->mapper->findById($id);
			self::assertSame('deleted', $stored->getStatus());
			self::assertNull($stored->getDeleteSecretHash());
		}
	}

	public function testPublicIndexOmitsDeletedThreadsAndRepliesEvenWhenRequested(): void {
		$token = 'current-link';
		$version = 'current-version';
		$root = $this->service->create($this->fileId, 'active internal root', 'author', 'Author', mediaVersion: $version);
		$reply = $this->service->create($this->fileId, 'active public reply', null, 'Guest', parentId: $root->getId(), shareToken: $token, mediaVersion: $version);
		$deletedReply = $this->service->create($this->fileId, 'deleted reply', 'author', 'Author', parentId: $root->getId(), mediaVersion: $version);
		$this->service->delete($deletedReply->getId());
		$deletedRoot = $this->service->create($this->fileId, 'deleted internal root', 'author', 'Author', mediaVersion: $version);
		$this->service->create($this->fileId, 'reply to deleted root', null, 'Guest', parentId: $deletedRoot->getId(), shareToken: $token, mediaVersion: $version);
		$this->service->delete($deletedRoot->getId());
		// Model a reply that was inserted after root deletion had cascaded to existing replies.
		$lateReply = new Annotation();
		$lateReply->setFileId($this->fileId);
		$lateReply->setMediaVersion($version);
		$lateReply->setParentId($deletedRoot->getId());
		$lateReply->setShareToken($token);
		$lateReply->setContent('late reply to deleted root');
		$lateReply->setCreatedAt(time());
		$lateReply->setUpdatedAt(time());
		$otherRoot = $this->service->create($this->fileId, 'other link root', null, 'Guest', shareToken: 'other-link', mediaVersion: $version);
		$wrongScopeReply = clone $lateReply;
		$wrongScopeReply->setParentId($otherRoot->getId());
		$wrongScopeReply->setContent('reply with mismatched link scope');
		$this->mapper->insert($lateReply);
		$this->mapper->insert($wrongScopeReply);
		$publicRoot = $this->service->create($this->fileId, 'active public root', null, 'Guest', shareToken: $token, mediaVersion: $version);
		$deletedPublicRoot = $this->service->create($this->fileId, 'deleted public root', null, 'Guest', shareToken: $token, mediaVersion: $version);
		$this->service->delete($deletedPublicRoot->getId());
		$this->service->create($this->fileId, 'old version root', 'author', 'Author', mediaVersion: 'old-version');

		$resolver = $this->createMock(ShareTokenResolver::class);
		$resolver->method('resolveFileId')->with($token)->willReturn([
			'fileId' => $this->fileId, 'permissions' => Constants::PERMISSION_READ, 'shareId' => 10, 'mediaVersion' => $version,
		]);
		$config = $this->createMock(PublicShareConfigService::class);
		$config->method('getEffectiveForToken')->willReturn(['enablePublicShareAnnotations' => true]);
		$controller = new PublicAnnotationApiController(
			$this->createMock(IRequest::class), $this->service, $resolver, $config,
			$this->createMock(MediaAnnotationsNotificationService::class), $this->createMock(MediaAnnotationsActivityService::class),
			$this->createMock(LoggerInterface::class),
		);

		foreach ([$controller->index($token), $controller->index($token, true)] as $response) {
			self::assertSame(Http::STATUS_OK, $response->getStatus());
			$data = $response->getData();
			self::assertSame($version, $data['mediaVersion']);
			self::assertEqualsCanonicalizing([$root->getId(), $publicRoot->getId()], array_column($data['annotations'], 'id'));
			self::assertSame([$root->getId()], array_keys($data['threads']));
			self::assertSame([$reply->getId()], array_column($data['threads'][$root->getId()], 'id'));
		}

		$cutoff = time() + 3600;
		$reply->setUpdatedAt($cutoff);
		$this->mapper->update($reply);
		$delta = $controller->index($token, updatedSince: $cutoff);
		self::assertSame(Http::STATUS_OK, $delta->getStatus());
		self::assertSame([], $delta->getData()['annotations']);
		self::assertSame([$reply->getId()], array_column($delta->getData()['threads'][$root->getId()], 'id'));

		$internal = $this->service->findByFileId($this->fileId, true, mediaVersion: $version);
		self::assertContains($deletedRoot->getId(), array_map(fn ($annotation) => $annotation->getId(), $internal['annotations']));
		self::assertContains($deletedReply->getId(), array_map(fn ($annotation) => $annotation->getId(), $internal['threads'][$root->getId()]));
	}

	public function testFailedRootUpdateRestoresReplyAndReceipt(): void {
		$root = $this->service->create($this->fileId, 'root', null, 'Guest', deleteSecretHash: 'root-receipt');
		$reply = $this->service->create($this->fileId, 'reply', null, 'Guest', parentId: $root->getId(), deleteSecretHash: 'reply-receipt');
		$failingMapper = $this->createMock(AnnotationMapper::class);
		$failingMapper->method('findById')->willReturn($this->mapper->findById($root->getId()));
		$failingMapper->method('softDeleteByParentId')->willReturnCallback(fn ($id, $now) => $this->mapper->softDeleteByParentId($id, $now));
		$failingMapper->method('update')->willThrowException(new \RuntimeException('write failed'));
		try {
			(new AnnotationService($failingMapper, $this->db))->delete($root->getId());
			self::fail('Expected database failure');
		} catch (\RuntimeException) {
			self::assertSame('root-receipt', $this->mapper->findById($root->getId())->getDeleteSecretHash());
			self::assertSame('open', $this->mapper->findById($reply->getId())->getStatus());
			self::assertSame('reply-receipt', $this->mapper->findById($reply->getId())->getDeleteSecretHash());
		}
	}
	public function testModerationCannotResurrectDeletedRootOrReply(): void {
		$root = $this->service->create($this->fileId, 'root', null, 'Guest');
		$reply = $this->service->create($this->fileId, 'reply', null, 'Guest', parentId: $root->getId());
		// Model the race: controller reads an active comment, then deletion wins before the UPDATE.
		$stale = $this->mapper->findById($root->getId());
		self::assertSame('open', $stale->getStatus());
		$this->service->delete($root->getId());
		foreach ([$root->getId(), $reply->getId()] as $id) {
			foreach (['accept', 'reopen'] as $action) {
				try {
					$action === 'accept' ? $this->service->accept($id, 'editor') : $this->service->reopen($id);
					self::fail('Deleted comment was reactivated');
				} catch (\DomainException) {
					$stored = $this->mapper->findById($id);
					self::assertSame('deleted', $stored->getStatus());
					self::assertNull($stored->getResolvedBy());
					self::assertNull($stored->getDeleteSecretHash());
				}
			}
		}
	}

	public function testActiveTransitionsRemainIdempotentAndClearResolution(): void {
		$root = $this->service->create($this->fileId, 'root', null, 'Guest');
		foreach ([1, 2] as $_) {
			$accepted = $this->service->accept($root->getId(), 'editor');
			self::assertSame('accepted', $accepted->getStatus());
			self::assertSame('editor', $accepted->getResolvedBy());
		}
		foreach ([1, 2] as $_) {
			$open = $this->service->reopen($root->getId());
			self::assertSame('open', $open->getStatus());
			self::assertNull($open->getResolvedBy());
			self::assertNull($open->getResolvedAt());
		}
	}

	public function testListSerializationNeverExposesShareTokens(): void {
		$root = $this->service->create($this->fileId, 'root', null, 'Guest', shareToken: 'private-link-token');
		$this->service->create($this->fileId, 'reply', null, 'Guest', parentId: $root->getId(), shareToken: 'private-link-token');
		$data = $this->service->findByFileId($this->fileId);
		self::assertStringNotContainsString('private-link-token', json_encode($data, JSON_THROW_ON_ERROR));
		self::assertStringNotContainsString('shareToken', json_encode($data, JSON_THROW_ON_ERROR));
		self::assertTrue($root->forPublicShare('private-link-token')['belongsToCurrentShare']);
		self::assertFalse($root->forPublicShare('different-link')['belongsToCurrentShare']);
		self::assertArrayNotHasKey('shareToken', $root->forPublicShare('private-link-token'));
	}

}
