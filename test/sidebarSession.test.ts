// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Annotation, AnnotationsResponse, PublicAnnotation, PublicAnnotationsResponse } from '../src/types'

vi.mock('@nextcloud/event-bus', () => ({ emit: vi.fn() }))
vi.mock('@nextcloud/l10n', () => ({ translate: (_app: string, text: string, parameters: Record<string, string | number> = {}) => text.replace(/\{(\w+)\}/g, (match, key) => String(parameters[key] ?? match)) }))
vi.mock('../src/services/annotationApi', () => ({
	fetchAnnotations: vi.fn(), fetchPublicAnnotations: vi.fn(), createAnnotation: vi.fn(),
	createPublicAnnotation: vi.fn(), deletePublicAnnotation: vi.fn(), deleteAnnotation: vi.fn(),
	acceptAnnotation: vi.fn(), reopenAnnotation: vi.fn(), updateAnnotation: vi.fn(), updatePublicAnnotation: vi.fn(),
}))
vi.mock('../src/services/statusApi', () => ({ fetchStatus: vi.fn(), updateStatus: vi.fn(), assignEditor: vi.fn() }))
vi.mock('../src/sidebar/overlayButton', () => ({ updateOverlayBadge: vi.fn() }))
vi.mock('../src/overlays/drawingSession', () => ({ startDrawingSession: vi.fn() }))
vi.mock('../src/overlays/overlayBus', () => ({ emitOverlaySet: vi.fn(), emitOverlayClear: vi.fn() }))
import { emit } from '@nextcloud/event-bus'
import * as api from '../src/services/annotationApi'
import { fetchStatus, assignEditor, updateStatus } from '../src/services/statusApi'
import { startDrawingSession } from '../src/overlays/drawingSession'
import { emitOverlaySet } from '../src/overlays/overlayBus'
import { mountSidebar, disposeSidebar } from '../src/sidebar/mountSidebar'
import { isolateDrawerEvents } from '../src/sidebar/drawerEvents'

function publicAnnotation(overrides: Partial<PublicAnnotation> = {}): PublicAnnotation {
	return { id: 1, isGuest: true, authorName: 'Guest', content: 'Root', timestampMs: null,
		parentId: null, status: 'open', overlayData: null, belongsToCurrentShare: true, createdAt: 1,
		updatedAt: 1, ...overrides }
}

function annotation(overrides: Partial<Annotation> = {}): Annotation {
	return { ...publicAnnotation(), fileId: 10, userId: null, resolvedBy: null, resolvedAt: null, ...overrides }
}
let container: HTMLElement
beforeEach(() => {
	vi.useFakeTimers()
	vi.clearAllMocks()
	localStorage.clear()
	document.body.innerHTML = ''
	container = document.createElement('div')
	document.body.append(container)
	vi.mocked(api.fetchAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [], threads: {} })
	vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [], threads: {} })
	vi.mocked(fetchStatus).mockResolvedValue(null)
	vi.mocked(api.createPublicAnnotation).mockResolvedValue({ ...publicAnnotation(), deleteSecret: 'receipt' })
})
afterEach(() => { vi.unstubAllGlobals(); disposeSidebar(container); vi.clearAllTimers(); vi.useRealTimers() })
async function mount(publicShare = true, moderation = false) {
	const done = mountSidebar(container, { id: 10, mimetype: 'image/jpeg' }, publicShare ? { shareToken: 'token', canModerateAnnotations: moderation } : undefined)
	await vi.advanceTimersByTimeAsync(60)
	await done
}

async function filter(label: string) {
	Array.from(container.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find(button => button.textContent === label)!.click()
	await vi.advanceTimersByTimeAsync(60)
}

describe('review draft and keyboard fixes', () => {
	it('keeps revision drafts separate when visiting an archive and returning', async () => {
		vi.mocked(api.fetchAnnotations).mockImplementation(async (_file, _deleted, _since, version) => ({
			annotations: [annotation()], threads: {}, mediaVersion: version ?? 'v2', currentVersion: 'v2', versions: ['v2', 'v1'],
		}))
		await mount(false)
		container.querySelector<HTMLButtonElement>('.ma-action--reply')!.click()
		const input = container.querySelector<HTMLTextAreaElement>('.ma-thread__reply-input')!
		input.value = 'Current revision only'
		input.dispatchEvent(new Event('input'))
		const changeRevision = async (version: string) => {
			const select = container.querySelector<HTMLSelectElement>('.ma-review-versions')!
			select.value = version
			select.dispatchEvent(new Event('change'))
			await vi.advanceTimersByTimeAsync(60)
		}
		await changeRevision('v1')
		expect(container.querySelector('.ma-thread__reply-input')).toBeNull()
		await changeRevision('v2')
		expect(container.querySelector<HTMLTextAreaElement>('.ma-thread__reply-input')!.value).toBe('Current revision only')
	})

	it('returns focus to a surviving comment action after successful edit and reply', async () => {
		vi.mocked(api.fetchAnnotations).mockResolvedValue({ annotations: [annotation({ userId: 'reviewer' })], threads: {}, currentUserId: 'reviewer', mediaVersion: 'v1' })
		await mount(false)
		container.querySelector<HTMLButtonElement>('.ma-action--edit')!.click()
		const edit = container.querySelector<HTMLTextAreaElement>('.ma-comment-edit textarea')!
		edit.value = 'Saved edit'
		edit.dispatchEvent(new Event('input'))
		edit.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
		await vi.advanceTimersByTimeAsync(60)
		expect(document.activeElement).toBe(container.querySelector('.ma-action--edit'))
		container.querySelector<HTMLButtonElement>('.ma-action--reply')!.click()
		const reply = container.querySelector<HTMLTextAreaElement>('.ma-thread__reply-input')!
		reply.value = 'Saved reply'
		reply.dispatchEvent(new Event('input'))
		reply.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
		await vi.advanceTimersByTimeAsync(60)
		expect(document.activeElement).toBe(container.querySelector('.ma-action--reply'))
		expect(container.querySelector<HTMLElement>('.ma-reply')!.hidden).toBe(true)
	})

	it('keeps an unsent reply through filtering and an unrelated editor refresh', async () => {
		vi.mocked(api.fetchAnnotations).mockResolvedValue({ annotations: [annotation()], threads: {}, mediaVersion: 'v1' })
		await mount(false)
		container.querySelector<HTMLButtonElement>('.ma-action--reply')!.click()
		const input = container.querySelector<HTMLTextAreaElement>('.ma-thread__reply-input')!
		input.value = 'Unsent reply'
		input.dispatchEvent(new Event('input'))
		await filter('Done')
		await filter('Open')
		expect(container.querySelector<HTMLTextAreaElement>('.ma-thread__reply-input')!.value).toBe('Unsent reply')
		expect(container.querySelector<HTMLElement>('.ma-reply')!.hidden).toBe(false)
		container.querySelector<HTMLSelectElement>('.ma-review-editor')!.dispatchEvent(new Event('change'))
		await vi.advanceTimersByTimeAsync(60)
		expect(container.querySelector<HTMLTextAreaElement>('.ma-thread__reply-input')!.value).toBe('Unsent reply')
		expect(api.createAnnotation).not.toHaveBeenCalled()
	})

	it('restores edit drafts after filter changes and discards them only on explicit cancel', async () => {
		vi.mocked(api.fetchAnnotations).mockResolvedValue({ annotations: [annotation({ userId: 'reviewer' })], threads: {}, currentUserId: 'reviewer', mediaVersion: 'v1' })
		await mount(false)
		container.querySelector<HTMLButtonElement>('.ma-action--edit')!.click()
		const input = container.querySelector<HTMLTextAreaElement>('.ma-comment-edit textarea')!
		input.value = 'Unsent edit'
		input.dispatchEvent(new Event('input'))
		await filter('Done')
		await filter('Open')
		expect(container.querySelector<HTMLTextAreaElement>('.ma-comment-edit textarea')!.value).toBe('Unsent edit')
		container.querySelector<HTMLTextAreaElement>('.ma-comment-edit textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
		await filter('Done')
		await filter('Open')
		expect(container.querySelector('.ma-comment-edit')).toBeNull()
		expect(container.querySelector('.ma-comment__content')!.textContent).toBe('Root')
		expect(api.updateAnnotation).not.toHaveBeenCalled()
	})

	it('hides collapsed replies semantically and closes them with Escape without losing text', async () => {
		vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [publicAnnotation()], threads: {} })
		await mount()
		const area = container.querySelector<HTMLElement>('.ma-reply')!
		const toggle = container.querySelector<HTMLButtonElement>('.ma-action--reply')!
		expect(area.hidden).toBe(true)
		expect(toggle.getAttribute('aria-expanded')).toBe('false')
		expect(toggle.getAttribute('aria-controls')).toBe(area.id)
		toggle.click()
		const input = area.querySelector('textarea')!
		input.value = 'Keep on collapse'
		input.dispatchEvent(new Event('input'))
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
		expect(area.hidden).toBe(true)
		expect(document.activeElement).toBe(toggle)
		toggle.click()
		expect(input.value).toBe('Keep on collapse')
	})

	it('moves the internal filter selection and its single tab stop with arrows and Home/End', async () => {
		await mount(false)
		const buttons = container.querySelectorAll<HTMLButtonElement>('[role="radio"]')
		expect(Array.from(buttons, button => button.tabIndex)).toEqual([0, -1, -1])
		buttons[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
		expect(buttons[1].getAttribute('aria-checked')).toBe('true')
		expect(document.activeElement).toBe(buttons[1])
		buttons[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
		expect(buttons[2].tabIndex).toBe(0)
		buttons[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
		expect(Array.from(buttons, button => button.tabIndex)).toEqual([0, -1, -1])
		await vi.advanceTimersByTimeAsync(60)
	})

	it('blocks overlong comments and replies locally and keeps their drafts', async () => {
		vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [publicAnnotation()], threads: {} })
		await mount()
		const input = container.querySelector<HTMLTextAreaElement>('.ma-new-comment__input')!
		input.value = 'x'.repeat(5001)
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
		expect(input.getAttribute('aria-invalid')).toBe('true')
		expect(input.value).toHaveLength(5001)
		container.querySelector<HTMLButtonElement>('.ma-action--reply')!.click()
		const reply = container.querySelector<HTMLTextAreaElement>('.ma-thread__reply-input')!
		reply.value = 'x'.repeat(5001)
		reply.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
		expect(reply.getAttribute('aria-invalid')).toBe('true')
		expect(api.createPublicAnnotation).not.toHaveBeenCalled()
	})

	it('waits for the saved status before allowing a second approval', async () => {
		const saved = { id: 1, fileId: 10, updatedAt: 1, updatedBy: 'owner', status: 'in_review' as const }
		let finish!: () => void
		vi.mocked(updateStatus).mockImplementationOnce(() => new Promise(resolve => {
			finish = () => resolve(saved)
		}))
		await mount(false)
		const select = container.querySelector<HTMLSelectElement>('.ma-status__select')!
		select.value = 'in_review'
		select.dispatchEvent(new Event('change'))
		expect(select.disabled).toBe(true)
		expect(select.closest('.ma-status')?.getAttribute('data-review-status')).toBe('none')
		vi.mocked(fetchStatus).mockResolvedValue(saved)
		finish()
		await vi.advanceTimersByTimeAsync(60)
		const refreshed = container.querySelector<HTMLSelectElement>('.ma-status__select')!
		expect(refreshed.disabled).toBe(false)
		expect(refreshed.value).toBe('in_review')
	})

	it('uses file-version approval wording for images and cancels without a status mutation', async () => {
		vi.mocked(api.fetchAnnotations).mockResolvedValue({ annotations: [], threads: {}, mediaVersion: 'v1' })
		await mount(false)
		const select = container.querySelector<HTMLSelectElement>('.ma-status__select')!
		select.value = 'approved'
		select.dispatchEvent(new Event('change'))
		expect(container.querySelector('[role="alertdialog"]')!.textContent).toContain('Approve this file version?')
		container.querySelector<HTMLButtonElement>('.ma-confirm__actions button')!.click()
		await vi.advanceTimersByTimeAsync(60)
		expect(updateStatus).not.toHaveBeenCalled()
	})
})

describe('sidebar regressions', () => {
	it.each([0, 2422])('opens the Files video and holds the comment at %i ms through autoplay', async timestampMs => {
		const path = '/Review/Cut 1.mp4'
		const open = vi.fn()
		vi.stubGlobal('OCA', { Viewer: { open, file: path } })
		vi.mocked(api.fetchAnnotations).mockResolvedValue({ annotations: [annotation({ timestampMs, userId: 'demo' })], currentUserId: 'demo', threads: {}, mediaVersion: 'v1' })
		const mounted = mountSidebar(container, { id: 10, mimetype: 'video/mp4' }, { filePath: path })
		await vi.advanceTimersByTimeAsync(60)
		await mounted
		const actions = container.querySelectorAll<HTMLButtonElement>('.ma-comment__actions button')
		expect(Array.from(actions, button => button.title)).toEqual(['Reply', 'Mark as done', 'Edit comment', 'Delete'])
		actions[0]!.click()
		expect(open).not.toHaveBeenCalled()
		container.querySelector<HTMLElement>('.ma-comment__content')!.click()
		expect(open).toHaveBeenCalledWith({ path })
		const viewer = document.createElement('div')
		viewer.id = 'viewer'
		viewer.innerHTML = '<div class="viewer__file"><video></video></div>'
		document.body.append(viewer)
		const video = viewer.querySelector('video')!
		video.pause = vi.fn()
		video.currentTime = 6
		video.dispatchEvent(new Event('loadedmetadata'))
		expect(video.currentTime).toBe(6)
		video.parentElement!.classList.add('viewer__file--active')
		video.dispatchEvent(new Event('loadedmetadata'))
		expect(video.currentTime).toBe(timestampMs / 1000)
		video.currentTime += 0.1
		video.dispatchEvent(new Event('play'))
		expect(video.currentTime).toBe(timestampMs / 1000)
		expect(video.pause).toHaveBeenCalledTimes(2)
		video.dispatchEvent(new Event('play'))
		expect(video.pause).toHaveBeenCalledTimes(2)
	})

	it('opens untimed Files comments from the keyboard without intercepting links', async () => {
		const open = vi.fn()
		vi.stubGlobal('OCA', { Viewer: { open } })
		vi.mocked(api.fetchAnnotations).mockResolvedValue({ annotations: [annotation({ content: 'https://example.com' })], threads: {}, mediaVersion: 'v1' })
		const mounted = mountSidebar(container, { id: 10, mimetype: 'image/png' }, { filePath: '/Still.png' })
		await vi.advanceTimersByTimeAsync(60)
		await mounted
		const link = container.querySelector<HTMLAnchorElement>('.ma-comment__content a')!
		link.addEventListener('click', event => event.preventDefault())
		link.click()
		expect(open).not.toHaveBeenCalled()
		container.querySelector('.ma-comment')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
		expect(open).toHaveBeenCalledWith({ path: '/Still.png' })
	})

	it('discards a pending folder seek when the sidebar is closed', async () => {
		vi.stubGlobal('OCA', { Viewer: { open: vi.fn() } })
		vi.mocked(api.fetchAnnotations).mockResolvedValue({ annotations: [annotation({ timestampMs: 2000 })], threads: {}, mediaVersion: 'v1' })
		const mounted = mountSidebar(container, { id: 10, mimetype: 'video/mp4' }, { filePath: '/Cut.mp4' })
		await vi.advanceTimersByTimeAsync(60)
		await mounted
		container.querySelector<HTMLElement>('.ma-comment__content')!.click()
		disposeSidebar(container)
		const viewer = document.createElement('div')
		viewer.id = 'viewer'
		viewer.innerHTML = '<div class="viewer__file viewer__file--active"><video></video></div>'
		document.body.append(viewer)
		const video = viewer.querySelector('video')!
		video.pause = vi.fn()
		video.dispatchEvent(new Event('loadedmetadata'))
		expect(video.pause).not.toHaveBeenCalled()
		expect(video.currentTime).toBe(0)
	})

	it('pauses only the active video and restores its center control on blur, play and disposal', async () => {
		const viewer = document.createElement('div')
		viewer.id = 'viewer'
		viewer.innerHTML = '<video></video><div class="viewer__file viewer__file--active"><video></video></div>'
		document.body.append(viewer)
		const video = viewer.querySelector('.viewer__file--active video') as HTMLVideoElement
		video.currentTime = 4.25
		video.pause = vi.fn()
		vi.spyOn(video, 'paused', 'get').mockReturnValue(false)
		const mounted = mountSidebar(container, { id: 10, mimetype: 'video/mp4' })
		await vi.advanceTimersByTimeAsync(60)
		await mounted
		const input = container.querySelector<HTMLTextAreaElement>('.ma-new-comment__input')!
		expect(input.parentElement!.querySelector('.ma-new-comment__submit')).toBeTruthy()
		input.focus()
		expect(video.pause).toHaveBeenCalledOnce()
		expect(video.currentTime).toBe(4.25)
		expect(viewer.querySelector('.ma-annotating')).toBe(video)
		input.blur()
		expect(viewer.querySelector('.ma-annotating')).toBeNull()
		input.focus()
		video.dispatchEvent(new Event('play'))
		expect(viewer.querySelector('.ma-annotating')).toBeNull()
		input.click()
		expect(viewer.querySelector('.ma-annotating')).toBe(video)
		disposeSidebar(container)
		expect(viewer.querySelector('.ma-annotating')).toBeNull()
	})

	it('uses plain video timestamps and seeks from the entire card', async () => {
		const video = document.createElement('video')
		document.body.append(video)
		vi.mocked(api.fetchAnnotations).mockResolvedValue({ annotations: [annotation({ timestampMs: 2000 })], threads: {}, mediaVersion: 'v1' })
		const mounted = mountSidebar(container, { id: 10, mimetype: 'video/mp4' })
		await vi.advanceTimersByTimeAsync(60)
		await mounted
		const timestamp = container.querySelector('.ma-comment__timestamp')!
		expect(timestamp.tagName).toBe('SPAN')
		expect(timestamp.textContent).toBe('0:02')
		const card = container.querySelector<HTMLElement>('.ma-comment--seekable')!
		expect(card.getAttribute('role')).toBe('button')
		timestamp.dispatchEvent(new MouseEvent('click', { bubbles: true }))
		expect(video.currentTime).toBe(2)
		video.currentTime = 0
		card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
		expect(video.currentTime).toBe(2)
	})

	it('dismisses icon menus with Escape and outside clicks', async () => {
		await mount(false)
		const menu = container.querySelector<HTMLDetailsElement>('.ma-review-export')!
		menu.open = true
		menu.querySelector('summary')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
		expect(menu.open).toBe(false)
		expect(document.activeElement).toBe(menu.querySelector('summary'))
		menu.open = true
		document.body.click()
		expect(menu.open).toBe(false)
	})

	it('orders compact admin dropdowns and saves editor changes immediately', async () => {
		const status = { id: null, fileId: 10, status: 'none' as const, updatedBy: '', updatedAt: 0, editorUid: 'owner', editors: [{ uid: 'owner', displayName: 'Uploader' }, { uid: 'editor', displayName: 'Editor' }] }
		vi.mocked(fetchStatus).mockResolvedValue(status)
		vi.mocked(api.fetchAnnotations).mockResolvedValue({ annotations: [], threads: {}, mediaVersion: 'v1' })
		await mount(false)
		const toolbar = container.querySelector('.ma-review-toolbar')!
		const selects = toolbar.querySelectorAll('select')
		expect(Array.from(selects, select => select.getAttribute('aria-label'))).toEqual(['Review status', 'Responsible editor'])
		expect(toolbar.querySelector('.ma-review-version')).toBeNull()
		expect(selects[1].value).toBe('owner')
		expect(toolbar.querySelectorAll('[data-export]')).toHaveLength(4)
		expect(toolbar.querySelectorAll('summary')).toHaveLength(2)
		expect(toolbar.querySelector('.ma-status__dot')).not.toBeNull()
		selects[1].value = 'editor'
		selects[1].dispatchEvent(new Event('change', { bubbles: true }))
		await vi.advanceTimersByTimeAsync(60)
		expect(assignEditor).toHaveBeenCalledWith(10, 'editor', 'v1')
	})

	it('permits internal field focus while Viewer opens and removes the guard on disposal', async () => {
		const viewer = document.createElement('div')
		viewer.id = 'viewer'
		document.body.append(viewer)
		await mount(false)
		expect(emit).toHaveBeenCalledWith('viewer:trapElements:changed', container)
		const trap = vi.fn()
		document.addEventListener('focusin', trap, true)
		try {
			const field = container.querySelector('textarea')!
			field.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
			expect(trap).not.toHaveBeenCalled()
			disposeSidebar(container)
			field.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
			expect(trap).toHaveBeenCalledOnce()
		} finally { document.removeEventListener('focusin', trap, true) }
	})

	it.each([
		['image/jpeg', true, 'v1', false],
		['video/mp4', false, 'v1', false],
		['video/mp4', true, 'v2', false],
		['video/mp4', true, 'v1', true],
	] as const)('shows the import control only for writable current videos (%s, %s, %s)', async (mimetype, canWrite, currentVersion, show) => {
		vi.mocked(api.fetchAnnotations).mockResolvedValue({ mediaVersion: 'v1', currentVersion, canWrite, annotations: [], threads: {} })
		const ready = mountSidebar(container, { id: 10, mimetype })
		await vi.advanceTimersByTimeAsync(60)
		await ready
		expect(!!container.querySelector('.ma-review-export .ma-review-menu__import')).toBe(show)
		expect(container.querySelectorAll('[data-export]')).toHaveLength(4)
	})

	it('hides public export and anchors missing-name validation beside the field', async () => {
		await mount()
		expect(container.querySelector('.ma-review-toolbar')).toBeNull()
		expect(container.querySelector('.ma-review-export')).toBeNull()
		const textarea = container.querySelector<HTMLTextAreaElement>('textarea')!
		textarea.value = 'Keep this draft'
		textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
		await vi.advanceTimersByTimeAsync(60)
		const name = container.querySelector<HTMLInputElement>('.ma-new-comment__guest-input')!
		const hint = name.parentElement!.querySelector('.ma-guest-name-hint')!
		expect(hint.getAttribute('role')).toBe('alert')
		expect(name.getAttribute('aria-describedby')).toBe(hint.id)
		expect(name.getAttribute('aria-invalid')).toBe('true')
		expect(document.activeElement).toBe(name)
		expect(textarea.value).toBe('Keep this draft')
		expect(api.createPublicAnnotation).not.toHaveBeenCalled()
		name.value = ' '; name.dispatchEvent(new Event('input'))
		expect(hint.isConnected).toBe(true)
		name.value = 'Guest'; name.dispatchEvent(new Event('input'))
		expect(hint.isConnected).toBe(false)
		expect(name.hasAttribute('aria-invalid')).toBe(false)
	})

	it('keeps the guest name visible and saves all characters only on submission', async () => {
		await mount()
		const name = container.querySelector<HTMLInputElement>('input')!
		for (const letter of 'Mika') { name.value += letter; name.dispatchEvent(new Event('input', { bubbles: true })) }
		expect(name.parentElement!.style.display).not.toBe('none')
		expect(localStorage.getItem('ma:guestName:token')).toBeNull()
		const textarea = container.querySelector<HTMLTextAreaElement>('textarea')!
		textarea.value = 'Hello'
		isolateDrawerEvents(container)
		textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
		await vi.advanceTimersByTimeAsync(60)
		expect(api.createPublicAnnotation).toHaveBeenCalledWith('token', expect.objectContaining({ authorName: 'Mika', content: 'Hello' }))
		expect(name.parentElement!.style.display).not.toBe('none')
		expect(localStorage.getItem('ma:guestName:token')).toBe('Mika')
	})

	it('leaves Shift+Enter available for multiline typing', async () => {
		await mount()
		isolateDrawerEvents(container)
		const event = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true })
		container.querySelector('textarea')!.dispatchEvent(event)
		expect(event.defaultPrevented).toBe(false)
		expect(api.createPublicAnnotation).not.toHaveBeenCalled()
	})

	it('offers only Open and Done for guests and shows open replies in an accepted thread', async () => {
		vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({
			mediaVersion: 'v1', annotations: [publicAnnotation({ status: 'accepted', belongsToCurrentShare: false })],
			threads: { 1: [publicAnnotation({ id: 2, parentId: 1, content: 'Reply' })] },
		})
		await mount()
		const filters = [...container.querySelectorAll<HTMLButtonElement>('[role="radiogroup"] [role="radio"]')]
		expect(filters.map(button => button.textContent)).toEqual(['Open', 'Done'])
		expect(filters.map(button => button.tabIndex)).toEqual([0, -1])
		filters[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
		expect(document.activeElement).toBe(filters[1])
		expect(filters[1].getAttribute('aria-checked')).toBe('true')
		expect(filters.map(button => button.tabIndex)).toEqual([-1, 0])
		await vi.advanceTimersByTimeAsync(60)
		expect(api.fetchPublicAnnotations.mock.calls).toEqual([['token'], ['token']])
		expect(container.querySelector('.ma-thread__replies')!.textContent).toContain('Reply')
	})

	it('offers receipt-based reply deletion even when moderation is disabled', async () => {
		localStorage.setItem('ma:deleteSecret:token:2', 'receipt')
		vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [publicAnnotation()], threads: { 1: [publicAnnotation({ id: 2, parentId: 1 })] } })
		await mount()
		expect(container.querySelector('.ma-thread__replies button[title="Delete"]')).not.toBeNull()
		expect(container.querySelector('.ma-thread__replies button[title="Edit comment"]')).not.toBeNull()
		expect(container.querySelector('.ma-thread > .ma-comment > .ma-comment__header button[title="Delete"]')).toBeNull()
	})

	it('offers moderation for token-scoped comments without receipts', async () => {
		vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [publicAnnotation()], threads: { 1: [publicAnnotation({ id: 2, parentId: 1 })] } })
		await mount(true, true)
		expect(container.querySelectorAll('button[title="Delete"]')).toHaveLength(2)
	})

	it('does not offer public moderation for an internal root', async () => {
		vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [publicAnnotation({ belongsToCurrentShare: false })], threads: {} })
		await mount(true, true)
		expect(container.querySelector('button[title="Delete"]')).toBeNull()
	})

	it('shows a selected image drawing and highlights its thread', async () => {
		const overlay = JSON.stringify({ v: 1, tool: 'point', frameTimeMs: null, data: { x: 0.5, y: 0.5 } })
		vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [publicAnnotation({ overlayData: overlay })], threads: {} })
		await mount()
		container.querySelector<HTMLElement>('.ma-comment__content')!.click()
		expect(emitOverlaySet).toHaveBeenCalledWith(overlay)
		expect(container.querySelector('.ma-thread')!.classList.contains('ma-thread--selected')).toBe(true)
	})

	it('renders a retry after an API error', async () => {
		vi.mocked(api.fetchPublicAnnotations).mockRejectedValueOnce(new Error('offline'))
		const failed = mountSidebar(container, { id: 10, mimetype: 'image/jpeg' }, { shareToken: 'token' })
		const assertion = expect(failed).rejects.toThrow('offline')
		await vi.advanceTimersByTimeAsync(60)
		await assertion
		expect(container.querySelector('.ma-sidebar__threads [role="alert"]')!.textContent).toContain('Unable to load')
		Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Try again')!.click()
		await vi.advanceTimersByTimeAsync(60)
		expect(container.querySelector('.ma-sidebar__threads [role="alert"]')).toBeNull()
	})

	it('ignores a previous file response after remounting', async () => {
		let resolveOld!: (value: PublicAnnotationsResponse) => void
		vi.mocked(api.fetchPublicAnnotations).mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve }))
		const old = mountSidebar(container, { id: 10, mimetype: 'image/jpeg' }, { shareToken: 'token' })
		await vi.advanceTimersByTimeAsync(60)
		vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [publicAnnotation({ content: 'Current file' })], threads: {} })
		await mount()
		resolveOld({ annotations: [publicAnnotation({ content: 'Previous file' })], threads: {} })
		await old
		expect(container.textContent).toContain('Current file')
		expect(container.textContent).not.toContain('Previous file')
	})
})

describe('filter invalidation', () => {
	it('fetches tombstones internally after switching to Deleted during an older load', async () => {
		let complete!: (data: AnnotationsResponse) => void
		vi.mocked(api.fetchAnnotations).mockImplementationOnce(() => new Promise((resolve) => { complete = resolve }))
		const initial = mountSidebar(container, { id: 10, mimetype: 'image/jpeg' })
		await vi.advanceTimersByTimeAsync(60)
		Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Deleted')!.click()
		vi.mocked(api.fetchAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [annotation({ content: 'Root context' })], threads: { 1: [annotation({ id: 2, parentId: 1, status: 'deleted', content: 'Deleted reply' })] } })
		complete({ annotations: [], threads: {} })
		await initial
		expect(api.fetchAnnotations.mock.calls).toEqual([[10, false, undefined, undefined], [10, true, undefined, undefined]])
		expect(container.textContent).toContain('Root context')
		expect(container.textContent).toContain('Deleted reply')
	})
})

it('removes stale thread actions immediately when changing filters', async () => {
 vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [publicAnnotation()], threads: {} })
 await mount()
 const list = container.querySelector<HTMLElement>('.ma-sidebar__threads')!
 expect(list.querySelector('.ma-thread')).not.toBeNull()
 const accepted = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find(button => button.textContent === 'Done')!
 accepted.click()
 expect(list.getAttribute('aria-busy')).toBe('true')
 expect(list.querySelector('.ma-thread')).toBeNull()
 await vi.advanceTimersByTimeAsync(60)
 expect(list.getAttribute('aria-busy')).toBe('false')
})

it('upgrades a public preview initially inferred as an image when its active video loads', async () => {
 await mount()
 const input = container.querySelector<HTMLTextAreaElement>('.ma-new-comment__input')!
 expect(input.placeholder).toBe('Add a comment…')
 input.value = 'A draft'
 const viewer = document.createElement('div'); viewer.id = 'viewer'
 viewer.innerHTML = '<div class="viewer__file viewer__file--active"><video></video></div>'
 document.body.append(viewer)
 viewer.querySelector('video')!.currentTime = 2
 await vi.advanceTimersByTimeAsync(500)
 expect(input.placeholder).toBe('Comment at 0:02')
 expect(input.value).toBe('A draft')
 viewer.querySelector('video')!.currentTime = 4
 viewer.querySelector('video')!.dispatchEvent(new Event('timeupdate'))
 expect(input.placeholder).toBe('Comment at 0:04')
 viewer.remove()
})

it('edits only the authenticated author and preserves a failed inline draft', async () => {
 const own = annotation({ userId: 'editor', belongsToCurrentShare: false })
 const foreign = annotation({ id: 2, userId: 'other', belongsToCurrentShare: false, content: 'Other comment' })
 vi.mocked(api.fetchAnnotations).mockResolvedValue({ annotations: [own, foreign], threads: {}, currentUserId: 'editor', mediaVersion: 'version-a', currentVersion: 'version-a', canWrite: true })
 await mount(false)
 expect(container.querySelectorAll('[aria-label="Edit comment"]')).toHaveLength(1)
 container.querySelector<HTMLButtonElement>('[aria-label="Edit comment"]')!.click()
 const draft = container.querySelector<HTMLTextAreaElement>('.ma-comment-edit textarea')!
 draft.value = 'Keep edited draft'
 vi.mocked(api.updateAnnotation).mockRejectedValueOnce(new Error('offline'))
 const save = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Save')!
 save.click()
 await vi.advanceTimersByTimeAsync(1)
 expect(draft.value).toBe('Keep edited draft')
 expect(api.updateAnnotation).toHaveBeenCalledWith(1, 'Keep edited draft')
})

it('keeps archived reviews read-only and hides the composer', async () => {
 vi.mocked(api.fetchAnnotations).mockResolvedValue({ annotations: [annotation({ userId: 'editor' })], threads: {}, currentUserId: 'editor', mediaVersion: 'old', currentVersion: 'new', versions: ['new', 'old'], canWrite: true })
 await mount(false)
 expect(container.querySelectorAll('.ma-action--resolve, .ma-action--delete, .ma-action--edit')).toHaveLength(0)
 expect(container.querySelector<HTMLElement>('.ma-new-comment')!.hidden).toBe(true)
 expect(container.querySelector('.ma-review-notice')!.textContent).toContain('Archived review')
})


it.each([['image/jpeg', null], ['video/mp4', 2750]] as const)('saves a quick thumb for %s while retaining the draft', async (mime, timestamp) => {
 if (timestamp !== null) {
  const video = document.createElement('video')
  video.currentTime = timestamp / 1000
  document.body.append(video)
 }
 const mounted = mountSidebar(container, { id: 10, mimetype: mime })
 await vi.advanceTimersByTimeAsync(60)
 await mounted
 const input = container.querySelector<HTMLTextAreaElement>('textarea')!
 input.value = 'Unfinished draft'
 container.querySelector<HTMLButtonElement>('.ma-thumbs-up')!.click()
 await vi.advanceTimersByTimeAsync(100)
 expect(api.createAnnotation).toHaveBeenCalledWith(expect.objectContaining({ fileId: 10, content: '👍🏻', timestampMs: timestamp, overlayData: null }))
 expect(input.value).toBe('Unfinished draft')
})

describe('review session consistency', () => {
	it('starts polling after a successful retry and renders changed data from one read', async () => {
		vi.mocked(api.fetchPublicAnnotations).mockRejectedValueOnce(new Error('offline'))
		const failed = expect(mountSidebar(container, {}, { shareToken: 'token' })).rejects.toThrow('offline')
		await vi.advanceTimersByTimeAsync(60)
		await failed
		Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Try again')!.click()
		await vi.advanceTimersByTimeAsync(60)
		vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [publicAnnotation()], threads: {} })
		await vi.advanceTimersByTimeAsync(10_100)
		expect(container.textContent).toContain('Root')
		expect(api.fetchPublicAnnotations).toHaveBeenCalledTimes(3)
	})

	it('leaves the panel alone when typing starts during a poll', async () => {
		await mount()
		let finish!: (value: PublicAnnotationsResponse) => void
		vi.mocked(api.fetchPublicAnnotations).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
		await vi.advanceTimersByTimeAsync(10_000)
		container.querySelector('textarea')!.value = 'Writing…'
		finish({ mediaVersion: 'v1', annotations: [publicAnnotation()], threads: {} })
		await vi.advanceTimersByTimeAsync(100)
		expect(api.fetchPublicAnnotations).toHaveBeenCalledTimes(2)
		expect(container.querySelector('.ma-thread')).toBeNull()
	})

	it('requires reopening a replaced public file even on a manual refresh', async () => {
		await mount()
		vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({ mediaVersion: 'v2', annotations: [publicAnnotation({ status: 'accepted' })], threads: {} })
		await filter('Done')
		expect(container.textContent).toContain('Reopen the file')
		expect(container.querySelector('.ma-thread')).toBeNull()
		expect(container.querySelector<HTMLElement>('.ma-new-comment')!.hidden).toBe(true)
		await vi.advanceTimersByTimeAsync(20_000)
		expect(api.fetchPublicAnnotations).toHaveBeenCalledTimes(2)
	})

	it('rejects a torn status and comment read before allowing writes', async () => {
		vi.mocked(fetchStatus).mockResolvedValue({ id: 1, fileId: 10, updatedAt: 1, updatedBy: 'a', status: 'approved', mediaVersion: 'v2' })
		const failed = expect(mountSidebar(container, { id: 10 })).rejects.toThrow()
		await vi.advanceTimersByTimeAsync(60)
		await failed
		expect(container.querySelector('.ma-status__select')).toBeNull()
		expect(container.querySelector<HTMLElement>('.ma-new-comment')!.hidden).toBe(true)
	})

	it('prevents stale actions and drops an obsolete archive response', async () => {
		const initial = { mediaVersion: 'v3', currentVersion: 'v3', versions: ['v3', 'v2', 'v1'], annotations: [annotation()], threads: {} }
		vi.mocked(api.fetchAnnotations).mockResolvedValue(initial)
		await mount(false)
		let finish!: (value: AnnotationsResponse) => void
		vi.mocked(api.fetchAnnotations).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
		const select = container.querySelector<HTMLSelectElement>('.ma-review-versions')!
		select.value = 'v2'
		select.dispatchEvent(new Event('change'))
		expect(container.querySelector('.ma-thread')).toBeNull()
		expect(container.querySelector<HTMLElement>('.ma-new-comment')!.hidden).toBe(true)
		await vi.advanceTimersByTimeAsync(60)
		select.value = 'v1'
		select.dispatchEvent(new Event('change'))
		vi.mocked(api.fetchAnnotations).mockResolvedValue({ ...initial, mediaVersion: 'v1', annotations: [annotation({ content: 'Earliest' })] })
		finish({ ...initial, mediaVersion: 'v2', annotations: [annotation({ content: 'Obsolete' })] })
		await vi.advanceTimersByTimeAsync(60)
		expect(container.textContent).toContain('Earliest')
		expect(container.textContent).not.toContain('Obsolete')
		expect(container.querySelector<HTMLSelectElement>('.ma-review-versions')!.value).toBe('v1')
	})

	it('keeps new typing while saving and separates a reload failure from a failed write', async () => {
		await mount(false)
		let finish!: (value: Annotation) => void
		vi.mocked(api.createAnnotation).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
		const input = container.querySelector('textarea')!
		input.value = 'First'
		container.querySelector<HTMLButtonElement>('.ma-new-comment__submit')!.click()
		input.value = 'Second'
		input.dispatchEvent(new Event('input'))
		vi.mocked(api.fetchAnnotations).mockRejectedValueOnce(new Error('offline'))
		finish(annotation())
		await vi.advanceTimersByTimeAsync(100)
		expect(input.value).toBe('Second')
		expect(container.textContent).toContain('Unable to load')
		expect(container.textContent).not.toContain('Unable to save')
		expect(document.body.textContent).toContain('Changes saved.')
		Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Try again')!.click()
		await vi.advanceTimersByTimeAsync(60)
		expect(api.createAnnotation).toHaveBeenCalledOnce()
		expect(input.value).toBe('Second')
	})

	it('uses the current guest name for a first reply and preserves the next draft', async () => {
		vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [publicAnnotation()], threads: {} })
		await mount()
		container.querySelector('input')!.value = 'Sam'
		container.querySelector<HTMLButtonElement>('.ma-action--reply')!.click()
		const input = container.querySelector<HTMLTextAreaElement>('.ma-thread__reply-input')!
		input.value = 'First'
		input.dispatchEvent(new Event('input'))
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
		input.value = 'Second'
		input.dispatchEvent(new Event('input'))
		await vi.advanceTimersByTimeAsync(100)
		expect(api.createPublicAnnotation).toHaveBeenCalledWith('token', expect.objectContaining({ authorName: 'Sam', parentId: 1 }))
		expect(container.querySelector<HTMLTextAreaElement>('.ma-thread__reply-input')!.value).toBe('Second')
	})
})

it.each([true, false])('distinguishes guest and account authors with identical names (public=%s)', async (isPublic) => {
	const account = { authorName: 'Sam', belongsToCurrentShare: true, isGuest: false, userId: 'account' }
	const guest = { authorName: 'Sam', parentId: 1, id: 2 }
	vi.mocked(api.fetchPublicAnnotations).mockResolvedValue({
		mediaVersion: 'v1', annotations: [publicAnnotation({ authorName: 'Sam', isGuest: false })], threads: { 1: [publicAnnotation(guest)] },
	})
	vi.mocked(api.fetchAnnotations).mockResolvedValue({
		mediaVersion: 'v1', annotations: [annotation(account)], threads: { 1: [annotation(guest)] },
	})
	await mount(isPublic)
	expect(container.querySelectorAll('.ma-comment__guest')).toHaveLength(1)
	expect(container.querySelector('.ma-thread__replies .ma-comment__guest')?.textContent).toBe('Guest')
})

it('keeps the original frame timestamp if playback moves after drawing', async () => {
	const video = document.createElement('video')
	document.body.append(video)
	video.currentTime = 3
	const mounted = mountSidebar(container, { id: 10, mimetype: 'video/mp4' })
	await vi.advanceTimersByTimeAsync(60)
	await mounted
	vi.mocked(startDrawingSession).mockResolvedValueOnce({ v: 1, frameTimeMs: 3000, tool: 'point', data: { x: 0.5, y: 0.5 } })
	container.querySelector<HTMLButtonElement>('.ma-draw-tool-btn')!.click()
	await vi.advanceTimersByTimeAsync(0)
	video.currentTime = 10
	container.querySelector('textarea')!.value = 'Here'
	container.querySelector<HTMLButtonElement>('.ma-new-comment__submit')!.click()
	await vi.advanceTimersByTimeAsync(60)
	expect(api.createAnnotation).toHaveBeenCalledWith(expect.objectContaining({ timestampMs: 3000, mediaVersion: 'v1' }))
})

it('blocks duplicate reply submissions across filter redraws', async () => {
	vi.mocked(api.fetchAnnotations).mockResolvedValue({ mediaVersion: 'v1', annotations: [annotation()], threads: {} })
	await mount(false)
	let finish!: (value: Annotation) => void
	vi.mocked(api.createAnnotation).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
	container.querySelector<HTMLButtonElement>('.ma-action--reply')!.click()
	const input = container.querySelector<HTMLTextAreaElement>('.ma-thread__reply-input')!
	input.value = 'Once'
	input.dispatchEvent(new Event('input'))
	input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
	await filter('Done')
	await filter('Open')
	container.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
	expect(api.createAnnotation).toHaveBeenCalledOnce()
	finish(annotation())
	await vi.advanceTimersByTimeAsync(60)
	expect(container.querySelector<HTMLTextAreaElement>('.ma-thread__reply-input')!.value).toBe('')
})
