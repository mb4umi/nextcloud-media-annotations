import { defineConfig, devices } from '@playwright/test'

// Optional local Docker browsers when a native engine cannot start on macOS.
// Loopback forwarding keeps the isolated Nextcloud server reachable from Docker.
const remoteBrowser = (endpoint: string | undefined) => endpoint
	? { wsEndpoint: endpoint, exposeNetwork: '<loopback>' }
	: undefined

export default defineConfig({
	testDir: './e2e',
	timeout: 45_000,
	expect: { timeout: 8_000 },
	fullyParallel: true,
	forbidOnly: Boolean(process.env.CI),
	// Use a dedicated Nextcloud user per worker to avoid session/state contention.
	// Configure users via NC_USER_POOL="u1:p1,u2:p2,..." and set PW_WORKERS accordingly.
	workers: process.env.PW_WORKERS ? Number(process.env.PW_WORKERS) : undefined,
	// Verification fails on flakes; retries are opt-in for diagnosis only.
	retries: process.env.PW_RETRIES ? Number(process.env.PW_RETRIES) : 0,
	reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'playwright-report/results.json' }]],
	use: {
		// Route-based failure/delay tests must reach the network, including Files.
		serviceWorkers: 'block',
		baseURL: process.env.NC_BASE_URL ?? 'http://localhost:8080',
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure',
		video: 'retain-on-failure',
	},
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'], connectOptions: remoteBrowser(process.env.PW_FIREFOX_WS_ENDPOINT) } },
		{ name: 'webkit', use: { ...devices['Desktop Safari'] } },
		{ name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
		{ name: 'mobile-webkit', use: { ...devices['iPhone 13'], userAgent: devices['iPhone 13'].userAgent.replace('OS 15_0', 'OS 26_4') } },
	],
})
