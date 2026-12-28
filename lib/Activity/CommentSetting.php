<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Activity;

/** Keep comment activities in the stream; the digest owns their email delivery. */
class CommentSetting extends Setting {
	public function canChangeMail(): bool {
		return false;
	}

	public function isDefaultEnabledMail(): bool {
		return false;
	}
}
