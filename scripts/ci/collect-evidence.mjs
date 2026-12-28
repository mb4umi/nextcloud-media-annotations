import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { profileConfig } from './profiles.mjs'
import { validateVerificationReports } from './verification-evidence.mjs'
const config = profileConfig(process.argv[2])
function files(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`]) }
const paths = files('build/ci-evidence')
const reports = paths.filter(p => p.endsWith('/evidence.json')).map(p => JSON.parse(readFileSync(p, 'utf8')))
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const runtimePath = paths.find(p => p.endsWith('/acceptance/release.json'))
if (!runtimePath) throw new Error('Missing runtime evidence')
const runtime = JSON.parse(readFileSync(runtimePath, 'utf8'))
const packagePath = paths.find(p => p.endsWith('/mediaannotations.tar.gz'))
if (!packagePath || createHash('sha256').update(readFileSync(packagePath)).digest('hex') !== runtime.tarSha256) throw new Error('Missing/mismatched runtime package')
validateVerificationReports(config.profile, reports, runtime, commit)
mkdirSync('build/acceptance', { recursive: true })
writeFileSync('build/acceptance/verification.json', JSON.stringify({ profile: config.profile, commit, dirty: false, success: true, runtime, reports, githubRunId: process.env.GITHUB_RUN_ID }, null, 2) + '\n')
