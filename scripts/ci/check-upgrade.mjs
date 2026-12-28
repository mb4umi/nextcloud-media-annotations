// Seed using the previous runtime, then verify after replacing the package.
// Run only against a disposable Nextcloud test instance.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
const base = process.env.NC_BASE_URL?.replace(/\/$/, '')
const username = process.env.NC_USERNAME
const password = process.env.NC_PASSWORD
if (!base || !username || !password) throw new Error('Set NC_BASE_URL, NC_USERNAME and NC_PASSWORD for the disposable instance')
const legacy = process.env.NC_UPGRADE_LEGACY === '1'
const overlayData = JSON.stringify({ v: 1, tool: 'point', frameTimeMs: 5200, data: { x: 0.2, y: 0.3 } })
const statePath = process.env.NC_UPGRADE_STATE ?? '/tmp/mediaannotations-upgrade.json'
const app = '/ocs/v2.php/apps/mediaannotations/api/v1'
async function request(path, method = 'GET', data, owner = false) {
 const response = await fetch(`${base}${path}${path.includes('?') ? '&' : '?'}format=json`, {
  method, headers: { 'OCS-APIRequest': 'true', ...(owner ? { Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}` } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) },
  body: data ? JSON.stringify(data) : undefined,
 })
 const text = await response.text()
 assert.ok(response.ok, `${method} ${path}: HTTP ${response.status}: ${text}`)
 return response.status === 204 ? null : JSON.parse(text).ocs.data
}
if (process.argv[2] === 'seed') {
 const share = await request('/ocs/v2.php/apps/files_sharing/api/v1/shares', 'POST', { path: `/${process.env.NC_MEDIA_FILE ?? 'Nextcloud.png'}`, shareType: 3, permissions: 1 }, true)
 await request(`${app}/shares/${share.id}/config`, 'PUT', { enabled: 1, allowDeletions: 0 }, true)
 const root = await request(`${app}/public/${share.token}/annotations`, 'POST', { authorName: 'Upgrade Guest', content: 'Preserve existing root', overlayData, timestampMs: 5200 })
 const reply = await request(`${app}/public/${share.token}/annotations`, 'POST', { authorName: 'Upgrade Guest', content: 'Preserve existing reply', parentId: root.id })
 await request(`${app}/status/${root.fileId}`, 'PUT', { status: 'reviewed' }, true)
 let review
 if (!legacy) {
  const current = await request(`${app}/annotations/${root.fileId}`, 'GET', undefined, true)
  await request(`${app}/status/${root.fileId}/editor`, 'PUT', { editorUid: username, mediaVersion: current.mediaVersion }, true)
  review = await request(`${app}/status/${root.fileId}`, 'PUT', { status: 'approved', mediaVersion: current.mediaVersion }, true)
 }
 await writeFile(statePath, JSON.stringify({ share, root, reply, review }), { mode: 0o600 })
 console.log('Seeded old-runtime annotations, share overrides, and deletion receipts')
} else if (process.argv[2] === 'verify') {
 const { share, root, reply, review } = JSON.parse(await readFile(statePath, 'utf8'))
 const config = await request(`${app}/shares/${share.id}/config`, 'GET', undefined, true)
 assert.equal(config.enabled, 1); assert.equal(config.allowDeletions, 0)
 const list = await request(`${app}/public/${share.token}/annotations`)
 const status = await request(`${app}/status/${root.fileId}`, 'GET', undefined, true)
 assert.equal(status.status, legacy ? 'reviewed' : 'approved')
 assert.equal(status.mediaVersion, list.mediaVersion)
 if (legacy) { assert.equal(status.approvalAt, 0); assert.equal(status.editorUid, username) }
 else {
  assert.equal(status.editorUid, username); assert.equal(status.approvalAt, review.approvalAt)
  assert.equal(status.approvalName, review.approvalName); assert.equal(status.mediaVersion, review.mediaVersion)
 }
 const savedRoot = list.annotations.find(a => a.id === root.id)
 assert.equal(savedRoot.overlayData, overlayData); assert.equal(savedRoot.timestampMs, 5200)
 assert.ok(list.annotations.some(a => a.id === root.id && a.content === root.content))
 assert.ok(list.threads[root.id].some(a => a.id === reply.id && a.content === reply.content))
 await request(`${app}/public/${share.token}/annotations/${root.id}`, 'DELETE', { deleteSecret: root.deleteSecret })
 const deleted = await request(`${app}/public/${share.token}/annotations?includeDeleted=true`)
 assert.equal(deleted.annotations.find(a => a.id === root.id).status, 'deleted')
 assert.equal(deleted.threads[root.id].find(a => a.id === reply.id).status, 'deleted')
 console.log('Upgrade preserved annotations, share overrides and receipts; self-delete cascaded with moderation disabled')
} else throw new Error('Use seed or verify')
