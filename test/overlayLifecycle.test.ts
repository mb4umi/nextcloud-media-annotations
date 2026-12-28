// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'

vi.mock('../src/services/annotationApi', () => ({ fetchAnnotations: vi.fn(async () => ({ annotations: [], threads: {} })), fetchPublicAnnotations: vi.fn() }))
vi.mock('@nextcloud/l10n', () => ({ translate: (_app: string, text: string) => text }))
import { renderOverlayButton } from '../src/sidebar/overlayButton'

it('preserves a pressed overlay button across metadata and anchor updates while using the latest file', async () => {
	document.body.innerHTML = '<div id="viewer"><div class="viewer__file viewer__file--active"></div></div>'
	const active = document.querySelector<HTMLElement>('.viewer__file')!
	vi.spyOn(active, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 400))
	const previous = vi.fn()
	await renderOverlayButton({ fileInfo: { id: 10, mimetype: 'image/png' }, openSidebar: previous })
	const button = document.querySelector<HTMLButtonElement>('.ma-overlay__button')!
	const current = vi.fn()
	const info = { id: 10, mimetype: 'image/png', source: '/remote.php/dav/files/user/image.png' }
	await renderOverlayButton({ fileInfo: info, openSidebar: current })
	expect(document.querySelector('.ma-overlay__button')).toBe(button)
	button.click()
	expect(previous).not.toHaveBeenCalled()
	expect(current).toHaveBeenCalledWith(info)
	active.classList.remove('viewer__file--active')
	const next = document.createElement('div')
	next.className = 'viewer__file viewer__file--active'
	document.getElementById('viewer')!.append(next)
	vi.spyOn(next, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 400))
	await renderOverlayButton({ fileInfo: { id: 11, mimetype: 'image/png' }, openSidebar: current })
	expect(document.querySelector('.ma-overlay__button')).toBe(button)
	expect(next.contains(button)).toBe(true)
})

it('returns a usable overlay while the optional comment counter is still loading', async () => {
	const { fetchAnnotations } = await import('../src/services/annotationApi')
	let release!: (data: { annotations: []; threads: {} }) => void
	vi.mocked(fetchAnnotations).mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
	document.body.innerHTML = '<div id="viewer"><div class="viewer__file viewer__file--active"></div></div>'
	const active = document.querySelector<HTMLElement>('.viewer__file')!
	vi.spyOn(active, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 400))
	const complete = vi.fn()
	const result = renderOverlayButton({ fileInfo: { id: 10, mimetype: 'image/png' }, openSidebar: vi.fn() }).then(complete)
	await Promise.resolve()
	try {
		expect(complete).toHaveBeenCalledWith({ rendered: true, containerType: 'activeFile' })
		expect(document.querySelector('.ma-overlay__button')).not.toBeNull()
	} finally { release({ annotations: [], threads: {} }); await result }
})

it('anchors public drawings to the active media when the button is still on an overview avatar', async () => {
 const { getOverlayContainer } = await import('../src/overlays/overlayViewerDom')
 document.body.innerHTML = '<div class="avatar"><div class="ma-overlay"></div></div><div id="viewer"><div class="viewer__file viewer__file--active"></div></div>'
 const active = document.querySelector<HTMLElement>('.viewer__file--active')!
 expect(getOverlayContainer()).toBe(active)
 document.getElementById('viewer')!.remove()
 const replacement = document.createElement('div')
 replacement.id = 'viewer'
 replacement.innerHTML = '<div class="viewer__file viewer__file--active"></div>'
 document.body.append(replacement)
 expect(getOverlayContainer()).toBe(replacement.firstElementChild)
})
