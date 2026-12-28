import { existsSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { createHash } from 'node:crypto'

// Minified aliases and Vue module 85471 are valid only for this reviewed capture.
export const supportedCapture = {
	'core-files-main.js': 'e5e17971ca0a4e8efd7c7457b69df21b6970dfdbe7e7e5dcac4a53b33883b927',
	'core-common.js': '010112526e71f32114d97e8c340e629d5846414d4c9394d0262ef60e51c4d869',
}
export const upstreamSourceHash = '82e0925266675457ec3e1172948562b2d0605a2602ab130172d5ff03a9a2ba08'

export function proofDirectory() {
	const directory = process.env.NC35_PROOF_DIR
	if (!directory || !isAbsolute(directory) || !existsSync(directory)) {
		throw new Error('Set NC35_PROOF_DIR to an existing absolute capture directory; see scripts/diagnostics/nc35-files-open/README.md')
	}
	return directory
}

export function sha256(content) {
	return createHash('sha256').update(content).digest('hex')
}

export function assertSourceHash(name, content, expected) {
	const actual = sha256(content)
	if (actual !== expected) {
		throw new Error(`Unsupported NC35 capture: ${name} SHA-256 ${actual}; expected ${expected}. Review the new source before changing diagnostic aliases or accepted hashes.`)
	}
}
