import { chromium } from 'playwright'

function env(name, fallback = undefined) {
	const v = process.env[name]
	return v === undefined || v === '' ? fallback : v
}

function redactUrl(raw) {
	try {
		const u = new URL(raw)
		u.username = ''
		u.password = ''
		return u.toString()
	} catch {
		return raw
	}
}

async function loginToNextcloud(page, { baseUrl, username, password }) {
	await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' })

	// Nextcloud's login form is often JS-rendered; selectors vary slightly across versions/themes.
	const userInput = page
		.locator(
			[
				'input[name="user"]',
				'input#user',
				'input[autocomplete="username"]',
				'input[type="text"]',
			].join(', '),
		)
		.first()
	const passwordInput = page
		.locator(['input[name="password"]', 'input#password', 'input[type="password"]'].join(', '))
		.first()

	await userInput.waitFor({ state: 'visible', timeout: 30_000 })
	await userInput.fill(username)
	await passwordInput.waitFor({ state: 'visible', timeout: 30_000 })
	await passwordInput.fill(password)

	const submit = page
		.locator(
			[
				'button[type="submit"]',
				'input[type="submit"]',
				'button:has-text("Log in")',
				'button:has-text("Login")',
				'button:has-text("Sign in")',
			].join(', '),
		)
		.first()
	await submit.click({ timeout: 30_000 })

	// Don't rely on navigation events; just verify authenticated access by loading Files.
	await page.goto(`${baseUrl}/apps/files/`, { waitUntil: 'domcontentloaded' })
}

async function main() {
	const baseUrl = env('NC_BASE_URL', 'http://localhost:8080')
	const username = env('NC_USERNAME', 'admin')
	const password = env('NC_PASSWORD', 'admin')
	const headed = env('PW_HEADED', '0') === '1'

	const browser = await chromium.launch({ headless: !headed })
	const context = await browser.newContext()
	const page = await context.newPage()

	const startedAt = Date.now()
	const consoleMessages = []
	const pageErrors = []
	const requestFailures = []
	const httpFailures = []

	page.on('console', (msg) => {
		consoleMessages.push({
			type: msg.type(),
			text: msg.text(),
			location: msg.location(),
			timestamp: Date.now(),
		})
	})

	page.on('pageerror', (err) => {
		pageErrors.push({
			message: String(err?.message ?? err),
			stack: String(err?.stack ?? ''),
			timestamp: Date.now(),
		})
	})

	page.on('requestfailed', (req) => {
		requestFailures.push({
			url: redactUrl(req.url()),
			method: req.method(),
			resourceType: req.resourceType(),
			failure: req.failure()?.errorText ?? 'requestfailed',
			timestamp: Date.now(),
		})
	})

	page.on('response', async (res) => {
		const status = res.status()
		if (status >= 400) {
			httpFailures.push({
				url: redactUrl(res.url()),
				status,
				statusText: res.statusText(),
				request: {
					method: res.request().method(),
					resourceType: res.request().resourceType(),
				},
				timestamp: Date.now(),
			})
		}
	})

	await loginToNextcloud(page, { baseUrl, username, password })

	// Go to Files app (this is where the sidebar tab is registered).
	await page.goto(`${baseUrl}/apps/files/`, { waitUntil: 'domcontentloaded' })
	await page.waitForTimeout(1500)

	const result = {
		meta: {
			baseUrl,
			startedAt,
			finishedAt: Date.now(),
			durationMs: Date.now() - startedAt,
		},
		counts: {
			consoleMessages: consoleMessages.length,
			pageErrors: pageErrors.length,
			requestFailures: requestFailures.length,
			httpFailures: httpFailures.length,
		},
		consoleMessages,
		pageErrors,
		requestFailures,
		httpFailures,
	}

	// Print JSON so it can be redirected to a file in CI or locally.
	process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)

	await browser.close()
}

main().catch((err) => {
	// Keep output readable in terminal runs.
	// eslint-disable-next-line no-console
	console.error(err)
	process.exitCode = 1
})

