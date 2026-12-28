import { profileConfig } from './profiles.mjs'
export function expectedSteps(config, phase, majors) {
 const steps = []
 if (phase === 'all' || phase === 'runtime') steps.push('runtime verification', 'tooling tests', 'PHP syntax')
 for (const major of majors) {
  if (phase === 'all' || phase === 'backend') steps.push(`NC${major} backend`)
  if (phase === 'all' || phase === 'browser') steps.push(`NC${major} browser`)
  if (config.upgrades && (phase === 'all' || phase === 'upgrade')) steps.push(`NC${major} app upgrade`)
 }
 if (config.upgrades && (phase === 'all' || phase === 'upgrade')) steps.push('NC33 → NC34 server upgrade')
 return steps
}
export function validateVerificationReports(profile, reports, runtime, commit, { allowDirty = false } = {}) {
 const config = profileConfig(profile)
 if (!runtime || runtime.commit !== commit || (!allowDirty && runtime.dirty)) throw new Error('Runtime must certify this clean commit')
 const partitioned = reports.some(r => r.phase === 'browser' && r.browserEngine)
 const expected = ['runtime', ...config.majors.flatMap(v => [`backend-nc${v}`, ...(partitioned ? config.browsers.map(engine => `browser-nc${v}-${engine}`) : [`browser-nc${v}`])]), ...(config.upgrades ? ['upgrade'] : [])]
 const all = reports.length === 1 && reports[0].phase === 'all'
 for (const key of all ? ['all'] : expected) {
  const report = reports.find(r => `${r.phase}${['backend', 'browser'].includes(r.phase) ? '-nc' + r.majors?.[0] : ''}${r.browserEngine ? '-' + r.browserEngine : ''}` === key)
  const majors = key.includes('-nc') ? [key.split('-nc')[1].split('-')[0]] : config.majors
  if (!report || !report.success || (report.browserEngine && report.phase !== 'browser') || (!allowDirty && report.dirty) || report.commit !== commit || report.profile !== profile || report.tarSha256 !== runtime.tarSha256 || report.runtime?.zipSha256 !== runtime.zipSha256 || JSON.stringify(report.majors) !== JSON.stringify(majors)) throw new Error(`Missing or invalid ${key} evidence`)
  const labels = expectedSteps(config, report.phase, majors)
  if (JSON.stringify(report.steps.map(s => s.label)) !== JSON.stringify(labels) || report.steps.some(s => !s.success)) throw new Error(`Missing or failed ${key} steps`)
 }
 if (!all && reports.length !== expected.length) throw new Error('Unexpected verification reports')
}
