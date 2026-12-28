import { test, expect } from '../fixtures'
import { createPublicLinkShare } from '../helpers/ocsShare'
import { capture } from '../helpers/acceptance'

const drawings = [
 { tool: 'point', data: { x: 0.4, y: 0.4 } },
 { tool: 'rect', data: { x: 0.2, y: 0.2, w: 0.4, h: 0.4 } },
 { tool: 'freehand', data: { points: [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.6 }], closed: false } },
]

for (const drawing of drawings) {
 test(`@acceptance public saved ${drawing.tool} remains painted inside the active image`, async ({ guestPage: page, baseURL, creds }, info) => {
  const base = baseURL!
  const share = await createPublicLinkShare(base, creds.username, creds.password, `/${process.env.NC_MEDIA_FILE ?? 'Nextcloud.png'}`)
  const message = `public-${drawing.tool}-${Date.now()}`
  const response = await page.request.post(`${base}/ocs/v2.php/apps/mediaannotations/api/v1/public/${share.token}/annotations?format=json`, {
   headers: { 'OCS-APIRequest': 'true' }, data: { content: message, authorName: 'Drawing Guest', overlayData: JSON.stringify({ v: 1, frameTimeMs: null, ...drawing }) },
  })
  expect(response.ok()).toBe(true)
  const created = (await response.json()).ocs.data as { id: number; deleteSecret: string }
  try {
   await page.goto(share.url)
   await expect(page.locator('.ma-public-sidebar--open')).toBeVisible()
   await expect(page.locator('.ma-public-sidebar__preview')).toBeHidden()
   await page.getByText(message, { exact: true }).click()
   const canvas = page.locator('.ma-overlay-canvas__el')
   await expect(canvas).toBeVisible()
   await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => {
    const preview = document.querySelector<HTMLElement>('.ma-public-sidebar__preview')
    const active = preview && preview.getBoundingClientRect().height > 0 ? preview : document.querySelector('#viewer .viewer__file--active')
    const pixels = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data
    return !!active?.contains(el) && pixels.some((v, i) => i % 4 === 3 && v > 0)
   })).toBe(true)
   // Observe multiple lifecycle polls/animation frames: a transient canvas is insufficient.
   expect(await page.evaluate(async () => {
    const end = performance.now() + 1600
    while (performance.now() < end) {
     await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
     const canvas = document.querySelector<HTMLCanvasElement>('.ma-overlay-canvas__el')
     const preview = document.querySelector<HTMLElement>('.ma-public-sidebar__preview')
     const active = preview && preview.getBoundingClientRect().height > 0 ? preview : document.querySelector('#viewer .viewer__file--active')
     if (!canvas || !active?.contains(canvas) || !canvas.getBoundingClientRect().width || getComputedStyle(canvas.parentElement!).display === 'none') return false
    }
    return true
   })).toBe(true)
   // Check a painted point is actually exposed, not merely in an offscreen/covered canvas.
   const sample = drawing.tool === 'rect' ? { x: 0.4, y: 0.2 } : { x: 0.4, y: 0.4 }
   expect(await canvas.evaluate((el, point) => {
    const rect = el.getBoundingClientRect()
    const hit = document.elementFromPoint(rect.left + rect.width * point.x, rect.top + rect.height * point.y)
    return !!hit && (!!hit.closest('.viewer__file--active') || !!hit.closest('.ma-public-sidebar__preview'))
   }, sample)).toBe(true)
   await capture(page, info, `public-${drawing.tool}-persistent`)
  } finally {
   await page.request.delete(`${base}/ocs/v2.php/apps/mediaannotations/api/v1/public/${share.token}/annotations/${created.id}`, {
    headers: { 'OCS-APIRequest': 'true', 'X-MediaAnnotations-Receipt': created.deleteSecret },
   })
  }
 })
}

test('@acceptance public file close and reopen restores the sidebar without navigation', async ({ guestPage: page, baseURL, creds }) => {
 const share = await createPublicLinkShare(baseURL!, creds.username, creds.password, `/${process.env.NC_MEDIA_FILE ?? 'Nextcloud.png'}`)
 await page.goto(share.url)
 await expect(page.locator('.ma-public-sidebar--open')).toBeVisible()
 await expect(page.locator('.ma-sidebar__threads')).toHaveAttribute('aria-busy', 'false')
 await expect(page.locator('#viewer .ma-public-sidebar--open')).toBeVisible()
 const marker = await page.evaluate(() => { const key = crypto.randomUUID(); (window as unknown as { lifecycleMarker: string }).lifecycleMarker = key; return key })
 for (let attempt = 0; attempt < 2; attempt++) {
  const closeBounds = (await page.locator('#viewer').getByRole('button', { name: 'Close', exact: true }).boundingBox())!
  const drawerBounds = (await page.locator('.ma-public-sidebar--open').boundingBox())!
  expect(closeBounds.y + closeBounds.height).toBeLessThanOrEqual(drawerBounds.y)
  await page.locator('#viewer').getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.locator('#viewer')).not.toBeVisible()
  await page.getByRole('button', { name: /^View(?:: .+)?$/, exact: true }).first().click()
  await expect(page.locator('#viewer')).toBeVisible()
  await expect(page.locator('.ma-public-sidebar--open')).toBeVisible()
  await expect(page.locator('.ma-sidebar__threads')).toHaveAttribute('aria-busy', 'false')
  await expect(page.locator('.ma-new-comment__input')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { lifecycleMarker: string }).lifecycleMarker)).toBe(marker)
  await page.locator('.ma-public-sidebar__close').click()
  await expect(page.locator('.ma-public-sidebar--open')).toHaveCount(0)
  await page.locator('#viewer .ma-overlay__button').click()
  await expect(page.locator('.ma-public-sidebar--open')).toBeVisible()
 }
})

test('@acceptance public Full-HD video fits beside its drawer and name validation stays local', async ({ guestPage: page, creds, baseURL }, info) => {
 const base = baseURL!
 const file = `Full-HD regression ${Date.now()}.mp4`
 const { readFileSync } = await import('node:fs')
 const media = Buffer.from(readFileSync('e2e/fixtures/fullhd.mp4.base64', 'utf8').trim(), 'base64')
 const auth = { Authorization: `Basic ${Buffer.from(`${creds.username}:${creds.password}`).toString('base64')}` }
 expect((await page.request.put(`${base}/remote.php/dav/files/${encodeURIComponent(creds.username)}/${encodeURIComponent(file)}`, { headers: auth, data: media })).ok()).toBe(true)
 const share = await createPublicLinkShare(base, creds.username, creds.password, `/${file}`)
 expect((await page.request.post(`${base}/ocs/v2.php/apps/mediaannotations/api/v1/public/${share.token}/annotations?format=json`, {
  headers: { 'OCS-APIRequest': 'true' }, data: { content: 'Full-HD layout seed', authorName: 'Layout Guest', timestampMs: 1000 },
 })).ok()).toBe(true)
 await page.goto(share.url)
 const sidebar = page.locator('.ma-public-sidebar--open .ma-sidebar')
 await expect(sidebar).toBeVisible({ timeout: 30_000 })
 await expect(sidebar.locator('.ma-review-toolbar')).toHaveCount(0)
 await expect(sidebar.locator('.ma-review-export')).toHaveCount(0)
 const video = page.locator('#viewer video').first()
 await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth)).toBe(1920)
 if (page.viewportSize()!.width > 768) {
  await expect.poll(async () => {
   const media = await video.boundingBox(), drawer = await page.locator('.ma-public-sidebar--open').boundingBox()
   return !!media && !!drawer && media.x >= -1 && media.x + media.width <= drawer.x + 1 && Math.abs(media.width / media.height - 16 / 9) < 0.02
  }).toBe(true)
 }
 const name = sidebar.getByRole('textbox', { name: 'Your name', exact: true })
 await name.fill('')
 const input = sidebar.getByRole('textbox', { name: 'Add a comment…', exact: true })
 await input.fill('Keep my unnamed draft'); await input.press('Enter')
 const hint = sidebar.locator('.ma-guest-name-hint')
 await expect(hint).toHaveText('Please enter your name to comment.')
 await expect(name).toBeFocused()
 await expect(input).toHaveValue('Keep my unnamed draft')
 const hintBox = await hint.boundingBox(), nameBox = await name.boundingBox()
 expect(hintBox!.y + hintBox!.height).toBeLessThanOrEqual(nameBox!.y)
 expect(nameBox!.y - hintBox!.y - hintBox!.height).toBeLessThan(50)
 await capture(page, info, 'public-fullhd-and-name-hint')
 await name.fill('Layout Guest')
 await expect(hint).toHaveCount(0)
 await page.locator('#viewer').getByRole('button', { name: 'Close', exact: true }).click()
 await expect(page.locator('#viewer')).not.toBeVisible()
 // The overview entry lives in the native file-actions column; the Viewer
 // may retain its own hidden overlay while its close transition completes.
 const overviewAction = page.locator('.files-list__row-actions .ma-public-file-action')
 await expect(overviewAction).toBeVisible({ timeout: 15_000 })
 const badge = overviewAction.locator('.ma-overlay__badge')
 await expect(badge).toBeVisible()
 await expect(badge).toHaveText('1')
 const buttonBox = await overviewAction.boundingBox()
 expect(buttonBox!.x).toBeGreaterThan(100)
 expect(buttonBox!.x + buttonBox!.width).toBeLessThanOrEqual(page.viewportSize()!.width)
 await capture(page, info, 'public-file-overview-count')
 await overviewAction.click()
 await expect(page.locator('#viewer')).toBeVisible()
 await expect(page.locator('.ma-public-sidebar--open .ma-new-comment__input')).toBeVisible()
 await expect(page.locator('.ma-public-sidebar--open').getByText('Full-HD layout seed', { exact: true })).toBeVisible()
 await expect(page.locator('.ma-public-sidebar--open')).toHaveAttribute('data-ma-mimetype', 'video/mp4')
})
