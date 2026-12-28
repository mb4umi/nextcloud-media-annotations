// One bounded UI/API check, used immediately before and after a server upgrade.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { loginIfNeeded, openMediaAndAnnotationsTab } from '../../e2e/helpers/nextcloud.ts'

const phase = process.argv[2]
assert.ok(['before', 'after'].includes(phase))
const output = process.env.NC_UPGRADE_OUTPUT
const base = process.env.NC_BASE_URL
const statePath = process.env.NC_UPGRADE_STATE
assert.ok(output && base && statePath)
mkdirSync(output, { recursive: true })
const state = JSON.parse(readFileSync(statePath, 'utf8'))
const diagnostics = []
const deadline = setTimeout(() => { console.error('Upgrade UI check exceeded 90 seconds'); process.exit(2) }, 90_000)
const browser = await chromium.launch({ timeout: 15_000 })
try {
 const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
 const page = await context.newPage()
 page.on('pageerror', error => diagnostics.push({ pageError: error.message }))
 page.on('response', response => {
  if (response.url().includes('/apps/mediaannotations/')) diagnostics.push({ url: response.url(), status: response.status() })
 })
 await loginIfNeeded(page, { baseURL: base, username: process.env.NC_USERNAME, password: process.env.NC_PASSWORD })
 const response = await page.request.get(`${base}/ocs/v2.php/apps/mediaannotations/api/v1/annotations/${state.root.fileId}?format=json`, { headers: { 'OCS-APIRequest': 'true' }, timeout: 10_000 })
 assert.equal(response.status(), 200)
 const data = (await response.json()).ocs.data
 assert.ok(data.annotations.some(a => a.id === state.root.id && a.content === state.root.content))
 assert.ok(data.threads[state.root.id].some(a => a.id === state.reply.id && a.content === state.reply.content))
 assert.equal(data.annotations.find(a => a.id === state.root.id).overlayData, state.root.overlayData)
 await openMediaAndAnnotationsTab(page, { baseURL: base, fileName: process.env.NC_MEDIA_FILE })
 const sidebar = page.locator('.app-sidebar .ma-sidebar')
 await sidebar.getByText(state.root.content, { exact: true }).waitFor({ state: 'visible', timeout: 15_000 })
 if (phase === 'before') {
  state.browserComment = 'NC33 browser comment preserved through NC34 upgrade'
  await sidebar.getByRole('textbox', { name: 'Add a comment…', exact: true }).fill(state.browserComment)
  await sidebar.getByRole('button', { name: 'Comment', exact: true }).click()
  writeFileSync(statePath, JSON.stringify(state), { mode: 0o600 })
 }
 await sidebar.getByText(state.browserComment, { exact: true }).waitFor({ state: 'visible', timeout: 15_000 })
 await page.screenshot({ path: `${output}/${phase}-internal.png` })
 const guestContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
 const guest = await guestContext.newPage()
 await guest.goto(state.share.url, { waitUntil: 'commit', timeout: 30_000 })
 const publicSidebar = guest.locator('.ma-public-sidebar .ma-sidebar')
 await publicSidebar.getByText(state.root.content, { exact: true }).waitFor({ state: 'visible', timeout: 30_000 })
 await guest.screenshot({ path: `${output}/${phase}-public.png` })
 writeFileSync(`${output}/${phase}-ui.json`, JSON.stringify({ success: true, phase, fileId: state.root.fileId, rootId: state.root.id, replyId: state.reply.id, diagnostics }, null, 2))
 console.log(`${phase}: API, internal sidebar, public sidebar and existing comments OK`)
} catch (error) {
 writeFileSync(`${output}/${phase}-ui.json`, JSON.stringify({ success: false, phase, error: error.stack, diagnostics }, null, 2))
 throw error
} finally {
 clearTimeout(deadline)
 await browser.close()
}
