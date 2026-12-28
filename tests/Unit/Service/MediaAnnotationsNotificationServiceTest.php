<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Service;

use OCA\MediaAnnotations\Service\MediaAnnotationsNotificationService;
use OCA\MediaAnnotations\Service\NotificationRecipientResolver;
use OCP\Notification\IManager;
use Psr\Log\LoggerInterface;
use PHPUnit\Framework\TestCase;

final class MediaAnnotationsNotificationServiceTest extends TestCase {
	public function testRecipientFailureDoesNotInvalidatePersistedChanges(): void {
		$resolver = $this->createMock(NotificationRecipientResolver::class);
		$resolver->expects(self::exactly(2))->method('getReviewRecipientUid')->willThrowException(new \RuntimeException('Lookup failed'));
		$manager = $this->createMock(IManager::class);
		$manager->expects(self::never())->method('createNotification');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects(self::exactly(2))->method('warning');
		$service = new MediaAnnotationsNotificationService($manager, $resolver, $logger);
		$service->notifyAnnotationCreated(1, 2, null, 'Guest');
		$service->notifyStatusChanged(1, 'approved', 'editor');
	}
}
