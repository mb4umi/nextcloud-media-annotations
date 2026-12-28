import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const baseURL = (process.env.NC_BASE_URL ?? 'http://localhost:8080').replace(/\/+$/, '')
const username = process.env.NC_USERNAME
const password = process.env.NC_PASSWORD
const fileName = (process.env.NC_MEDIA_FILE ?? 'Nextcloud.png').trim() || 'Nextcloud.png'

if (!username || !password) {
	console.error('[upload-fixture] Missing NC_USERNAME or NC_PASSWORD')
	process.exit(2)
}

const fixturePath = process.env.NC_FIXTURE_BASE64_PATH
	? path.resolve(process.env.NC_FIXTURE_BASE64_PATH)
	: path.resolve('e2e/fixtures/nextcloud.png.base64')

function basicAuthHeader(u, p) {
	return `Basic ${Buffer.from(`${u}:${p}`, 'utf8').toString('base64')}`
}

function davUrlForFile(u, file) {
	// Nextcloud WebDAV Files endpoint
	return `${baseURL}/remote.php/dav/files/${encodeURIComponent(u)}/${encodeURIComponent(file)}`
}

async function ensureUploaded() {
	const b64 = (await fs.readFile(fixturePath, 'utf8')).trim()
	const buf = Buffer.from(b64, 'base64')

	const putUrl = davUrlForFile(username, fileName)
	const res = await fetch(putUrl, {
		method: 'PUT',
		headers: {
			Authorization: basicAuthHeader(username, password),
			'Content-Type': fileName.endsWith('.mp4') ? 'video/mp4' : 'image/png',
		},
		body: buf,
	})
	if (!res.ok) {
		const text = await res.text().catch(() => '')
		throw new Error(`WebDAV PUT failed (${res.status}): ${text.slice(0, 300)}`)
	}
}

try {
	await ensureUploaded()
	console.log(`[upload-fixture] Uploaded ${fileName} for ${username}`)
	process.exit(0)
} catch (e) {
	console.error(`[upload-fixture] ${e?.message ?? String(e)}`)
	process.exit(1)
}

