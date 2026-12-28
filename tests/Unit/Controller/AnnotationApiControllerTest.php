<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Controller;

use OCA\MediaAnnotations\Controller\AnnotationApiController;
use OCA\MediaAnnotations\Db\Annotation;
use OCA\MediaAnnotations\Service\AnnotationBatchService;
use OCA\MediaAnnotations\Service\AnnotationService;
use OCA\MediaAnnotations\Service\MediaAnnotationsActivityService;
use OCA\MediaAnnotations\Service\MediaAnnotationsNotificationService;
use OCP\AppFramework\Http;
use OCP\Constants;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\IUserFolder;
use OCP\Files\Node;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

final class AnnotationApiControllerTest extends TestCase {

	public function testBatchRequiresWriteAndSendsOneSummaryOnlyForNewComments(): void {
		$session = $this->createMock(IUserSession::class);
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('editor');
		$user->method('getDisplayName')->willReturn('Editor');
		$session->method('getUser')->willReturn($user);
		$root = $this->createMock(IRootFolder::class);
		$folder = $this->createMock(interface_exists(IUserFolder::class) ? IUserFolder::class : Folder::class);
		$node = $this->createMock(Node::class);
		$node->method('getEtag')->willReturn('etag');
		$node->method('getMimetype')->willReturn('video/mp4');
		$permissions = Constants::PERMISSION_READ;
		$node->method('getPermissions')->willReturnCallback(static function () use (&$permissions) { return $permissions; });
		$folder->method('getById')->willReturn([$node]);
		$root->method('getUserFolder')->willReturn($folder);
		$batch = $this->createMock(AnnotationBatchService::class);
		$batch->expects(self::exactly(2))->method('import')->willReturnOnConsecutiveCalls(
			['ids' => range(1, 27), 'skipped' => [], 'receipt' => 'receipt'],
			['ids' => [], 'skipped' => range(0, 26), 'receipt' => null],
		);
		$batch->expects(self::never())->method('undo');
		$notify = $this->createMock(MediaAnnotationsNotificationService::class);
		$notify->expects(self::once())->method('notifyAnnotationCreated')->with(42, 1, 'editor', 'Editor', 27);
		$activity = $this->createMock(MediaAnnotationsActivityService::class);
		$activity->expects(self::once())->method('annotationCreated')->with(42, 'Editor', 'editor', 27);
		$controller = new AnnotationApiController($this->createMock(IRequest::class), $this->createMock(AnnotationService::class), $notify, $activity, $session, $root, $batch);
		$version = hash('sha256', 'etag');
		$rows = array_fill(0, 27, ['content' => 'Text', 'timestampMs' => 0]);
		self::assertSame(Http::STATUS_FORBIDDEN, $controller->batch(42, $version, $rows)->getStatus());
		self::assertSame(Http::STATUS_FORBIDDEN, $controller->undoBatch(42, $version, [1], 'receipt')->getStatus());
		$permissions |= Constants::PERMISSION_UPDATE;
		self::assertSame(Http::STATUS_CONFLICT, $controller->batch(42, 'old', $rows)->getStatus());
		self::assertSame(Http::STATUS_CREATED, $controller->batch(42, $version, $rows)->getStatus());
		self::assertSame(Http::STATUS_OK, $controller->batch(42, $version, $rows)->getStatus());
	}

	public function testSignedInCommentUsesAccountDisplayName(): void {
		$session = $this->createMock(IUserSession::class);
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('editor');
		$user->method('getDisplayName')->willReturn('Editor Name');
		$session->method('getUser')->willReturn($user);
		$root = $this->createMock(IRootFolder::class);
		$folder = $this->createMock(interface_exists(IUserFolder::class) ? IUserFolder::class : Folder::class);
		$node = $this->createMock(Node::class);
		$node->method('getEtag')->willReturn('etag');
		$node->method('getPermissions')->willReturn(Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE);
		$folder->method('getById')->willReturn([$node]);
		$root->method('getUserFolder')->willReturn($folder);
		$service = $this->createMock(AnnotationService::class);
		$service->expects(self::once())->method('create')->with(99, 'Text', 'editor', 'Editor Name')->willReturn(new Annotation());
		$controller = new AnnotationApiController($this->createMock(IRequest::class), $service,
			$this->createMock(MediaAnnotationsNotificationService::class), $this->createMock(MediaAnnotationsActivityService::class),
			$session, $root, $this->createMock(AnnotationBatchService::class));
		self::assertSame(Http::STATUS_CREATED, $controller->create(99, 'Text', authorName: 'Different name')->getStatus());
	}

	public function testDestroyRequiresAuthentication(): void {
		$request = $this->createMock(IRequest::class);
		$service = $this->createMock(AnnotationService::class);
		$notif = $this->createMock(MediaAnnotationsNotificationService::class);
		$activity = $this->createMock(MediaAnnotationsActivityService::class);
		$userSession = $this->createMock(IUserSession::class);
		$root = $this->createMock(IRootFolder::class);

		$userSession->method('getUser')->willReturn(null);

		$controller = new AnnotationApiController($request, $service, $notif, $activity, $userSession, $root, $this->createMock(AnnotationBatchService::class));
		$response = $controller->destroy(1);

		self::assertSame(Http::STATUS_UNAUTHORIZED, $response->getStatus());
	}

	public function testDestroyForbiddenWithoutDeleteOrUpdatePermission(): void {
		$request = $this->createMock(IRequest::class);
		$service = $this->createMock(AnnotationService::class);
		$notif = $this->createMock(MediaAnnotationsNotificationService::class);
		$activity = $this->createMock(MediaAnnotationsActivityService::class);
		$userSession = $this->createMock(IUserSession::class);
		$root = $this->createMock(IRootFolder::class);

		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('u1');
		$user->method('getDisplayName')->willReturn('User 1');
		$userSession->method('getUser')->willReturn($user);

		$ann = new Annotation();
		$ann->setId(10);
		$ann->setFileId(99);
		$ann->setMediaVersion(hash('sha256', 'test-etag'));
		$service->method('findById')->with(10)->willReturn($ann);

		$folder = $this->createMock(interface_exists(IUserFolder::class) ? IUserFolder::class : Folder::class);
		$node = $this->createMock(Node::class);
		$node->method('getEtag')->willReturn('test-etag');
		$node->method('getPermissions')->willReturn(Constants::PERMISSION_READ);

		$folder->method('getById')->with(99)->willReturn([$node]);
		$root->method('getUserFolder')->with('u1')->willReturn($folder);

		$service->expects(self::never())->method('delete');

		$controller = new AnnotationApiController($request, $service, $notif, $activity, $userSession, $root, $this->createMock(AnnotationBatchService::class));
		$response = $controller->destroy(10);

		self::assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
	}

	public function testDestroyAllowedWithUpdatePermission(): void {
		$request = $this->createMock(IRequest::class);
		$service = $this->createMock(AnnotationService::class);
		$notif = $this->createMock(MediaAnnotationsNotificationService::class);
		$activity = $this->createMock(MediaAnnotationsActivityService::class);
		$userSession = $this->createMock(IUserSession::class);
		$root = $this->createMock(IRootFolder::class);

		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('u1');
		$user->method('getDisplayName')->willReturn('User 1');
		$userSession->method('getUser')->willReturn($user);

		$ann = new Annotation();
		$ann->setId(10);
		$ann->setFileId(99);
		$ann->setMediaVersion(hash('sha256', 'test-etag'));
		$service->method('findById')->with(10)->willReturn($ann);

		$folder = $this->createMock(interface_exists(IUserFolder::class) ? IUserFolder::class : Folder::class);
		$node = $this->createMock(Node::class);
		$node->method('getEtag')->willReturn('test-etag');
		$node->method('getPermissions')->willReturn(Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE);

		$folder->method('getById')->with(99)->willReturn([$node]);
		$root->method('getUserFolder')->with('u1')->willReturn($folder);

		$service->expects(self::once())->method('delete')->with(10);
		$activity->expects(self::once())->method('annotationDeleted')->with(99, 'User 1', 'u1');

		$controller = new AnnotationApiController($request, $service, $notif, $activity, $userSession, $root, $this->createMock(AnnotationBatchService::class));
		$response = $controller->destroy(10);

		self::assertSame(Http::STATUS_NO_CONTENT, $response->getStatus());
	}
	public function testConcurrentDeletionReturnsConflictForModeration(): void {
		foreach (['accept', 'resolve', 'reopen'] as $action) {
			$service = $this->createMock(AnnotationService::class);
			$activity = $this->createMock(MediaAnnotationsActivityService::class);
			$session = $this->createMock(IUserSession::class);
			$user = $this->createMock(IUser::class);
			$user->method('getUID')->willReturn('editor');
			$session->method('getUser')->willReturn($user);
			$root = $this->createMock(IRootFolder::class);
			$folder = $this->createMock(interface_exists(IUserFolder::class) ? IUserFolder::class : Folder::class);
			$node = $this->createMock(Node::class);
			$node->method('getEtag')->willReturn('etag');
			$node->method('getPermissions')->willReturn(Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE);
			$folder->method('getById')->willReturn([$node]);
			$root->method('getUserFolder')->willReturn($folder);
			$annotation = new Annotation();
			$annotation->setFileId(99);
			$annotation->setMediaVersion(hash('sha256', 'etag'));
			$service->method('findById')->willReturn($annotation);
			$service->expects(self::once())->method($action === 'reopen' ? 'reopen' : 'accept')
				->willThrowException(new \DomainException('Deleted comment'));
			$activity->expects(self::never())->method('annotationAccepted');
			$activity->expects(self::never())->method('annotationReopened');
			$controller = new AnnotationApiController($this->createMock(IRequest::class), $service,
				$this->createMock(MediaAnnotationsNotificationService::class), $activity, $session, $root, $this->createMock(AnnotationBatchService::class));
			self::assertSame(Http::STATUS_CONFLICT, $controller->$action(10)->getStatus());
		}
	}

}

