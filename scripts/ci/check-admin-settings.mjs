// Focused acceptance: one admin section, default, persisted off value and share override.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, expect } from 'playwright/test'
import { loginIfNeeded } from '../../e2e/helpers/nextcloud.ts'
import { createPublicLinkShare } from '../../e2e/helpers/ocsShare.ts'

const base = process.env.NC_BASE_URL ?? 'http://127.0.0.1:18087'
const major = process.env.NC_VERSION
const output = 'build/admin-settings-acceptance'
mkdirSync(output, { recursive: true })
const deadline = setTimeout(() => { console.error('Admin acceptance exceeded 90 seconds'); process.exit(2) }, 90_000)
const browser = await chromium.launch({ timeout: 15_000 })
const requests = []
try {
 const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' })
 const page = await context.newPage()
 page.setDefaultTimeout(10_000)
 const api = `${base}/ocs/v2.php/apps/mediaannotations/api/v1`
 const headers = { 'OCS-APIRequest': 'true' }
 const globalConfig = async () => {
  const response = await page.request.get(`${api}/public/config?format=json`, { headers, timeout: 10_000 })
  assert.equal(response.status(), 200)
  return (await response.json()).ocs.data
 }
 assert.equal((await globalConfig()).enablePublicShareAnnotations, true, 'Unset global setting defaults to on')
 assert.equal((await globalConfig()).allowPublicShareDeletions, false)
 await loginIfNeeded(page, { baseURL: base, username: 'admin', password: 'admin' })
 await page.goto(`${base}/settings/admin/mediaannotations`, { waitUntil: 'commit', timeout: 30_000 })
 await expect(page.getByRole('link', { name: 'Media Annotations', exact: true })).toBeVisible()
 await expect(page.getByRole('heading', { name: 'Comment email digests', exact: true })).toBeVisible()
 await expect(page.getByRole('radio', { name: 'File owner', exact: true })).toBeVisible()
 await expect(page.getByRole('radio', { name: 'Assigned reviewer', exact: true })).toBeVisible()
 await expect(page.getByRole('heading', { name: 'Public share links', exact: true })).toBeVisible()
 const enabled = page.getByRole('checkbox', { name: 'Enable annotations on public links', exact: true })
 await expect(enabled).toBeChecked({ timeout: 15_000 })
 await expect(page.getByRole('checkbox', { name: 'Let visitors delete other visitors’ comments', exact: true })).not.toBeChecked()
 await page.screenshot({ path: `${output}/nc${major}-admin.png` })
 const share = await createPublicLinkShare(base, 'e2e1', 'e2e1-pass-2026', '/Über 100% Bild.png')
 const tokenConfig = async () => {
  const response = await page.request.get(`${api}/public/${share.token}/config?format=json`, { headers, timeout: 10_000 })
  assert.equal(response.status(), 200)
  return (await response.json()).ocs.data
 }
 assert.equal((await tokenConfig()).enablePublicShareAnnotations, true)
 const guestContext = await browser.newContext({ serviceWorkers: 'block' })
 const guest = await guestContext.newPage()
 await guest.goto(share.url, { waitUntil: 'commit', timeout: 30_000 })
 await expect(guest.locator('.ma-public-sidebar .ma-sidebar')).toBeVisible({ timeout: 20_000 })
 await guest.screenshot({ path: `${output}/nc${major}-public-default.png` })
 await guestContext.close()
 page.on('response', response => {
  if (response.url().includes('declarative')) requests.push({ url: response.url(), status: response.status() })
 })
 // Nextcloud's styled switch label covers the native input.
 const toggle = page.locator('#enable_public_share_annotations_field-label')
 await toggle.click()
 await expect(enabled).not.toBeChecked()
 const save = page.getByRole('button', { name: 'Save', exact: true })
 if (await save.isVisible()) await save.click()
 await expect.poll(async () => (await globalConfig()).enablePublicShareAnnotations, { timeout: 10_000 }).toBe(false)
 await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 })
 await expect(enabled).not.toBeChecked({ timeout: 10_000 })
 assert.equal((await tokenConfig()).enablePublicShareAnnotations, false)
 await toggle.click()
 await expect(enabled).toBeChecked()
 if (await save.isVisible()) await save.click()
 await expect.poll(async () => (await globalConfig()).enablePublicShareAnnotations, { timeout: 10_000 }).toBe(true)
 // Use a separate owner request: the admin browser's cookies override Basic auth.
 const setShareChoice = enabled => fetch(`${api}/shares/${share.id}/config?format=json`, {
  method: 'PUT', headers: { ...headers, Authorization: `Basic ${Buffer.from('e2e1:e2e1-pass-2026').toString('base64')}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ enabled }), signal: AbortSignal.timeout(10_000),
 })
 const override = await setShareChoice(0)
 assert.equal(override.status, 200)
 assert.equal((await tokenConfig()).enablePublicShareAnnotations, false, 'An explicit per-share disable is preserved')
 const inherit = await setShareChoice(null)
 assert.equal(inherit.status, 200)
 assert.equal((await tokenConfig()).enablePublicShareAnnotations, true)
 writeFileSync(`${output}/nc${major}.json`, JSON.stringify({ success: true, major, checks: ['admin section', 'default enabled', 'public sidebar without opt-in', 'persisted global disable', 'per-share disable'], requests }, null, 2))
 console.log(`NC${major}: admin section, public default and saved global/share choices PASS`)
} finally {
 clearTimeout(deadline)
 await browser.close()
}
