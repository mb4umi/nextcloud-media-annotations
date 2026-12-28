import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { validateVerificationReports } from './verification-evidence.mjs'
import { requiredReleaseProfile } from './profiles.mjs'
export function validateReleaseEvidence(evidence, runtime, version, commit) {
 const required = requiredReleaseProfile(version)
 if (!evidence.success || evidence.dirty || evidence.commit !== commit || !evidence.reports?.length || evidence.reports.some(r => !r.success || r.dirty || r.commit !== commit)) throw new Error('Missing clean successful verification on the release commit')
 if (required === 'full' && evidence.profile !== 'full') throw new Error('x.x.0 requires Full')
 if (['0.9.3', '0.9.4'].includes(version) && !['compatibility', 'full'].includes(evidence.profile)) throw new Error(`${version} requires the one-time compatibility certification`)
 if (!['light', 'compatibility', 'full'].includes(evidence.profile)) throw new Error('Unknown verification profile')
 validateVerificationReports(evidence.profile, evidence.reports, evidence.runtime, commit)
 if (runtime.dirty || runtime.commit !== commit || runtime.tarSha256 !== evidence.runtime.tarSha256 || runtime.zipSha256 !== evidence.runtime.zipSha256 || runtime.version !== version) throw new Error('Rebuilt runtime differs from verified runtime')
}
if (process.argv[1] === import.meta.filename) {
 if (execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim()) throw new Error('Cannot sign a dirty source tree')
 validateReleaseEvidence(JSON.parse(readFileSync(process.argv[2], 'utf8')), JSON.parse(readFileSync('build/acceptance/release.json', 'utf8')), JSON.parse(readFileSync('package.json', 'utf8')).version, execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim())
 const runtime = JSON.parse(readFileSync('build/acceptance/release.json', 'utf8'))
 for (const [path, expected] of [['build/mediaannotations.tar.gz', runtime.tarSha256], ['build/deploy/nextcloud-media-annotations.zip', runtime.zipSha256]]) {
  if (createHash('sha256').update(readFileSync(path)).digest('hex') !== expected) throw new Error('Archive changed after verification')
 }
 execFileSync('python3', ['-c', `import pathlib,tarfile
stage=pathlib.Path('build/sign')
with tarfile.open('build/mediaannotations.tar.gz') as archive:
 expected={p.name:archive.extractfile(p).read() for p in archive.getmembers() if p.isfile()}
actual={str(p.relative_to(stage)):p.read_bytes() for p in (stage/'mediaannotations').rglob('*') if p.is_file()}
if actual != expected: raise SystemExit('Staged runtime differs from verified archive')`], { stdio: 'inherit' })
 console.log('Release commit, required profile and rebuilt package hashes verified')
}
