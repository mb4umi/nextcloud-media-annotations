import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { execFileSync, spawnSync } from 'node:child_process'
import { parse } from 'acorn'
import ts from 'typescript'
import { proofDirectory, upstreamSourceHash, assertSourceHash, sha256 } from './capture.mjs'

const root = proofDirectory()
const original = readFileSync(join(root, 'FilesListVirtual.v35.0.2.vue'), 'utf8')
assertSourceHash('FilesListVirtual.v35.0.2.vue', original, upstreamSourceHash)
const patchPath = fileURLToPath(new URL('./upstream-source.patch', import.meta.url))
const patch = readFileSync(patchPath, 'utf8')
const temporary = mkdtempSync(join(tmpdir(), 'nc35-files-open-'))
let patched
try {
	const sourcePath = join(temporary, 'apps/files/src/components/FilesListVirtual.vue')
	mkdirSync(dirname(sourcePath), { recursive: true })
	writeFileSync(sourcePath, original)
	const env = { ...process.env }
	for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[key]
	const repository = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: temporary, env, stdio: 'pipe' })
	if (repository.status === 0) throw new Error('OS temporary source directory must be outside a Git worktree')
	for (const args of [['apply', '--check', patchPath], ['apply', patchPath]]) {
		execFileSync('git', args, { cwd: temporary, env, stdio: 'pipe' })
	}
	patched = readFileSync(sourcePath, 'utf8')
} finally {
	rmSync(temporary, { recursive: true, force: true })
}
writeFileSync(join(root, 'FilesListVirtual.patched.vue'), patched)
copyFileSync(patchPath, join(root, 'upstream-source.patch'))

function walk(node, visit) {
	if (!node || typeof node !== 'object') return
	visit(node)
	for (const value of Object.values(node)) {
		if (Array.isArray(value)) for (const item of value) walk(item, visit)
		else if (value && typeof value === 'object') walk(value, visit)
	}
}
const key = property => property.key?.name ?? property.key?.value
for (const [name, source] of [['source-baseline', original], ['patched', patched]]) {
	const script = source.match(/<script lang="ts">([\s\S]*?)<\/script>/)?.[1]
	if (!script) throw new Error('Unsupported NC35 source: expected TypeScript script block')
	const compiled = ts.transpileModule(script, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }, reportDiagnostics: true })
	if (compiled.diagnostics?.length) throw new Error('TypeScript transpilation diagnostics')
	const code = compiled.outputText
	let object
	walk(parse(code, { ecmaVersion: 'latest', sourceType: 'module' }), node => {
		if (node.type === 'ExportDefaultDeclaration' && node.declaration?.type === 'CallExpression') object = node.declaration.arguments[0]
	})
	if (object?.type !== 'ObjectExpression') throw new Error('Unsupported NC35 source: expected defineComponent options')
	const properties = new Map(object.properties.map(property => [key(property), property]))
	const computed = properties.get('computed').value.properties.filter(property => ['isEmpty', 'requestedOpenQuery'].includes(key(property))).map(property => code.slice(property.start, property.end)).join(',\n')
	const selected = ['data', 'watch', 'created', 'mounted', 'beforeUnmount', 'methods'].map(key => code.slice(properties.get(key).start, properties.get(key).end)).join(',\n')
	writeFileSync(join(root, `component-options-${name}.mjs`), `// AST-selected options compiled from captured ${name} upstream SFC.
export function createExtractedOptions(deps) {
 const logger = { debug: () => {}, warn: () => {} }
 const FileType = { File: 'file' }
 const useEnabledFileActions = () => deps.actions
 const useHotKey = () => {}
 const showError = () => {}
 const t = (_app, text) => text
 const FileEntry = {}, FileEntryGrid = {}
 return { name: 'FilesListVirtual', computed: { ${computed} }, ${selected} }
}
`)
}
writeFileSync(join(root, 'upstream-source-manifest.json'), JSON.stringify({
	ref: 'v35.0.2',
	sourceUrl: 'https://raw.githubusercontent.com/nextcloud/server/v35.0.2/apps/files/src/components/FilesListVirtual.vue',
	sourceSha256: sha256(original),
	patchedSourceSha256: sha256(patched),
	patchSha256: sha256(patch),
	patchSource: patchPath,
	patchAppliedInTemporaryNonGitDirectory: true,
	typescript: ts.version,
	appliedOnlyTo: 'Capture outputs and an owned OS temporary directory; no installed Core or app product changes',
}, null, 2) + '\n')
console.log('Applied tracked upstream source patch to an isolated temporary source; prepared capture fixtures')
