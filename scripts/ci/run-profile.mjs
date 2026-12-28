import '../check-node.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { profileConfig, profileMajors, profileBrowsers } from './profiles.mjs'
const config = profileConfig(process.argv[2] ?? 'light')
const phase = process.argv[3] ?? 'all'
if (!['all', 'runtime', 'backend', 'browser', 'upgrade'].includes(phase)) throw new Error('Unknown phase')
const selected = profileMajors(config, phase, process.env.NC_VERSION)
const browserEngine = process.env.NC_BROWSER_ENGINE === 'all' ? undefined : process.env.NC_BROWSER_ENGINE
if (browserEngine) {
 if (phase !== 'browser' || !process.env.NC_VERSION) throw new Error('Browser partitions require the browser phase and NC_VERSION')
 profileBrowsers(config, browserEngine)
}
const output = resolve(`build/acceptance/${config.profile}/${phase}${['backend', 'browser'].includes(phase) && process.env.NC_VERSION ? '-nc' + process.env.NC_VERSION : ''}${browserEngine ? '-' + browserEngine : ''}`)
rmSync(output, { recursive: true, force: true }); mkdirSync(output, { recursive: true })
const fingerprint = () => {
 const hash = createHash('sha256')
 const files = execFileSync('git', ['ls-files', '-c', '-o', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
 for (const file of [...new Set(files)].sort()) { hash.update(file + '\0'); try { hash.update(readFileSync(file)) } catch (error) { if (error.code !== 'ENOENT') throw error; hash.update('deleted') } }
 return hash.digest('hex')
}
const evidence = { profile: config.profile, phase, majors: selected, commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), dirty: !!execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim(), sourceFingerprint: fingerprint(), node: process.versions.node, startedAt: new Date().toISOString(), steps: [], success: false }
evidence.browserEngine = browserEngine
function run(label, command, args, env = {}) {
 const start = Date.now()
 const result = spawnSync(command, args, { stdio: 'inherit', env: { ...process.env, ...env } })
 evidence.steps.push({ label, seconds: (Date.now() - start) / 1000, success: result.status === 0 })
 if (result.status !== 0) throw new Error(`${label} failed (${result.status}): ${result.error ?? ''}`)
}
try {
 if (phase === 'all' || phase === 'runtime') {
  run('runtime verification', 'npm', ['run', 'release:check'])
  run('tooling tests', 'npm', ['run', 'test:tooling'])
  run('PHP syntax', process.execPath, ['scripts/ci/php-syntax.mjs'])
 }
 for (const major of selected) {
  const env = { NC_VERSION: major, NC_TEST_PROFILE: config.profile }
  if (phase === 'all' || phase === 'backend') run(`NC${major} backend`, 'bash', ['scripts/ci/run-php-matrix.sh'], { ...env, NC_MATRIX_PHP_VERSIONS: config.php(major).join(' '), NC_MATRIX_DATABASES: config.databases.join(' '), NC_MATRIX_OUTPUT: `${output}/nc${major}-php` })
  if (phase === 'all' || phase === 'browser') run(`NC${major} browser`, process.execPath, ['scripts/ci/run-browser.mjs', config.profile], { ...env, NC_BROWSER_OUTPUT: `${output}/nc${major}-browser` })
  if (config.upgrades && (phase === 'all' || phase === 'upgrade')) run(`NC${major} app upgrade`, 'bash', ['scripts/ci/run-upgrade.sh', 'app'], { ...env, NC_UPGRADE_OUTPUT: `${output}/nc${major}-app-upgrade` })
 }
 if (config.upgrades && (phase === 'all' || phase === 'upgrade')) run('NC33 → NC34 server upgrade', 'bash', ['scripts/ci/run-upgrade.sh', 'server'], { NC_UPGRADE_OUTPUT: `${output}/server-upgrade` })
 evidence.runtime = JSON.parse(readFileSync('build/acceptance/release.json', 'utf8'))
 evidence.tarSha256 = createHash('sha256').update(readFileSync('build/mediaannotations.tar.gz')).digest('hex')
 if (fingerprint() !== evidence.sourceFingerprint) throw new Error('Source changed during verification; rerun')
 evidence.success = true
} finally {
 evidence.finishedAt = new Date().toISOString()
 writeFileSync(`${output}/evidence.json`, JSON.stringify(evidence, null, 2) + '\n')
}
