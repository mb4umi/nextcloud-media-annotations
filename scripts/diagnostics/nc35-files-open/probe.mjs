import test from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { proofDirectory } from './capture.mjs'

const root = proofDirectory()
const variant = process.env.PROBE_VARIANT ?? 'installed-baseline'
const modules = { 'installed-baseline': 'extracted', 'upstream-baseline': 'source-baseline', patched: 'patched' }
if (!(variant in modules)) throw new Error('Unknown proof variant')
const { createExtractedOptions } = await import(pathToFileURL(join(root, `component-options-${modules[variant]}.mjs`)).href)

const dom = new JSDOM('<main class="app-content"></main>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const name of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'MutationObserver']) globalThis[name] = dom.window[name]
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })
const { runtime, default: Vue } = await import(pathToFileURL(join(root, 'vue-runtime-extracted.mjs')).href)
assert.equal(Vue.version, '2.7.16')
Vue.config.productionTip = false
Vue.config.devtools = false
const outcomes = []
const file = id => ({ fileid: id, type: 'file', path: `/fixture-${id}.png`, mime: 'image/png' })
async function flush() { await Vue.nextTick(); await Promise.resolve(); await Vue.nextTick() }

function mountProbe(initial, configuration = {}) {
 const queries = [], opened = [], sidebarCalls = [], routerCalls = [], methodErrors = []
 const actions = { value: configuration.actions ?? [{ id: 'view', default: 'default', exec: async ({ nodes }) => { opened.push(nodes[0].fileid); return configuration.exec ? configuration.exec(nodes[0].fileid) : null } }] }
 const options = createExtractedOptions({ runtime, actions })
 // Observe the actual method; do not substitute its logic.
 const realHandleOpenQueries = options.methods.handleOpenQueries
 options.methods.handleOpenQueries = function(...args) {
  queries.push({ fileId: this.fileId, count: this.nodes.length, targetPresent: this.nodes.some(n => n.fileid === this.fileId) })
  return Reflect.apply(realHandleOpenQueries, this, args)
 }
 // Observe rejection without changing the returned native method promise.
 // Real query watchers intentionally do not await handleOpenFile.
 const realHandleOpenFile = options.methods.handleOpenFile
 options.methods.handleOpenFile = function(...args) {
  const result = Reflect.apply(realHandleOpenFile, this, args)
  result.catch(error => { methodErrors.push(error.message) })
  return result
 }
 options.props = ['nodes', 'fileId', 'openFile', 'openDetails', 'currentFolder', 'currentView']
 const realData = options.data
 options.data = function() { return { scrollToIndex: 0, ...(realData ? realData.call(this) : {}), activeStore: { activeNode: null }, sidebar: { available: Boolean(configuration.sidebarAvailable), open: node => sidebarCalls.push(node.fileid) }, userConfigStore: { userConfig: {} } } }
 options.beforeCreate = function() {
  Object.defineProperty(this, '$route', { get: () => ({ query: { openfile: 'true' } }) })
 }
 options.render = h => h('div', { attrs: { 'data-proof-component': 'FilesListVirtual' } })
 document.body.innerHTML = '<main class="app-content"><div id="mount"></div></main>'
 const state = { nodes: [], fileId: null, openFile: true, openDetails: false, currentFolder: { fileid: 0 }, currentView: { id: 'files' }, ...initial }
 window.OCP = { Files: { Router: { params: { fileid: String(state.fileId) }, goToRoute: (...args) => routerCalls.push(args) } } }
 const parent = new Vue({ data: () => state, render(h) { return h(options, { props: { nodes: this.nodes, fileId: this.fileId, openFile: this.openFile, openDetails: this.openDetails, currentFolder: this.currentFolder, currentView: this.currentView } }) } })
 parent.$mount('#mount')
 return { parent, component: parent.$children[0], queries, opened, sidebarCalls, routerCalls, methodErrors, destroy: () => parent.$destroy() }
}
function record(name, observed, expected) {
 const pass = JSON.stringify(observed) === JSON.stringify(expected)
 outcomes.push({ name, observed, expected, pass })
 writeFileSync(`${root}/${variant}-evidence.json`, JSON.stringify({ variant, runtime: Vue.version, source: variant === 'installed-baseline' ? 'Exact installed production component scheduling/methods and production Vue module' : 'Captured original/patched upstream SFC options, transpiled by TypeScript, using the installed production Vue module', scope: 'Focused mount fixture omits template, setup dependency assembly and unrelated computed/data options; action/sidebar/router boundaries are observed. Method rejections have an observer catch; native promises remain returned to callers.', proves: 'Behavior for supplied component states; not proof those states caused the ten NC35 browser failures', outcomes }, null, 2) + '\n')
 assert.deepEqual(observed, expected)
}
async function scenario(name, initial, mutate, expected) {
 const probe = mountProbe(initial)
 try {
  await flush()
  if (mutate) { await mutate(probe.parent); await flush() }
  record(name, { opened: [...probe.opened] }, { opened: expected })
 } finally { probe.destroy() }
}

test('preloaded nodes and ready openfile route execute the native file action on mount', () => scenario('preloaded-ready-route', { nodes: [file(1)], fileId: 1 }, null, [1]))
test('nodes arriving after mount execute the native file action once', () => scenario('empty-then-load', { nodes: [], fileId: 1 }, vm => { vm.nodes = [file(1)] }, [1]))
test('fileId changing after mount executes the newly requested native file action once', () => scenario('route-after-mount', { nodes: [file(1)], fileId: null }, vm => { vm.fileId = 1 }, [1]))
test('target arriving in an already nonempty list executes the native file action once', () => scenario('nonempty-then-target', { nodes: [file(2)], fileId: 1 }, vm => { vm.nodes = [file(2), file(1)] }, [1]))
test('nodes and fileId becoming ready in the same update execute the native file action once', () => scenario('simultaneous-nodes-and-route', { nodes: [], fileId: null }, vm => { vm.nodes = [file(1)]; vm.fileId = 1 }, [1]))
test('refreshing ready nodes and opening details does not duplicate the same openfile intent', () => scenario('refresh-and-details', { nodes: [file(1)], fileId: 1 }, vm => { vm.nodes = [file(1)]; vm.openDetails = true }, [1]))
test('clearing and setting openfile permits a new explicit intent for the same file', () => scenario('new-openfile-intent', { nodes: [file(1)], fileId: 1 }, async vm => { vm.openFile = false; await flush(); vm.openFile = true }, [1, 1]))
test('route A to B to A opens each new requested file exactly once', () => scenario('route-a-b-a', { nodes: [file(1), file(2)], fileId: 1 }, async vm => { vm.fileId = 2; await flush(); vm.fileId = 1 }, [1, 2, 1]))

test('selection-only route selects and scrolls without opening an action or sidebar', async () => {
 const p = mountProbe({ nodes: [file(2), file(1)], fileId: null, openFile: false })
 try {
  p.parent.fileId = 1; await flush()
  record('selection-only', { opened: p.opened, sidebar: p.sidebarCalls, selected: p.component.activeStore.activeNode?.fileid, index: p.component.scrollToIndex }, { opened: [], sidebar: [], selected: 1, index: 1 })
 } finally { p.destroy() }
})
test('details-only route change opens the available sidebar exactly once', async () => {
 const p = mountProbe({ nodes: [file(1)], fileId: null, openFile: false, openDetails: true }, { sidebarAvailable: true })
 try {
  p.parent.fileId = 1; await flush()
  record('details-only-route', { opened: p.opened, sidebar: p.sidebarCalls }, { opened: [], sidebar: [1] })
 } finally { p.destroy() }
})
test('details-only target arriving in a nonempty list opens the sidebar once', async () => {
 const p = mountProbe({ nodes: [file(2)], fileId: 1, openFile: false, openDetails: true }, { sidebarAvailable: true })
 try {
  p.parent.nodes = [file(2), file(1)]; await flush()
  record('details-only-late-target', { opened: p.opened, sidebar: p.sidebarCalls }, { opened: [], sidebar: [1] })
 } finally { p.destroy() }
})
for (const kind of ['folder', 'download-only']) {
 test(`${kind} uses the real router fallback without a Viewer action`, async () => {
  const node = kind === 'folder' ? { ...file(1), type: 'folder' } : file(1)
  const p = mountProbe({ nodes: [node], fileId: null }, { actions: kind === 'download-only' ? [{ id: 'download', default: 'default', exec: async () => { throw new Error('Download must not run') } }] : undefined })
  try {
   p.parent.fileId = 1; await flush()
   record(`${kind}-fallback`, { opened: p.opened, routes: p.routerCalls.map(args => ({ openfile: args[2].openfile, opendetails: args[2].opendetails, replace: args[3] })) }, { opened: [], routes: [{ openfile: undefined, opendetails: '', replace: true }] })
  } finally { p.destroy() }
 })
}

const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
test('a pending native action is not dispatched twice for the same intent', async () => {
 const pending = deferred(), p = mountProbe({ nodes: [file(1)], fileId: 1, openFile: false }, { exec: () => pending.promise })
 try {
  const first = p.component.handleOpenFile(1), duplicate = p.component.handleOpenFile(1)
  const observed = [...p.opened]
  pending.resolve(null); await Promise.allSettled([first, duplicate])
  record('pending-dedup', observed, [1])
 } finally { pending.resolve(null); p.destroy() }
})
test('old A rejection cannot clear a newer A intent after A to B to A', async () => {
 const requests = [], p = mountProbe({ nodes: [file(1), file(2)], fileId: 1, openFile: false }, { exec: id => { const request = { id, ...deferred() }; requests.push(request); return request.promise } })
 try {
  const a1 = p.component.handleOpenFile(1), b = p.component.handleOpenFile(2), a2 = p.component.handleOpenFile(1)
  requests[0].reject(new Error('old A rejected')); await assert.rejects(a1, /old A rejected/)
  const duplicate = p.component.handleOpenFile(1), observed = [...p.opened]
  for (const request of requests.slice(1)) request.resolve(null)
  await Promise.allSettled([b, a2, duplicate])
  record('stale-rejection-identity', observed, [1, 2, 1])
 } finally { for (const request of requests) request.resolve(null); p.destroy() }
})
test('the current rejected action permits a new explicit retry', async () => {
 let attempt = 0
 const p = mountProbe({ nodes: [file(1)], fileId: 1, openFile: false }, { exec: () => { if (++attempt === 1) return Promise.reject(new Error('current rejected')); return null } })
 try {
  await assert.rejects(p.component.handleOpenFile(1), /current rejected/)
  await p.component.handleOpenFile(1)
  record('current-rejection-retry', p.opened, [1, 1])
 } finally { p.destroy() }
})
test('a false action result permits a new explicit retry', async () => {
 let attempt = 0
 const p = mountProbe({ nodes: [file(1)], fileId: 1, openFile: false }, { exec: () => ++attempt === 1 ? false : true })
 try {
  const first = await p.component.handleOpenFile(1), second = await p.component.handleOpenFile(1)
  record('false-result-retry', { opened: p.opened, results: [first, second] }, { opened: [1, 1], results: [false, true] })
 } finally { p.destroy() }
})
