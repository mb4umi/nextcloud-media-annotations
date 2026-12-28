import { spawnSync } from 'node:child_process'
import process from 'node:process'

const baseURL = process.env.NC_BASE_URL ?? 'http://localhost:8080'

async function isReachable(url) {
	try {
		const controller = new AbortController()
		const timeout = setTimeout(() => controller.abort(), 2500)
		const res = await fetch(url, {
			method: 'GET',
			redirect: 'follow',
			signal: controller.signal,
		})
		clearTimeout(timeout)
		return Boolean(res && (res.ok || res.status === 401 || res.status === 403))
	} catch {
		return false
	}
}

if (!(await isReachable(baseURL))) {
	// Keep local commits unblocked when no dev Nextcloud is running.
	const ci = process.env.NC_REQUIRE_SERVER === '1' || Boolean(process.env.CI && process.env.CI !== 'false')
	if (ci) console.error(`[e2e:smoke] Failed: ${baseURL} not reachable in CI.`)
	else console.log(`[e2e:smoke] Skipping: ${baseURL} not reachable. Set NC_BASE_URL to run.`)
	process.exit(ci ? 1 : 0)
}

const args = process.argv.slice(2)
const selection = args.includes('--grep') || args.includes('-g') ? [] : ['-g', '@smoke']
const result = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['playwright', 'test', ...selection, ...args], {
	stdio: 'inherit',
	env: process.env,
})
process.exit(result.status ?? 1)

