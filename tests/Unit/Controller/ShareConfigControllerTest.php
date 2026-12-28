<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Controller;

use OCA\MediaAnnotations\Controller\ShareConfigController;
use OCA\MediaAnnotations\Db\ShareSettings;
use OCA\MediaAnnotations\Service\ShareSettingsService;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use OCP\Share\IManager;
use OCP\Share\IShare;
use Test\TestCase;

final class ShareConfigControllerTest extends TestCase {
	public function testOwnerCanConfigurePasswordLinkWithoutPublicShareAuthentication(): void {
		$share = $this->createMock(IShare::class);
		$share->method('getId')->willReturn('10');
		$share->method('getShareType')->willReturn(IShare::TYPE_LINK);
		$share->method('getSharedBy')->willReturn('owner');
		$share->expects(self::never())->method('getPassword');
		$manager = $this->createMock(IManager::class);
		$manager->expects(self::exactly(2))->method('getShareByToken')->with('protected')->willReturn($share);
		$manager->expects(self::never())->method('getShareById');
		$settings = $this->createMock(ShareSettingsService::class);
		$settings->method('getByShareId')->with(10)->willReturn(null);
		$row = new ShareSettings();
		$row->setShareId(10); $row->setEnabled(1); $row->setAllowDeletions(0);
		$settings->expects(self::once())->method('upsert')->with(10, 1, 0, 'owner')->willReturn($row);
		$controller = $this->controller('owner', $manager, $settings);
		self::assertSame(200, $controller->getByToken('protected')->getStatus());
		self::assertSame(200, $controller->updateByToken('protected', 1, 0)->getStatus());
	}

	public function testForeignOwnerCannotReadOrChangeTokenSettings(): void {
		$share = $this->createMock(IShare::class);
		$share->method('getId')->willReturn('10');
		$share->method('getShareType')->willReturn(IShare::TYPE_LINK);
		$share->method('getSharedBy')->willReturn('someone-else');
		$manager = $this->createMock(IManager::class);
		$manager->method('getShareByToken')->willReturn($share);
		$settings = $this->createMock(ShareSettingsService::class);
		$settings->expects(self::never())->method('getByShareId');
		$settings->expects(self::never())->method('upsert');
		$controller = $this->controller('owner', $manager, $settings);
		self::assertSame(404, $controller->getByToken('protected')->getStatus());
		self::assertSame(404, $controller->updateByToken('protected', 1, 0)->getStatus());
	}

	private function controller(string $uid, IManager $manager, ShareSettingsService $settings): ShareConfigController {
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn($uid);
		$session = $this->createMock(IUserSession::class);
		$session->method('getUser')->willReturn($user);
		return new ShareConfigController($this->createMock(IRequest::class), $session, $manager, $settings);
	}
}
