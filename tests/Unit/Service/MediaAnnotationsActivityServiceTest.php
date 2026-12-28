<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Service;

use OCA\MediaAnnotations\Activity\CommentSetting;
use OCA\MediaAnnotations\Service\MediaAnnotationsActivityService;
use OCA\MediaAnnotations\Service\NotificationRecipientResolver;
use OCP\Activity\IEvent;
use OCP\Activity\IManager;
use OCP\App\IAppManager;
use OCP\IL10N;
use Psr\Log\LoggerInterface;
use Test\TestCase;

final class MediaAnnotationsActivityServiceTest extends TestCase {
	public function testCommentActivityDoesNotScheduleASecondEmail(): void {
		$app = $this->createMock(IAppManager::class);
		$app->method('isEnabledForUser')->willReturn(true);
		$recipients = $this->createMock(NotificationRecipientResolver::class);
		$recipients->method('getFileOwnerUid')->willReturn('owner');
		$manager = $this->createMock(IManager::class);
		$event = $this->createMock(IEvent::class);
		$manager->method('generateEvent')->willReturn($event);
		$setting = new CommentSetting($this->createMock(IL10N::class));
		self::assertFalse($setting->canChangeMail());
		self::assertFalse($setting->isDefaultEnabledMail());
		$manager->expects(self::once())->method('bulkPublish')->with($event, ['owner'], $setting);
		$manager->expects(self::never())->method('publish');
		(new MediaAnnotationsActivityService($app, $manager, $recipients, $this->createMock(LoggerInterface::class), $setting))->annotationCreated(1, 'Alice', 'alice');
	}
}
