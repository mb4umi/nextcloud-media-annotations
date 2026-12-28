import { readFileSync } from 'node:fs'
// Explicit local matrices may include additional verified runtimes without
// changing the default CI matrix or its release-evidence requirements.
export const versions = JSON.parse(readFileSync(process.env.NC_TEST_VERSIONS_FILE ?? new URL('./nextcloud-versions.json', import.meta.url), 'utf8'))
export function nextcloudVersion(major = process.env.NC_VERSION ?? '34') {
 const config = versions[major]
 if (!config) throw new Error(`Unsupported NC_VERSION: ${major}; choose ${Object.keys(versions).join(', ')}`)
 return config
}
export function nextcloudPreviewVersion(major = process.env.NC_VERSION ?? '34') {
 const previews = JSON.parse(readFileSync(new URL('./nextcloud-preview-versions.json', import.meta.url), 'utf8'))
 const config = previews[major] ?? versions[major]
 if (!config) throw new Error(`Unknown preview NC_VERSION: ${major}`)
 return config
}
if (process.argv[1] === import.meta.filename) {
 const config = process.argv.includes('--preview') ? nextcloudPreviewVersion() : nextcloudVersion()
 const key = process.argv[2]
 if (!(key in config)) throw new Error('Choose image, coreRef, php or previewPort')
 console.log(Array.isArray(config[key]) ? config[key].join(' ') : config[key])
}
