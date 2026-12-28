import { chromium } from 'playwright'

function env(name, fallback = undefined) {
	const v = process.env[name]
	return v === undefined || v === '' ? fallback : v
}

async function loginIfNeeded(page, { baseUrl, username, password }) {
	await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' })
	if (!page.url().includes('/login')) return

	await page.getByRole('textbox', { name: 'Account name or email', exact: true }).fill(username)
	await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password)
	await Promise.all([
		page.waitForLoadState('domcontentloaded'),
		page.getByRole('button', { name: 'Log in', exact: true }).click(),
	])
}

async function main() {
	const baseUrl = env('NC_BASE_URL', 'http://localhost:8080')
	const username = env('NC_USERNAME', 'admin')
	const password = env('NC_PASSWORD', 'admin')
	const headed = env('PW_HEADED', '0') === '1'
	const fileId = env('NC_FILE_ID', '148')

	const browser = await chromium.launch({ headless: !headed })
	const page = await browser.newPage()
	page.setDefaultTimeout(120_000)
	page.setDefaultNavigationTimeout(120_000)

	await loginIfNeeded(page, { baseUrl, username, password })

	// Deep-link into the file view that opens the Viewer.
	await page.goto(`${baseUrl}/apps/files/files/${fileId}?dir=/&editing=false&openfile=true`, { waitUntil: 'domcontentloaded' })
	await page.waitForTimeout(9000)

	// Click overlay button.
	const overlayBtn = page.locator('.ma-overlay__button').first()
	await overlayBtn.waitFor({ state: 'visible', timeout: 30_000 })
	await overlayBtn.click({ timeout: 30_000 })

	// Files sidebar must open.
	await page.waitForTimeout(2500)
	const hasFilesSidebar = await page.locator('.app-sidebar').count()
	const filesSidebarOpen = hasFilesSidebar
		? await page.locator('.app-sidebar-tabs__nav').count()
		: 0

	process.stdout.write(
		`${JSON.stringify(
			{
				ok: filesSidebarOpen > 0,
				url: page.url(),
				fileId,
				openMode: filesSidebarOpen > 0 ? 'files-sidebar' : 'none',
			},
			null,
			2,
		)}\n`,
	)

	await browser.close()
}

main().catch((err) => {
	// eslint-disable-next-line no-console
	console.error(err)
	process.exitCode = 1
})

