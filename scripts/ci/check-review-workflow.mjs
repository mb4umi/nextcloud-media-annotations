// Integration checks against a disposable, provisioned Nextcloud instance only.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const base = process.env.NC_BASE_URL?.replace(/\/$/, '')
const pool = (process.env.NC_USER_POOL ?? '').split(',').filter(Boolean).map(pair => {
 const separator = pair.indexOf(':'); return { user: pair.slice(0, separator), pass: pair.slice(separator + 1) }
})
if (!base || pool.length < 2) throw new Error('Use a disposable NC_BASE_URL and two provisioned NC_USER_POOL accounts')
const [owner, editor] = pool
const auth = user => ({ Authorization: `Basic ${Buffer.from(`${user.user}:${user.pass}`).toString('base64')}`, 'OCS-APIRequest': 'true' })
const app = '/ocs/v2.php/apps/mediaannotations/api/v1'
async function request(path, method = 'GET', body, user = owner, expected = 200) {
 const response = await fetch(`${base}${path}${path.includes('?') ? '&' : '?'}format=json`, {
  method, headers: { ...(user ? auth(user) : { 'OCS-APIRequest': 'true' }), ...(body ? { 'Content-Type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
 })
 const text = await response.text()
 assert.equal(response.status, expected, `${method} ${path}: ${text}`)
 return text && response.headers.get('content-type')?.includes('json') ? JSON.parse(text).ocs.data : null
}
const folder = `review-workflow-${Date.now()}`
const path = `/${folder}/Review.png`
const dav = `${base}/remote.php/dav/files/${encodeURIComponent(owner.user)}`
async function fileId(path) {
 const response = await fetch(dav + path, { method: 'PROPFIND', headers: { ...auth(owner), Depth: '0', 'Content-Type': 'application/xml' }, body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' })
 assert.equal(response.status, 207)
 const xml = await response.text(); const match = xml.match(/<(?:[\w-]+:)?fileid>(\d+)<\//)
 assert.ok(match, xml); return Number(match[1])
}
assert.equal((await fetch(dav + '/' + folder, { method: 'MKCOL', headers: auth(owner) })).status, 201)
const png = Buffer.from(readFileSync(new URL('../../e2e/fixtures/nextcloud.png.base64', import.meta.url), 'utf8').trim(), 'base64')
assert.equal((await fetch(dav + path, { method: 'PUT', headers: auth(owner), body: png })).status, 201)
const id = await fileId(path)
const folderId = await fileId('/' + folder)
try {
 const initial = await request(`${app}/annotations/${id}`)
 assert.ok(initial.mediaVersion)
 const shared = await request('/ocs/v2.php/apps/files_sharing/api/v1/shares', 'POST', { path, shareType: 0, shareWith: editor.user, permissions: 31 })
 assert.ok(shared.id)
 await request(`${app}/status/${id}/editor`, 'PUT', { editorUid: editor.user, mediaVersion: initial.mediaVersion })
 const publicShare = await request('/ocs/v2.php/apps/files_sharing/api/v1/shares', 'POST', { path, shareType: 3, permissions: 1 })
 const guestPath = `${app}/public/${publicShare.token}`
 const own = await request(`${app}/annotations`, 'POST', { fileId: id, content: 'Original owner comment', mediaVersion: initial.mediaVersion }, owner, 201)
 await request(`${app}/annotations/${own.id}`, 'PUT', { content: 'Forbidden foreign edit' }, editor, 403)
 await request(`${app}/annotations/${own.id}`, 'PUT', { content: 'Edited owner comment' })
 const guest = await request(`${guestPath}/annotations`, 'POST', { authorName: 'Client', content: 'Guest feedback', mediaVersion: initial.mediaVersion }, null, 201)
 await request(`${guestPath}/annotations/${guest.id}`, 'PUT', { content: 'Edited guest feedback', deleteSecret: guest.deleteSecret }, null)
 await request(`${guestPath}/annotations/${guest.id}`, 'PUT', { content: 'Forged edit', deleteSecret: 'wrong' }, null, 404)
 const notifications = await request('/ocs/v2.php/apps/notifications/api/v2/notifications', 'GET', undefined, editor)
 assert.ok(notifications.some(n => n.app === 'mediaannotations' && String(n.object_id) === String(id)), 'Assigned editor must receive feedback notifications')
 await request(`${app}/annotations/${own.id}/accept`, 'POST')
 assert.equal((await request(`${app}/status/${id}`)).status, 'none', 'Done comments must not approve the file')
 await request(`${guestPath}/review/approve`, 'POST', { mediaVersion: initial.mediaVersion, authorName: 'Client' }, null, 404)
 const approval = await request(`${app}/status/${id}`, 'PUT', { status: 'approved', mediaVersion: initial.mediaVersion })
 assert.equal(approval.status, 'approved'); assert.ok(approval.approvalAt)
 assert.equal(approval.approvalName, owner.user)
 const publicData = await request(`${guestPath}/annotations`, 'GET', undefined, null)
 assert.ok(!JSON.stringify(publicData).includes(publicShare.token), 'Public responses must not echo bearer tokens')
 assert.equal(publicData.annotations.find(a => a.id === own.id).belongsToCurrentShare, false)
 assert.equal(publicData.annotations.find(a => a.id === guest.id).belongsToCurrentShare, true)
 const internalData = await request(`${app}/annotations/${id}`, 'GET', undefined, editor)
 assert.ok(!JSON.stringify(internalData).includes(publicShare.token), 'Internal readers must not receive public link tokens')
 assert.ok(!JSON.stringify(internalData).includes('shareToken'))
 assert.equal(publicData.review.status, 'approved')
 assert.ok(!('editorUid' in publicData.review))
 const overview = await request(`${app}/folders/${folderId}/reviews`)
 assert.equal(overview.length, 1); assert.equal(overview[0].openComments, 1); assert.equal(overview[0].review.editorUid, editor.user)
 // A different valid PNG overwrites the same file ID and changes its ETag.
 const replacement = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2u0AAAAASUVORK5CYII=', 'base64')
 assert.equal((await fetch(dav + path, { method: 'PUT', headers: auth(owner), body: replacement })).status, 204)
 assert.equal(await fileId(path), id)
 const current = await request(`${app}/annotations/${id}`)
 assert.notEqual(current.mediaVersion, initial.mediaVersion)
 assert.equal(current.annotations.length, 0)
 const status = await request(`${app}/status/${id}`)
 assert.equal(status.status, 'none'); assert.equal(status.editorUid, editor.user)
 assert.equal((await request(`${app}/status/${id}?mediaVersion=${initial.mediaVersion}`)).status, 'approved')
 const old = await request(`${app}/annotations/${id}?mediaVersion=${initial.mediaVersion}`)
 assert.equal(old.annotations.length, 2)
 await request(`${guestPath}/annotations/${guest.id}`, 'DELETE', { deleteSecret: guest.deleteSecret }, null, 409)
 const preserved = await request(`${app}/annotations/${id}?mediaVersion=${initial.mediaVersion}`)
 assert.ok(preserved.annotations.some(a => a.id === guest.id && a.status !== 'deleted'))
 await request(`${app}/annotations`, 'POST', { fileId: id, content: 'Stale review', mediaVersion: initial.mediaVersion }, owner, 409)
 await request(`${app}/status/${id}`, 'PUT', { status: 'approved', mediaVersion: initial.mediaVersion }, owner, 409)
 await request(`${app}/annotations/${own.id}`, 'PUT', { content: 'Cannot change archive' }, owner, 409)
 console.log('Review workflow passed: own/guest edits, receipts, editor notification, folder overview, completion vs approval, ETag overwrite isolation and stale writes')
} finally {
 // A fixture folder contains only generated test files. Clean up even after failures.
 await fetch(dav + '/' + folder, { method: 'DELETE', headers: auth(owner) })
}
