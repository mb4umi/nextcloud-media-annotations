import { existsSync, realpathSync, readFileSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { parse } from 'acorn'

export const supportedCapture = {
	'viewer-main.original.mjs': '097a4ad44b6a50174f0f03d3ac71b9dc5dd5f3d957f4753692d32054e1bed890',
	'viewer-main.mjs.map': 'a09e70e305b55b2ffc65222669dedaa4219fc46cf794807efd42f2d2d4141446',
	'viewer-init.mjs.map': '0d41323aa9bd9091c7b2c6e7e47a6712715cfd9d48f969e00d190472048a62a6',
	'previewUtils-BN_ed942.chunk.mjs.map': '0db9cd1f10e1cd4badd82f2fb583ea1a84ccae14a3e3e97d2c40d9e6e997d0a7',
	'core-common.js': '010112526e71f32114d97e8c340e629d5846414d4c9394d0262ef60e51c4d869',
}

export const sourceHashes = {
	viewer: 'b921d6209703f60c4dc24e9f27e794ef76edf6221ff69075c6c31d797bd9c5f5',
	service: '5092be9abf8be39dcf37d3bfe1805f8c9b47e13591d58de888af8404454891cb',
	runtime: 'd260ffa2ab1ef65ea13387116469dda2e8adc499b81e45761fa94e841f5a87e8',
}

export function sha256(value) {
	return createHash('sha256').update(value).digest('hex')
}

export function proofDirectory() {
	const directory = process.env.NC35_VIEWER_PROOF_DIR
	if (!directory || !isAbsolute(directory) || !existsSync(directory)) {
		throw new Error('Set NC35_VIEWER_PROOF_DIR to an existing absolute directory below this repository\'s ignored build directory; see PROOF.md')
	}
	const root = realpathSync(resolve(import.meta.dirname, '../../../build'))
	const target = realpathSync(directory)
	const child = relative(root, target)
	if (!child || child.startsWith('..') || isAbsolute(child)) throw new Error('NC35_VIEWER_PROOF_DIR must be below the ignored build directory')
	return target
}

export function assertHash(name, content, expected) {
	if (sha256(content) !== expected) throw new Error(`Unsupported Viewer capture: ${name} SHA-256 differs; review changed sources and aliases before accepting new inputs`)
}

export function readCapture(directory, name) {
	const content = readFileSync(resolve(directory, name), 'utf8')
	if (!(name in supportedCapture)) throw new Error(`Unknown capture input: ${name}`)
	assertHash(name, content, supportedCapture[name])
	return content
}

export function walk(node, visit) {
	if (!node || typeof node !== 'object') return
	visit(node)
	for (const value of Object.values(node)) {
		if (Array.isArray(value)) for (const child of value) walk(child, visit)
		else if (value && typeof value === 'object') walk(value, visit)
	}
}

export const key = property => property.key?.name ?? property.key?.value

export function viewerOptions(code) {
	let found
	walk(parse(code, { ecmaVersion: 'latest', sourceType: 'module' }), node => {
		if (node.type === 'ObjectExpression' && node.properties.some(property => key(property) === 'name' && property.value?.value === 'Viewer')) {
			if (found) throw new Error('Ambiguous Viewer options')
			found = node
		}
	})
	if (!found) throw new Error('Expected Viewer options')
	return new Map(found.properties.map(property => [key(property), property]))
}

export function selectedOptions(code) {
	const properties = viewerOptions(code)
	const pick = (field, names) => properties.get(field).value.properties.filter(property => names.includes(key(property))).map(property => code.slice(property.start, property.end)).join(',\n')
	return [
		code.slice(properties.get('data').start, properties.get('data').end),
		`computed:{${pick('computed', ['file', 'fileInfo'])}}`,
		`watch:{${pick('watch', ['file', 'fileInfo'])}}`,
		code.slice(properties.get('beforeMount').start, properties.get('beforeMount').end),
		`methods:{${pick('methods', ['registerHandler', 'registerHandlerAlias', 'registerGroups'])}}`,
	].join(',\n')
}
