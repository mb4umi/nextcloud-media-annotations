<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Controller;

use OCA\MediaAnnotations\Controller\StatusApiController;
use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCA\MediaAnnotations\Service\MediaStatusService;
use OCA\MediaAnnotations\Service\MediaAnnotationsActivityService;
use OCA\MediaAnnotations\Service\MediaAnnotationsNotificationService;
use OCP\AppFramework\Http;
use OCP\Constants;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\IUserFolder;
use OCP\Files\Node;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserManager;
use OCP\Share\IManager;
use OCP\IUserSession;
use Test\TestCase;

final class StatusApiControllerTest extends TestCase {
	/** Approval must never reach the service for guests or read-only team members. */
	public function testGuestCannotApprove(): void {
		$session = $this->createMock(IUserSession::class);
		$session->method('getUser')->willReturn(null);
		$service = $this->createMock(MediaStatusService::class);
		$service->expects(self::never())->method('update');
		$controller = $this->controller($session, $service, $this->createMock(IRootFolder::class));
		self::assertSame(Http::STATUS_UNAUTHORIZED, $controller->update(99, 'approved', 'version')->getStatus());
	}

	public function testReadOnlyTeamMemberCannotApprove(): void {
		$session = $this->createMock(IUserSession::class);
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('reader');
		$session->method('getUser')->willReturn($user);
		$node = $this->createMock(Node::class);
		$node->method('getPermissions')->willReturn(Constants::PERMISSION_READ);
		$folder = $this->createMock(interface_exists(IUserFolder::class) ? IUserFolder::class : Folder::class);
		$folder->method('getById')->with(99)->willReturn([$node]);
		$root = $this->createMock(IRootFolder::class);
		$root->method('getUserFolder')->with('reader')->willReturn($folder);
		$service = $this->createMock(MediaStatusService::class);
		$service->expects(self::never())->method('update');
		$controller = $this->controller($session, $service, $root);
		self::assertSame(Http::STATUS_FORBIDDEN, $controller->update(99, 'approved', 'version')->getStatus());
	}

	/**
	 * Folder listing must count open comments in one grouped query, not one query
	 * per media file (review 2026-10-24, finding 1).
	 */
	public function testOverviewCountsOpenCommentsWithOneGroupedQuery(): void {
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('reader');
		$session = $this->createMock(IUserSession::class);
		$session->method('getUser')->willReturn($user);

		$folder = $this->createMock(Folder::class);
		$folder->method('getId')->willReturn(99);
		$folder->method('getPermissions')->willReturn(Constants::PERMISSION_READ);
		$folder->method('getFirstNodeById')->with(99)->willReturn($folder);
		$folder->method('getById')->with(99)->willReturn([$folder]);

		$specs = [
			[11, 'clip-a.mp4', 'video/mp4', 'etag-a'],
			[12, 'photo-b.jpg', 'image/jpeg', 'etag-b'],
			[13, 'clip-c.webm', 'video/webm', 'etag-c'],
		];
		$files = [];
		foreach ($specs as [$id, $name, $mime, $etag]) {
			$file = $this->createMock(File::class);
			$file->method('getId')->willReturn($id);
			$file->method('getName')->willReturn($name);
			$file->method('getMimeType')->willReturn($mime);
			$file->method('getEtag')->willReturn($etag);
			$file->method('getPermissions')->willReturn(Constants::PERMISSION_READ);
			$files[] = $file;
		}
		$folder->method('getDirectoryListing')->willReturn($files);

		$root = $this->createMock(IRootFolder::class);
		$root->method('getUserFolder')->with('reader')->willReturn($folder);

		$mapper = $this->createMock(AnnotationMapper::class);
		$mapper->expects(self::once())
			->method('countOpenRootsByFileIds')
			->with([11, 12, 13])
			->willReturn([
				11 => [hash('sha256', 'etag-a') => 2],
				12 => [hash('sha256', 'etag-b') => 0],
				13 => [hash('sha256', 'etag-c') => 1],
			]);
		$mapper->expects(self::never())->method('findByFileId');

		$controller = new StatusApiController(
			$this->createMock(IRequest::class), $this->createMock(MediaStatusService::class),
			$this->createMock(MediaAnnotationsNotificationService::class),
			$this->createMock(MediaAnnotationsActivityService::class),
			$session, $root, $mapper, $this->createMock(IUserManager::class), $this->createMock(IManager::class),
		);

		$response = $controller->overview(99);
		self::assertSame(Http::STATUS_OK, $response->getStatus());
		self::assertSame(
			// Items are returned in natural name order.
			['clip-a.mp4' => 2, 'clip-c.webm' => 1, 'photo-b.jpg' => 0],
			array_column($response->getData(), 'openComments', 'name'),
		);
	}

	/**
	 * A node without an ETag cannot be versioned, so it has no review to return.
	 * The API must answer with a conflict, not an uncaught exception (review
	 * 2026-10-24, finding 7).
	 */
	public function testGetReturnsConflictWhenFileVersionUnavailable(): void {
		$session = $this->createMock(IUserSession::class);
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('reader');
		$session->method('getUser')->willReturn($user);

		$node = $this->createMock(File::class);
		$node->method('getId')->willReturn(42);
		$node->method('getPermissions')->willReturn(Constants::PERMISSION_READ);
		$node->method('getEtag')->willReturn(null);
		$folder = $this->createMock(Folder::class);
		$folder->method('getFirstNodeById')->with(42)->willReturn($node);
		$root = $this->createMock(IRootFolder::class);
		$root->method('getUserFolder')->with('reader')->willReturn($folder);

		$service = $this->createMock(MediaStatusService::class);
		$service->expects(self::never())->method('get');

		$controller = $this->controller($session, $service, $root);
		self::assertSame(Http::STATUS_CONFLICT, $controller->get(42)->getStatus());
	}

	/** Assigning a reviewer needs a version to assign against (review 2026-10-24, finding 7). */
	public function testAssignReturnsConflictWhenFileVersionUnavailable(): void {
		$session = $this->createMock(IUserSession::class);
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('reader');
		$session->method('getUser')->willReturn($user);

		$node = $this->createMock(File::class);
		$node->method('getId')->willReturn(42);
		$node->method('getPermissions')->willReturn(Constants::PERMISSION_UPDATE);
		$node->method('getEtag')->willReturn('');
		$folder = $this->createMock(Folder::class);
		$folder->method('getFirstNodeById')->with(42)->willReturn($node);
		$root = $this->createMock(IRootFolder::class);
		$root->method('getUserFolder')->with('reader')->willReturn($folder);

		$controller = $this->controller($session, $this->createMock(MediaStatusService::class), $root);
		self::assertSame(Http::STATUS_CONFLICT, $controller->assign(42, 'editor', 'whatever')->getStatus());
	}

	/** One unresolvable child must not fail the whole folder listing (review 2026-10-24, finding 7). */
	public function testOverviewSkipsFilesWithoutVersion(): void {
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('reader');
		$session = $this->createMock(IUserSession::class);
		$session->method('getUser')->willReturn($user);

		$folder = $this->createMock(Folder::class);
		$folder->method('getId')->willReturn(99);
		$folder->method('getPermissions')->willReturn(Constants::PERMISSION_READ);
		$folder->method('getFirstNodeById')->with(99)->willReturn($folder);

		$specs = [
			[11, 'clip-a.mp4', 'video/mp4', 'etag-a'],
			[12, 'broken.mp4', 'video/mp4', null],
			[13, 'clip-c.webm', 'video/webm', 'etag-c'],
		];
		$files = [];
		foreach ($specs as [$id, $name, $mime, $etag]) {
			$file = $this->createMock(File::class);
			$file->method('getId')->willReturn($id);
			$file->method('getName')->willReturn($name);
			$file->method('getMimeType')->willReturn($mime);
			$file->method('getEtag')->willReturn($etag);
			$file->method('getPermissions')->willReturn(Constants::PERMISSION_READ);
			$files[] = $file;
		}
		$folder->method('getDirectoryListing')->willReturn($files);

		$root = $this->createMock(IRootFolder::class);
		$root->method('getUserFolder')->with('reader')->willReturn($folder);

		$mapper = $this->createMock(AnnotationMapper::class);
		$mapper->expects(self::once())
			->method('countOpenRootsByFileIds')
			->with([11, 13])
			->willReturn([
				11 => [hash('sha256', 'etag-a') => 2],
				13 => [hash('sha256', 'etag-c') => 1],
			]);

		$controller = new StatusApiController(
			$this->createMock(IRequest::class), $this->createMock(MediaStatusService::class),
			$this->createMock(MediaAnnotationsNotificationService::class),
			$this->createMock(MediaAnnotationsActivityService::class),
			$session, $root, $mapper, $this->createMock(IUserManager::class), $this->createMock(IManager::class),
		);

		$response = $controller->overview(99);
		self::assertSame(Http::STATUS_OK, $response->getStatus());
		self::assertSame(
			['clip-a.mp4' => 2, 'clip-c.webm' => 1],
			array_column($response->getData(), 'openComments', 'name'),
		);
	}

	private function controller(IUserSession $session, MediaStatusService $service, IRootFolder $root): StatusApiController {
		return new StatusApiController(
			$this->createMock(IRequest::class), $service,
			$this->createMock(MediaAnnotationsNotificationService::class),
			$this->createMock(MediaAnnotationsActivityService::class),
			$session, $root, $this->createMock(AnnotationMapper::class), $this->createMock(IUserManager::class), $this->createMock(IManager::class),
		);
	}
}
