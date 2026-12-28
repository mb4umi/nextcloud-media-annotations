<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Service;

use OCA\MediaAnnotations\Service\ShareTokenResolver;
use OCP\Constants;
use OCP\Files\File;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;
use Test\TestCase;

final class ShareTokenResolverTest extends TestCase {

	public function testResolveRejectsPasswordProtectedShare(): void {
		$share = $this->createMock(IShare::class);
		$share->method('getShareType')->willReturn(IShare::TYPE_LINK);
		$share->method('getPassword')->willReturn('pw');

		$file = $this->createMock(File::class);
		$file->method('getEtag')->willReturn('test-etag');
		$file->method('getId')->willReturn(123);
		$share->method('getNode')->willReturn($file);

		$share->method('getId')->willReturn('10');
		$share->method('getPermissions')->willReturn(Constants::PERMISSION_READ);

		$mgr = $this->createMock(IShareManager::class);
		$mgr->method('getShareByToken')->with('t')->willReturn($share);

		$resolver = new ShareTokenResolver($mgr, $this->createMock(\OCP\ISession::class));

		$this->expectException(\InvalidArgumentException::class);
		$resolver->resolveFileId('t');
	}

	public function testResolveRejectsExpiredShare(): void {
		$share = $this->createMock(IShare::class);
		$share->method('getShareType')->willReturn(IShare::TYPE_LINK);
		$share->method('getPassword')->willReturn(null);
		$share->method('getExpirationDate')->willReturn(new \DateTimeImmutable('@1'));

		$file = $this->createMock(File::class);
		$file->method('getEtag')->willReturn('test-etag');
		$file->method('getId')->willReturn(123);
		$share->method('getNode')->willReturn($file);

		$share->method('getId')->willReturn('10');
		$share->method('getPermissions')->willReturn(Constants::PERMISSION_READ);

		$mgr = $this->createMock(IShareManager::class);
		$mgr->method('getShareByToken')->with('t')->willReturn($share);

		$resolver = new ShareTokenResolver($mgr, $this->createMock(\OCP\ISession::class));

		$this->expectException(\InvalidArgumentException::class);
		$resolver->resolveFileId('t');
	}

	public function testResolveAcceptsEmailShareType(): void {
		$share = $this->createMock(IShare::class);
		$share->method('getShareType')->willReturn(IShare::TYPE_EMAIL);
		$share->method('getPassword')->willReturn(null);
		$share->method('getExpirationDate')->willReturn(null);

		$file = $this->createMock(File::class);
		$file->method('getEtag')->willReturn('test-etag');
		$file->method('getId')->willReturn(123);
		$share->method('getNode')->willReturn($file);

		$share->method('getId')->willReturn('10');
		$share->method('getPermissions')->willReturn(Constants::PERMISSION_READ);

		$mgr = $this->createMock(IShareManager::class);
		$mgr->method('getShareByToken')->with('t')->willReturn($share);

		$resolver = new ShareTokenResolver($mgr, $this->createMock(\OCP\ISession::class));
		$out = $resolver->resolveFileId('t');

		self::assertSame(123, $out['fileId']);
		self::assertSame(Constants::PERMISSION_READ, $out['permissions']);
		self::assertSame(10, $out['shareId']);
	}
	public function testProtectedLinkRequiresCurrentTokenPasswordHashInSession(): void {
		foreach ([null, 'invalid-json', '[]', '{"other":"hash"}', '{"t":"old-hash"}', '{"t":"hash"}'] as $raw) {
			$share = $this->createMock(IShare::class);
			$share->method('getShareType')->willReturn(IShare::TYPE_LINK);
			$share->method('getPassword')->willReturn('hash');
			$file = $this->createMock(File::class);
		$file->method('getEtag')->willReturn('test-etag');
			$file->method('getId')->willReturn(123);
			$share->method('getNode')->willReturn($file);
			$share->method('getId')->willReturn('10');
			$share->method('getPermissions')->willReturn(Constants::PERMISSION_READ);
			$manager = $this->createMock(IShareManager::class);
			$manager->method('getShareByToken')->willReturn($share);
			$session = $this->createMock(\OCP\ISession::class);
			$session->method('get')->with(\OCP\AppFramework\PublicShareController::DAV_AUTHENTICATED_FRONTEND)->willReturn($raw);
			$resolver = new ShareTokenResolver($manager, $session);
			try {
				$result = $resolver->resolveFileId('t');
				self::assertSame('{"t":"hash"}', $raw);
				self::assertSame(123, $result['fileId']);
			} catch (\InvalidArgumentException) {
				self::assertNotSame('{"t":"hash"}', $raw);
			}
		}
	}

	/**
	 * Nextcloud 33 stores the password *hash* keyed by token in the frontend session
	 * (PublicShareController::storeTokenSession/validateTokenSession). Pinning this
	 * stops a future "fix" from swapping the strict hash comparison for
	 * password_verify(), which would reject every password-protected share.
	 */
	public function testStoredPasswordHashInSessionAuthenticates(): void {
		$hash = password_hash('correct-horse', PASSWORD_DEFAULT);
		$resolver = $this->resolverWithSession($hash, json_encode(['t' => $hash]));
		$out = $resolver->resolveFileId('t');
		self::assertSame(123, $out['fileId']);
	}

	public function testPlaintextPasswordInSessionIsRejected(): void {
		$hash = password_hash('correct-horse', PASSWORD_DEFAULT);
		$resolver = $this->resolverWithSession($hash, json_encode(['t' => 'correct-horse']));
		$this->expectException(\InvalidArgumentException::class);
		$resolver->resolveFileId('t');
	}

	private function resolverWithSession(string $passwordHash, string $sessionRaw): ShareTokenResolver {
		$share = $this->createMock(IShare::class);
		$share->method('getShareType')->willReturn(IShare::TYPE_LINK);
		$share->method('getPassword')->willReturn($passwordHash);
		$share->method('getExpirationDate')->willReturn(null);
		$file = $this->createMock(File::class);
		$file->method('getEtag')->willReturn('test-etag');
		$file->method('getId')->willReturn(123);
		$share->method('getNode')->willReturn($file);
		$share->method('getId')->willReturn('10');
		$share->method('getPermissions')->willReturn(Constants::PERMISSION_READ);
		$manager = $this->createMock(IShareManager::class);
		$manager->method('getShareByToken')->willReturn($share);
		$session = $this->createMock(\OCP\ISession::class);
		$session->method('get')->with(\OCP\AppFramework\PublicShareController::DAV_AUTHENTICATED_FRONTEND)->willReturn($sessionRaw);
		return new ShareTokenResolver($manager, $session);
	}

}

