import { spawnSync, execFileSync } from 'node:child_process'
import { mkdirSync, cpSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { profileConfig, profileBrowsers } from './profiles.mjs'
const config = profileConfig(process.argv[2] ?? 'light')
const browsers = profileBrowsers(config, process.env.NC_BROWSER_ENGINE)
const major = process.env.NC_VERSION ?? '34'
const failures = []
const output = resolve(process.env.NC_BROWSER_OUTPUT ?? `build/acceptance/${config.profile}/browser-nc${major}`)
mkdirSync(output, { recursive: true })
const env = { ...process.env, NC_VERSION: major, NC_RUNTIME_STAGE: 'build/sign/mediaannotations', NC_ALLOW_OLD_RUNTIME: '0', COMPOSE_FILE: resolve('docker-compose.ci.yml'), COMPOSE_PROJECT_NAME: `ma-test-browser-${major}-${process.pid}`, NC_HTTP_PORT: process.env.NC_HTTP_PORT ?? '18086', NC_REQUIRE_SERVER: '1', NC_TEST_PROVISIONED: '1', PW_RETRIES: '0', NC_MEDIA_FILE: 'Über 100% Bild.png', NC_PUBLIC_SHARE_PATH: '/Über 100% Bild.png', NC_USER_POOL: 'e2e1:e2e1-pass-2026,e2e2:e2e2-pass-2026', PW_WORKERS: process.env.PW_WORKERS ?? '2' }
env.NC_BASE_URL = `http://127.0.0.1:${env.NC_HTTP_PORT}`
function run(command, args, overrides = {}) {
 const result = spawnSync(command, args, { stdio: 'inherit', env: { ...env, ...overrides } })
 if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed (${result.status})`)
}
try {
 run('bash', ['scripts/ci/setup-test-server.sh'])
 const server = JSON.parse(execFileSync('docker', ['compose', 'exec', '-T', 'nextcloud', 'php', 'occ', 'status', '--output=json'], { env, encoding: 'utf8' }))
 if (!server.versionstring.startsWith(`${major}.`)) throw new Error('Wrong Nextcloud version')
 const appVersion = execFileSync('docker', ['compose', 'exec', '-T', '-u', 'www-data', 'nextcloud', 'php', 'occ', 'config:app:get', 'mediaannotations', 'installed_version'], { env, encoding: 'utf8' }).trim()
 const packageVersion = readFileSync('build/sign/mediaannotations/appinfo/info.xml', 'utf8').match(/<version>([^<]+)<\/version>/)?.[1]
 if (appVersion !== packageVersion) throw new Error('Wrong app runtime installed')
 const php = execFileSync('docker', ['compose', 'exec', '-T', 'nextcloud', 'php', '-r', 'echo PHP_VERSION;'], { env, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 })
 writeFileSync(`${output}/runtime.json`, JSON.stringify({ server, php, appVersion, browsers, webroots: config.webroots }, null, 2))
 // Browser-independent API coverage runs once per server version, not per browser/path.
 run(process.execPath, ['scripts/ci/check-review-workflow.mjs'])
 for (const root of config.webroots) {
  env.NC_TEST_WEBROOT = root; env.NC_BASE_URL = `http://127.0.0.1:${env.NC_HTTP_PORT}${root}`
  run('bash', ['scripts/ci/configure-webroot.sh'])
  run(process.execPath, ['scripts/ci/wait-nextcloud.mjs'])
  for (const browser of browsers) {
   // Fresh fixture IDs prevent prior profiles/paths from leaking comments or approvals.
   for (const user of ['e2e1', 'e2e2']) {
    const auth = { Authorization: `Basic ${Buffer.from(`${user}:${user}-pass-2026`).toString('base64')}` }
    for (const file of [env.NC_MEDIA_FILE, 'Nextcloud.mp4']) {
     const result = await fetch(`${env.NC_BASE_URL}/remote.php/dav/files/${user}/${encodeURIComponent(file)}`, { method: 'DELETE', headers: auth, signal: AbortSignal.timeout(30_000) })
     if (![204, 404].includes(result.status)) throw new Error(`Fixture reset failed: ${result.status}`)
     run(process.execPath, ['scripts/ci/upload-fixture.mjs'], { NC_USERNAME: user, NC_PASSWORD: `${user}-pass-2026`, NC_MEDIA_FILE: file, NC_FIXTURE_BASE64_PATH: file.endsWith('.mp4') ? 'e2e/fixtures/nextcloud.mp4.base64' : 'e2e/fixtures/nextcloud.png.base64' })
    }
   }
   rmSync('playwright-report', { recursive: true, force: true }); rmSync('test-results', { recursive: true, force: true })
   const target = `${output}/${root ? 'subpath' : 'root'}-${browser}`
   let success = false
   try { run('npm', ['run', config.profile === 'light' ? 'e2e:smoke' : 'e2e:acceptance', '--', `--project=${browser}`]); success = true }
   catch (error) { console.error(error) }
   finally {
    mkdirSync(target, { recursive: true })
    for (const dir of ['playwright-report', 'test-results']) if (existsSync(dir)) cpSync(dir, `${target}/${dir}`, { recursive: true })
   }
   try {
    const report = JSON.parse(readFileSync(`${target}/playwright-report/results.json`, 'utf8'))
    if (!success || report.stats.expected < 1 || report.stats.unexpected || report.stats.flaky) throw new Error('Empty, failed or flaky browser suite')
    if (report.stats.skipped && !(config.profile === 'full' && browser === 'mobile-webkit' && report.stats.skipped === 2)) throw new Error('Unexpected skipped browser tests')
   } catch (error) {
    failures.push(`${root || '/'}: ${browser}`)
    console.error(`[browser matrix] ${failures.at(-1)}: ${error.message}`)
   }
  }
 }
 if (failures.length) throw new Error(`Failed browser cases: ${failures.join(', ')}`)
} catch (error) {
 const logs = spawnSync('docker', ['compose', 'logs', '--no-color'], { env, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 })
 writeFileSync(`${output}/compose.log`, logs.stdout ?? logs.stderr ?? '')
 const serverLog = spawnSync('docker', ['compose', 'exec', '-T', 'nextcloud', 'cat', 'data/nextcloud.log'], { env, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 })
 writeFileSync(`${output}/nextcloud.log`, serverLog.stdout ?? serverLog.stderr ?? '')
 throw error
} finally {
 run('docker', ['compose', 'down', '-v'])
}
