<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\BackgroundJob;

use OCA\MediaAnnotations\Db\Annotation;
use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCA\MediaAnnotations\Db\CommentMailStateMapper;
use OCA\MediaAnnotations\Mail\CommentMailTemplate;
use OCA\MediaAnnotations\Service\CommentMailScheduler;
use OCA\MediaAnnotations\Service\CommentMailSettings;
use OCA\MediaAnnotations\Service\NotificationRecipientResolver;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\BackgroundJob\QueuedJob;
use OCP\Constants;
use OCP\Files\IRootFolder;
use OCP\Files\NotFoundException;
use OCP\IUserManager;
use OCP\Mail\IEmailValidator;
use OCP\Mail\IMailer;
use Psr\Log\LoggerInterface;

class CommentMailJob extends QueuedJob {
	public function __construct(
		ITimeFactory $time,
		private CommentMailStateMapper $states,
		private AnnotationMapper $annotations,
		private CommentMailScheduler $scheduler,
		private CommentMailSettings $settings,
		private NotificationRecipientResolver $recipients,
		private IUserManager $users,
		private IRootFolder $rootFolder,
		private IMailer $mailer,
		private IEmailValidator $emailValidator,
		private CommentMailTemplate $template,
		private IJobList $jobs,
		private LoggerInterface $logger,
	) {
		parent::__construct($time);
		$this->setAllowParallelRuns(false);
	}

	protected function run($argument): void {
		$fileId = (int)($argument['fileId'] ?? 0);
		$uid = (string)($argument['recipientUid'] ?? '');
		if ($fileId <= 0 || $uid === '') return;
		try {
			$this->states->withState($fileId, $uid, function (array &$state) use ($fileId, $uid): void {
				if ($state['pending_ids'] === []) return;
				if (!$this->settings->enabled()) {
					$this->clear($state);
					return;
				}
				$currentUid = $this->scheduler->recipientUid($fileId);
				if ($currentUid && $currentUid !== $uid) {
					// Settings, assignment or access changed while the digest was cooling down.
					$this->states->withState($fileId, $currentUid, function (array &$target) use ($state, $fileId, $currentUid): void {
						$target['pending_ids'] = array_values(array_unique([...$target['pending_ids'], ...$state['pending_ids']]));
						$target['pending_since'] = $target['pending_since'] ? min($target['pending_since'], $state['pending_since']) : $state['pending_since'];
						$this->schedule($fileId, $currentUid, max($this->time->getTime() + 300, $target['last_sent_at'] + $this->settings->cooldownSeconds()));
					});
					$this->clear($state);
					return;
				}
				$user = $currentUid ? $this->users->get($uid) : null;
				$email = $user?->getEMailAddress();
				if (!$user || !$user->isEnabled() || !$email || !$this->emailValidator->isValid($email) || !$this->settings->allowsMail($uid)) {
					$this->clear($state);
					return;
				}
				$nodes = $this->rootFolder->getUserFolder($uid)->getById($fileId);
				$file = null;
				foreach ($nodes as $node) {
					if (($node->getPermissions() & Constants::PERMISSION_READ) !== 0 && $node->getType() === 'file') {
						$file = $node;
						break;
					}
				}
				if ($file === null) {
					$this->clear($state);
					return;
				}
				$due = $state['last_sent_at'] + $this->settings->cooldownSeconds();
				if ($state['last_sent_at'] > 0 && $due > $this->time->getTime()) {
					$this->schedule($fileId, $uid, $due);
					return;
				}
				$owner = $this->recipients->getFileOwnerUid($fileId);
				$comments = array_values(array_filter($this->annotations->findMailComments($fileId, $state['pending_ids']),
					fn (Annotation $comment) => $comment->getUserId() !== $owner && $comment->getUserId() !== $uid));
				if ($comments === []) {
					$this->clear($state);
					return;
				}
				try {
					$message = $this->mailer->createMessage();
					$message->setTo([$email => $user->getDisplayName()]);
					$message->useTemplate($this->template->build($user, $fileId, $file->getName(), $comments, $this->settings->cooldownSeconds()));
					if ($this->mailer->send($message) !== []) throw new \RuntimeException('Comment digest recipient rejected');
				} catch (\Throwable $e) {
					$this->retry($state, $fileId, $uid, $e);
					return;
				}
				$state['last_sent_at'] = $this->time->getTime();
				$this->clear($state);
			});
		} catch (NotFoundException) {
			$this->states->withState($fileId, $uid, function (array &$state): void { $this->clear($state); });
		} catch (\Throwable $e) {
			$this->logger->warning('Unable to process comment email digest', ['exception' => $e, 'fileId' => $fileId]);
			$this->states->withState($fileId, $uid, function (array &$state) use ($fileId, $uid, $e): void {
				$this->retry($state, $fileId, $uid, $e);
			});
		}
	}

	private function clear(array &$state): void {
		$state['pending_ids'] = [];
		$state['pending_since'] = 0;
		$state['attempts'] = 0;
	}

	private function retry(array &$state, int $fileId, string $uid, \Throwable $e): void {
		$state['attempts']++;
		$this->logger->warning('Unable to send comment email digest', ['exception' => $e, 'fileId' => $fileId, 'attempt' => $state['attempts']]);
		if ($state['attempts'] >= 3) {
			$this->clear($state);
		} else {
			$this->schedule($fileId, $uid, $this->time->getTime() + 300);
		}
	}

	private function schedule(int $fileId, string $uid, int $due): void {
		$this->jobs->scheduleAfter(self::class, $due, ['fileId' => $fileId, 'recipientUid' => $uid]);
	}
}
