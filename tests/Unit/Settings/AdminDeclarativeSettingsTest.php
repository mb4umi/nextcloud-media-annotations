<?php
declare(strict_types=1);

namespace OCA\MediaAnnotations\Tests\Unit\Settings;

use OCA\MediaAnnotations\Settings\AdminDeclarativeSettings;
use OCA\MediaAnnotations\Settings\CommentMailDeclarativeSettings;
use OCA\MediaAnnotations\Settings\PublicShareDeclarativeSettings;
use OCP\IAppConfig;
use OCP\IL10N;
use OCP\IUser;
use Test\TestCase;

final class AdminDeclarativeSettingsTest extends TestCase {
	public function testNumericCheckboxValuesArePersistedAsStrings(): void {
		$formsByField = [
			AdminDeclarativeSettings::CFG_ENABLE_PUBLIC_SHARE => PublicShareDeclarativeSettings::class,
			AdminDeclarativeSettings::CFG_PUBLIC_SHARE_ALLOW_DELETIONS => PublicShareDeclarativeSettings::class,
			AdminDeclarativeSettings::CFG_COMMENT_MAIL_ENABLED => CommentMailDeclarativeSettings::class,
		];
		foreach ($formsByField as $field => $formClass) {
			foreach ([0, 1] as $value) {
				$config = $this->createMock(IAppConfig::class);
				$config->expects(self::once())->method('setValueString')->with('mediaannotations', $field, (string)$value);
				(new $formClass($config, $this->createMock(IL10N::class)))->setValue($field, $value, $this->createMock(IUser::class));
			}
		}
	}

	public function testDefaultsAndSavedDisableAreReadConsistently(): void {
		$config = $this->createMock(IAppConfig::class);
		$config->method('getValueString')->willReturnCallback(static fn (string $app, string $key, string $default) => $default);
		$l10n = $this->createMock(IL10N::class);
		$publicShare = new PublicShareDeclarativeSettings($config, $l10n);
		$commentMail = new CommentMailDeclarativeSettings($config, $l10n);
		$user = $this->createMock(IUser::class);
		self::assertTrue($publicShare->getValue(AdminDeclarativeSettings::CFG_ENABLE_PUBLIC_SHARE, $user));
		self::assertFalse($publicShare->getValue(AdminDeclarativeSettings::CFG_PUBLIC_SHARE_ALLOW_DELETIONS, $user));
		self::assertTrue($commentMail->getValue(AdminDeclarativeSettings::CFG_COMMENT_MAIL_ENABLED, $user));
		self::assertSame(24, $commentMail->getValue(AdminDeclarativeSettings::CFG_COMMENT_MAIL_COOLDOWN_HOURS, $user));
		self::assertSame('owner', $commentMail->getValue(AdminDeclarativeSettings::CFG_COMMENT_MAIL_RECIPIENT, $user));
		$saved = $this->createMock(IAppConfig::class);
		$saved->method('getValueString')->willReturn('0');
		self::assertFalse((new PublicShareDeclarativeSettings($saved, $l10n))->getValue(AdminDeclarativeSettings::CFG_ENABLE_PUBLIC_SHARE, $user));
	}

	public function testDigestSettingsPersistTypedValuesAsStrings(): void {
		$config = $this->createMock(IAppConfig::class);
		$writes = [];
		$config->method('setValueString')->willReturnCallback(static function ($app, $key, $value) use (&$writes): bool { $writes[$key] = $value; return true; });
		$form = new CommentMailDeclarativeSettings($config, $this->createMock(IL10N::class));
		$user = $this->createMock(IUser::class);
		$form->setValue(AdminDeclarativeSettings::CFG_COMMENT_MAIL_RECIPIENT, 'reviewer', $user);
		$form->setValue(AdminDeclarativeSettings::CFG_COMMENT_MAIL_COOLDOWN_HOURS, '168', $user);
		self::assertSame(['comment_mail_recipient' => 'reviewer', 'comment_mail_cooldown_hours' => '168'], $writes);
	}

	public function testInvalidDigestSettingsAreRejected(): void {
		$config = $this->createMock(IAppConfig::class);
		$config->expects(self::never())->method('setValueString');
		$form = new CommentMailDeclarativeSettings($config, $this->createMock(IL10N::class));
		$user = $this->createMock(IUser::class);
		foreach ([0, 169, -1, '1.5', true, [], 'nonsense'] as $value) {
			try {
				$form->setValue(AdminDeclarativeSettings::CFG_COMMENT_MAIL_COOLDOWN_HOURS, $value, $user);
				self::fail('Invalid hours accepted');
			} catch (\InvalidArgumentException) {
			}
		}
		$this->expectException(\InvalidArgumentException::class);
		$form->setValue(AdminDeclarativeSettings::CFG_COMMENT_MAIL_RECIPIENT, 'admin', $user);
	}
}
