<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Service;

use OCA\MediaAnnotations\Db\MediaStatusMapper;
use OCA\MediaAnnotations\Service\NotificationRecipientResolver;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUser;
use OCP\IUserManager;
use Test\TestCase;

final class NotificationRecipientResolverTest extends TestCase {
	public function testRemovedReviewerAndRevokedReadAccessFallBackToOwner(): void {
		foreach ([[false, 1, 'owner'], [true, 0, 'owner'], [true, 1, 'reviewer']] as [$exists, $permissions, $expected]) {
			$owner = $this->createMock(IUser::class);
			$owner->method('getUID')->willReturn('owner');
			$file = $this->createMock(File::class);
			$file->method('getOwner')->willReturn($owner);
			$file->method('getPermissions')->willReturn($permissions);
			$folder = $this->createMock(Folder::class);
			$folder->method('getById')->willReturn([$file]);
			$root = $this->createMock(IRootFolder::class);
			$root->method('getUserFolder')->willReturn($folder);
			$root->method('getById')->willReturn([$file]);
			$root->method('getFirstNodeById')->willReturn($file);
			$statuses = $this->createMock(MediaStatusMapper::class);
			$statuses->method('latestEditor')->willReturn('reviewer');
			$users = $this->createMock(IUserManager::class);
			$users->method('userExists')->willReturn($exists);
			self::assertSame($expected, (new NotificationRecipientResolver($root, $statuses, $users))->getReviewRecipientUid(42));
		}
	}
}
