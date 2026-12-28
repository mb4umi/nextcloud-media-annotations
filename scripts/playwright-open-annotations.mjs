import { chromium } from 'playwright'

function env(name, fallback = undefined) {
	const v = process.env[name]
	return v === undefined || v === '' ? fallback : v
}

async function loginIfNeeded(page, { baseUrl, username, password }) {
	await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' })
	if (!page.url().includes('/login')) {
		return
	}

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
	const fileName = env('NC_MEDIA_FILE', 'Nextcloud.png')

	const browser = await chromium.launch({ headless: !headed })
	const context = await browser.newContext()
	const page = await context.newPage()

	await loginIfNeeded(page, { baseUrl, username, password })

	// Open the Files app and open a media item.
	await page.goto(`${baseUrl}/apps/files/`, { waitUntil: 'domcontentloaded' })
	await page.getByText(fileName, { exact: true }).first().click({ timeout: 30_000 })

	// When opening media, Nextcloud shows a viewer dialog; wait until loading overlay is gone.
	const viewer = page.locator('#viewer')
	await viewer.waitFor({ state: 'visible', timeout: 30_000 })
	await page.locator('#viewer.icon-loading').waitFor({ state: 'hidden', timeout: 30_000 }).catch(() => {})

	// In the file view header, open the actions menu, then open the sidebar.
	// (German UI: "Aktionen" → menuitem "Seitenleiste öffnen")
	// Prefer a regular click once the viewer is ready; fall back to keyboard.
	const actionsButton = page.getByRole('button', { name: 'Aktionen', exact: true }).last()
	await actionsButton.waitFor({ state: 'visible', timeout: 30_000 })
	try {
		await actionsButton.click({ timeout: 10_000 })
	} catch {
		await actionsButton.focus()
		await page.keyboard.press('Enter')
		await page.keyboard.press(' ') // some Nextcloud popovers react to Space
	}

	// Prefer ARIA menuitem, but fall back to text-based click in case roles differ.
	const openSidebarByRole = page.getByRole('menuitem', {
		name: /Seitenleiste öffnen|Sidebar öffnen|Open sidebar/i,
	})
	const openSidebarByText = page.getByText(/Seitenleiste öffnen|Sidebar öffnen|Open sidebar/i).first()
	try {
		await openSidebarByRole.waitFor({ state: 'visible', timeout: 10_000 })
		await openSidebarByRole.click({ timeout: 30_000 })
	} catch {
		await openSidebarByText.waitFor({ state: 'visible', timeout: 30_000 })
		await openSidebarByText.click({ timeout: 30_000 })
	}

	// Switch to the app's sidebar tab.
	await page.getByRole('tab', { name: 'Annotations', exact: true }).click({ timeout: 30_000 })
	await page.getByRole('heading', { name: 'Annotations', exact: true }).waitFor({ timeout: 30_000 })

	process.stdout.write(
		`${JSON.stringify(
			{
				ok: true,
				url: page.url(),
				fileName,
				tab: 'Annotations',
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

