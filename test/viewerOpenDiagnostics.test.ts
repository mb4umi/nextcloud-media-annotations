// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { attachViewerOpenDiagnostics, collectViewerOpenDiagnostics } from '../e2e/helpers/viewer-open-diagnostics.mjs'

const browser = window as unknown as Record<string, unknown>
afterEach(() => {
	delete browser._nc_files_scope
	delete browser.OCA
	document.body.replaceChildren()
	vi.restoreAllMocks()
})

it('reports missing SDK/Vue internals without making assumptions about Core availability', () => {
	document.body.innerHTML = '<main class="app-content"><div></div></main>'
	const element = document.querySelector('div') as HTMLElement & { __vue__?: unknown }
	const unrelated = { $options: { name: 'Unrelated' }, $parent: null as unknown }
	unrelated.$parent = unrelated
	element.__vue__ = unrelated
	const snapshot = collectViewerOpenDiagnostics(42)
	expect(snapshot.viewerApiAvailable).toBe(false)
	expect(snapshot.viewerOpenAvailable).toBe(false)
	expect(snapshot.viewerFileRequested).toBe(false)
	expect(snapshot.viewerFileInfoRequested).toBe(false)
	expect(snapshot.filesActions).toEqual({ v4: null, v3: null })
	expect(snapshot.filesListVirtual).toBeNull()
})

it('projects only diagnostic primitives from DOM-linked Vue and SDK state, excluding private sentinels', () => {
	const secret = 'private-user@example.invalid/private-video.mp4?token=private-bearer'
	document.body.innerHTML = '<main class="app-content"><div></div></main>'
	document.querySelector('div')!.textContent = secret
	const component = {
		$options: { _componentTag: 'FilesListVirtual', privateState: secret },
		isEmpty: false, fileId: 42, openFile: true, openDetails: false,
		nodes: [{ fileid: '42', basename: secret, source: secret, authorName: secret }],
		$store: { state: { cookie: secret, token: secret, username: secret } },
		toJSON: () => { throw new Error('Vue objects must not be serialized') },
	}
	;(document.querySelector('div') as HTMLElement & { __vue__: unknown }).__vue__ = { $options: { name: 'VirtualList' }, $parent: component }
	browser.OCA = { Viewer: { open: () => {}, file: secret, fileInfo: { filename: secret, token: secret, toJSON: component.toJSON } } }
	browser._nc_files_scope = { v4_0: { fileActions: new Map([
		['view', { id: 'view', default: 'default', displayName: secret, token: secret, toJSON: component.toJSON }],
		['summary', { id: 'mediaannotations-review-summary', fileName: secret }],
		['private', { id: secret, default: secret }],
	]) } }
	const snapshot = collectViewerOpenDiagnostics(42)
	expect(snapshot.viewerOpenAvailable).toBe(true)
	expect(snapshot.viewerFileRequested).toBe(true)
	expect(snapshot.viewerFileInfoRequested).toBe(true)
	expect(snapshot.filesListVirtual).toEqual({ isEmpty: false, fileId: 42, openFile: true, openDetails: false, nodesCount: 1, targetPresent: true })
	expect(snapshot.filesActions.v4?.items).toEqual([
		{ id: 'view', defaultDefined: true, default: 'default' },
		{ id: 'mediaannotations-review-summary', defaultDefined: false, default: null },
		{ id: null, defaultDefined: true, default: 'other' },
	])
	const serialized = JSON.stringify(snapshot)
	expect(serialized).not.toContain(secret)
	for (const privatePart of ['private-user', 'private-video', 'private-bearer', 'username', 'cookie', 'token', 'displayName', 'basename', 'source']) expect(serialized).not.toContain(privatePart)
})

it('reports empty or inaccessible Viewer requests as absent without exposing getter errors', () => {
	browser.OCA = { Viewer: { file: '', fileInfo: null } }
	const empty = collectViewerOpenDiagnostics(42)
	expect(empty.viewerFileRequested).toBe(false)
	expect(empty.viewerFileInfoRequested).toBe(false)
	browser.OCA = { Viewer: {
		get file() { throw new Error('private-file-path') },
		get fileInfo() { throw new Error('private-node-token') },
	} }
	const inaccessible = collectViewerOpenDiagnostics(42)
	expect(inaccessible.viewerFileRequested).toBe(false)
	expect(inaccessible.viewerFileInfoRequested).toBe(false)
	expect(JSON.stringify(inaccessible)).not.toContain('private-')
})

it('does not let inaccessible page state or a failed attachment escape the diagnostic helper', async () => {
	const page = { evaluate: vi.fn().mockRejectedValue(new Error('Page closed: private-session-token')) }
	const capture = vi.fn().mockResolvedValue(undefined)
	await expect(attachViewerOpenDiagnostics(page, 42, () => ({ attach: capture }))).resolves.toBeUndefined()
	expect(JSON.parse(capture.mock.calls[0][1].body.toString())).toEqual({ snapshotAvailable: false })
	page.evaluate.mockResolvedValue({ viewerApiAvailable: false })
	const attach = vi.fn().mockRejectedValue(new Error('Attachment failed'))
	await expect(attachViewerOpenDiagnostics(page, 42, () => ({ attach }))).resolves.toBeUndefined()
	expect(attach).toHaveBeenCalledWith('viewer-open-diagnostics', expect.objectContaining({ contentType: 'application/json' }))
})
