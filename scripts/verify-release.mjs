import './check-node.mjs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
for (const args of [['test'], ['run', 'typecheck'], ['run', 'typecheck:e2e'], ['run', 'lint', '--', '--max-warnings=0'], ['run', 'stylelint'], ['run', 'build'], ['run', 'release:package']]) {
	execFileSync(npm, args, { stdio: 'inherit' })
}
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const archiveHash = hash('build/mediaannotations.tar.gz')
execFileSync(npm, ['run', 'release:archive'], { stdio: 'inherit' })
if (hash('build/mediaannotations.tar.gz') !== archiveHash) throw new Error('Non-reproducible runtime archive')
const bundle = readFileSync('js/mediaannotations-init.js')
if (gzipSync(bundle).length > 144 * 1024) throw new Error('Bundle exceeds 144 KiB gzip budget')
const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
const metadata = readFileSync('appinfo/info.xml', 'utf8')
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
if (![lock.version, lock.packages[''].version].every(v => v === manifest.version) || !metadata.includes(`<version>${manifest.version}</version>`)) throw new Error('Release versions differ')
mkdirSync('build/acceptance', { recursive: true })
writeFileSync('build/acceptance/release.json', JSON.stringify({
	version: manifest.version, node: process.versions.node,
	commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
	dirty: Boolean(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim()),
	bundleSha256: hash('js/mediaannotations-init.js'), bundleGzipBytes: gzipSync(bundle).length,
	tarSha256: archiveHash, zipSha256: hash('build/deploy/nextcloud-media-annotations.zip'),
	archiveReproducible: true,
}, null, 2) + '\n')
