import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { attachViewerOpenDiagnostics } from './viewer-open-diagnostics.mjs'

export type NextcloudCredentials = { username: string; password: string }

function parseUserPool(raw: string): NextcloudCredentials[] {
	// Format: "user1:pass1,user2:pass2" (commas between users; first ':' splits user/pass)
	return raw
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean)
		.map((pair) => {
			const idx = pair.indexOf(':')
			if (idx <= 0 || idx === pair.length - 1) {
				throw new Error(`Invalid NC_USER_POOL entry: "${pair}" (expected "user:pass")`)
			}
			return { username: pair.slice(0, idx), password: pair.slice(idx + 1) }
		})
}

export function getWorkerCredentials(testInfo: Pick<TestInfo, 'parallelIndex'>): NextcloudCredentials {
	const poolRaw = (process.env.NC_USER_POOL ?? '').trim()
	if (!poolRaw) {
		return {
			username: process.env.NC_USERNAME ?? 'admin',
			password: process.env.NC_PASSWORD ?? 'admin',
		}
	}

	const pool = parseUserPool(poolRaw)
	// Keep the same account for a parallel slot, including replacement workers after failures.
	return pool[testInfo.parallelIndex % pool.length]!
}

export async function loginIfNeeded(page: Page, opts: { baseURL: string; username: string; password: string }) {
	page.setDefaultTimeout(10_000)
	await page.goto(`${opts.baseURL}/login`, { waitUntil: 'domcontentloaded', timeout: 30_000 })
	if (page.url().includes('/login')) {
		await page.getByRole('textbox', { name: /account name|email|konto|e-?mail|benutzer(name)?/i }).fill(opts.username)
		await page.getByRole('textbox', { name: /password|passwort/i }).fill(opts.password)
		// Dashboard scripts are unrelated to session readiness; verify the session below.
		await page.locator('form').getByRole('button', { name: /log in|sign in|anmelden|einloggen/i }).first().click({ noWaitAfter: true })
		await page.waitForURL((u) => !u.pathname.endsWith('/login'), { waitUntil: 'commit', timeout: 30_000 })
	}
	const identity = await page.request.get(`${opts.baseURL}/ocs/v2.php/cloud/user?format=json`, { headers: { 'OCS-APIRequest': 'true' }, timeout: 30_000 })
	expect(identity.ok()).toBe(true)
	expect((await identity.json()).ocs.data.id).toBe(opts.username)
}

async function dismissFirstRunWizardIfPresent(page: Page): Promise<void> {
	const wizard = page.locator('#firstrunwizard')
	const visible = await wizard.waitFor({ state: 'visible', timeout: 2500 }).then(() => true, () => false)
	if (!visible) return

	await wizard.getByRole('button', { name: /^Close$|schließ|schliess/i }).first().click({ timeout: 15_000 })
	await wizard.waitFor({ state: 'hidden', timeout: 10_000 })
}

type ViewerOptions = { waitForLoad?: boolean; beforeOpenSidebar?: () => Promise<void> }

export async function openMediaAndAnnotationsTab(page: Page, opts: ViewerOptions & { baseURL: string; fileName?: string; navigate?: boolean }) {
	page.setDefaultTimeout(15_000)
	await page.bringToFront()
	const fileName = opts.fileName ?? 'Nextcloud.png'
	if (opts.navigate === false) {
		await page.evaluate(path => (window as unknown as { OCA: { Viewer: { open: (options: { path: string }) => Promise<void> } } }).OCA.Viewer.open({ path }), `/${fileName}`)
		await expect(page.locator('#viewer')).toBeVisible({ timeout: 20_000 })
		await expect(page.locator('#viewer').getByRole('heading', { name: fileName, exact: true })).toBeVisible({ timeout: 30_000 })
		await openViewerAnnotations(page, opts)
		return
	}
	// Use Nextcloud's supported file link for setup, avoiding its recycled Files rows.
	const identity = await page.request.get(`${opts.baseURL}/ocs/v2.php/cloud/user?format=json`, { headers: { 'OCS-APIRequest': 'true' } })
	expect(identity.ok()).toBe(true)
	const username = (await identity.json()).ocs.data.id as string
	const pool = process.env.NC_USER_POOL ? parseUserPool(process.env.NC_USER_POOL) : [{ username: process.env.NC_USERNAME ?? 'admin', password: process.env.NC_PASSWORD ?? 'admin' }]
	const credentials = pool.find(actor => actor.username === username)
	expect(credentials, 'DAV setup uses the authenticated test actor').toBeDefined()
	const source = `${opts.baseURL}/remote.php/dav/files/${encodeURIComponent(username)}/${fileName.split('/').map(encodeURIComponent).join('/')}`
	const metadata = await page.request.fetch(source, {
		method: 'PROPFIND', headers: { Depth: '0', 'Content-Type': 'application/xml', 'OCS-APIRequest': 'true', Authorization: `Basic ${Buffer.from(`${username}:${credentials!.password}`).toString('base64')}` },
		data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>',
	})
	expect(metadata.status()).toBe(207)
	const fileId = await page.evaluate(xml => new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagNameNS('http://owncloud.org/ns', 'fileid')[0]?.textContent, await metadata.text())
	expect(fileId).toMatch(/^\d+$/)
	await page.goto(`${opts.baseURL}/f/${fileId}`, { waitUntil: 'domcontentloaded', timeout: 30_000 })
	if (process.env.NC_TEST_PROVISIONED !== '1') await dismissFirstRunWizardIfPresent(page)
	try {
		await expect(page.locator('#viewer')).toBeVisible({ timeout: 20_000 })
	} catch (error) {
		await attachViewerOpenDiagnostics(page, Number(fileId), () => test.info())
		throw error
	}
	await expect(page.locator('#viewer').getByRole('heading', { name: fileName, exact: true })).toBeVisible({ timeout: 30_000 })
	await openViewerAnnotations(page, opts)
}

export async function openViewerAnnotations(page: Page, opts: ViewerOptions = {}) {
	// The modal precedes lazy Viewer chunks and the media's active slide.
	await expect(page.locator('#viewer .viewer__file--active')).toBeVisible({ timeout: 30_000 })
	await opts.beforeOpenSidebar?.()
	// Exercise our actual NC33/NC34 Viewer-to-sidebar integration with a full DAV Node.
	await expect.poll(() => page.locator('.ma-overlay').evaluate(overlay => overlay.parentElement?.classList.contains('viewer__file--active')).catch(() => false), { timeout: 20_000 }).toBe(true)
	await page.locator('.ma-overlay__button').click({ timeout: 20_000 })
	await expect(page.locator('.app-sidebar .ma-sidebar')).toBeVisible({ timeout: 20_000 })
	await page.locator('aside.app-sidebar').evaluate(async sidebar => {
		const animations = sidebar.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running' && animation.effect?.getComputedTiming().iterations !== Infinity)
		await Promise.all(animations.map(animation => animation.finished.catch(() => undefined)))
	})
	if (opts.waitForLoad !== false) await expect(page.locator('.ma-sidebar__threads')).toHaveAttribute('aria-busy', 'false')
}
