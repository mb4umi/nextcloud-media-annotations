<?php

declare(strict_types=1);
namespace OCA\MediaAnnotations\Service;

use OCP\Files\Node;

/** The server ETag identifies the content being reviewed, including overwritten files. */
class MediaVersion {
	/**
	 * Version of the node, or null when it carries no ETag and therefore cannot be
	 * versioned. Callers that must answer a request use this and pick their own
	 * failure mode; `of()` stays strict for callers that treat it as impossible.
	 */
	public static function tryOf(Node $node): ?string {
		$etag = $node->getEtag();
		if ($etag === null || $etag === '') return null;
		return hash('sha256', $etag);
	}

	public static function of(Node $node): string {
		$version = self::tryOf($node);
		if ($version === null) throw new \InvalidArgumentException('File version unavailable');
		return $version;
	}
}
