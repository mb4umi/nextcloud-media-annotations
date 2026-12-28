<?php

declare(strict_types=1);

namespace OCA\MediaAnnotations\Controller;

use OCA\MediaAnnotations\AppInfo\Application;
use OCP\AppFramework\OCSController;
use OCA\MediaAnnotations\Service\PublicShareConfigService;
use OCA\MediaAnnotations\Settings\AdminDeclarativeSettings;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\Http;
use OCP\IAppConfig;
use OCP\IConfig;
use OCP\IRequest;
use OCP\AppFramework\Http\Attribute\UseSession;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\Share\Exceptions\ShareNotFound;
use Psr\Log\LoggerInterface;

class PublicConfigController extends OCSController {
	public function __construct(
		IRequest $request,
		private IConfig $config,
		private IAppConfig $appConfig,
		private PublicShareConfigService $publicShareConfigService,
		private LoggerInterface $logger,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	private function getAppValue(string $key, string $default = '0'): string {
		return $this->appConfig->getValueString(Application::APP_ID, $key, $default);
	}

	#[PublicPage]
	#[UseSession]
	#[NoCSRFRequired]
	public function get(): DataResponse {
		// Global defaults (legacy endpoint; kept for backwards compatibility).
		$enabled = $this->getAppValue(AdminDeclarativeSettings::CFG_ENABLE_PUBLIC_SHARE, '1') === '1';
		$allowDeletions = $this->getAppValue(AdminDeclarativeSettings::CFG_PUBLIC_SHARE_ALLOW_DELETIONS, '0') === '1';

		return new DataResponse([
			'enablePublicShareAnnotations' => $enabled,
			'allowPublicShareDeletions' => $allowDeletions,
			'canModerateAnnotations' => false,
		], Http::STATUS_OK);
	}

	#[PublicPage]
	#[UseSession]
	#[NoCSRFRequired]
	public function getForToken(string $token): DataResponse {
		try {
			$response = new DataResponse($this->publicShareConfigService->getEffectiveForToken($token), Http::STATUS_OK);
			// Public token config should not be cached (can change due to per-link overrides).
			$response->addHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
			$response->addHeader('Pragma', 'no-cache');
			$response->addHeader('Expires', '0');
			return $response;
		} catch (\InvalidArgumentException | DoesNotExistException | ShareNotFound) {
			// Avoid leaking whether a token exists.
			$response = new DataResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
			$response->addHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
			$response->addHeader('Pragma', 'no-cache');
			$response->addHeader('Expires', '0');
			return $response;
		} catch (\Throwable $e) {
			$this->logger->error('Public share configuration failed', ['exception' => $e]);
			$response = new DataResponse(['message' => 'Unable to load configuration'], Http::STATUS_INTERNAL_SERVER_ERROR);
			$response->addHeader('Cache-Control', 'no-store');
			return $response;
		}
	}
}

