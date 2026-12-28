import test from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { proofDirectory } from './capture.mjs'

const root = proofDirectory()
const { createViewerOptions, createReadinessFixedViewerOptions, createViewerService } = await import(pathToFileURL(join(root, 'options-extracted.mjs')).href)

const dom = new JSDOM('<body><div id="proof"></div></body>', { pretendToBeVisual: true })
for (const name of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'MutationObserver']) globalThis[name] = dom.window[name]
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })
// Exhaust jsdom's own initial DCL. Each test then explicitly models either the
// sole future DCL or its absence after complete; no timing sleeps are used.
if (document.readyState === 'loading') await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
const runtimeName = process.env.VIEWER_PROOF_RUNTIME ?? 'core-extracted'
if (!['core-extracted', 'sourcemap'].includes(runtimeName)) throw new Error('Unknown runtime')
const { default: Vue } = await import(pathToFileURL(join(root, `vue-runtime-${runtimeName}.mjs`)).href)
assert.equal(Vue.version, '2.7.16')
Vue.config.productionTip = false
Vue.config.devtools = false
const outcomes = []
const variant = process.env.VIEWER_PROOF_VARIANT ?? 'baseline'
if (!['baseline', 'readiness-fixed', 'asset-baseline', 'asset-fixed'].includes(variant)) throw new Error('Unknown proof variant')
const assets = variant.startsWith('asset-') ? await import(pathToFileURL(join(root, 'asset-options.mjs')).href) : null
async function flush() { await Vue.nextTick(); await Promise.resolve(); await Vue.nextTick() }
function mount({ readyState, initialFile, initialFileInfo }) {
 const events = [], prematureDispatches = [], service = createViewerService()
 if (initialFile) service.open({ path: '/fixture.png' })
 if (initialFileInfo) service.open({ fileInfo: { fileid: 1, mime: 'image/png' } })
 window.OCA = globalThis.OCA = { Viewer: service }
 window.OCP = { Files: {} }
 Object.defineProperty(document, 'readyState', { configurable: true, value: readyState })
 const options = variant === 'asset-baseline' ? assets.createAssetBaselineOptions(Vue)
  : variant === 'asset-fixed' ? assets.createAssetFixedOptions(Vue)
   : variant === 'baseline' ? createViewerOptions(Vue) : createReadinessFixedViewerOptions(Vue)
 function dispatch(kind, vm) {
  events.push(kind)
  if (!vm.isLoaded || !vm.registeredHandlers['image/png']) prematureDispatches.push(kind)
 }
 options.methods.openFile = function() { dispatch('openFile', this) }
 options.methods.openFileInfo = function() { dispatch('openFileInfo', this) }
 options.methods.cleanup = () => { events.push('cleanup') }
 options.methods.onResize = () => {}
 options.render = h => h('div')
 document.body.innerHTML = '<div id="proof"></div>'
 const listeners = []
 const realAdd = document.addEventListener.bind(document)
 document.addEventListener = function(type, listener, options) { if (type === 'DOMContentLoaded') listeners.push(listener); return realAdd(type, listener, options) }
 const vm = new Vue(options).$mount('#proof')
 document.addEventListener = realAdd
 return { service, vm, events, prematureDispatches, destroy() { for (const listener of listeners) document.removeEventListener('DOMContentLoaded', listener); window.removeEventListener('resize', vm.onResize); vm.$destroy() } }
}
async function scenario(name, initial, trigger, expected) {
 const probe = mount(initial)
 try {
  if (trigger) await trigger(probe)
  await flush()
  const observed = { handlersReady: probe.vm.isLoaded, registeredImages: Boolean(probe.vm.registeredHandlers['image/png']), opened: [...probe.events], prematureDispatches: [...probe.prematureDispatches] }
  expected = { ...expected, prematureDispatches: [] }
  outcomes.push({ name, observed, expected, pass: JSON.stringify(observed) === JSON.stringify(expected) })
  writeFileSync(`${root}/${variant}-${runtimeName}-evidence.json`, JSON.stringify({ variant, runtime: runtimeName, version: Vue.version, proves: 'Dispatch/registration for supplied states only; no browser reproduction', outcomes }, null, 2) + '\n')
  assert.deepEqual(observed, expected)
 } finally { probe.destroy() }
}
for (const readyState of ['loading', 'complete']) for (const initialFile of [false, true]) {
 const label = `${readyState}-${initialFile ? 'file-before-ui' : 'file-after-ui'}`
 test(`file opening readiness contract ${label}`, () => scenario(label, { readyState, initialFile }, p => {
  if (readyState === 'loading') document.dispatchEvent(new window.Event('DOMContentLoaded'))
  if (!initialFile) p.service.open({ path: '/fixture.png' })
 }, { handlersReady: true, registeredImages: true, opened: ['openFile'] }))
}
for (const readyState of ['loading', 'complete']) {
 test(`initial fileInfo readiness contract ${readyState}`, () => scenario(`${readyState}-fileinfo-before-ui`, { readyState, initialFileInfo: true }, () => {
  if (readyState === 'loading') document.dispatchEvent(new window.Event('DOMContentLoaded'))
 }, { handlersReady: true, registeredImages: true, opened: ['openFileInfo'] }))
}
test('a pre-readiness file transition is opened once after handler registration', () => scenario('file-while-loading', { readyState: 'loading' }, async p => {
 p.service.open({ path: '/fixture.png' }); await flush()
 document.dispatchEvent(new window.Event('DOMContentLoaded'))
}, { handlersReady: true, registeredImages: true, opened: ['openFile'] }))
test('fileInfo after a file request preserves both independent watcher semantics', () => scenario('later-fileinfo-after-file', { readyState: 'loading' }, async p => {
 document.dispatchEvent(new window.Event('DOMContentLoaded')); p.service.open({ path: '/fixture.png' }); await flush()
 p.service.open({ fileInfo: { fileid: 2, mime: 'image/png' } })
}, { handlersReady: true, registeredImages: true, opened: ['openFile', 'openFileInfo'] }))
test('closing after an opened file retains cleanup behavior', () => scenario('close-after-open', { readyState: 'loading' }, async p => {
 document.dispatchEvent(new window.Event('DOMContentLoaded')); p.service.open({ path: '/fixture.png' }); await flush(); p.service.close()
}, { handlersReady: true, registeredImages: true, opened: ['openFile', 'cleanup'] }))
test('a pending request cleared before readiness is not replayed', () => scenario('pending-then-close-before-ready', { readyState: 'loading' }, async p => {
 p.service.open({ path: '/fixture.png' }); await flush(); p.service.close(); await flush(); document.dispatchEvent(new window.Event('DOMContentLoaded'))
}, { handlersReady: true, registeredImages: true, opened: [] }))
