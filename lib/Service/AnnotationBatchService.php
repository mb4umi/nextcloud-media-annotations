<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Service;

use OCA\MediaAnnotations\Db\Annotation;
use OCA\MediaAnnotations\Db\AnnotationMapper;
use OCP\Security\ICrypto;

class AnnotationBatchService {
	private const LIMIT = 500;

	public function __construct(
		private AnnotationMapper $mapper,
		private AnnotationService $annotations,
		private ICrypto $crypto,
		private CommentMailScheduler $mail,
	) {
	}

	/** A receipt covers the exact inserted rows, including their author, text and revision. */
	private function receipt(array $created): string {
		return bin2hex($this->crypto->calculateHMAC('mediaannotations:undo:' . json_encode($created, JSON_THROW_ON_ERROR)));
	}

	public function import(int $fileId, string $version, string $uid, string $name, array $rows, ?int $durationMs): array {
		if (!$rows || !array_is_list($rows) || count($rows) > self::LIMIT || ($durationMs !== null && $durationMs <= 0)) {
			throw new \InvalidArgumentException('Invalid batch size or duration');
		}
		foreach ($rows as $i => $row) {
			$ms = $row['timestampMs'] ?? null;
			$text = $row['content'] ?? null;
			if (!is_array($row) || !is_int($ms) || $ms < 0 || $ms > 9007199254740991 || ($durationMs !== null && $ms >= $durationMs)
				|| !is_string($text) || trim($text) === '' || mb_strlen(trim($text)) > 5000
				|| str_contains($text, "\0") || count($row) !== 2) {
				throw new \InvalidArgumentException('Invalid annotation at index ' . $i);
			}
			$rows[$i]['content'] = trim($text);
		}

		$result = $this->annotations->withReviewLock($fileId, function () use ($fileId, $version, $uid, $name, $rows) {
			$seen = [];
			foreach ($this->mapper->findByFileId($fileId, false, null, $version) as $item) {
				if ($item->getParentId() === null && $item->getTimestampMs() !== null) {
					$seen[$item->getTimestampMs()][$item->getContent()] = true;
				}
			}
			$created = [];
			$skipped = [];
			foreach ($rows as $index => ['timestampMs' => $ms, 'content' => $text]) {
				if (isset($seen[$ms][$text])) {
					$skipped[] = $index;
					continue;
				}
				$seen[$ms][$text] = true;
				$created[] = $this->annotations->create($fileId, $text, $uid, $name, $ms, mediaVersion: $version, scheduleMail: false);
			}
			return [
				'ids' => array_map(static fn (Annotation $row) => $row->getId(), $created),
				'skipped' => $skipped,
				'receipt' => $created ? $this->receipt($created) : null,
			];
		});
		if ($result['ids']) $this->mail->onNewAnnotation($fileId, $uid, $result['ids'][0]);
		return $result;
	}

	public function undo(int $fileId, string $version, string $uid, array $ids, string $receipt): array {
		if (!$ids || !array_is_list($ids) || count($ids) > self::LIMIT || !$receipt) {
			throw new \InvalidArgumentException('Invalid batch receipt');
		}
		foreach ($ids as $id) {
			if (!is_int($id) || $id <= 0) throw new \InvalidArgumentException('Invalid annotation id');
		}
		return $this->annotations->withReviewLock($fileId, function () use ($fileId, $version, $uid, $ids, $receipt) {
			$wanted = array_fill_keys($ids, null);
			foreach ($this->mapper->findByFileId($fileId, false, null, $version, true) as $item) {
				if ($item->getParentId() !== null && array_key_exists($item->getParentId(), $wanted)) {
					throw new \DomainException('Imported comment has replies');
				}
				if (array_key_exists($item->getId(), $wanted) && $item->getUserId() === $uid && $item->getStatus() === 'open') {
					$wanted[$item->getId()] = $item;
				}
			}
			if (in_array(null, $wanted, true) || !hash_equals($this->receipt(array_values($wanted)), $receipt)) {
				throw new \DomainException('Import changed or invalid receipt');
			}
			$now = time();
			foreach ($wanted as $item) {
				$item->setStatus('deleted');
				$item->setUpdatedAt($now);
				$this->mapper->update($item);
			}
			return ['undone' => count($wanted)];
		});
	}
}
