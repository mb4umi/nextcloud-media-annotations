import { versions } from './nextcloud-version.mjs'
export function profileConfig(profile) {
 if (!['light', 'compatibility', 'full'].includes(profile)) throw new Error(`Unknown profile: ${profile}`)
 return {
  profile, majors: Object.keys(versions),
  php: major => profile === 'full' ? versions[major].php : ['8.4'],
  databases: profile === 'full' ? ['sqlite', 'mysql', 'pgsql'] : ['mysql'],
  browsers: profile === 'full' ? ['chromium', 'firefox', 'webkit', 'mobile-chromium', 'mobile-webkit'] : ['chromium'],
  webroots: profile === 'light' ? [''] : ['', '/nextcloud'],
  upgrades: profile !== 'light',
 }
}
export function requiredReleaseProfile(version) {
 if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a stable semver release')
 return version.endsWith('.0') ? 'full' : 'light'
}

export function profileMajors(config, phase, requestedMajor) {
 if (requestedMajor && !config.majors.includes(requestedMajor)) throw new Error('Unsupported NC_VERSION')
 // Public profiles always certify both majors, even after exporting NC_VERSION for a preview.
 return ['backend', 'browser'].includes(phase) && requestedMajor ? [requestedMajor] : config.majors
}

// CI may partition browser jobs, but the final gate still requires every engine.
export function profileBrowsers(config, requestedEngine) {
 if (!requestedEngine || requestedEngine === 'all') return config.browsers
 if (!config.browsers.includes(requestedEngine)) throw new Error('Unsupported NC_BROWSER_ENGINE for this profile')
 return [requestedEngine]
}
