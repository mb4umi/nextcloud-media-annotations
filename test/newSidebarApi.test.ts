// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
	sidebar: { available: true, isOpen: false, node: null as unknown, registerTab: vi.fn(), open: vi.fn() },
	stat: vi.fn(), resultToNode: vi.fn(),
}))
vi.mock('@nextcloud/event-bus', () => ({ emit: vi.fn() }))
vi.mock('@nextcloud/files', () => ({ getSidebar: () => mocks.sidebar }))
vi.mock('@nextcloud/files/dav', () => ({
	getClient: () => ({ stat: mocks.stat }),
	getRemoteURL: () => 'https://cloud.example/nextcloud/remote.php/dav',
	getRootPath: () => '/files/alice', getDefaultPropfind: () => '<propfind/>',
	resultToNode: mocks.resultToNode,
}))
vi.mock('@nextcloud/l10n', () => ({ translate: (_app: string, text: string) => text }))
vi.mock('../src/sidebar/sidebarTabElement', () => ({ FILES_SIDEBAR_TAB_TAG: 'mediaannotations-files-sidebar-tab', ensureFilesSidebarTabElementDefined: vi.fn() }))
import { emit } from '@nextcloud/event-bus'
import { registerAnnotationsTabOnNewApi, requestOpenSidebarOnNewApi, reconcileViewerSidebar, observeViewerSidebarLayout } from '../src/sidebar/newSidebarApi'

beforeEach(() => { vi.clearAllMocks(); mocks.sidebar.available = true; mocks.sidebar.isOpen = false; mocks.sidebar.node = null; document.body.innerHTML = '' })

describe('Nextcloud 33 sidebar', () => {
	it('registers a media-only tab on the official API', () => {
		expect(registerAnnotationsTabOnNewApi()).toBe(true)
		const tab = mocks.sidebar.registerTab.mock.calls[0][0]
		expect(tab.enabled({ node: { mime: 'image/jpeg' } })).toBe(true)
		expect(tab.enabled({ node: { mime: 'httpd/unix-directory' } })).toBe(true)
		expect(tab.enabled({ node: { mime: 'text/plain' } })).toBe(false)
	})

	it('opens with the converted full DAV node under an installation subpath', async () => {
		const stat = { filename: '/files/alice/Photos/100% view.jpg' }
		const node = { source: 'https://cloud.example/nextcloud/remote.php/dav/files/alice/Photos/100% view.jpg', fileid: 42, mime: 'image/jpeg', permissions: 31 }
		mocks.stat.mockResolvedValue({ data: stat })
		mocks.resultToNode.mockReturnValue(node)
		expect(await requestOpenSidebarOnNewApi('https://cloud.example/nextcloud/remote.php/dav/files/alice/Photos/100%25%20view.jpg')).toBe(true)
		expect(mocks.stat).toHaveBeenCalledWith('/files/alice/Photos/100% view.jpg', expect.objectContaining({ data: '<propfind/>', details: true }))
		expect(mocks.sidebar.open).toHaveBeenCalledWith(node, 'mediaannotations')
	})

	it('does not open with a response superseded by a later file', async () => {
		let complete!: (stat: object) => void
		mocks.stat.mockImplementationOnce(() => new Promise((resolve) => { complete = resolve })).mockResolvedValue({ data: { filename: '/files/alice/new.jpg' } })
		mocks.resultToNode.mockReturnValue({ mime: 'image/jpeg', fileid: 2 })
		const old = requestOpenSidebarOnNewApi('https://cloud.example/nextcloud/remote.php/dav/files/alice/old.jpg')
		await requestOpenSidebarOnNewApi('https://cloud.example/nextcloud/remote.php/dav/files/alice/new.jpg')
		complete({ data: { filename: '/files/alice/old.jpg' } })
		expect(await old).toBe(false)
		expect(mocks.sidebar.open).toHaveBeenCalledTimes(1)
	})

	it('rejects unrelated origins before performing a DAV request', async () => {
		expect(await requestOpenSidebarOnNewApi('https://elsewhere.example/file.jpg')).toBe(false)
		expect(mocks.stat).not.toHaveBeenCalled()
	})
})

describe('Viewer and Files sidebar reconciliation', () => {
	it('keeps the default file tab reachable before Annotations mounts', () => {
		document.body.innerHTML = '<div id="viewer"></div><aside class="app-sidebar"><div class="sharing-tab"></div></aside>'
		vi.spyOn(document.getElementById('viewer')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 600))
		vi.spyOn(document.querySelector('aside')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(650, 0, 350, 600))
		mocks.sidebar.isOpen = true
		mocks.sidebar.node = { fileid: 10, mime: 'image/png' }
		reconcileViewerSidebar()
		expect(emit).toHaveBeenCalledExactlyOnceWith('files:sidebar:opened', mocks.sidebar.node)
	})

	it('uses NC33 currentNode when the v4 SDK node getter is unavailable', () => {
		document.body.innerHTML = '<div id="viewer"></div><aside class="app-sidebar"><div class="ma-sidebar"></div></aside>'
		vi.spyOn(document.getElementById('viewer')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 600))
		vi.spyOn(document.querySelector('aside')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(650, 0, 350, 600))
		const node = { fileid: 33, mime: 'video/mp4' }
		const prior = Object.getOwnPropertyDescriptor(window, 'OCA')
		Object.defineProperty(window, 'OCA', { configurable: true, value: { Files: { _sidebar: () => ({ currentNode: node }) } } })
		try {
			mocks.sidebar.isOpen = true
			reconcileViewerSidebar()
			expect(emit).toHaveBeenCalledWith('files:sidebar:opened', node)
		} finally {
			if (prior) Object.defineProperty(window, 'OCA', prior)
			else Reflect.deleteProperty(window, 'OCA')
		}
	})

	it('repairs portal layout when only the Viewer class changes or a confirmation mounts', async () => {
		document.body.innerHTML = '<main id="app-content"></main>'
		const stop = observeViewerSidebarLayout()
		try {
			const viewer = document.createElement('div')
			viewer.id = 'viewer'
			const aside = document.createElement('aside')
			aside.className = 'app-sidebar'
			aside.innerHTML = '<div class="ma-sidebar"></div>'
			let covered = false
			vi.spyOn(viewer, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, covered ? 1000 : 650, 600))
			vi.spyOn(aside, 'getBoundingClientRect').mockReturnValue(new DOMRect(650, 0, 350, 600))
			mocks.sidebar.isOpen = true
			mocks.sidebar.node = { fileid: 10 }
			document.body.append(viewer, aside)
			await new Promise(resolve => setTimeout(resolve, 0))
			expect(emit).not.toHaveBeenCalled()
			covered = true
			viewer.classList.add('modal-mask--opaque')
			await vi.waitFor(() => expect(emit).toHaveBeenCalledWith('files:sidebar:opened', mocks.sidebar.node))
			vi.mocked(emit).mockClear()
			aside.querySelector('.ma-sidebar')!.append(document.createElement('dialog'))
			await vi.waitFor(() => expect(emit).toHaveBeenCalledWith('files:sidebar:opened', mocks.sidebar.node))
		} finally { stop() }
	})

	it('replays the official node event when an open Viewer still covers the sidebar', () => {
		document.body.innerHTML = '<div id="viewer"></div><aside class="app-sidebar"><div class="ma-sidebar"></div></aside>'
		vi.spyOn(document.getElementById('viewer')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 600))
		vi.spyOn(document.querySelector('aside')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(650, 0, 350, 600))
		mocks.sidebar.isOpen = true
		mocks.sidebar.node = { fileid: 10, mime: 'image/png' }
		reconcileViewerSidebar()
		expect(emit).toHaveBeenCalledWith('files:sidebar:opened', mocks.sidebar.node)
	})

	it('does not replay an event after the Viewer has adjusted its width', () => {
		document.body.innerHTML = '<div id="viewer"></div><aside class="app-sidebar"><div class="ma-sidebar"></div></aside>'
		vi.spyOn(document.getElementById('viewer')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 650, 600))
		vi.spyOn(document.querySelector('aside')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(650, 0, 350, 600))
		mocks.sidebar.isOpen = true
		mocks.sidebar.node = { fileid: 10 }
		reconcileViewerSidebar()
		expect(emit).not.toHaveBeenCalled()
	})

	it('does not reopen a closed sidebar that retains its DOM', () => {
		document.body.innerHTML = '<div id="viewer"></div><aside class="app-sidebar"><div class="ma-sidebar"></div></aside>'
		vi.spyOn(document.getElementById('viewer')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 600))
		vi.spyOn(document.querySelector('aside')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(650, 0, 350, 600))
		mocks.sidebar.node = { fileid: 10 }
		reconcileViewerSidebar()
		expect(emit).not.toHaveBeenCalled()
	})
})

it('does not reconcile a sidebar while its close transition is running', () => {
	document.body.innerHTML = '<div id="viewer"></div><aside class="app-sidebar"><div class="ma-sidebar"></div></aside>'
	const aside = document.querySelector('aside')!
	vi.spyOn(document.getElementById('viewer')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 600))
	vi.spyOn(aside, 'getBoundingClientRect').mockReturnValue(new DOMRect(650, 0, 350, 600))
	Object.defineProperty(aside, 'getAnimations', { value: () => [{ playState: 'running', finished: new Promise(() => {}) }] })
	mocks.sidebar.isOpen = true
	mocks.sidebar.node = { fileid: 10 }
	reconcileViewerSidebar()
	expect(emit).not.toHaveBeenCalled()
})

it('reconciles after the opening animation finishes without another DOM mutation', async () => {
	document.body.innerHTML = '<div id="viewer"></div><aside class="app-sidebar"><div class="ma-sidebar"></div></aside>'
	const viewer = document.getElementById('viewer')!
	const aside = document.querySelector('aside')!
	vi.spyOn(viewer, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 600))
	vi.spyOn(aside, 'getBoundingClientRect').mockReturnValue(new DOMRect(650, 0, 350, 600))
	let finish!: () => void
	const animation = { playState: 'running', finished: new Promise<void>(resolve => { finish = resolve }) }
	Object.defineProperty(viewer, 'getAnimations', { value: () => [animation] })
	mocks.sidebar.isOpen = true
	mocks.sidebar.node = { fileid: 10 }
	reconcileViewerSidebar()
	reconcileViewerSidebar()
	expect(emit).not.toHaveBeenCalled()
	animation.playState = 'finished'
	finish()
	await vi.waitFor(() => expect(emit).toHaveBeenCalledExactlyOnceWith('files:sidebar:opened', mocks.sidebar.node))
})
