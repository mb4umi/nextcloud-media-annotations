import { test, expect } from '../fixtures'
import { appURL, baseURL, capture, openPublic, ownerHeaders } from '../helpers/acceptance'
import { createPublicLinkShare } from '../helpers/ocsShare'
import { readFileSync } from 'node:fs'

test.describe('@acceptance lean review', () => {
 test('compact admin controls select the uploader and stay in one row', async ({ page, creds }, info) => {
  const { openMediaAndAnnotationsTab } = await import('../helpers/nextcloud')
  await openMediaAndAnnotationsTab(page, { baseURL: baseURL(), fileName: process.env.NC_MEDIA_FILE ?? 'Nextcloud.png' })
  const sidebar = page.locator('.ma-sidebar').filter({ has: page.locator('.ma-status') })
  const toolbar = sidebar.locator('.ma-review-toolbar')
  const controls = toolbar.locator('.ma-status, summary')
  await expect(controls).toHaveCount(3)
  await expect(toolbar.locator('.ma-status__dot')).toBeVisible()
  // Read controls and their parent in one frame while the sidebar may be sliding.
  const { boxes, right } = await toolbar.evaluate(element => ({
   boxes: Array.from(element.querySelectorAll('.ma-status, summary')).map(control => { const box = control.getBoundingClientRect(); return { y: box.y, right: box.right } }),
   right: element.getBoundingClientRect().right,
  }))
  expect(Math.max(...boxes.map(box => box.y)) - Math.min(...boxes.map(box => box.y))).toBeLessThan(2)
  expect(Math.max(...boxes.map(box => box.right))).toBeLessThanOrEqual(right)
  await toolbar.locator('.ma-review-assignee summary').click()
  const editor = toolbar.getByRole('combobox', { name: 'Responsible editor', exact: true })
  await expect(editor).toHaveValue(creds.username)
  await expect(sidebar.locator('.ma-review-version')).toHaveCount(0)
  const saved = page.waitForResponse(response => response.url().includes('/editor') && response.request().method() === 'PUT')
  await editor.selectOption(creds.username)
  expect((await saved).status()).toBe(200)
  await expect(toolbar.locator('.ma-review-assignee')).not.toHaveAttribute('open', '')
  await toolbar.locator('.ma-review-assignee summary').click()
  await expect(editor).toBeEnabled()
  await capture(page, info, 'compact-admin-controls')
 })

 test('@smoke folder overview opens a review file from its subfolder', async ({ page, creds }, info) => {
  // Folder overview and the linked file are two complete sidebar/Viewer flows.
  test.setTimeout(90_000)
  const folder = `Review project ${Date.now()}`
  const dav = `${baseURL()}/remote.php/dav/files/${encodeURIComponent(creds.username)}`
  const headers = ownerHeaders(creds)
  expect((await page.request.fetch(`${dav}/${encodeURIComponent(folder)}`, { method: 'MKCOL', headers })).status()).toBe(201)
  try {
   const png = Buffer.from(readFileSync('e2e/fixtures/nextcloud.png.base64', 'utf8').trim(), 'base64')
   expect((await page.request.put(`${dav}/${encodeURIComponent(folder)}/Review.png`, { headers, data: png })).status()).toBe(201)
   await page.bringToFront()
   await page.goto(`${baseURL()}/apps/files/files?dir=/`, { waitUntil: 'domcontentloaded', timeout: 30_000 })
   const row = page.getByRole('row').filter({ has: page.getByRole('checkbox', { name: `Toggle selection for folder "${folder}"` }) })
   await row.getByRole('button', { name: 'Actions', exact: true }).click()
   await page.getByRole('menu').getByText('Details', { exact: true }).click()
   await page.getByRole('tab', { name: 'Annotations', exact: true }).click()
   const sidebar = page.locator('.app-sidebar .ma-sidebar')
   await expect(sidebar.getByRole('heading', { name: 'Folder reviews' })).toBeVisible()
   const file = sidebar.getByRole('link', { name: 'Review.png', exact: true })
   await expect(file).toBeVisible()
   await expect(sidebar).toContainText('0 open comments')
   await capture(page, info, 'folder-review-overview')
   await file.click()
   // Mobile Nextcloud shows the file preview in the full-width details sidebar.
   await expect(page.locator('#viewer')).toBeAttached({ timeout: 20_000 })
   await expect(page.locator('.app-sidebar').getByRole('heading', { name: 'Review.png', exact: true })).toBeVisible()
   await page.getByRole('tab', { name: 'Annotations', exact: true }).click()
   await expect(page.locator('.app-sidebar .ma-sidebar .ma-status')).toBeVisible()
  } finally {
   await fetch(`${dav}/${encodeURIComponent(folder)}`, { method: 'DELETE', headers, signal: AbortSignal.timeout(10_000) })
  }
 })

 test('guest edits own feedback and the team exports a versioned CSV', async ({ guestPage: page, page: ownerPage, creds }, info) => {
  // Two actors and two downloads need their own bounded budget under CI load.
  test.setTimeout(90_000)
  await openPublic(page, creds)
  const sidebar = page.locator('.ma-public-sidebar .ma-sidebar')
  await sidebar.getByRole('textbox', { name: 'Your name', exact: true }).fill('Edit Guest')
  const original = `own-feedback-${Date.now()}`
  const composer = sidebar.getByRole('textbox', { name: 'Add a comment…', exact: true })
  await composer.fill(original); await composer.press('Enter')
  const createdThread = sidebar.locator('.ma-thread').filter({ hasText: original })
  await expect(createdThread).toBeVisible()
  const thread = sidebar.locator(`.ma-thread[data-annotation-id="${await createdThread.getAttribute('data-annotation-id')}"]`)
  const editButton = thread.getByRole('button', { name: 'Edit comment' })
  await sidebar.locator('.ma-view-toggle').hover()
  await composer.blur()
  const canHover = await page.evaluate(() => matchMedia('(hover: hover)').matches)
  if (canHover) {
   await expect(editButton).toHaveCSS('opacity', '0')
   await expect(thread.locator('.ma-action--delete')).toHaveCSS('opacity', '0')
   await thread.hover()
  }
  await expect(editButton).toHaveCSS('opacity', '1')
  await expect(thread.locator('.ma-action--delete')).toHaveCSS('opacity', '1')
  await editButton.click()
  const editor = thread.getByRole('textbox', { name: 'Edit comment' })
  await editor.fill(original + '-edited')
  await thread.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(sidebar.getByText(original + '-edited', { exact: true })).toBeVisible()
  await expect(sidebar.locator('.ma-comment-edit')).toHaveCount(0)
  await expect(sidebar.locator('.ma-review-toolbar')).toHaveCount(0)
  await capture(page, info, 'public-no-export')
  const { openMediaAndAnnotationsTab } = await import('../helpers/nextcloud')
  await openMediaAndAnnotationsTab(ownerPage, { baseURL: baseURL(), fileName: process.env.NC_MEDIA_FILE ?? 'Nextcloud.png' })
  const internal = ownerPage.locator('.ma-sidebar').filter({ has: ownerPage.locator('.ma-status') })
  const download = ownerPage.waitForEvent('download')
  await internal.locator('.ma-review-export summary').click()
  await internal.locator('[data-export=all-csv]').click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^feedback-\d+-[a-f0-9]+\.csv$/)
  const stream = await file.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk))
  const csv = Buffer.concat(chunks).toString('utf8')
  expect(csv).toContain('Version'); expect(csv).toContain(original + '-edited')
  const subtitleDownload = ownerPage.waitForEvent('download')
  await internal.locator('.ma-review-export summary').click()
  await internal.locator('[data-export=open-srt]').click()
  const subtitle = await subtitleDownload
  expect(subtitle.suggestedFilename()).toMatch(/-open\.srt$/)
  const subtitleStream = await subtitle.createReadStream()
  const subtitleChunks: Buffer[] = []
  for await (const chunk of subtitleStream!) subtitleChunks.push(Buffer.from(chunk))
  const srt = Buffer.concat(subtitleChunks).toString('utf8')
  expect(srt).toContain('00:00:00,000 --> 00:00:01,000')
  expect(srt).toContain('Edit Guest | ' + original + '-edited')
  await capture(ownerPage, info, 'internal-edit-and-export')
 })

 test('a remote comment appears automatically and drafts are preserved', async ({ guestPage: page, creds }) => {
  // Allow page setup plus the draft hold and a complete polling interval.
  // The default 45s can expire before the final 25s assertion even starts.
  test.setTimeout(90_000)
  const share = await openPublic(page, creds)
  const sidebar = page.locator('.ma-public-sidebar .ma-sidebar')
  const composer = sidebar.getByRole('textbox', { name: 'Add a comment…', exact: true })
  await composer.fill('Keep this draft')
  const remote = `remote-feedback-${Date.now()}`
  const result = await page.request.post(appURL(`/public/${share.token}/annotations`), { headers: { 'OCS-APIRequest': 'true' }, data: { authorName: 'Other reviewer', content: remote } })
  expect(result.status()).toBe(201)
  await page.waitForTimeout(10_500)
  await expect(composer).toHaveValue('Keep this draft')
  await composer.fill('')
  await composer.blur()
  await sidebar.locator('.ma-view-toggle').click({ position: { x: 2, y: 2 } })
  await expect(sidebar.getByText(remote, { exact: true })).toBeVisible({ timeout: 25_000 })
 })

 test('@smoke only authenticated team members can approve a version', async ({ page, guestPage, creds }, info) => {
  // Authenticated approval and anonymous verification are two complete page flows.
  test.setTimeout(90_000)
  const { openMediaAndAnnotationsTab } = await import('../helpers/nextcloud')
  const videoFile = process.env.NC_VIDEO_FILE ?? 'Nextcloud.mp4'
  await openMediaAndAnnotationsTab(page, { baseURL: baseURL(), fileName: videoFile })
  const sidebar = page.locator('.ma-sidebar').filter({ has: page.locator('.ma-status') })
  const status = sidebar.getByRole('combobox', { name: 'Review status', exact: true })
  const changed = page.waitForResponse(r => r.url().includes('/status/') && r.request().method() === 'PUT')
  await status.selectOption('in_review')
  expect((await changed).status()).toBe(200)
  await expect(sidebar.locator('.ma-status')).toHaveAttribute('data-review-status', 'in_review')
  await status.selectOption('approved')
  const dialog = sidebar.getByRole('alertdialog', { name: 'Approve this file version?' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Approve version', exact: true }).click()
  await expect(sidebar.locator('.ma-review-approval')).toContainText(creds.username)
  await capture(page, info, 'authenticated-version-approval')
  const share = await createPublicLinkShare(baseURL(), creds.username, creds.password, `/${videoFile}`)
  await guestPage.bringToFront()
  // Viewer chunks can hold DOMContentLoaded behind unrelated background work.
  // The sidebar and approval assertions below establish application readiness.
  await guestPage.goto(share.url, { waitUntil: 'commit', timeout: 30_000 })
  const guest = guestPage.locator('.ma-public-sidebar .ma-sidebar')
  await expect(guest).toBeVisible({ timeout: 30_000 })
  await expect(guest.getByText('Video approved', { exact: true })).toBeVisible({ timeout: 20_000 })
  await expect(guest.getByRole('button', { name: 'Approve version', exact: true })).toHaveCount(0)
  await expect(guest.getByRole('combobox', { name: 'Review status', exact: true })).toHaveCount(0)
  await page.bringToFront()
  await status.selectOption('none')
 })
})
