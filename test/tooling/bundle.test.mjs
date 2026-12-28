import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import webpack from 'webpack'
import { JSDOM } from 'jsdom'

const require = createRequire(import.meta.url)
const root = resolve(import.meta.dirname, '../..')

function productionConfig() {
 const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
 const environment = { NODE_ENV: 'production', npm_package_name: manifest.name, npm_package_version: manifest.version }
 const previous = Object.fromEntries(Object.keys(environment).map(key => [key, process.env[key]]))
 let config
 try {
  Object.assign(process.env, environment)
  config = require('../../webpack.config.js')
 } finally {
  for (const [key, value] of Object.entries(previous)) {
   if (value === undefined) delete process.env[key]
   else process.env[key] = value
  }
 }
 return config
}

async function compileBrowserEntry(config, entry, scratch, filename) {
 const compiler = webpack({
  ...config,
  mode: 'production',
  context: root,
  devtool: false,
  entry,
  output: { path: scratch, filename, library: { type: 'commonjs2' } },
  resolve: { ...config.resolve, modules: [join(root, 'node_modules'), 'node_modules'] },
 })
 const stats = await new Promise((resolveStats, reject) => {
  compiler.run((error, result) => {
   compiler.close(closeError => error || closeError ? reject(error || closeError) : resolveStats(result))
  })
 })
 assert.equal(stats.hasErrors(), false, stats.toString({ all: false, errors: true }))
 return stats
}

test('browser SDK validates sidebar SVG icons without Node stream or Buffer polyfills', async () => {
 const config = productionConfig()
 assert.equal(config.resolve.fallback.stream, false)
 const scratch = mkdtempSync(join(tmpdir(), 'mediaannotations-browser-sdk-'))
 const entry = join(scratch, 'entry.mjs')
 writeFileSync(entry, "export { getSidebar } from '@nextcloud/files'\n")
 let dom
 try {
  // Compile the real SDK with the application's production configuration. Unit
  // tests mock it and would miss a broken optional sax stream dependency.
  const stats = await compileBrowserEntry(config, entry, scratch, 'sdk.js')
  const modules = stats.toJson({ all: false, modules: true, nestedModules: true }).modules
  const moduleNames = JSON.stringify(modules).replaceAll('\\', '/')
  assert.doesNotMatch(moduleNames, /stream-browserify|node_modules\/buffer\/index\.js/)

  dom = new JSDOM('<!doctype html><head data-user="test"></head>', {
   url: 'https://nextcloud.example/apps/files/', runScripts: 'outside-only',
  })
  // jsdom does not expose CSS.escape; these test ids contain no special chars.
  dom.window.CSS = { escape: value => value }
  dom.window.module = { exports: {} }
  dom.window.eval(readFileSync(join(scratch, 'sdk.js'), 'utf8'))
  const sidebar = dom.window.module.exports.getSidebar()
  const tab = (id, iconSvgInline) => ({
   id, tagName: 'mediaannotations-files-sidebar-tab', displayName: 'Annotations',
   order: 50, iconSvgInline,
  })
  const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h4v4H1z"/></svg>'
  assert.doesNotThrow(() => sidebar.registerTab(tab('valid', icon)))
  assert.equal(dom.window._nc_files_scope.v4_0.filesSidebarTabs.get('valid').iconSvgInline, icon)
  for (const [id, invalid] of [
   ['malformed', '<svg><path></svg>'],
   ['unclosed', '<svg>'],
   ['html', '<html><body>Not SVG</body></html>'],
   ['text', 'Not SVG'],
  ]) {
   assert.throws(() => sidebar.registerTab(tab(id, invalid)), `${id} must remain invalid`)
   assert.equal(dom.window._nc_files_scope.v4_0.filesSidebarTabs.has(id), false)
  }
 } finally {
  dom?.window.close()
  rmSync(scratch, { recursive: true, force: true })
 }
})

test('app bootstrap preserves the native Viewer action and deep link in the real Files registry', async t => {
 const scratch = mkdtempSync(join(tmpdir(), 'mediaannotations-bootstrap-'))
 const entry = join(scratch, 'entry.js')
 // Defer only the real app entry so the real SDK can first register an action
 // supplied by Core. No Files SDK replacement or copied app implementation.
 writeFileSync(entry, [
  "export { registerFileAction, getFileActions } from '@nextcloud/files'",
  `export { registerPublicAnnotationAction } from ${JSON.stringify(join(root, 'src/sidebar/publicAnnotationAction.ts'))}`,
  `export function bootstrap() { require(${JSON.stringify(join(root, 'src/init.ts'))}) }`,
 ].join('\n'))
 try {
  await compileBrowserEntry(productionConfig(), entry, scratch, 'bootstrap.js')
  const bundle = readFileSync(join(scratch, 'bootstrap.js'), 'utf8')
  for (const webroot of ['', '/nextcloud']) for (const readyState of ['loading', 'complete']) {
   await t.test(`${webroot || '/'} with document ${readyState}`, () => {
    const url = `https://nextcloud.example${webroot}/apps/files/files/123?dir=%2FReview%20files&openfile=true&editing=false`
    const dom = new JSDOM('<!doctype html><head data-user="alice" data-requesttoken="test-token"></head><body><main id="app-content"></main></body>', {
     url, runScripts: 'outside-only', pretendToBeVisual: true,
    })
    const observers = new Set()
    try {
     const window = dom.window
     // Keep the real observer behavior and disconnect before jsdom destroys its
     // document; unlike a browser page teardown, queued callbacks can outlive it.
     const MutationObserver = window.MutationObserver
     window.MutationObserver = class extends MutationObserver {
      constructor(callback) { super(callback); observers.add(this) }
     }
     // Nextcloud environment values, not SDK mocks. This fixture's valid IDs
     // need no escaping; jsdom does not implement CSS.escape.
     window.CSS = { escape: value => value }
     window._oc_webroot = webroot
     window._oc_appswebroots = { mediaannotations: `${webroot}/custom_apps/mediaannotations` }
     window.OC = { config: { modRewriteWorking: true } }
     window.fetch = () => { throw new Error('Registration-only bootstrap must not make network requests') }
     window.module = { exports: {} }
     Object.defineProperty(window.document, 'readyState', { value: readyState })
     window.eval(bundle)
     const sdk = window.module.exports
     const coreViewer = {
      id: 'view', default: 'default', order: 0,
      displayName: () => 'View', iconSvgInline: () => '<svg xmlns="http://www.w3.org/2000/svg"/>',
      enabled: () => true, exec: async () => null,
     }
     sdk.registerFileAction(coreViewer)
     const registry = window._nc_files_scope.v4_0.fileActions
     assert.strictEqual(registry.get('view'), coreViewer)

     sdk.bootstrap()
     if (readyState === 'loading') {
      assert.equal(registry.has('mediaannotations-review-summary'), false)
      window.document.dispatchEvent(new window.Event('DOMContentLoaded'))
     }
     const summary = registry.get('mediaannotations-review-summary')
     assert.ok(summary, 'actual app bootstrap must register the summary action')
     assert.equal('default' in summary, false)
     assert.ok(window._nc_files_scope.v4_0.filesSidebarTabs.has('mediaannotations'))

     // Authenticated and public bootstraps are mutually exclusive. Exercise the
     // actual public registration function against the same real SDK registry.
     sdk.registerPublicAnnotationAction('test-share-token', () => {})
     const publicAction = registry.get('mediaannotations-public-annotations')
     assert.ok(publicAction)
     assert.equal('default' in publicAction, false)
     assert.strictEqual(window._nc_files_scope.v4_0.fileActions, registry)
     assert.strictEqual(sdk.getFileActions().find(action => action.id === 'view'), coreViewer)
     assert.equal(coreViewer.default, 'default')
     assert.deepEqual(Array.from(sdk.getFileActions().filter(action => action.default !== undefined), action => action.id), ['view'])
     assert.equal(window.location.href, url)
    } finally {
     for (const observer of observers) observer.disconnect()
     dom.window.close()
    }
   })
  }
 } finally { rmSync(scratch, { recursive: true, force: true }) }
})
