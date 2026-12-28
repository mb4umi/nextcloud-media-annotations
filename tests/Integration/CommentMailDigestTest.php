<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Integration;

use OCA\MediaAnnotations\BackgroundJob\CommentMailJob;
use OCA\MediaAnnotations\Db\Annotation;
use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCA\MediaAnnotations\Db\CommentMailStateMapper;
use OCA\MediaAnnotations\Mail\CommentMailTemplate;
use OCA\MediaAnnotations\Service\AnnotationService;
use OCA\MediaAnnotations\Service\CommentMailScheduler;
use OCA\MediaAnnotations\Service\CommentMailSettings;
use OCA\MediaAnnotations\Service\NotificationRecipientResolver;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IDBConnection;
use OCP\IUser;
use OCP\IUserManager;
use OCP\Mail\IEMailTemplate;
use OCP\Mail\IEmailValidator;
use OCP\Mail\IMailer;
use OCP\Mail\IMessage;
use OCP\Server;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\MockObject\MockObject;
use Psr\Log\LoggerInterface;
use Test\TestCase;

#[Group('DB')]
final class CommentMailDigestTest extends TestCase {
	private IDBConnection $db;
	private AnnotationMapper $annotations;
	private CommentMailStateMapper $states;
	private CommentMailScheduler $scheduler;
	private CommentMailJob $job;
	private CommentMailSettings&MockObject $settings;
	private NotificationRecipientResolver&MockObject $recipients;
	private IMailer&MockObject $mailer;
	private IUser&MockObject $user;
	private LoggerInterface&MockObject $logger;
	private CommentMailTemplate&MockObject $template;
	private int $fileId;
	private int $now = 2000000;
	private string $recipient = 'owner';
	private bool $enabled = true;
	private bool $allowsMail = true;
	private string $email = 'recipient@example.com';
	private array $scheduled = [];
	private array $digests = [];

	protected function setUp(): void {
		parent::setUp();
		$this->db = Server::get(IDBConnection::class);
		$this->fileId = random_int(1000000000, 2000000000);
		$this->annotations = new AnnotationMapper($this->db);
		$this->states = new CommentMailStateMapper($this->db);
		$this->settings = $this->createMock(CommentMailSettings::class);
		$this->settings->method('enabled')->willReturnCallback(fn () => $this->enabled);
		$this->settings->method('allowsMail')->willReturnCallback(fn () => $this->allowsMail);
		$this->settings->method('cooldownSeconds')->willReturn(86400);
		$this->settings->method('recipientMode')->willReturnCallback(fn () => $this->recipient === 'owner' ? 'owner' : 'reviewer');
		$this->recipients = $this->createMock(NotificationRecipientResolver::class);
		$this->recipients->method('getFileOwnerUid')->willReturn('owner');
		$this->recipients->method('getReviewRecipientUid')->willReturnCallback(fn () => $this->recipient);
		$time = $this->createMock(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn () => $this->now);
		$jobs = $this->createMock(IJobList::class);
		$jobs->method('scheduleAfter')->willReturnCallback(function ($class, $due, $argument): void {
			$this->scheduled[] = [$class, $due, $argument];
		});
		$this->logger = $this->createMock(LoggerInterface::class);
		$this->scheduler = new CommentMailScheduler($this->annotations, $this->states, $this->recipients, $this->settings, $jobs, $time, $this->logger);
		$this->user = $this->createMock(IUser::class);
		$this->user->method('getUID')->willReturnCallback(fn () => $this->recipient);
		$this->user->method('getDisplayName')->willReturn('Recipient');
		$this->user->method('isEnabled')->willReturn(true);
		$this->user->method('getEMailAddress')->willReturnCallback(fn () => $this->email);
		$users = $this->createMock(IUserManager::class);
		$users->method('get')->willReturn($this->user);
		$file = $this->createMock(File::class);
		$file->method('getPermissions')->willReturn(1);
		$file->method('getType')->willReturn('file');
		$file->method('getName')->willReturn('Review.mp4');
		$folder = $this->createMock(Folder::class);
		$folder->method('getById')->willReturn([$file]);
		$root = $this->createMock(IRootFolder::class);
		$root->method('getUserFolder')->willReturn($folder);
		$this->mailer = $this->createMock(IMailer::class);
		$message = $this->createMock(IMessage::class);
		$this->mailer->method('createMessage')->willReturn($message);
		$validator = $this->createMock(IEmailValidator::class);
		$validator->method('isValid')->willReturnCallback(fn ($email) => $email === 'recipient@example.com');
		$this->template = $this->createMock(CommentMailTemplate::class);
		$this->template->method('build')->willReturnCallback(function ($user, $fileId, $name, $comments): IEMailTemplate {
			$this->digests[] = [$user->getUID(), array_map(fn ($comment) => $comment->getId(), $comments)];
			return $this->createMock(IEMailTemplate::class);
		});
		$this->job = new CommentMailJob($time, $this->states, $this->annotations, $this->scheduler, $this->settings, $this->recipients, $users, $root, $this->mailer, $validator, $this->template, $jobs, $this->logger);
	}

	protected function tearDown(): void {
		$this->annotations->deleteByFileId($this->fileId);
		$qb = $this->db->getQueryBuilder();
		$qb->delete('ma_comment_mail_state')->where($qb->expr()->eq('file_id', $qb->createNamedParameter($this->fileId)))->executeStatement();
		parent::tearDown();
	}

	private function comment(?string $actor = 'alice', ?string $shareToken = null): Annotation {
		$comment = new Annotation();
		$comment->setFileId($this->fileId);
		$comment->setUserId($actor);
		$comment->setAuthorName($actor ?? 'Guest');
		$comment->setContent("First line\nSecond line");
		$comment->setCreatedAt($this->now);
		$comment->setUpdatedAt($this->now);
		$comment->setShareToken($shareToken);
		$comment = $this->annotations->insert($comment);
		$this->scheduler->onNewAnnotation($this->fileId, $actor, $comment->getId());
		return $comment;
	}

	private function runJob(string $uid = 'owner'): void {
		(new \ReflectionMethod($this->job, 'run'))->invoke($this->job, ['fileId' => $this->fileId, 'recipientUid' => $uid]);
	}

	private function state(string $uid = 'owner'): array {
		return $this->states->withState($this->fileId, $uid, static fn (array &$state) => $state);
	}

	public function testFirstCommentIsAsynchronousAndCooldownStartsAtSend(): void {
		$first = $this->comment();
		self::assertCount(1, $this->scheduled);
		self::assertSame([], $this->digests);
		$this->mailer->expects(self::once())->method('send')->willReturn([]);
		$this->now += 7200; // Worker ran late: cooldown starts here, not two hours ago.
		$this->runJob();
		self::assertSame([['owner', [$first->getId()]]], $this->digests);
		self::assertSame($this->now, $this->state()['last_sent_at']);
		self::assertSame(0, $this->state()['pending_count']);
		$this->now += 100;
		$this->comment();
		self::assertSame([], $this->state()['pending_ids']);
		$this->now += 86400;
		$returned = $this->comment();
		self::assertSame([$returned->getId()], $this->state()['pending_ids']);
	}

	public function testNewCommentersAreBatchedUntilCooldownExpires(): void {
		$this->comment();
		$this->mailer->expects(self::exactly(2))->method('send')->willReturn([]);
		$this->runJob();
		$sentAt = $this->now;
		$this->now += 3600;
		$second = $this->comment('bob');
		$third = $this->comment('carol');
		$this->runJob();
		self::assertCount(1, $this->digests);
		self::assertSame($sentAt + 86400, $this->scheduled[array_key_last($this->scheduled)][1]);
		$this->now = $sentAt + 86400;
		$this->runJob();
		self::assertSame(['owner', [$second->getId(), $third->getId()]], $this->digests[1]);
	}

	public function testOwnerAnonymousAndTokenCommentsNeverTrigger(): void {
		$this->mailer->expects(self::never())->method('send');
		$this->comment('owner');
		$this->comment(null);
		$this->comment('alice', 'public-token');
		self::assertSame([], $this->scheduled);
		$this->runJob();
	}

	public function testReviewerModeAndRevokedReviewerFallbackPreserveOwnerCooldown(): void {
		$this->comment('alice');
		$this->mailer->expects(self::exactly(2))->method('send')->willReturn([]);
		$this->runJob();
		$ownerSentAt = $this->now;
		$this->recipient = 'reviewer';
		$this->now += 3600;
		$this->comment('bob');
		$this->runJob('reviewer');
		self::assertSame('reviewer', $this->digests[1][0]);
		$this->comment('carol');
		$this->recipient = 'owner'; // Resolver falls back after access/assignment changes.
		$this->runJob('reviewer');
		self::assertSame([], $this->state('reviewer')['pending_ids']);
		self::assertSame(1, $this->state()['pending_count']);
		$this->runJob();
		self::assertSame($ownerSentAt + 86400, $this->scheduled[array_key_last($this->scheduled)][1]);
		self::assertCount(2, $this->digests);
	}

	public function testMailOptOutWhilePendingDiscardsTheDigest(): void {
		$this->comment();
		$this->allowsMail = false;
		$this->mailer->expects(self::never())->method('send');
		$this->runJob();
		self::assertSame([], $this->state()['pending_ids']);
	}

	public function testInvalidEmailIsSkippedWithoutRetry(): void {
		$this->comment();
		$this->email = 'invalid';
		$this->mailer->expects(self::never())->method('send');
		$this->runJob();
		self::assertSame(0, $this->state()['pending_count']);
	}

	public function testSmtpFailureKeepsPendingThenDiscardsAfterThreeAttempts(): void {
		$comment = $this->comment();
		$this->mailer->expects(self::exactly(3))->method('send')->willThrowException(new \RuntimeException('SMTP offline'));
		$this->logger->expects(self::exactly(3))->method('warning');
		$this->runJob();
		self::assertSame([$comment->getId()], $this->state()['pending_ids']);
		self::assertSame(1, $this->state()['attempts']);
		self::assertSame(0, $this->state()['last_sent_at']);
		$this->now += 300;
		$this->runJob();
		$this->now += 300;
		$this->runJob();
		self::assertSame([], $this->state()['pending_ids']);
		self::assertSame(0, $this->state()['last_sent_at']);
	}

	public function testDeletedCommentsAndTheirHistoryAreHandledSeparately(): void {
		$comment = $this->comment();
		$comment->setStatus('deleted');
		$this->annotations->update($comment);
		$this->now += 1;
		$this->comment();
		$this->mailer->expects(self::never())->method('send');
		$this->runJob();
		self::assertSame([], $this->digests);
		self::assertSame([], $this->state()['pending_ids']);
	}

	public function testAnnotationServiceSchedulesOnlyAfterInsertAndPublicRepliesStayExcluded(): void {
		$service = new AnnotationService($this->annotations, $this->db, $this->scheduler);
		$internal = $service->create($this->fileId, 'Internal', 'alice', 'Alice');
		self::assertSame([$internal->getId()], $this->state()['pending_ids']);
		$public = $service->create($this->fileId, 'Public', null, 'Guest', shareToken: 'token');
		$service->create($this->fileId, 'Reply', 'bob', 'Bob', parentId: $public->getId());
		self::assertSame([$internal->getId()], $this->state()['pending_ids']);
	}

	public function testDisabledDigestDropsPendingAndDoesNotQueueNewComments(): void {
		$this->comment();
		$this->enabled = false;
		$this->comment('bob');
		self::assertCount(1, $this->scheduled);
		$this->mailer->expects(self::never())->method('send');
		$this->runJob();
		self::assertSame([], $this->state()['pending_ids']);
	}

	public function testRetryCanRecoverAndDuplicateWorkerDoesNotSendAgain(): void {
		$this->comment();
		$attempts = 0;
		$this->mailer->expects(self::exactly(2))->method('send')->willReturnCallback(static function () use (&$attempts): array {
			if (++$attempts === 1) throw new \RuntimeException('SMTP temporarily offline');
			return [];
		});
		$this->runJob();
		$this->now += 300;
		$this->runJob();
		self::assertSame($this->now, $this->state()['last_sent_at']);
		self::assertSame(0, $this->state()['attempts']);
		$this->runJob();
	}

	public function testQueuedJobRemovesItselfEvenWhenRecipientHasNoEmail(): void {
		$this->comment();
		$this->email = '';
		$this->job->setArgument(['fileId' => $this->fileId, 'recipientUid' => 'owner']);
		$this->job->setId('123');
		$jobs = $this->createMock(IJobList::class);
		$jobs->expects(self::once())->method('removeById')->with('123');
		$this->mailer->expects(self::never())->method('send');
		$this->job->start($jobs);
		self::assertSame([], $this->state()['pending_ids']);
	}

	public function testRejectedRecipientIsRetriedLikeAnSmtpException(): void {
		$this->comment();
		$this->mailer->expects(self::once())->method('send')->willReturn(['recipient@example.com']);
		$this->runJob();
		self::assertSame(1, $this->state()['attempts']);
		self::assertSame(1, $this->state()['pending_count']);
		self::assertSame(0, $this->state()['last_sent_at']);
	}

	public function testSchedulingFailureDoesNotUndoTheSavedComment(): void {
		$jobs = $this->createMock(IJobList::class);
		$jobs->method('scheduleAfter')->willThrowException(new \RuntimeException('Queue unavailable'));
		$scheduler = new CommentMailScheduler($this->annotations, $this->states, $this->recipients, $this->settings, $jobs, $this->createMock(ITimeFactory::class), $this->logger);
		$this->logger->expects(self::once())->method('warning');
		$service = new AnnotationService($this->annotations, $this->db, $scheduler);
		$comment = $service->create($this->fileId, 'Saved despite queue failure', 'alice', 'Alice');
		self::assertSame('Saved despite queue failure', $this->annotations->findById($comment->getId())->getContent());
	}
}
