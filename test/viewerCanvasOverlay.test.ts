// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type OverlayModule = typeof import('../src/overlays/viewerCanvasOverlay')
type BusModule = typeof import('../src/overlays/overlayBus')

const POINT = JSON.stringify({ v: 1, tool: 'point', frameTimeMs: null, data: { x: 0.5, y: 0.5 } })

/** jsdom ships no 2d canvas implementation; stub the surface the overlay draws on. */
const ctx2d = {
	setTransform: vi.fn(),
	save: vi.fn(),
	restore: vi.fn(),
	resetTransform: vi.fn(),
	clearRect: vi.fn(),
	beginPath: vi.fn(),
	arc: vi.fn(),
	fill: vi.fn(),
	stroke: vi.fn(),
	rect: vi.fn(),
	moveTo: vi.fn(),
	lineTo: vi.fn(),
	closePath: vi.fn(),
}

let overlay!: OverlayModule
let bus!: BusModule
let dispose: () => void = () => {}

beforeEach(async () => {
	// Fresh module state per test: the overlay keeps its layer and bus subscription
	// in module scope, and the DOM is rebuilt each time.
	vi.resetModules()
	vi.restoreAllMocks()
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx2d as unknown as CanvasRenderingContext2D)
	document.body.innerHTML = ''
	overlay = await import('../src/overlays/viewerCanvasOverlay')
	bus = await import('../src/overlays/overlayBus')
})

afterEach(() => {
	dispose()
	dispose = () => {}
	vi.restoreAllMocks()
})

function buildViewer() {
	const viewer = document.createElement('div')
	viewer.id = 'viewer'
	const active = document.createElement('div')
	active.className = 'viewer__file viewer__file--active'
	const video = document.createElement('video')
	active.append(video)
	viewer.append(active)
	document.body.append(viewer)
	return { viewer, active, video }
}

function stubRect(el: Element, w = 600, h = 400) {
	return vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, w, h))
}

/**
 * Entering fullscreen re-parents the Viewer subtree, and exiting moves it back.
 * These tests pin that the canvas host follows the media instead of being
 * orphaned in the old container (review 2026-10-24, test-coverage gap).
 */
describe('viewer canvas overlay — fullscreen re-parenting', () => {
	it('keeps the canvas attached and re-measures when fullscreen moves the viewer subtree', () => {
		const { active, video } = buildViewer()
		const videoRect = stubRect(video)
		stubRect(active)
		dispose = overlay.initViewerCanvasOverlay()
		bus.emitOverlaySet(POINT)

		const host = active.querySelector<HTMLElement>('.ma-overlay-canvas')
		expect(host).not.toBeNull()
		expect(host!.style.width).toBe('600px')

		// Entering fullscreen: Nextcloud moves the whole viewer subtree into the fullscreen root.
		const fsRoot = document.createElement('div')
		document.body.append(fsRoot)
		fsRoot.append(document.getElementById('viewer')!)
		videoRect.mockReturnValue(new DOMRect(0, 0, 1280, 720))

		document.dispatchEvent(new Event('fullscreenchange'))

		expect(active.querySelector('.ma-overlay-canvas')).toBe(host)
		expect(fsRoot.contains(host)).toBe(true)
		// Re-measured against the fullscreen-sized media rather than left stale.
		expect(host!.style.width).toBe('1280px')
	})

	it('re-creates the host in the new container when fullscreen swaps the viewer element', () => {
		const first = buildViewer()
		stubRect(first.video)
		stubRect(first.active)
		dispose = overlay.initViewerCanvasOverlay()
		bus.emitOverlaySet(POINT)
		expect(first.active.querySelector('.ma-overlay-canvas')).not.toBeNull()

		// Fullscreen mounts a brand new viewer element.
		first.viewer.remove()
		const second = buildViewer()
		stubRect(second.video)
		stubRect(second.active)

		document.dispatchEvent(new Event('fullscreenchange'))

		// The stale host must not linger in the detached old container.
		expect(first.active.querySelector('.ma-overlay-canvas')).toBeNull()
		expect(second.active.querySelector('.ma-overlay-canvas')).not.toBeNull()
	})

	it('moves the host back when fullscreen exits', () => {
		const { viewer, active } = buildViewer()
		stubRect(document.querySelector('video')!)
		stubRect(active)
		dispose = overlay.initViewerCanvasOverlay()
		bus.emitOverlaySet(POINT)
		const host = active.querySelector<HTMLElement>('.ma-overlay-canvas')!

		const fsRoot = document.createElement('div')
		document.body.append(fsRoot)
		fsRoot.append(viewer)
		document.dispatchEvent(new Event('fullscreenchange'))
		expect(fsRoot.contains(host)).toBe(true)

		document.body.append(viewer)
		document.dispatchEvent(new Event('fullscreenchange'))
		expect(active.contains(host)).toBe(true)
	})

	it('removes the fullscreenchange listener on dispose', () => {
		const { active, video } = buildViewer()
		stubRect(video)
		stubRect(active)
		const removeSpy = vi.spyOn(document, 'removeEventListener')
		dispose = overlay.initViewerCanvasOverlay()
		dispose()
		expect(removeSpy).toHaveBeenCalledWith('fullscreenchange', expect.any(Function))
	})

	it('does not create a canvas when fullscreen changes with no overlay active', () => {
		buildViewer()
		dispose = overlay.initViewerCanvasOverlay()
		bus.emitOverlayClear()
		document.dispatchEvent(new Event('fullscreenchange'))
		expect(document.querySelector('.ma-overlay-canvas')).toBeNull()
	})
})
