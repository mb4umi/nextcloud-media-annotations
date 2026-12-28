import { test, expect } from '../fixtures'
import { appURL, baseURL, capture, assertInViewport, openPublic, ownerHeaders, imagePath } from '../helpers/acceptance'
import { openMediaAndAnnotationsTab, openViewerAnnotations } from '../helpers/nextcloud'
import { createPublicLinkShare } from '../helpers/ocsShare'
import { readFileSync } from 'node:fs'

test.describe('@acceptance browser and keyboard', () => {
 test('public composer and delete confirmation work with keyboard in the actual viewport', async ({ guestPage: page, creds }, info) => {
  await openPublic(page, creds)
  const sidebar = page.locator('.ma-public-sidebar .ma-sidebar')
  const name = sidebar.getByRole('textbox', { name: 'Your name', exact: true })
  const composer = sidebar.getByRole('textbox', { name: 'Add a comment…', exact: true })
  await name.focus(); await name.pressSequentially('Keyboard Guest')
  await name.press('Tab'); await expect(composer).toBeFocused()
  const message = `keyboard-${info.project.name}-${Date.now()}`
  await composer.fill(message); await composer.press('Shift+Enter')
  await expect(composer).toHaveValue(`${message}\n`)
  await composer.fill(message); await composer.press('Enter')
  const thread = sidebar.locator('.ma-thread').filter({ hasText: message })
  await expect(thread).toBeVisible()
  const closeBounds = (await page.getByRole('button', { name: 'Close annotations', exact: true }).boundingBox())!
  const filterBounds = (await sidebar.getByRole('radio', { name: 'Done', exact: true }).boundingBox())!
  expect(filterBounds.y).toBeGreaterThanOrEqual(closeBounds.y + closeBounds.height)
  await assertInViewport(page, '.ma-new-comment__guest-input')
  await assertInViewport(page, '.ma-new-comment__input')
  await capture(page, info, 'public-composer')
  const remove = thread.getByRole('button', { name: 'Delete', exact: true })
  await remove.focus(); await remove.press('Enter')
  const dialog = page.getByRole('alertdialog', { name: 'Delete comment thread?' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Delete', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.getByRole('button', { name: 'Delete', exact: true })).toBeFocused()
  await capture(page, info, 'delete-confirmation')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0); await expect(thread).toBeVisible()
  await expect(remove).toBeFocused()
 })

 test('a failed annotation fetch is visible and can be retried', async ({ guestPage: page, creds }, info) => {
  let fail = true
  await page.route('**/api/v1/public/*/annotations**', route => {
   if (fail && route.request().method() === 'GET') return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ocs: { meta: { statuscode: 503 }, data: { message: 'Acceptance network failure' } } }) })
   return route.continue()
  })
  await openPublic(page, creds)
  const sidebar = page.locator('.ma-public-sidebar .ma-sidebar')
  await expect(sidebar.getByRole('alert')).toHaveText('Unable to load annotations.')
  await capture(page, info, 'retryable-load-error')
  fail = false
  await sidebar.getByRole('button', { name: 'Try again' }).click()
  await expect(sidebar.getByRole('alert')).toHaveCount(0)
  await expect(sidebar.locator('.ma-new-comment__input')).toBeEnabled()
 })

 test('public reviews hide deleted feedback and internal account fields', async ({ guestPage: page, creds, playwright }) => {
  const file = `Public privacy ${crypto.randomUUID()}.png`
  const dav = `${baseURL()}/remote.php/dav/files/${encodeURIComponent(creds.username)}/${encodeURIComponent(file)}`
  const owner = await playwright.request.newContext({ extraHTTPHeaders: ownerHeaders(creds) })
  const guestHeaders = { 'OCS-APIRequest': 'true' }
  const activeText = 'Visible internal feedback'
  const deletedText = 'Deleted internal feedback'
  const deletedReplyText = 'Deleted reply to visible internal feedback'
  let share: Awaited<ReturnType<typeof createPublicLinkShare>> | undefined
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let held = false
  try {
   const png = Buffer.from(readFileSync('e2e/fixtures/nextcloud.png.base64', 'utf8').trim(), 'base64')
   expect((await owner.put(dav, { data: png })).status()).toBe(201)
   const metadata = await owner.fetch(dav, {
    method: 'PROPFIND', headers: { Depth: '0', 'Content-Type': 'application/xml' },
    data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>',
   })
   expect(metadata.status()).toBe(207)
   const fileId = Number(await page.evaluate(xml => new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagNameNS('http://owncloud.org/ns', 'fileid')[0]?.textContent, await metadata.text()))
   expect(fileId).toBeGreaterThan(0)
   const createInternal = async (content: string, parentId?: number): Promise<number> => {
    const result = await owner.post(appURL('/annotations'), { data: { fileId, content, parentId } })
    expect(result.status()).toBe(201)
    return (await result.json()).ocs.data.id
   }
   const active = await createInternal(activeText)
   expect((await owner.post(appURL(`/annotations/${active}/accept`))).ok()).toBe(true)
   const removed = await createInternal(deletedText)
   const removedReply = await createInternal(deletedReplyText, active)
   for (const id of [removed, removedReply]) {
    expect((await owner.delete(appURL(`/annotations/${id}`))).status()).toBe(204)
   }
   const internal = await owner.get(`${appURL(`/annotations/${fileId}`)}&includeDeleted=true`)
   expect(internal.ok()).toBe(true)
   const internalData = (await internal.json()).ocs.data
   expect(internalData.annotations).toContainEqual(expect.objectContaining({ id: removed, status: 'deleted', content: deletedText }))
   expect(internalData.threads[active]).toContainEqual(expect.objectContaining({ id: removedReply, status: 'deleted', content: deletedReplyText }))

   share = await createPublicLinkShare(baseURL(), creds.username, creds.password, `/${file}`)
   expect((await owner.put(appURL(`/shares/${share.id}/config`), { data: { enabled: 1 } })).ok()).toBe(true)
   const endpoint = appURL(`/public/${share.token}/annotations`)
   const created = await page.request.post(endpoint, { headers: guestHeaders, data: { authorName: 'Guest', content: 'Guest reply', parentId: active } })
   expect(created.status()).toBe(201)
   const { deleteSecret, ...guestReply } = (await created.json()).ocs.data
   expect(deleteSecret).toEqual(expect.any(String))
   expect(guestReply).toEqual({
    id: expect.any(Number), parentId: active, content: 'Guest reply', authorName: 'Guest', status: 'open',
    timestampMs: null, overlayData: null, createdAt: expect.any(Number), updatedAt: expect.any(Number), belongsToCurrentShare: true, isGuest: true,
   })
   const replyEndpoint = appURL(`/public/${share.token}/annotations/${guestReply.id}`)
   const edited = await page.request.put(replyEndpoint, { headers: guestHeaders, data: { content: 'Edited guest reply', deleteSecret } })
   expect(edited.status()).toBe(200)
   const editedGuestReply = { ...guestReply, content: 'Edited guest reply', updatedAt: expect.any(Number) }
   expect((await edited.json()).ocs.data).toEqual(editedGuestReply)
   for (const url of [endpoint, `${endpoint}&includeDeleted=true`]) {
    const response = await page.request.get(url, { headers: guestHeaders })
    expect(response.ok()).toBe(true)
    const { annotations, threads } = (await response.json()).ocs.data
    expect(annotations).toEqual([{
     id: active, parentId: null, content: activeText, authorName: expect.any(String), status: 'accepted',
     timestampMs: null, overlayData: null, createdAt: expect.any(Number), updatedAt: expect.any(Number), belongsToCurrentShare: false, isGuest: false,
    }])
    expect(threads).toEqual({ [active]: [editedGuestReply] })
   }

   await page.route('**/api/v1/public/*/annotations**', async route => {
    if (route.request().method() === 'GET' && !held) { held = true; await gate }
    await route.continue()
   })
   await page.goto(share.url)
   const sidebar = page.locator('.ma-public-sidebar .ma-sidebar')
   await expect(sidebar).toBeVisible()
   await expect.poll(() => held).toBe(true)
   await expect(sidebar.getByRole('radio', { name: 'Deleted', exact: true })).toHaveCount(0)
   const done = sidebar.getByRole('radio', { name: 'Done', exact: true })
   await done.click()
   release()
   await expect(done).toBeChecked()
   await expect(sidebar.getByText(activeText, { exact: true })).toBeVisible()
   await expect(sidebar.getByText(deletedText, { exact: true })).toHaveCount(0)
   await expect(sidebar.getByText(deletedReplyText, { exact: true })).toHaveCount(0)
  } finally {
   release()
   try {
    if (share) await owner.delete(`${baseURL()}/ocs/v2.php/apps/files_sharing/api/v1/shares/${share.id}?format=json`)
   } finally {
    try { await owner.delete(dav) } finally { await owner.dispose() }
   }
  }
 })

 test('switching image/video files discards a late response from the previous file', async ({ page, baseURL: base }) => {
  // Two complete Viewer/sidebar flows plus an intentionally held old response.
  test.setTimeout(90_000)
  const sentinel = `STALE FILE RESPONSE ${Date.now()}`
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let held = false
  let oldURL: string | null = null
  let released = false
  await page.route('**/api/v1/annotations**', async route => {
   const url = route.request().url()
   if (!released && route.request().method() === 'GET' && (oldURL === null || oldURL === url)) {
    oldURL = url; held = true; await gate
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ocs: { data: { annotations: [{ id: 999999, fileId: 1, parentId: null, content: sentinel, authorName: 'Old file', status: 'open', overlayData: null }], threads: {} } } }) })
   }
   return route.continue()
  })
  try {
   await openMediaAndAnnotationsTab(page, { baseURL: base!, fileName: process.env.NC_MEDIA_FILE, waitForLoad: false })
   await expect.poll(() => held).toBe(true)
   await expect(page.locator('.ma-sidebar__threads')).toHaveAttribute('aria-busy', 'true')
   await page.getByRole('button', { name: 'Close sidebar', exact: true }).click()
   await expect(page.getByRole('button', { name: 'Close sidebar', exact: true })).toHaveCount(0)
   // Switch inside the existing Viewer so the held response cannot be hidden by a reload.
   const heading = page.locator('#viewer').getByRole('heading')
   for (let i = 0; i < 8 && (await heading.innerText()).trim() !== 'Nextcloud.mp4'; i++) {
    const previous = await heading.innerText()
    await page.locator('#viewer').getByRole('button', { name: 'Previous', exact: true }).click()
    await expect(heading).not.toHaveText(previous)
   }
   await expect(heading).toHaveText('Nextcloud.mp4')
   await openViewerAnnotations(page)
   released = true; release()
   await expect(page.locator('.ma-sidebar')).toBeVisible()
   await expect(page.locator('.ma-new-comment__input')).toHaveAttribute('placeholder', /^Comment at /)
   await expect(page.getByText(sentinel, { exact: true })).toHaveCount(0)
  } finally { released = true; release?.() }
 })

 for (const path of ['image', 'video'] as const) {
  test(`native fullscreen keeps the public overlay and composer reachable (${path})`, async ({ guestPage: page, creds }, info) => {
   await openPublic(page, creds, path === 'video' ? '/Nextcloud.mp4' : imagePath())
   await page.getByRole('button', { name: 'Close annotations', exact: true }).click()
   const supported = await page.evaluate(() => document.fullscreenEnabled)
   test.skip(!supported, 'This browser profile does not expose element fullscreen; real-device native video fullscreen requires manual acceptance.')
   await page.evaluate(() => {
    const button = document.createElement('button')
    button.id = 'acceptance-fullscreen'; button.textContent = 'Enter fullscreen'
    Object.assign(button.style, { position: 'fixed', top: '4px', left: '4px', zIndex: '2147483647' })
    button.onclick = () => { document.getElementById('viewer')!.requestFullscreen().then(() => button.remove()) }
    document.getElementById('viewer')!.append(button)
   })
   await page.locator('#acceptance-fullscreen').click()
   await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe('viewer')
   const open = page.locator('#viewer .ma-overlay__button')
   await expect(open).toBeVisible(); await open.click()
   await expect(page.locator('.ma-public-sidebar .ma-sidebar')).toBeVisible()
   await page.locator('.ma-new-comment__guest-input').pressSequentially('Fullscreen Guest')
   await expect(page.locator('.ma-new-comment__guest-input')).toHaveValue('Fullscreen Guest')
   await capture(page, info, `fullscreen-${path}`)
   await page.evaluate(() => document.exitFullscreen())
   await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull()
  })
 }

 for (const allowDeletions of [0, 1]) {
  test(`public deletion policy matches ownership and share permissions (switch ${allowDeletions})`, async ({ guestPage: page, creds }) => {
   const share = await createPublicLinkShare(baseURL(), creds.username, creds.password, imagePath(), { permissions: 3 })
   const headers = { 'OCS-APIRequest': 'true' }
   expect((await page.request.put(appURL(`/shares/${share.id}/config`), { headers: ownerHeaders(creds), data: { enabled: 1, allowDeletions } })).ok()).toBe(true)
   const foreignMessage = `foreign-${allowDeletions}-${Date.now()}`
   const created = await page.request.post(appURL(`/public/${share.token}/annotations`), { headers, data: { authorName: 'Another Guest', content: foreignMessage } })
   expect(created.ok()).toBe(true)
   const root = (await created.json()).ocs.data
   await page.goto(share.url)
   const sidebar = page.locator('.ma-public-sidebar .ma-sidebar')
   const foreign = sidebar.locator('.ma-thread').filter({ hasText: foreignMessage })
   await expect(foreign).toBeVisible()
   await expect(foreign.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(allowDeletions)
   if (!allowDeletions) expect((await page.request.delete(appURL(`/public/${share.token}/annotations/${root.id}`), { headers })).status()).toBe(404)
   const name = sidebar.locator('.ma-new-comment__guest-input'); await name.fill('Self Guest')
   const ownReply = `own-reply-${allowDeletions}-${Date.now()}`
   await foreign.getByRole('button', { name: 'Reply', exact: true }).first().click()
   await foreign.locator('.ma-thread__reply-input').fill(ownReply)
   await foreign.locator('.ma-thread__reply-actions').getByRole('button', { name: 'Reply', exact: true }).click()
   const reply = foreign.locator('.ma-comment').filter({ hasText: ownReply })
   await expect(reply).toBeVisible(); await reply.hover(); await reply.getByRole('button', { name: 'Delete', exact: true }).click()
   await page.locator('.ma-confirm').getByRole('button', { name: 'Delete', exact: true }).click()
   await expect(foreign.getByText(ownReply, { exact: true })).toHaveCount(0)
   if (allowDeletions) {
    await foreign.locator('.ma-comment').first().hover()
    await foreign.getByRole('button', { name: 'Delete', exact: true }).first().click()
    await page.locator('.ma-confirm').getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(sidebar.getByText(foreignMessage, { exact: true })).toHaveCount(0)
   }
  })
 }
})
