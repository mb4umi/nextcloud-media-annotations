import test from 'node:test'
import assert from 'node:assert/strict'
import { profileConfig, profileMajors, profileBrowsers, requiredReleaseProfile } from '../../scripts/ci/profiles.mjs'
import { validateReleaseEvidence } from '../../scripts/ci/check-release-evidence.mjs'
import { expectedSteps, validateVerificationReports } from '../../scripts/ci/verification-evidence.mjs'
import { nextcloudVersion, nextcloudPreviewVersion } from '../../scripts/ci/nextcloud-version.mjs'
test('NC35 preview stays outside the automated CI matrix', () => {
 assert.equal(nextcloudPreviewVersion('35').image, 'nextcloud:35.0.2-apache')
 assert.equal(nextcloudPreviewVersion('35').previewPort, 18090)
 assert.deepEqual(nextcloudPreviewVersion('34'), nextcloudVersion('34'))
 assert.deepEqual(profileConfig('full').majors, ['33', '34'])
 assert.throws(() => nextcloudVersion('35'))
})
test('Light preserves both servers but avoids broad matrix and upgrades', () => {
 const p = profileConfig('light')
 assert.deepEqual(p.majors, ['33', '34']); assert.deepEqual(p.php('33'), ['8.4'])
 assert.deepEqual(p.databases, ['mysql']); assert.deepEqual(p.browsers, ['chromium']); assert.deepEqual(p.webroots, ['']); assert.equal(p.upgrades, false)
})
test('Full covers both supported matrices and compatibility includes both paths', () => {
 const p = profileConfig('full'); assert.equal(p.browsers.length * p.webroots.length * p.majors.length, 20)
 assert.equal(p.majors.reduce((n, v) => n + p.php(v).length * p.databases.length, 0), 24)
 assert.deepEqual(profileConfig('compatibility').webroots, ['', '/nextcloud'])
 assert.throws(() => profileConfig('typo')); assert.throws(() => nextcloudVersion('35'))
})
test('release gates reject wrong commit, skipped evidence, dirty tree, insufficient profile and altered package', () => {
 assert.equal(requiredReleaseProfile('0.10.0'), 'full'); assert.equal(requiredReleaseProfile('0.9.4'), 'light')
 const runtime = { version: '0.9.4', commit: 'abc', dirty: false, tarSha256: 'tar', zipSha256: 'zip' }
 const good = { success: true, dirty: false, commit: 'abc', profile: 'compatibility', runtime, reports: [{ success: true, dirty: false, commit: 'abc', profile: 'compatibility', phase: 'all', majors: ['33', '34'], tarSha256: 'tar', runtime, steps: expectedSteps(profileConfig('compatibility'), 'all', ['33', '34']).map(label => ({ label, success: true })) }] }
 validateReleaseEvidence(good, runtime, '0.9.4', 'abc')
 for (const changed of [{ success: false }, { dirty: true }, { commit: 'old' }, { profile: 'light' }, { reports: [] }, { reports: [{ success: false }] }]) assert.throws(() => validateReleaseEvidence({ ...good, ...changed }, runtime, '0.9.4', 'abc'))
 assert.throws(() => validateReleaseEvidence(good, { ...runtime, tarSha256: 'changed' }, '0.9.4', 'abc'))
 assert.throws(() => validateReleaseEvidence(good, { ...runtime, version: '0.10.0' }, '0.10.0', 'abc'))
})

test('partial CI evidence cannot pass a completion or signing gate', () => {
 const runtime = { commit: 'abc', dirty: false, tarSha256: 'tar', zipSha256: 'zip' }
 const report = { commit: 'abc', dirty: false, success: true, profile: 'light', phase: 'runtime', majors: ['33', '34'], tarSha256: 'tar', runtime, steps: expectedSteps(profileConfig('light'), 'runtime', ['33', '34']).map(label => ({ label, success: true })) }
 assert.throws(() => validateVerificationReports('light', [report], runtime, 'abc'))
 const all = { ...report, phase: 'all', steps: expectedSteps(profileConfig('light'), 'all', ['33', '34']).map(label => ({ label, success: true })) }
 validateVerificationReports('light', [all], runtime, 'abc')
 assert.throws(() => validateVerificationReports('light', [{ ...all, steps: all.steps.slice(0, -1) }], runtime, 'abc'))
})

test('exporting a preview major cannot reduce a public certification profile', () => {
 const p = profileConfig('light')
 assert.deepEqual(profileMajors(p, 'all', '34'), ['33', '34'])
 assert.deepEqual(profileMajors(p, 'upgrade', '34'), ['33', '34'])
 assert.deepEqual(profileMajors(p, 'backend', '34'), ['34'])
 assert.throws(() => profileMajors(p, 'browser', '35'))
})

test('browser partitions cannot select an engine outside their profile', () => {
 const full = profileConfig('full')
 assert.deepEqual(profileBrowsers(full, 'all'), full.browsers)
 assert.deepEqual(profileBrowsers(full, 'mobile-webkit'), ['mobile-webkit'])
 assert.throws(() => profileBrowsers(full, 'unknown'))
 assert.throws(() => profileBrowsers(profileConfig('light'), 'firefox'))
})

test('partitioned Full evidence requires each engine on each server exactly once', () => {
 const config = profileConfig('full')
 const runtime = { commit: 'abc', dirty: false, tarSha256: 'tar', zipSha256: 'zip' }
 const report = (phase, majors, browserEngine) => ({
  commit: 'abc', dirty: false, success: true, profile: 'full', phase, majors, browserEngine, tarSha256: 'tar', runtime,
  steps: expectedSteps(config, phase, majors).map(label => ({ label, success: true })),
 })
 const reports = [report('runtime', config.majors), ...config.majors.flatMap(major => [report('backend', [major]), ...config.browsers.map(engine => report('browser', [major], engine))]), report('upgrade', config.majors)]
 validateVerificationReports('full', reports, runtime, 'abc')
 const index = reports.findIndex(r => r.browserEngine === 'mobile-webkit')
 const missing = reports.filter((_, i) => i !== index)
 assert.throws(() => validateVerificationReports('full', missing, runtime, 'abc'))
 assert.throws(() => validateVerificationReports('full', [...missing, reports[index - 1]], runtime, 'abc'))
 assert.throws(() => validateVerificationReports('full', [...reports, reports[index]], runtime, 'abc'))
 for (const change of [{ browserEngine: 'unknown' }, { browserEngine: undefined }, { success: false }, { commit: 'old' }, { steps: [] }]) {
  const altered = reports.map((r, i) => i === index ? { ...r, ...change } : r)
  assert.throws(() => validateVerificationReports('full', altered, runtime, 'abc'))
 }
 // Unpartitioned local Full runs still certify the same complete matrix.
 validateVerificationReports('full', [report('all', config.majors)], runtime, 'abc')
})
