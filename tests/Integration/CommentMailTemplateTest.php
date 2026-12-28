<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Integration;

use OCA\MediaAnnotations\Db\Annotation;
use OCA\MediaAnnotations\Mail\CommentMailTemplate;
use OCP\IConfig;
use OCP\IURLGenerator;
use OCP\IUser;
use OCP\L10N\IFactory;
use OCP\Mail\IMailer;
use OCP\Server;
use Test\TestCase;

final class CommentMailTemplateTest extends TestCase {
	public function testNativeTemplateLocalizesEscapesTruncatesAndLinksToTheReview(): void {
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('recipient');
		$config = $this->createMock(IConfig::class);
		$config->method('getUserValue')->willReturnCallback(static fn ($uid, $app, $key) => $key === 'lang' ? 'de' : 'Europe/Berlin');
		$builder = new CommentMailTemplate(Server::get(IMailer::class), Server::get(IFactory::class), Server::get(IURLGenerator::class), $config);
		$comment = new Annotation();
		$comment->setAuthorName('<script>Author</script>');
		$comment->setContent(str_repeat('ä', 130) . "\nSECRET SECOND LINE");
		$comment->setCreatedAt(1795165200);
		$comment->setMediaVersion('abcdef1234567890');
		$template = $builder->build($user, 42, 'Review <video>.mp4', [$comment], 86400);
		self::assertSame('Neuer Kommentar zu „Review <video>.mp4“', $template->renderSubject());
		$html = $template->renderHtml();
		$text = $template->renderText();
		self::assertStringNotContainsString('<script>Author</script>', $html);
		self::assertStringContainsString('&lt;script&gt;Author&lt;/script&gt;', $html);
		self::assertStringNotContainsString('SECRET SECOND LINE', $text);
		self::assertStringContainsString(str_repeat('ä', 119) . '…', $text);
		self::assertStringNotContainsString(str_repeat('ä', 120), $text);
		self::assertStringContainsString('abcdef123456', $text);
		self::assertStringContainsString('/f/42?opendetails=true', $text);
		self::assertStringContainsString('Im Review öffnen', $text);
		self::assertStringContainsString('24 Stunden', $text);
		$batch = $builder->build($user, 42, 'Review.mp4', [$comment, $comment, $comment], 3600);
		self::assertSame('3 neue Kommentare zu „Review.mp4“', $batch->renderSubject());
	}
}
