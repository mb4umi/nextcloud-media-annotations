import { parse } from 'acorn'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { proofDirectory, supportedCapture, assertSourceHash } from './capture.mjs'

const root = proofDirectory()
const files = readFileSync(`${root}/core-files-main.js`, 'utf8')
const common = readFileSync(`${root}/core-common.js`, 'utf8')
assertSourceHash('core-files-main.js', files, supportedCapture['core-files-main.js'])
assertSourceHash('core-common.js', common, supportedCapture['core-common.js'])
function walk(node, visit) {
 if (!node || typeof node !== 'object') return
 visit(node)
 for (const value of Object.values(node)) {
  if (Array.isArray(value)) for (const item of value) walk(item, visit)
  else if (value && typeof value === 'object') walk(value, visit)
 }
}
const key = prop => prop.key?.name ?? prop.key?.value
let component, vueModule
walk(parse(files, { ecmaVersion: 'latest' }), node => {
 if (node.type === 'ObjectExpression' && node.properties.some(p => key(p) === 'name' && p.value?.value === 'FilesListVirtual')) {
  if (component) throw new Error('Unsupported NC35 capture: ambiguous FilesListVirtual options')
  component = node
 }
})
walk(parse(common, { ecmaVersion: 'latest' }), node => {
 if (node.type === 'Property' && key(node) === 85471 && node.value?.type === 'FunctionExpression') {
  if (vueModule) throw new Error('Unsupported NC35 capture: ambiguous Vue module')
  vueModule = node.value
 }
})
if (!component || !vueModule) throw new Error('Unsupported NC35 capture: expected FilesListVirtual options and Vue module 85471 not found')
const props = new Map(component.properties.map(p => [key(p), p]))
const methods = props.get('methods').value
const computed = props.get('computed').value
const isEmpty = computed.properties.find(p => key(p) === 'isEmpty')
for (const name of ['watch', 'created', 'mounted', 'methods']) if (!props.has(name)) throw new Error(`Missing real option ${name}`)
if (!isEmpty || !methods.properties.some(p => key(p) === 'handleOpenQueries')) throw new Error('Missing real route processing')
const body = common.slice(vueModule.body.start + 1, vueModule.body.end - 1)
const vueFactory = `function(${vueModule.params.map(p => p.name).join(',')}){${body}}`
writeFileSync(`${root}/vue-runtime-extracted.mjs`, `// Exact production webpack module 85471, NC35.0.2 (Vue 2.7.16, MIT).
const factory = ${vueFactory}
const module = { exports: {} }
function webpackRequire(id) { throw new Error('Unexpected Vue runtime dependency ' + id) }
webpackRequire.d = (target, definitions) => { for (const [key, get] of Object.entries(definitions)) Object.defineProperty(target, key, { enumerable: true, get }) }
factory(module, module.exports, webpackRequire)
export const runtime = module.exports
export default module.exports.Ay
`)
const realOptions = [
 `name: 'FilesListVirtual'`,
 `computed: { ${files.slice(isEmpty.start, isEmpty.end)} }`,
 ...['watch', 'created', 'mounted', 'beforeUnmount', 'methods'].filter(k => props.has(k)).map(k => files.slice(props.get(k).start, props.get(k).end)),
].join(',\n')
writeFileSync(`${root}/component-options-extracted.mjs`, `// Exact AST-selected options from installed files-main.js.
// Render/setup/store/API dependencies are deliberately isolated by the mount fixture.
export function createExtractedOptions(deps) {
 const r = deps.runtime
 const ge = { v: { debug: () => {}, warn: () => {} } }
 const c = { pt: { File: 'file' } }
 const zs = () => deps.actions
 const v = { BA: value => value }
 const kt = { C: () => {} }
 const d = { Qg: () => {} }
 const u = { t: (_app, text) => text }
 return { ${realOptions} }
}
`)
writeFileSync(`${root}/extraction.json`, JSON.stringify({
 component: 'FilesListVirtual',
 componentOffsets: { start: component.start, end: component.end },
 sourceSha256: createHash('sha256').update(files).digest('hex'),
 vueModuleId: 85471,
 vueModuleOffsets: { start: vueModule.start, end: vueModule.end },
 vueSourceSha256: createHash('sha256').update(common).digest('hex'),
 exactOptions: ['watch', 'created', 'mounted', 'beforeUnmount', 'methods'],
 exactComputed: ['isEmpty'],
 watchKeys: props.get('watch').value.properties.map(key),
 methods: methods.properties.map(key),
 omitted: ['render/template', 'setup dependency assembly', 'unrelated computed/data options'],
 isolation: ['virtual-list rendering', 'hotkey registration', 'logger', 'file action registry/exec', 'sidebar/router dependency objects'],
 note: 'Scheduling and open-query/file methods are exact production code. This proves behavior for supplied initial state, not that a particular browser trace reached that state.',
}, null, 2) + '\n')
console.log('Extracted exact FilesListVirtual options and production Vue runtime')
