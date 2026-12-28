import process from 'node:process'

const baseURL = (process.env.NC_BASE_URL ?? 'http://localhost:8080').replace(/\/+$/, '')
const timeoutMs = Number(process.env.NC_WAIT_TIMEOUT_MS ?? 180_000)
const intervalMs = Number(process.env.NC_WAIT_INTERVAL_MS ?? 2_000)

function sleep(ms) {
	return new Promise((r) => setTimeout(r, ms))
}

async function checkStatus() {
	const url = `${baseURL}/status.php`
	const res = await fetch(url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(10_000) })
	if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` }
	const json = await res.json().catch(() => null)
	const installed = Boolean(json?.installed && !json.maintenance && !json.needsDbUpgrade)
	const versionMatches = !process.env.NC_VERSION || String(json?.version).startsWith(process.env.NC_VERSION + '.')
	return { ok: installed && versionMatches, reason: installed && versionMatches ? `ready ${json.version}` : `not ready (${json?.version}, maintenance=${json?.maintenance})`, json }
}

const start = Date.now()
let lastReason = ''

// eslint-disable-next-line no-constant-condition
while (true) {
	try {
		const r = await checkStatus()
		if (r.ok) {
			console.log(`[wait-nextcloud] Ready: ${baseURL} (${r.reason})`)
			process.exit(0)
		}
		lastReason = r.reason
	} catch (e) {
		lastReason = e?.message ?? String(e)
	}

	const elapsed = Date.now() - start
	if (elapsed > timeoutMs) {
		console.error(`[wait-nextcloud] Timeout after ${timeoutMs}ms. Last reason: ${lastReason}`)
		process.exit(1)
	}
	await sleep(intervalMs)
}

