<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Mail;

use OCA\MediaAnnotations\Db\Annotation;
use OCP\IConfig;
use OCP\IURLGenerator;
use OCP\IUser;
use OCP\L10N\IFactory;
use OCP\Mail\IEMailTemplate;
use OCP\Mail\IMailer;

class CommentMailTemplate {
	public function __construct(
		private IMailer $mailer,
		private IFactory $l10nFactory,
		private IURLGenerator $urlGenerator,
		private IConfig $config,
	) {
	}

	/** @param Annotation[] $comments */
	public function build(IUser $recipient, int $fileId, string $fileName, array $comments, int $cooldownSeconds): IEMailTemplate {
		$language = $this->config->getUserValue($recipient->getUID(), 'core', 'lang', '');
		$l10n = $this->l10nFactory->get('mediaannotations', $language ?: null);
		$template = $this->mailer->createEMailTemplate('mediaannotations.comment_digest');
		$subject = $l10n->n('New comment on “%s”', '%n new comments on “%s”', count($comments), [$fileName]);
		$template->setSubject($subject);
		$template->addHeader();
		$template->addHeading($subject);
		$template->addBodyText($fileName);
		try {
			$timezone = new \DateTimeZone($this->config->getUserValue($recipient->getUID(), 'core', 'timezone', 'UTC'));
		} catch (\Exception) {
			$timezone = new \DateTimeZone('UTC');
		}
		foreach ($comments as $comment) {
			$date = (new \DateTimeImmutable('@' . $comment->getCreatedAt()))->setTimezone($timezone)->format('Y-m-d H:i T');
			$meta = $comment->getAuthorName() . ' · ' . $date;
			if ($comment->getMediaVersion() !== 'legacy') $meta .= ' · ' . $l10n->t('Version: %s', [substr($comment->getMediaVersion(), 0, 12)]);
			$line = preg_split('/\R/u', $comment->getContent(), 2)[0];
			$line = mb_strlen($line) > 120 ? mb_substr($line, 0, 119) . '…' : $line;
			// The native template escapes both the excerpt and author metadata.
			$template->addBodyListItem($line, $meta);
		}
		$template->addBodyButton($l10n->t('Open in review'), $this->urlGenerator->getAbsoluteURL($this->urlGenerator->linkToRoute('files.viewcontroller.showFile', ['fileid' => $fileId])) . '?opendetails=true');
		$template->addFooter($l10n->n('At most one comment digest per file every hour.', 'At most one comment digest per file every %n hours.', (int)($cooldownSeconds / 3600)));
		return $template;
	}
}
