import { test, expect } from '../fixtures'
import { capture } from '../helpers/acceptance'
import { openMediaAndAnnotationsTab } from '../helpers/nextcloud'
import { createPublicLinkShare, changeSharePassword } from '../helpers/ocsShare'

test.describe('@smoke annotations sidebar', () => {
	test('opens a media file and switches sidebar to Annotations', async ({ page, baseURL }) => {
		const base = baseURL ?? 'http://localhost:8080'
		const fileName = process.env.NC_MEDIA_FILE

		await openMediaAndAnnotationsTab(page, { baseURL: base, fileName })

		// Exercise the real Files context and keep the Viewer available for drawing.
		await expect(page.locator('.ma-sidebar')).toBeVisible()
	})

	test('scrolls review controls away and restores the comment filters on upward scroll', async ({ page, baseURL }, info) => {
		await page.route(/\/mediaannotations\/api\/v1\/annotations\/\d+(?:\?|$)/, async route => {
			const response = await route.fetch()
			const body = await response.json()
			const fileId = Number(new URL(route.request().url()).pathname.split('/').pop())
			body.ocs.data.annotations = Array.from({ length: 24 }, (_, i) => ({
				id: i + 1, fileId, authorName: 'Reviewer', status: 'open',
				content: `Review comment ${i + 1}`, timestampMs: i * 1000, createdAt: 1780000000 + i,
			}))
			body.ocs.data.threads = {}
			await route.fulfill({ response, json: body })
		})
		await openMediaAndAnnotationsTab(page, { baseURL: baseURL ?? 'http://localhost:8080', fileName: process.env.NC_MEDIA_FILE })

		const sidebar = page.locator('.app-sidebar .ma-sidebar')
		const pane = sidebar.locator('.ma-sidebar__scroll')
		const filter = pane.getByRole('radiogroup')
		const toolbar = pane.locator('.ma-review-toolbar')
		await expect(sidebar.locator('.ma-thread')).toHaveCount(24)
		await expect(toolbar).toBeInViewport()
		const submit = sidebar.getByRole('button', { name: 'Comment', exact: true })
		await expect(submit).toBeInViewport()
		await submit.click({ trial: true })

		await pane.evaluate(el => { el.scrollTop = 300 })
		await expect(filter).not.toBeInViewport()
		await expect(toolbar).not.toBeInViewport()
		await pane.evaluate(el => { el.scrollTop = 260 })
		await expect(filter).toBeInViewport()
		await expect(toolbar).not.toBeInViewport()
		await capture(page, info, 'sticky-annotation-filters')
		await pane.evaluate(el => { el.scrollTop = 0 })
		await expect(toolbar).toBeInViewport()

		const headerInfo = page.locator('#app-sidebar-vue .app-sidebar-header__info')
		if (page.viewportSize()!.width >= 769) {
			await expect(headerInfo).toBeHidden()
			await expect(page.getByRole('button', { name: 'Close sidebar', exact: true })).toBeInViewport()
			await page.getByRole('tab', { name: 'Activity', exact: true }).click()
			await expect(headerInfo).toBeVisible()
		} else {
			await expect(headerInfo).toBeVisible()
		}
	})

	test('public share entry mounts annotations UI (no login)', async ({ guestPage: page, creds }) => {
		const entryUrlFromEnv = (process.env.NC_PUBLIC_SHARE_ENTRY_URL ?? '').trim()
		const entryUrl = entryUrlFromEnv || (() => {
			// Backwards-compatible fallback: create a share on the fly when the env var isn't provided.
			// This keeps local runs convenient while still allowing fully non-interactive CI env injection.
			return null
		})()

		let finalEntryUrl: string
		if (entryUrl) {
			finalEntryUrl = entryUrl
		} else {
			const base = process.env.NC_BASE_URL ?? 'http://localhost:8080'
			const { username, password } = creds
			const path = process.env.NC_PUBLIC_SHARE_PATH ?? '/Nextcloud.png'
			const created = await createPublicLinkShare(base, username, password, path)
			finalEntryUrl = created.url
		}

		await page.goto(finalEntryUrl, { waitUntil: 'domcontentloaded' })

		// High-signal: the Annotations UI should be reachable without login.
		// Public shares do not use the Files sidebar tab; we mount a lightweight drawer on the page.
		const drawer = page.locator('.ma-public-sidebar')
		await expect(drawer).toBeAttached({ timeout: 60_000 })

		const sidebar = page.locator('.ma-public-sidebar .ma-sidebar')
		// High-signal: our sidebar renderer mounted into the public drawer.
		await expect(sidebar).toBeVisible({ timeout: 60_000 })

		// Commenting + deleting on public shares (receipt-based delete).
		const msg = `public-e2e ${Date.now()}`
		const nameInput = page.locator('.ma-new-comment__guest-input').first()
		await expect(nameInput).toBeVisible()
		await nameInput.focus()
		expect((await nameInput.boundingBox())!.width).toBeGreaterThan(30)
		{
			await nameInput.pressSequentially('E2E Guest')
			await expect(nameInput).toHaveValue('E2E Guest')
		}
		const input = page.locator('textarea.ma-new-comment__input').first()
		await expect(input).toBeVisible({ timeout: 30_000 })
		await input.fill(msg)
		await input.press('Shift+Enter')
		await expect(input).toHaveValue(`${msg}\n`)
		await input.fill(msg)
		const commentBtn = page.getByRole('button', { name: 'Comment' }).first()
		await expect(commentBtn).toBeEnabled({ timeout: 15_000 })
		await input.press('Enter')
		await expect(page.getByText(msg, { exact: true })).toBeVisible({ timeout: 60_000 })

		const thread = page.locator('.ma-thread').filter({ has: page.getByText(msg, { exact: true }) })
		await thread.locator('.ma-comment').first().hover()
		await thread.getByRole('button', { name: 'Delete', exact: true }).first().click()
		await page.locator('.ma-confirm').getByRole('button', { name: 'Delete', exact: true }).click()
		await expect(page.getByText(msg, { exact: true })).toHaveCount(0)
	})
	test('password share APIs require authentication and reject a changed password', async ({ guestPage: page, creds }) => {
		// Includes share setup, password navigation and API checks before/after rotation.
		test.setTimeout(90_000)
		const base = process.env.NC_BASE_URL ?? 'http://localhost:8080'
		const sharePassword = 'NcReview-test2026!'
		const share = await createPublicLinkShare(base, creds.username, creds.password, `/${process.env.NC_MEDIA_FILE ?? 'Nextcloud.png'}`, { sharePassword })
		const ownerConfig = await page.context().request.get(`${base}/ocs/v2.php/apps/mediaannotations/api/v1/shares/by-token/${share.token}/config?format=json`, { headers: { 'OCS-APIRequest': 'true', Authorization: `Basic ${Buffer.from(`${creds.username}:${creds.password}`).toString('base64')}` } })
		expect(ownerConfig.status()).toBe(200)
		const endpoint = `${base}/ocs/v2.php/apps/mediaannotations/api/v1/public/${share.token}/annotations?format=json`
		const headers = { 'OCS-APIRequest': 'true' }
		expect((await page.context().request.get(endpoint, { headers })).status()).toBe(404)
		await page.goto(share.url)
		await page.locator('input[type="password"]').fill(sharePassword)
		await page.locator('input[type="password"]').press('Enter')
		await expect(page.locator('.ma-public-sidebar')).toBeAttached({ timeout: 60_000 })
		expect((await page.context().request.get(endpoint, { headers })).status()).toBe(200)
		await changeSharePassword(base, creds.username, creds.password, share.id, 'NcReview-changed2026!')
		expect((await page.context().request.get(endpoint, { headers })).status()).toBe(404)
	})

	test('saved image drawings reappear after reopening and selecting a comment', async ({ page, baseURL }, info) => {
		// Drawing creation and reopening are two complete UI flows on a cold CI server.
		test.setTimeout(90_000)
		const base = baseURL ?? 'http://localhost:8080'
		await openMediaAndAnnotationsTab(page, { baseURL: base, fileName: process.env.NC_MEDIA_FILE })
		const preview = page.locator('#app-sidebar-vue .app-sidebar-header__figure')
		await expect(preview).toBeAttached()
		await expect(preview).toBeHidden()
		await page.getByRole('button', { name: 'Draw point', exact: true }).click()
		const drawing = page.locator('.ma-overlay-draw__el')
		await expect(drawing).toBeVisible()
		await drawing.click()
		await expect(drawing).toHaveCount(0)
		const message = `drawing-e2e ${Date.now()}`
		await page.locator('.ma-new-comment__input').fill(message)
		await page.locator('.ma-new-comment__input').press('Enter')
		await expect(page.getByText(message, { exact: true })).toBeVisible()
		await expect(preview).toBeHidden()
		// Mobile Files covers the Viewer with its full-width details sidebar.
		await page.getByRole('button', { name: 'Close sidebar', exact: true }).click()
		await expect(page.getByRole('button', { name: 'Close sidebar', exact: true })).toHaveCount(0)
		await page.locator('#viewer').getByRole('button', { name: 'Close', exact: true }).click()
		await expect(page.locator('#viewer')).toHaveCount(0)
		await openMediaAndAnnotationsTab(page, { baseURL: base, fileName: process.env.NC_MEDIA_FILE, navigate: false })
		await page.evaluate(() => { (window as unknown as { selectedDrawing: string | null }).selectedDrawing = null; window.addEventListener('ma:overlay:set', (event) => { (window as unknown as { selectedDrawing: string | null }).selectedDrawing = (event as CustomEvent).detail.overlayData }) })
		await page.getByText(message, { exact: true }).click()
		const thread = page.locator('.ma-thread').filter({ has: page.getByText(message, { exact: true }) })
		await expect(thread).toHaveClass(/ma-thread--selected/)
		expect(JSON.parse(await page.evaluate(() => (window as unknown as { selectedDrawing: string }).selectedDrawing)).tool).toBe('point')
		await expect(page.locator('.ma-overlay-canvas__el')).toBeVisible().catch(async error => {
			const state = await page.evaluate(() => ({
				images: Array.from(document.querySelectorAll<HTMLImageElement>('#viewer img')).map(img => ({ src: img.src, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, rect: img.getBoundingClientRect().toJSON(), parent: img.parentElement?.className })),
				viewer: document.getElementById('viewer')?.getBoundingClientRect().toJSON(),
				preview: document.querySelector('.app-sidebar-header__figure')?.getBoundingClientRect().toJSON(),
				canvas: Array.from(document.querySelectorAll<HTMLElement>('.ma-overlay-canvas')).map(el => ({ style: el.style.cssText, parent: el.parentElement?.className, rect: el.getBoundingClientRect().toJSON() })),
			}))
			await info.attach('drawing-layout', { body: JSON.stringify(state, null, 2), contentType: 'application/json' })
			throw error
		})
		await expect.poll(() => page.locator('.ma-overlay-canvas__el').evaluate((canvas: HTMLCanvasElement) => {
			const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
			return pixels.some((value, index) => index % 4 === 3 && value > 0)
		})).toBe(true)
		await capture(page, info, 'saved-image-drawing')
	})

	test('accepted threads keep replies and deleted replies remain reachable', async ({ page, baseURL }) => {
		// Login, Viewer startup and two reply/status flows share the total budget.
		test.setTimeout(90_000)
		const base = baseURL ?? 'http://localhost:8080'
		await openMediaAndAnnotationsTab(page, { baseURL: base, fileName: process.env.NC_MEDIA_FILE })
		const sidebar = page.locator('.ma-sidebar')
		const root = `thread-e2e ${Date.now()}`
		const reply = `reply-e2e ${Date.now()}`
		const posted = page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/annotations'))
		await sidebar.locator('.ma-new-comment__input').fill(root)
		await expect(sidebar.locator('.ma-new-comment__input')).toHaveValue(root)
		await sidebar.locator('.ma-new-comment__input').press('Enter')
		expect((await posted).ok()).toBe(true)
		const thread = sidebar.locator('.ma-thread').filter({ has: page.getByText(root, { exact: true }) })
		await thread.getByRole('button', { name: 'Reply', exact: true }).first().click()
		await thread.locator('.ma-thread__reply-input').fill(reply)
		await thread.locator('.ma-thread__reply-actions').getByRole('button', { name: 'Reply', exact: true }).click()
		await expect(thread.getByText(reply, { exact: true })).toBeVisible()
		await thread.getByRole('button', { name: 'Mark as done', exact: true }).click()
		await expect(thread).toHaveCount(0)
		await sidebar.getByRole('radio', { name: 'Done', exact: true }).click()
		await expect(sidebar.locator('.ma-sidebar__threads')).toHaveAttribute('aria-busy', 'false')
		await expect(thread.getByText(reply, { exact: true })).toBeVisible()
		const laterReply = `accepted-reply-e2e ${Date.now()}`
		await thread.getByRole('button', { name: 'Reply', exact: true }).first().click()
		await thread.locator('.ma-thread__reply-input').fill(laterReply)
		await thread.locator('.ma-thread__reply-actions').getByRole('button', { name: 'Reply', exact: true }).click()
		await expect(thread.getByText(laterReply, { exact: true })).toBeVisible()
		const replyCard = thread.locator('.ma-comment').filter({ has: page.getByText(reply, { exact: true }) })
		await replyCard.hover()
		await replyCard.getByRole('button', { name: 'Delete', exact: true }).click()
		const deleted = page.waitForResponse(response => response.request().method() === 'DELETE' && response.url().includes('/annotations/'))
		await page.locator('.ma-confirm').getByRole('button', { name: 'Delete', exact: true }).click()
		expect((await deleted).ok()).toBe(true)
		await expect(thread.getByText(reply, { exact: true })).toHaveCount(0)
		await sidebar.getByRole('radio', { name: 'Deleted', exact: true }).click()
		await expect(thread.getByText(reply, { exact: true })).toBeVisible()
		await expect(thread.getByText(root, { exact: true })).toBeVisible()
	})

	test('internal video comments use the active playback timestamp', async ({ page, baseURL }) => {
		test.setTimeout(90_000)
		const base = baseURL ?? 'http://localhost:8080'
		await openMediaAndAnnotationsTab(page, { baseURL: base, fileName: 'Nextcloud.mp4', beforeOpenSidebar: async () => {
			// Mobile Files intentionally hides Viewer while its full-width sidebar is open.
			const video = page.locator('#viewer .viewer__file--active video')
			await expect(video).toBeVisible()
			await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.readyState), { timeout: 15_000 }).toBeGreaterThanOrEqual(2)
			// Exercise actual playback: WebKit can discard an early programmatic seek.
			await video.evaluate((element: HTMLVideoElement) => element.play())
			await expect.poll(() => video.evaluate((element: HTMLVideoElement) => {
				if (element.currentTime >= 1) element.pause()
				return element.currentTime
			}), { timeout: 20_000, intervals: [100] }).toBeGreaterThanOrEqual(1)
			expect(await video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeLessThan(2)
		} })
		await expect(page.locator('.ma-new-comment__input')).toHaveAttribute('placeholder', 'Comment at 0:01')
		const message = `internal-video-e2e ${Date.now()}`
		const posted = page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/annotations'))
		await page.locator('.ma-new-comment__input').fill(message)
		await page.getByRole('button', { name: 'Comment', exact: true }).click()
		const response = await posted
		expect(response.ok()).toBe(true)
		expect((await response.json()).ocs.data.timestampMs).toBeGreaterThanOrEqual(900)
		await expect(page.getByText(message, { exact: true })).toBeVisible()
	})

	test('anonymous video comments retain the playback timestamp', async ({ guestPage: page, creds }) => {
		const base = process.env.NC_BASE_URL ?? 'http://localhost:8080'
		const share = await createPublicLinkShare(base, creds.username, creds.password, '/Nextcloud.mp4')
		await page.goto(share.url)
		const video = page.locator('#viewer video').first()
		await expect(video).toBeVisible({ timeout: 30_000 })
		await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.readyState), { timeout: 15_000 }).toBeGreaterThanOrEqual(1)
		await video.evaluate((element: HTMLVideoElement) => { element.pause(); element.currentTime = 1 })
		const sidebar = page.locator('.ma-public-sidebar .ma-sidebar')
		await expect(sidebar).toBeVisible({ timeout: 30_000 })
		await expect(sidebar.locator('.ma-new-comment__input')).toHaveAttribute('placeholder', 'Comment at 0:01')
		// The composer exists before the public review has loaded its writable revision.
		await expect(sidebar.locator('.ma-sidebar__threads')).toHaveAttribute('aria-busy', 'false')
		const guestName = sidebar.getByRole('textbox', { name: 'Your name', exact: true })
		await guestName.fill('Video Guest')
		await expect(guestName).toHaveValue('Video Guest')
		const message = `video-e2e ${Date.now()}`
		const composer = sidebar.locator('.ma-new-comment__input')
		await composer.fill(message)
		await expect(composer).toHaveValue(message)
		const [response] = await Promise.all([
			page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/annotations')),
			composer.press('Enter'),
		])
		expect(response.ok()).toBe(true)
		expect((await response.json()).ocs.data.timestampMs).toBeGreaterThanOrEqual(900)
		await expect(sidebar.getByText(message, { exact: true })).toBeVisible()
	})

})

