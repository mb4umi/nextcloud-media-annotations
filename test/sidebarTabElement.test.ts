// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/sidebar/mountSidebar', () => ({ mountSidebar: vi.fn(async (root: HTMLElement) => { root.innerHTML = '<textarea></textarea>' }), disposeSidebar: vi.fn() }))
vi.mock('../src/sidebar/folderOverview', () => ({ mountFolderOverview: vi.fn() }))
import { mountFolderOverview } from '../src/sidebar/folderOverview'
import { mountSidebar, disposeSidebar } from '../src/sidebar/mountSidebar'
import { ensureFilesSidebarTabElementDefined, FILES_SIDEBAR_TAB_TAG } from '../src/sidebar/sidebarTabElement'

ensureFilesSidebarTabElementDefined()
afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks() })

type Tab = HTMLElement & { active: boolean; node: unknown }
async function flush() { await Promise.resolve(); await Promise.resolve() }

describe('Files tab lifecycle', () => {
	it('preserves the composer when Files supplies an updated node for the same file', async () => {
		const tab = document.createElement(FILES_SIDEBAR_TAB_TAG) as Tab
		tab.node = { fileid: 10, mime: 'image/png' }
		tab.active = true
		document.body.append(tab)
		await flush()
		const input = tab.querySelector('textarea')!
		input.value = 'Draft being typed'
		tab.node = { fileid: 10, mime: 'image/png', basename: 'Loaded image.png' }
		await flush()
		expect(mountSidebar).toHaveBeenCalledTimes(1)
		expect(tab.querySelector('textarea')).toBe(input)
		expect(input.value).toBe('Draft being typed')
	})

	it('mounts the new file and disposes the session when the tab closes', async () => {
		const tab = document.createElement(FILES_SIDEBAR_TAB_TAG) as Tab
		tab.node = { fileid: 10, mime: 'image/png' }
		tab.active = true
		document.body.append(tab)
		await flush()
		expect(tab.hasAttribute('data-ma-active-media')).toBe(true)
		tab.node = { fileid: 11, mime: 'video/mp4', path: '/Cut 1.mp4' }
		await flush()
		expect(mountSidebar).toHaveBeenLastCalledWith(tab.firstElementChild, { id: 11, mimetype: 'video/mp4' }, { filePath: '/Cut 1.mp4' })
		tab.active = false
		expect(tab.hasAttribute('data-ma-active-media')).toBe(false)
		expect(disposeSidebar).toHaveBeenCalledWith(tab.firstElementChild)
	})
})

it('mounts direct folder review summaries in the same sidebar tab', async () => {
 const tab = document.createElement(FILES_SIDEBAR_TAB_TAG) as Tab
 tab.node = { fileid: 20, mime: 'httpd/unix-directory' }
 tab.active = true
 document.body.append(tab)
 await flush()
 expect(tab.hasAttribute('data-ma-active-media')).toBe(false)
 expect(mountFolderOverview).toHaveBeenCalledWith(tab.firstElementChild, 20)
 expect(mountSidebar).not.toHaveBeenCalled()
})

it('stops polling when Files clears the selected node without closing the tab', async () => {
	const tab = document.createElement(FILES_SIDEBAR_TAB_TAG) as Tab
	tab.node = { fileid: 10, mime: 'image/png' }
	tab.active = true
	document.body.append(tab)
	await flush()
	vi.mocked(disposeSidebar).mockClear()
	tab.node = null
	await flush()
	expect(disposeSidebar).toHaveBeenCalledWith(tab.firstElementChild)
	expect(tab.querySelector('textarea')).toBeNull()
})
