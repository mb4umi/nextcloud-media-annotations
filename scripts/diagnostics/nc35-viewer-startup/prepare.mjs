import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync, copyFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync, spawnSync } from 'node:child_process'
import { parse } from 'acorn'
import { proofDirectory, readCapture, assertHash, sourceHashes, sha256, selectedOptions, walk, key } from './capture.mjs'

const root = proofDirectory()
const maps = Object.fromEntries(['viewer-main.mjs.map', 'viewer-init.mjs.map', 'previewUtils-BN_ed942.chunk.mjs.map'].map(name => [name, JSON.parse(readCapture(root, name))]))
const common = readCapture(root, 'core-common.js')
function source(mapping, suffix, expectedHash) {
	const matches = mapping.sources.map((name, index) => ({ name, source: mapping.sourcesContent[index] })).filter(item => item.name.endsWith(suffix))
	if (matches.length !== 1) throw new Error(`Expected exactly one ${suffix}`)
	assertHash(suffix, matches[0].source, expectedHash)
	return matches[0]
}
const viewer = source(maps['viewer-main.mjs.map'], '/views/Viewer.vue', sourceHashes.viewer)
const service = source(maps['viewer-init.mjs.map'], '/services/Viewer.js', sourceHashes.service)
const runtime = source(maps['previewUtils-BN_ed942.chunk.mjs.map'], '/vue/dist/vue.runtime.esm.js', sourceHashes.runtime)
const patchPath = resolve(import.meta.dirname, 'viewer-readiness.patch')
const patch = readFileSync(patchPath, 'utf8')
const temporary = mkdtempSync(join(tmpdir(), 'nc35-viewer-source-'))
let patchedSource
try {
	const path = join(temporary, 'src/views/Viewer.vue')
	mkdirSync(dirname(path), { recursive: true })
	writeFileSync(path, viewer.source)
	const env = { ...process.env }
	for (const variable of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[variable]
	if (spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: temporary, env, stdio: 'pipe' }).status === 0) throw new Error('Source patch temporary directory must be outside a Git worktree')
	for (const args of [['apply', '--check', patchPath], ['apply', patchPath]]) execFileSync('git', args, { cwd: temporary, env, stdio: 'pipe' })
	patchedSource = readFileSync(path, 'utf8')
} finally { rmSync(temporary, { recursive: true, force: true }) }
const script = source => {
	const result = source.match(/<script>([\s\S]*?)<\/script>/)?.[1]
	if (!result) throw new Error('Expected plain JavaScript Viewer script')
	return result
}
const klass = parse(service.source, { ecmaVersion: 'latest', sourceType: 'module' }).body.find(node => node.type === 'ExportDefaultDeclaration')?.declaration
if (klass?.type !== 'ClassDeclaration') throw new Error('Expected original Viewer service class')
const serviceClass = service.source.slice(klass.start, klass.end)
let module = ''
for (const [name, value] of [['createViewerOptions', viewer.source], ['createReadinessFixedViewerOptions', patchedSource]]) {
	module += `// Exact source options; render/network/media/resize boundaries isolated by probe.\nexport function ${name}(Vue) { const logger={info(){},warn(){},error(){},debug(){}},Mime={},defaultRemoteURL='/dav'; return {name:'Viewer',${selectedOptions(script(value))}} }\n`
}
module += `export function createViewerService() {
 const logger = {info(){},warn(){},error(){},debug(){}}
 const Images = {id:'proof-images',mimes:['image/png'],component:{name:'ProofImage'}}
 const Videos = {id:'proof-videos',mimes:['video/mp4'],component:{name:'ProofVideo'}}
 const Audios = {id:'proof-audios',mimes:['audio/mp3'],component:{name:'ProofAudio'}}
 ${serviceClass}
 return new Viewer()
}\n`
let vueModule
walk(parse(common, { ecmaVersion: 'latest' }), node => {
	if (node.type === 'Property' && key(node) === 85471 && node.value?.type === 'FunctionExpression') {
		if (vueModule) throw new Error('Ambiguous installed Vue module')
		vueModule = node.value
	}
})
if (!vueModule) throw new Error('Expected installed Vue module 85471')
const body = common.slice(vueModule.body.start + 1, vueModule.body.end - 1)
writeFileSync(`${root}/vue-runtime-core-extracted.mjs`, `// Exact installed NC35 production Vue module (Vue2.7.16, MIT).\nconst factory=function(${vueModule.params.map(value => value.name).join(',')}){${body}};const module={exports:{}};function webpackRequire(id){throw new Error('Unexpected Vue dependency '+id)};webpackRequire.d=(target,definitions)=>{for(const[key,get]of Object.entries(definitions))Object.defineProperty(target,key,{enumerable:true,get})};factory(module,module.exports,webpackRequire);export const runtime=module.exports;export default module.exports.Ay;\n`)
writeFileSync(`${root}/vue-runtime-sourcemap.mjs`, runtime.source)
writeFileSync(`${root}/options-extracted.mjs`, module)
writeFileSync(`${root}/Viewer.original.vue`, viewer.source)
writeFileSync(`${root}/Viewer.patched.vue`, patchedSource)
copyFileSync(patchPath, `${root}/viewer-readiness.patch`)
writeFileSync(`${root}/proof-source-manifest.json`, JSON.stringify({
	sources: [viewer, service, runtime].map(({ name, source }) => ({ name, sha256: sha256(source), bytes: Buffer.byteLength(source) })),
	patchedSourceSha256: sha256(patchedSource), sourcePatchSha256: sha256(patch),
	coreRuntime: { source: 'core-common.js', sha256: sha256(common), module: 85471, offsets: { start: vueModule.start, end: vueModule.end } },
	selected: ['data', 'computed.file/fileInfo', 'watch.file/fileInfo', 'beforeMount', 'methods.registerHandler/registerHandlerAlias/registerGroups', 'full Viewer service class'],
	isolation: ['render', 'network/media opening and cleanup boundary', 'resize I/O', 'three small supported handler definitions'],
	limits: 'Dispatch/registration for supplied states, not a replacement for live browser verification; no Core/app/preview modification',
}, null, 2) + '\n')
console.log('Prepared original/patched Viewer source options and both Vue2.7.16 runtime controls')
