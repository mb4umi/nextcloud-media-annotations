import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { proofDirectory, readCapture, assertHash, sourceHashes, sha256, viewerOptions, selectedOptions, key, walk } from './capture.mjs'

const root = proofDirectory()
const original = readCapture(root, 'viewer-main.original.mjs')
const sourceManifest = JSON.parse(readFileSync(`${root}/proof-source-manifest.json`, 'utf8'))
const originalSource = readFileSync(`${root}/Viewer.original.vue`, 'utf8')
assertHash('Viewer.original.vue', originalSource, sourceHashes.viewer)
assertHash('Viewer.patched.vue', readFileSync(`${root}/Viewer.patched.vue`, 'utf8'), sourceManifest.patchedSourceSha256)
const patchPath = resolve(import.meta.dirname, 'viewer-readiness.patch')
const patch = readFileSync(patchPath, 'utf8')
assertHash('viewer-readiness.patch', patch, sourceManifest.sourcePatchSha256)
const options = viewerOptions(original)
const computed = new Map(options.get('computed').value.properties.map(property => [key(property), property]))
for (const name of ['file', 'fileInfo']) {
	const method = computed.get(name)
	if (original.slice(method.start, method.end) !== `${name}(){return this.Viewer.${name}}`) throw new Error(`Unexpected ${name} getter`)
}
let listener
walk(options.get('beforeMount').value.body, node => {
	if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression'
		&& node.callee.object.name === 'document' && node.callee.property.name === 'addEventListener'
		&& node.arguments[0]?.value === 'DOMContentLoaded') {
		if (listener) throw new Error('Ambiguous DCL listener')
		listener = node
	}
})
if (!listener || listener.arguments[1].body.type !== 'BlockStatement') throw new Error('Expected original Viewer DCL callback')
const callbackBody = original.slice(listener.arguments[1].body.start + 1, listener.arguments[1].body.end - 1)
const edits = [
	{ label: 'gate file by handler readiness', start: computed.get('file').start, end: computed.get('file').end, replacement: 'file(){return this.isLoaded?this.Viewer.file:""}' },
	{ label: 'gate fileInfo by handler readiness', start: computed.get('fileInfo').start, end: computed.get('fileInfo').end, replacement: 'fileInfo(){return this.isLoaded?this.Viewer.fileInfo:null}' },
	{ label: 'initialize original handler callback once at or after DOM readiness', start: listener.start, end: listener.end, replacement: `(()=>{let initialized=false;const initializeHandlers=()=>{if(initialized)return;initialized=true;${callbackBody}};if(document.readyState==="loading"){document.addEventListener("DOMContentLoaded",initializeHandlers,{once:true})}else{initializeHandlers()}})()` },
].sort((a, b) => a.start - b.start)
let patched = '', cursor = 0
const unchanged = []
for (const edit of edits) {
	if (edit.start < cursor) throw new Error('Overlapping AST edits')
	const segment = original.slice(cursor, edit.start)
	unchanged.push({ start: cursor, end: edit.start, bytes: Buffer.byteLength(segment), sha256: sha256(segment) })
	patched += segment + edit.replacement
	cursor = edit.end
}
const tail = original.slice(cursor)
unchanged.push({ start: cursor, end: original.length, bytes: Buffer.byteLength(tail), sha256: sha256(tail) })
patched += tail
viewerOptions(patched) // Parse the whole resulting module, including unchanged regions.
if (sha256(patched) !== '1165a89f397be16da8f4e4c7433bf4ae2459b0e532896a73af2389709fedec68') throw new Error('Unexpected diagnostic output; review source patch and asset builder together')
writeFileSync(`${root}/viewer-main.patched.mjs`, patched)
const extract = (code, name) => `export function ${name}(Vue){const s={info(){},warn(){},debug(){},error(){}},F=Vue,Ce={},C='/dav';return {name:'Viewer',${selectedOptions(code)}}}\n`
writeFileSync(`${root}/asset-options.mjs`, extract(original, 'createAssetBaselineOptions') + extract(patched, 'createAssetFixedOptions'))
copyFileSync(patchPath, `${root}/viewer-readiness.patch`)
writeFileSync(`${root}/asset-manifest.json`, JSON.stringify({
	inputSha256: sha256(original), outputSha256: sha256(patched), inputBytes: Buffer.byteLength(original), outputBytes: Buffer.byteLength(patched),
	source: { inputSha256: sourceHashes.viewer, outputSha256: sourceManifest.patchedSourceSha256, readablePatchSha256: sha256(patch) },
	edits: edits.map(edit => ({ label: edit.label, start: edit.start, end: edit.end, originalSha256: sha256(original.slice(edit.start, edit.end)), replacementSha256: sha256(edit.replacement), originalBytes: Buffer.byteLength(original.slice(edit.start, edit.end)), replacementBytes: Buffer.byteLength(edit.replacement) })),
	unchangedSegments: unchanged,
	preserved: ['All other asset bytes', 'Original DOMContentLoaded callback body bytes', 'Original file/fileInfo watchers', 'Original imports, dependency files, render and methods'],
	limits: ['Diagnostic asset only; the builder changes no Core installation', 'Source map is not regenerated; original map supplies source provenance', 'No app monkeypatch or runtime package inclusion'],
}, null, 2) + '\n')
console.log(JSON.stringify({ originalSha256: sha256(original), patchedSha256: sha256(patched), edits: edits.length }))
