// Opt-in, isolated browser diagnostic. No default npm/CI integration.
import { spawnSync, execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { resolve, join, isAbsolute, relative } from 'node:path'
import { createHash } from 'node:crypto'

const root = process.cwd()
if (!existsSync(join(root, 'docker-compose.ci.yml'))) throw new Error('Run from repository root')
const command = process.argv[2]
if (!['setup', 'run', 'install-runtime', 'apply-viewer', 'restore-viewer', 'cleanup'].includes(command)) {
 throw new Error('Commands: setup, run LABEL [all|ten], install-runtime, apply-viewer, restore-viewer, cleanup; see README.md')
}
const requestedOutput = process.env.NC35_VIEWER_TEST_OUTPUT
if (requestedOutput && !isAbsolute(requestedOutput)) throw new Error('NC35_VIEWER_TEST_OUTPUT must be an absolute path below this repository\'s build directory')
const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
const output = requestedOutput ?? join(root, 'build/acceptance/nc35-viewer-startup', timestamp)
const relativeOutput = relative(join(root, 'build'), output)
if (!relativeOutput || relativeOutput.startsWith('..') || isAbsolute(relativeOutput)) {
 throw new Error('Diagnostic captures must stay below this repository\'s ignored build directory')
}
if (command !== 'setup' && !requestedOutput) {
 throw new Error('Set NC35_VIEWER_TEST_OUTPUT to the absolute capture directory used by setup so the same owned stack is reused')
}
mkdirSync(output, { recursive: true })
const statePath = join(output, 'stack.json')
const versionsPath = join(output, 'versions.json')
const baseVersions = JSON.parse(readFileSync(join(root, 'scripts/ci/nextcloud-versions.json'), 'utf8'))
const previews = JSON.parse(readFileSync(join(root, 'scripts/ci/nextcloud-preview-versions.json'), 'utf8'))
writeFileSync(versionsPath, JSON.stringify({ ...baseVersions, '35': { ...previews['35'], coreRef: 'v35.0.2', php: ['8.3', '8.4', '8.5'] } }, null, 2) + '\n')
let state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : null
if (command === 'setup') {
 if (state && !state.cleanedAt) throw new Error('Owned stack already exists; use run/cleanup rather than recreating it')
 state = { project: `ma-test-nc35-webkit-resolution-${process.pid}`, port: process.env.NC_HTTP_PORT ?? '18086', createdAt: new Date().toISOString() }
 writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n')
}
if (!state || !/^ma-test-nc35-webkit-resolution-\d+$/.test(state.project)) throw new Error('Missing diagnostic-owned stack state; run setup first')
if (command !== 'setup' && state.cleanedAt) throw new Error('This owned stack was already cleaned up; use a new capture directory for another explicitly requested run')
const env = {
 ...process.env,
 NC_VERSION: '35', NC_TEST_VERSIONS_FILE: versionsPath,
 NEXTCLOUD_IMAGE: previews['35'].image,
 COMPOSE_FILE: join(root, 'docker-compose.ci.yml'), COMPOSE_PROJECT_NAME: state.project,
 NC_HTTP_PORT: state.port, NC_RUNTIME_STAGE: 'build/sign/mediaannotations', NC_ALLOW_OLD_RUNTIME: '0',
 NC_BASE_URL: `http://127.0.0.1:${state.port}`, NC_REQUIRE_SERVER: '1', NC_TEST_PROVISIONED: '1',
 NC_MEDIA_FILE: 'Über 100% Bild.png', NC_PUBLIC_SHARE_PATH: '/Über 100% Bild.png',
 NC_USER_POOL: 'e2e1:e2e1-pass-2026,e2e2:e2e2-pass-2026', PW_WORKERS: '2', PW_RETRIES: '0',
}
function run(program, args, overrides = {}, allowFailure = false) {
 const result = spawnSync(program, args, { cwd: root, env: { ...env, ...overrides }, stdio: 'inherit' })
 if (!allowFailure && result.status !== 0) throw new Error(`${program} failed (${result.status})`)
 return result.status === 0
}
function captureDocker(args) {
 return execFileSync('docker', ['compose', ...args], { cwd: root, env, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 })
}
if (command === 'setup') {
 run('bash', ['scripts/ci/setup-test-server.sh'])
 run(process.execPath, ['scripts/ci/check-review-workflow.mjs'])
 console.log(`Prepared owned stack ${state.project}; persistent previews are untouched`)
 console.log(`Capture directory: ${output}`)
 console.log('Use this absolute directory as NC35_VIEWER_TEST_OUTPUT for run/install-runtime/cleanup')
} else if (command === 'install-runtime') {
 run('docker', ['compose', 'exec', '-T', 'nextcloud', 'sh', '-c', 'cp -a /app-src/build/sign/mediaannotations/. custom_apps/mediaannotations/; chown -R www-data:www-data custom_apps/mediaannotations'])
 run('docker', ['compose', 'exec', '-T', '-u', 'www-data', 'nextcloud', 'php', 'occ', 'upgrade'])
} else if (command === 'apply-viewer' || command === 'restore-viewer') {
 const proof = process.env.NC35_VIEWER_PROOF_DIR
 if (!proof || !isAbsolute(proof) || !existsSync(proof)) {
  throw new Error('Set NC35_VIEWER_PROOF_DIR to the existing absolute capture directory prepared by the Viewer proof tools')
 }
 const relativeProof = relative(join(root, 'build'), proof)
 if (!relativeProof || relativeProof.startsWith('..') || isAbsolute(relativeProof)) throw new Error('Viewer proof input must be below this repository\'s ignored build directory')
 const manifest = JSON.parse(readFileSync(join(proof, 'asset-manifest.json'), 'utf8'))
 const originalHash = '097a4ad44b6a50174f0f03d3ac71b9dc5dd5f3d957f4753692d32054e1bed890'
 const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex')
 const original = join(proof, 'viewer-main.original.mjs')
 const patched = join(proof, 'viewer-main.patched.mjs')
 if (manifest.inputSha256 !== originalHash || hash(original) !== originalHash) throw new Error('Unsupported original Viewer asset; expected the reviewed NC35.0.2 capture')
 const patchedHash = manifest.outputSha256
 if (typeof patchedHash !== 'string' || !/^[a-f0-9]{64}$/.test(patchedHash) || patchedHash === originalHash || hash(patched) !== patchedHash) throw new Error('Patched Viewer asset does not match asset-manifest.json')
 const source = command === 'apply-viewer' ? patched : original
 const expected = command === 'apply-viewer' ? patchedHash : originalHash
 // All paths/data are structured exec arguments, never interpolated shell/PHP.
 // PHP checks the installed asset before mutation, then replaces it atomically.
 const operation = JSON.parse(captureDocker([
  'exec', '-T',
  '-e', `NC35_VIEWER_SOURCE=/app-src/${relative(root, source)}`,
  '-e', `NC35_VIEWER_ORIGINAL_SHA256=${originalHash}`,
  '-e', `NC35_VIEWER_PATCHED_SHA256=${patchedHash}`,
  '-e', `NC35_VIEWER_EXPECTED_SHA256=${expected}`,
  'nextcloud', 'php', '-r', `
$target = '/var/www/html/apps/viewer/js/viewer-main.mjs';
$source = getenv('NC35_VIEWER_SOURCE');
$original = getenv('NC35_VIEWER_ORIGINAL_SHA256');
$patched = getenv('NC35_VIEWER_PATCHED_SHA256');
$expected = getenv('NC35_VIEWER_EXPECTED_SHA256');
$before = hash_file('sha256', $target);
if (!in_array($before, [$original, $patched], true)) {
 throw new RuntimeException('Refusing unknown installed Viewer asset');
}
if (hash_file('sha256', $source) !== $expected) {
 throw new RuntimeException('Container proof input differs from the validated capture');
}
if ($before !== $expected) {
 $temporary = tempnam(dirname($target), '.mediaannotations-viewer-');
 if ($temporary === false) throw new RuntimeException('Cannot create atomic Viewer replacement');
 try {
  if (!copy($source, $temporary) || !chmod($temporary, 0644) || !chown($temporary, 'www-data') || !chgrp($temporary, 'www-data')) {
   throw new RuntimeException('Cannot prepare Viewer replacement');
  }
  if (hash_file('sha256', $temporary) !== $expected) throw new RuntimeException('Temporary Viewer hash mismatch');
  if (hash_file('sha256', $target) !== $before) throw new RuntimeException('Installed Viewer changed during replacement');
  if (!rename($temporary, $target)) throw new RuntimeException('Atomic Viewer rename failed');
 } finally {
  if (is_file($temporary)) unlink($temporary);
 }
}
clearstatcache(true, $target);
$after = hash_file('sha256', $target);
if ($after !== $expected) throw new RuntimeException('Installed Viewer hash verification failed');
echo json_encode(['beforeSha256' => $before, 'afterSha256' => $after, 'changed' => $before !== $after], JSON_THROW_ON_ERROR);
`,
 ]))
 const record = { command, project: state.project, at: new Date().toISOString(), originalSha256: originalHash, patchedSha256: patchedHash, ...operation }
 const historyPath = join(output, 'viewer-operations.json')
 const history = existsSync(historyPath) ? JSON.parse(readFileSync(historyPath, 'utf8')) : []
 history.push(record)
 writeFileSync(historyPath, JSON.stringify(history, null, 2) + '\n')
 console.log(JSON.stringify(record))
} else if (command === 'cleanup') {
 run('docker', ['compose', 'down', '-v'])
 state.cleanedAt = new Date().toISOString()
 writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n')
} else if (command === 'run') {
 const label = process.argv[3]
 const selection = process.argv[4] ?? 'all'
 if (!label || !/^[a-z0-9][a-z0-9_-]*$/.test(label) || !['all', 'ten'].includes(selection)) throw new Error('run LABEL [all|ten]')
 const targetRoot = join(output, label)
 if (existsSync(targetRoot)) throw new Error('Output label already exists; never overwrite earlier evidence')
 mkdirSync(targetRoot, { recursive: true })
 const appVersion = captureDocker(['exec', '-T', '-u', 'www-data', 'nextcloud', 'php', 'occ', 'config:app:get', 'mediaannotations', 'installed_version']).trim()
 const manifest = {
  startedAt: new Date().toISOString(), selection,
  project: state.project, workers: 2, retries: 0,
  hostNode: process.versions.node,
  commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  dirty: Boolean(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim()),
  server: JSON.parse(captureDocker(['exec', '-T', 'nextcloud', 'php', 'occ', 'status', '--output=json'])),
  appVersion,
  sourceHashes: captureDocker(['exec', '-T', 'nextcloud', 'sha256sum', 'dist/files-main.js', 'dist/core-common.js', 'apps/viewer/js/viewer-main.mjs', 'custom_apps/mediaannotations/js/mediaannotations-init.js']).trim().split('\n'),
  runtimeNote: 'Nextcloud/MariaDB in isolated Docker; same native macOS WebKit profiles as original matrix; no fallback opening or assertion/retry changes',
  groups: [],
 }
 if (manifest.server.versionstring !== '35.0.2') throw new Error('Expected NC35.0.2')
 const groups = [
  { path: '', project: 'mobile-webkit', cases: 2, grep: 'compact admin controls select the uploader and stay in one row|only authenticated team members can approve a version' },
  { path: '/nextcloud', project: 'webkit', cases: 4, grep: 'opens a media file and switches sidebar to Annotations|saved image drawings reappear after reopening and selecting a comment|accepted threads keep replies and deleted replies remain reachable|internal video comments use the active playback timestamp' },
  { path: '/nextcloud', project: 'mobile-webkit', cases: 4, grep: 'switching image/video files discards a late response from the previous file|opens a media file and switches sidebar to Annotations|accepted threads keep replies and deleted replies remain reachable|toasts float above accept/delete buttons' },
 ]
 function originalCases(report, group) {
  const matched = []
  const pattern = new RegExp(group.grep)
  function visit(suite) {
   for (const spec of suite.specs ?? []) {
    if (!pattern.test(spec.title)) continue
    const test = spec.tests.find(test => test.projectName === group.project)
    if (!test) continue
    matched.push({
     file: relative(root, isAbsolute(spec.file) ? spec.file : resolve(root, 'e2e', spec.file)), line: spec.line,
     title: spec.title, project: test.projectName,
     status: test.status, outcomes: test.results.map(result => result.status),
    })
   }
   for (const child of suite.suites ?? []) visit(child)
  }
  for (const suite of report.suites) visit(suite)
  if (matched.length !== group.cases) throw new Error(`Wrong original-ten identity count: ${matched.length}, expected ${group.cases}`)
  return matched
 }
 try {
  for (const group of groups) {
   env.NC_TEST_WEBROOT = group.path
   env.NC_BASE_URL = `http://127.0.0.1:${state.port}${group.path}`
   run('bash', ['scripts/ci/configure-webroot.sh'])
   run(process.execPath, ['scripts/ci/wait-nextcloud.mjs'])
   // Mirror run-browser.mjs: reset media IDs before every browser/path group.
   for (const user of ['e2e1', 'e2e2']) {
    const auth = { Authorization: `Basic ${Buffer.from(`${user}:${user}-pass-2026`).toString('base64')}` }
    for (const file of [env.NC_MEDIA_FILE, 'Nextcloud.mp4']) {
     const result = await fetch(`${env.NC_BASE_URL}/remote.php/dav/files/${user}/${encodeURIComponent(file)}`, { method: 'DELETE', headers: auth, signal: AbortSignal.timeout(30_000) })
     if (![204, 404].includes(result.status)) throw new Error(`Fixture reset failed: ${result.status}`)
     run(process.execPath, ['scripts/ci/upload-fixture.mjs'], { NC_USERNAME: user, NC_PASSWORD: `${user}-pass-2026`, NC_MEDIA_FILE: file, NC_FIXTURE_BASE64_PATH: file.endsWith('.mp4') ? 'e2e/fixtures/nextcloud.mp4.base64' : 'e2e/fixtures/nextcloud.png.base64' })
    }
   }
   const name = `${group.path ? 'subpath' : 'root'}-${group.project}`
   const target = join(targetRoot, name)
   mkdirSync(target, { recursive: true })
   const configPath = join(target, 'playwright.config.ts')
   writeFileSync(configPath, `import original from ${JSON.stringify(join(root, 'playwright.config.ts'))}\nexport default { ...original, testDir: ${JSON.stringify(join(root, 'e2e'))}, outputDir: ${JSON.stringify(join(target, 'test-results'))}, reporter: [['list'], ['html', { open: 'never', outputFolder: ${JSON.stringify(join(target, 'playwright-report'))} }], ['json', { outputFile: ${JSON.stringify(join(target, 'playwright-report/results.json'))} }]] }\n`)
   const success = run(process.execPath, ['scripts/run-e2e-smoke.mjs', `--config=${configPath}`, `--project=${group.project}`, '--grep', selection === 'all' ? '@smoke|@acceptance' : group.grep], {}, true)
   const report = JSON.parse(readFileSync(join(target, 'playwright-report/results.json'), 'utf8'))
   const logicalCases = report.stats.expected + report.stats.unexpected + report.stats.skipped + report.stats.flaky
   const expectedCases = selection === 'all' ? 26 : group.cases
   if (logicalCases !== expectedCases) throw new Error(`Wrong selected case count for ${name}: ${logicalCases}, expected ${expectedCases}`)
   const expectedSkips = selection === 'all' && group.project === 'mobile-webkit' ? 2 : 0
   if (report.stats.skipped !== expectedSkips) throw new Error(`Wrong capability skip count for ${name}: ${report.stats.skipped}, expected ${expectedSkips}`)
   manifest.groups.push({ name, success, stats: report.stats, originalTen: originalCases(report, group), report: join(target, 'playwright-report/results.json') })
   writeFileSync(join(targetRoot, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  }
 } finally {
  manifest.finishedAt = new Date().toISOString()
  manifest.success = manifest.groups.length === 3 && manifest.groups.every(group => group.success && !group.stats.unexpected && !group.stats.flaky)
  writeFileSync(join(targetRoot, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  for (const [name, args] of [['compose.log', ['logs', '--no-color']], ['nextcloud.log', ['exec', '-T', 'nextcloud', 'cat', 'data/nextcloud.log']]]) {
   try { writeFileSync(join(targetRoot, name), captureDocker(args)) } catch { /* Preserve the primary test result. */ }
  }
 }
 if (!manifest.success) process.exitCode = 1
} else {
 throw new Error('Commands: setup, run LABEL [all|ten], install-runtime, apply-viewer, restore-viewer, cleanup')
}
