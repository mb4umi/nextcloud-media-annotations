<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Controller;

use OCA\MediaAnnotations\Controller\PublicAnnotationApiController;
use OCA\MediaAnnotations\Db\Annotation;
use OCA\MediaAnnotations\Service\AnnotationService;
use OCA\MediaAnnotations\Service\MediaAnnotationsActivityService;
use OCA\MediaAnnotations\Service\MediaAnnotationsNotificationService;
use OCA\MediaAnnotations\Service\PublicShareConfigService;
use OCA\MediaAnnotations\Service\ShareTokenResolver;
use OCP\AppFramework\Http;
use OCP\Constants;
use OCP\IRequest;
use PHPUnit\Framework\TestCase;

final class PublicAnnotationApiControllerTest extends TestCase {

	public function testDestroyWithValidReceiptDeletesAndRevokesReceipt(): void {
		$request = $this->createMock(IRequest::class);
		$service = $this->createMock(AnnotationService::class);
		$resolver = $this->createMock(ShareTokenResolver::class);
		$cfg = $this->createMock(PublicShareConfigService::class);
		$notif = $this->createMock(MediaAnnotationsNotificationService::class);
		$activity = $this->createMock(MediaAnnotationsActivityService::class);

		$controller = new PublicAnnotationApiController(
			$request, $service, $resolver, $cfg, $notif, $activity, $this->createMock(\Psr\Log\LoggerInterface::class)
		);

		$token = 't';
		$id = 123;
		$receipt = 'receipt-1';
		$request->method('getHeader')->with('X-MediaAnnotations-Receipt')->willReturn($receipt);
		$hash = password_hash($receipt, PASSWORD_DEFAULT);

		$cfg->method('getEffectiveForToken')->with($token, self::anything())->willReturn([
			'enablePublicShareAnnotations' => true,
			'allowPublicShareDeletions' => false,
		]);

		$resolver->method('resolveFileId')->with($token)->willReturn([
			'fileId' => 1,
			'permissions' => Constants::PERMISSION_READ,
			'shareId' => 10,
		]);

		$ann = new Annotation();
		$ann->setId($id);
		$ann->setFileId(1);
		$ann->setAuthorName('Guest');
		$ann->setDeleteSecretHash($hash);

		$service->method('findByIdAndShareToken')->with($id, $token)->willReturn($ann);

		$service->expects(self::once())
			->method('delete')
			->with($id);

		$activity->expects(self::once())
			->method('annotationDeleted')
			->with(1, 'Guest', null);

		$response = $controller->destroy($token, $id);
		self::assertSame(Http::STATUS_NO_CONTENT, $response->getStatus());
	}

	public function testDestroyWithInvalidReceiptReturnsNotFoundAndDoesNotDelete(): void {
		$request = $this->createMock(IRequest::class);
		$service = $this->createMock(AnnotationService::class);
		$resolver = $this->createMock(ShareTokenResolver::class);
		$cfg = $this->createMock(PublicShareConfigService::class);
		$notif = $this->createMock(MediaAnnotationsNotificationService::class);
		$activity = $this->createMock(MediaAnnotationsActivityService::class);

		$controller = new PublicAnnotationApiController(
			$request, $service, $resolver, $cfg, $notif, $activity, $this->createMock(\Psr\Log\LoggerInterface::class)
		);

		$token = 't';
		$id = 123;

		$cfg->method('getEffectiveForToken')->with($token, self::anything())->willReturn([
			'enablePublicShareAnnotations' => true,
			'allowPublicShareDeletions' => false,
		]);

		$resolver->method('resolveFileId')->with($token)->willReturn([
			'fileId' => 1,
			'permissions' => Constants::PERMISSION_READ,
			'shareId' => 10,
		]);

		$ann = new Annotation();
		$ann->setId($id);
		$ann->setDeleteSecretHash(password_hash('correct', PASSWORD_DEFAULT));

		$service->method('findByIdAndShareToken')->with($id, $token)->willReturn($ann);

		$service->expects(self::never())->method('delete');
		$activity->expects(self::never())->method('annotationDeleted');

		$response = $controller->destroy($token, $id, 'wrong');
		self::assertSame(Http::STATUS_NOT_FOUND, $response->getStatus());
	}

	public function testDestroyWithoutReceiptAllowedWhenShareAllowsDeletionsAndHasDeletePerm(): void {
		$request = $this->createMock(IRequest::class);
		$service = $this->createMock(AnnotationService::class);
		$resolver = $this->createMock(ShareTokenResolver::class);
		$cfg = $this->createMock(PublicShareConfigService::class);
		$notif = $this->createMock(MediaAnnotationsNotificationService::class);
		$activity = $this->createMock(MediaAnnotationsActivityService::class);

		$controller = new PublicAnnotationApiController(
			$request, $service, $resolver, $cfg, $notif, $activity, $this->createMock(\Psr\Log\LoggerInterface::class)
		);

		$token = 't';
		$id = 123;

		$cfg->method('getEffectiveForToken')->with($token, self::anything())->willReturn([
			'enablePublicShareAnnotations' => true,
			'allowPublicShareDeletions' => true,
		]);

		$resolver->method('resolveFileId')->with($token)->willReturn([
			'fileId' => 1,
			'permissions' => Constants::PERMISSION_READ | Constants::PERMISSION_DELETE,
			'shareId' => 10,
		]);

		$ann = new Annotation();
		$ann->setId($id);
		$ann->setFileId(1);
		$ann->setAuthorName('Guest');
		$ann->setDeleteSecretHash(null);

		$service->method('findByIdAndShareToken')->with($id, $token)->willReturn($ann);

		$service->expects(self::once())->method('delete')->with($id);
		$activity->expects(self::once())->method('annotationDeleted')->with(1, 'Guest', null);

		$response = $controller->destroy($token, $id, null);
		self::assertSame(Http::STATUS_NO_CONTENT, $response->getStatus());
	}

	public function testDestroyWithoutReceiptReturnsNotFoundWhenShareDisallowsDeletions(): void {
		$request = $this->createMock(IRequest::class);
		$service = $this->createMock(AnnotationService::class);
		$resolver = $this->createMock(ShareTokenResolver::class);
		$cfg = $this->createMock(PublicShareConfigService::class);
		$notif = $this->createMock(MediaAnnotationsNotificationService::class);
		$activity = $this->createMock(MediaAnnotationsActivityService::class);

		$controller = new PublicAnnotationApiController(
			$request, $service, $resolver, $cfg, $notif, $activity, $this->createMock(\Psr\Log\LoggerInterface::class)
		);

		$token = 't';
		$id = 123;

		$cfg->method('getEffectiveForToken')->with($token, self::anything())->willReturn([
			'enablePublicShareAnnotations' => true,
			'allowPublicShareDeletions' => false,
		]);

		$resolver->method('resolveFileId')->with($token)->willReturn([
			'fileId' => 1,
			'permissions' => Constants::PERMISSION_READ | Constants::PERMISSION_DELETE,
			'shareId' => 10,
		]);

		$ann = new Annotation();
		$ann->setId($id);
		$service->method('findByIdAndShareToken')->with($id, $token)->willReturn($ann);

		$service->expects(self::never())->method('delete');
		$activity->expects(self::never())->method('annotationDeleted');

		$response = $controller->destroy($token, $id, null);
		self::assertSame(Http::STATUS_NOT_FOUND, $response->getStatus());
	}
	public function testArchivedCommentsCannotBeDeletedWithReceiptOrModeration(): void {
		foreach ([false, true] as $moderation) {
			$service = $this->createMock(AnnotationService::class);
			$resolver = $this->createMock(ShareTokenResolver::class);
			$cfg = $this->createMock(PublicShareConfigService::class);
			$activity = $this->createMock(MediaAnnotationsActivityService::class);
			$cfg->method('getEffectiveForToken')->willReturn([
				'enablePublicShareAnnotations' => true, 'allowPublicShareDeletions' => $moderation,
			]);
			$resolver->method('resolveFileId')->willReturn([
				'fileId' => 1, 'permissions' => Constants::PERMISSION_READ | Constants::PERMISSION_DELETE,
				'shareId' => 10, 'mediaVersion' => 'new-version',
			]);
			$annotation = new Annotation();
			$annotation->setId(123);
			$annotation->setFileId(1);
			$annotation->setMediaVersion('old-version');
			$annotation->setDeleteSecretHash(password_hash('receipt', PASSWORD_DEFAULT));
			$service->method('findByIdAndShareToken')->willReturn($annotation);
			$service->expects(self::never())->method('delete');
			$activity->expects(self::never())->method('annotationDeleted');
			$controller = new PublicAnnotationApiController(
				$this->createMock(IRequest::class), $service, $resolver, $cfg,
				$this->createMock(MediaAnnotationsNotificationService::class),
				$activity, $this->createMock(\Psr\Log\LoggerInterface::class),
			);
			self::assertSame(Http::STATUS_CONFLICT, $controller->destroy('token', 123, $moderation ? null : 'receipt')->getStatus());
		}
	}

	public function testPublicListReturnsOnlyPublicFieldsForRootsAndReplies(): void {
		$service = $this->createMock(AnnotationService::class);
		$resolver = $this->createMock(ShareTokenResolver::class);
		$cfg = $this->createMock(PublicShareConfigService::class);
		$cfg->method('getEffectiveForToken')->willReturn(['enablePublicShareAnnotations' => true]);
		$resolver->method('resolveFileId')->willReturn([
			'fileId' => 1, 'permissions' => Constants::PERMISSION_READ, 'shareId' => 10,
		]);
		$root = new Annotation();
		$root->setId(123);
		$root->setFileId(1);
		$root->setUserId('internal-author-uid');
		$root->setAuthorName('Internal author');
		$root->setContent('Internal comment');
		$root->setStatus('accepted');
		$root->setResolvedBy('internal-reviewer-uid');
		$root->setResolvedAt(100);
		$reply = new Annotation();
		$reply->setId(124);
		$reply->setParentId(123);
		$reply->setShareToken('secret-token');
		$reply->setDeleteSecretHash('private-hash');
		$service->expects(self::once())->method('findByFileIdForShareView')->with(1, 'secret-token', 50, 'legacy')
			->willReturn(['annotations' => [$root], 'threads' => [123 => [$reply]]]);
		$controller = new PublicAnnotationApiController($this->createMock(IRequest::class), $service, $resolver, $cfg,
			$this->createMock(MediaAnnotationsNotificationService::class),
			$this->createMock(MediaAnnotationsActivityService::class), $this->createMock(\Psr\Log\LoggerInterface::class));
		$response = $controller->index('secret-token', true, 50);
		self::assertSame(Http::STATUS_OK, $response->getStatus());
		$data = $response->getData();
		$publicFields = ['id', 'authorName', 'content', 'timestampMs', 'parentId', 'status', 'overlayData', 'createdAt', 'updatedAt', 'belongsToCurrentShare', 'isGuest'];
		self::assertEqualsCanonicalizing($publicFields, array_keys($data['annotations'][0]));
		self::assertEqualsCanonicalizing($publicFields, array_keys($data['threads'][123][0]));
		self::assertFalse($data['annotations'][0]['belongsToCurrentShare']);
		self::assertFalse($data['annotations'][0]['isGuest']);
		self::assertTrue($data['threads'][123][0]['isGuest']);
		self::assertSame('Internal author', $data['annotations'][0]['authorName']);
		self::assertSame('Internal comment', $data['annotations'][0]['content']);
		self::assertSame('accepted', $data['annotations'][0]['status']);
		self::assertTrue($data['threads'][123][0]['belongsToCurrentShare']);
		self::assertSame(123, $data['threads'][123][0]['parentId']);
	}

	public function testPublicCreateAndUpdateUseTheSameFieldsAndOnlyCreateReturnsReceipt(): void {
		$token = 'current-link';
		$service = $this->createMock(AnnotationService::class);
		$resolver = $this->createMock(ShareTokenResolver::class);
		$resolver->method('resolveFileId')->with($token)->willReturn([
			'fileId' => 1, 'permissions' => Constants::PERMISSION_READ, 'shareId' => 10,
		]);
		$cfg = $this->createMock(PublicShareConfigService::class);
		$cfg->method('getEffectiveForToken')->willReturn(['enablePublicShareAnnotations' => true]);
		$annotation = new Annotation();
		$annotation->setId(123);
		$annotation->setFileId(1);
		$annotation->setAuthorName('Guest');
		$annotation->setContent('Original comment');
		$annotation->setShareToken($token);
		$service->expects(self::once())->method('create')->with(1, 'Original comment', null, 'Guest', null, null, $token, null, 'legacy', self::isType('string'))
			->willReturnCallback(static function (...$arguments) use ($annotation): Annotation {
				$annotation->setDeleteSecretHash($arguments[9]);
				return $annotation;
			});
		$service->method('findByIdAndShareToken')->with(123, $token)->willReturn($annotation);
		$service->expects(self::once())->method('update')->with(123, 'Edited comment')
			->willReturnCallback(static function (int $id, string $content) use ($annotation): Annotation {
				$annotation->setContent($content);
				return $annotation;
			});
		$controller = new PublicAnnotationApiController(
			$this->createMock(IRequest::class), $service, $resolver, $cfg,
			$this->createMock(MediaAnnotationsNotificationService::class), $this->createMock(MediaAnnotationsActivityService::class),
			$this->createMock(\Psr\Log\LoggerInterface::class),
		);

		$created = $controller->create($token, 'Original comment', authorName: 'Guest');
		self::assertSame(Http::STATUS_CREATED, $created->getStatus());
		$createdData = $created->getData();
		$publicData = [
			'id' => 123,
			'authorName' => 'Guest',
			'content' => 'Original comment',
			'timestampMs' => null,
			'parentId' => null,
			'status' => 'open',
			'overlayData' => null,
			'createdAt' => 0,
			'updatedAt' => 0,
			'belongsToCurrentShare' => true,
			'isGuest' => true,
		];
		self::assertSame($publicData, array_diff_key($createdData, ['deleteSecret' => true]));
		self::assertTrue(password_verify($createdData['deleteSecret'], $annotation->getDeleteSecretHash()));

		$updated = $controller->update($token, 123, 'Edited comment', $createdData['deleteSecret']);
		self::assertSame(Http::STATUS_OK, $updated->getStatus());
		$publicData['content'] = 'Edited comment';
		self::assertSame($publicData, $updated->getData());
	}

	/**
	 * Share-level delete rights must not be voided by a stale receipt the caller
	 * happens to send (review 2026-10-24, finding 3).
	 */
	public function testDestroyWithModerationIgnoresSuppliedReceipt(): void {
		$service = $this->createMock(AnnotationService::class);
		$resolver = $this->createMock(ShareTokenResolver::class);
		$cfg = $this->createMock(PublicShareConfigService::class);
		$activity = $this->createMock(MediaAnnotationsActivityService::class);
		$cfg->method('getEffectiveForToken')->willReturn([
			'enablePublicShareAnnotations' => true, 'allowPublicShareDeletions' => true,
		]);
		$resolver->method('resolveFileId')->willReturn([
			'fileId' => 1, 'permissions' => Constants::PERMISSION_READ | Constants::PERMISSION_DELETE,
			'shareId' => 10, 'mediaVersion' => 'legacy',
		]);
		$annotation = new Annotation();
		$annotation->setId(123);
		$annotation->setFileId(1);
		$annotation->setAuthorName('Guest');
		$annotation->setMediaVersion('legacy');
		$annotation->setDeleteSecretHash(password_hash('current', PASSWORD_DEFAULT));
		$service->method('findByIdAndShareToken')->willReturn($annotation);
		$service->expects(self::once())->method('delete')->with(123);
		$activity->expects(self::once())->method('annotationDeleted')->with(1, 'Guest', null);
		$controller = new PublicAnnotationApiController(
			$this->createMock(IRequest::class), $service, $resolver, $cfg,
			$this->createMock(MediaAnnotationsNotificationService::class),
			$activity, $this->createMock(\Psr\Log\LoggerInterface::class),
		);
		self::assertSame(Http::STATUS_NO_CONTENT, $controller->destroy('token', 123, 'stale-secret')->getStatus());
	}

}

