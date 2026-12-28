import { onOverlayBus } from './overlayBus'
import { parseOverlayData } from './overlayData'
import { getViewerMedia, getViewerMediaRect, getOverlayContainer } from './overlayViewerDom'

type OverlayLayer = {
	container: HTMLElement
	host: HTMLElement
	canvas: HTMLCanvasElement
	ctx: CanvasRenderingContext2D
}

let activeOverlayRaw: string | null = null
let layer: OverlayLayer | null = null
let unsubBus: (() => void) | null = null
let resizeObs: ResizeObserver | null = null
// Track the observed layout target; className changes (loading states) must not trigger reconnects.
let lastObserveTarget: Element | null = null
let lastObserveContainer: HTMLElement | null = null

/**
 *
 * @param container
 */
function ensureLayer(container: HTMLElement): OverlayLayer | null {
	if (window.getComputedStyle(container).position === 'static') container.style.position = 'relative'
	const existing = container.querySelector<HTMLElement>('.ma-overlay-canvas')
	const host = existing ?? document.createElement('div')
	if (!existing) {
		host.className = 'ma-overlay-canvas'
		host.style.position = 'absolute'
		host.style.left = '0'
		host.style.top = '0'
		host.style.pointerEvents = 'none'
		host.style.zIndex = '2147482500'
		container.appendChild(host)
	}

	let canvas = host.querySelector<HTMLCanvasElement>('canvas')
	if (!canvas) {
		canvas = document.createElement('canvas')
		canvas.className = 'ma-overlay-canvas__el'
		canvas.style.display = 'block'
		canvas.style.width = '100%'
		canvas.style.height = '100%'
		host.appendChild(canvas)
	}
	const ctx = canvas.getContext('2d')
	if (!ctx) return null

	return { container, host, canvas, ctx }
}

/**
 *
 */
function measureAndPosition(): { ok: boolean; w?: number; h?: number } {
	if (!layer) return { ok: false }

	let mediaRect: DOMRect | null = null
	try {
		mediaRect = getViewerMediaRect()
	} catch {
		return { ok: false }
	}
	if (!mediaRect || mediaRect.width <= 0 || mediaRect.height <= 0) return { ok: false }

	let containerRect: DOMRect
	try {
		containerRect = layer.container.getBoundingClientRect()
	} catch {
		return { ok: false }
	}

	if (containerRect.width <= 0 || containerRect.height <= 0) {
		return { ok: false }
	}

	layer.host.style.left = `${mediaRect.left - containerRect.left}px`
	layer.host.style.top = `${mediaRect.top - containerRect.top}px`
	layer.host.style.width = `${mediaRect.width}px`
	layer.host.style.height = `${mediaRect.height}px`

	const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1))
	const w = Math.max(1, Math.floor(mediaRect.width * dpr))
	const h = Math.max(1, Math.floor(mediaRect.height * dpr))
	if (layer.canvas.width !== w || layer.canvas.height !== h) {
		layer.canvas.width = w
		layer.canvas.height = h
	}
	// Scale all subsequent draw calls into CSS-pixel space.
	layer.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
	return { ok: true, w: mediaRect.width, h: mediaRect.height }
}

/**
 *
 */
function clearCanvas(): void {
	if (!layer) return
	// Temporarily use an identity transform so clearRect uses physical pixel coordinates,
	// matching canvas.width / canvas.height (device px) rather than the CSS-px dpr scale.
	layer.ctx.save()
	layer.ctx.resetTransform()
	layer.ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height)
	layer.ctx.restore()
	layer.host.style.display = 'none'
}

/**
 *
 */
function render(): void {
	if (!activeOverlayRaw) {
		clearCanvas()
		return
	}
	const parsed = parseOverlayData(activeOverlayRaw)
	if (!parsed) {
		clearCanvas()
		return
	}

	const container = getOverlayContainer()
	if (!container) {
		clearCanvas()
		return
	}

	// When the viewer container changes, remove the old canvas host first.
	if (!layer || layer.container !== container) {
		if (layer) {
			try { layer.host.remove() } catch { /* */ }
		}
		layer = ensureLayer(container)
	}
	if (!layer) return

	const measured = measureAndPosition()
	if (!measured.ok) {
		clearCanvas()
		return
	}

	layer.host.style.display = ''
	const ctx = layer.ctx
	ctx.clearRect(0, 0, measured.w!, measured.h!)

	// Neon ink with a soft shadow — visible on both light and dark media.
	ctx.lineCap = 'round'
	ctx.lineJoin = 'round'
	ctx.strokeStyle = 'rgba(0, 255, 208, 0.92)'
	ctx.fillStyle = 'rgba(0, 255, 208, 0.20)'
	ctx.lineWidth = 2
	ctx.shadowColor = 'rgba(0, 0, 0, 0.55)'
	ctx.shadowBlur = 8
	ctx.shadowOffsetX = 0
	ctx.shadowOffsetY = 2

	const { w, h } = measured

	if (parsed.tool === 'point') {
		const x = parsed.data.x * w!
		const y = parsed.data.y * h!
		ctx.beginPath()
		ctx.arc(x, y, 6, 0, Math.PI * 2)
		ctx.fill()
		ctx.stroke()
		return
	}

	if (parsed.tool === 'rect') {
		const x = parsed.data.x * w!
		const y = parsed.data.y * h!
		const rw = parsed.data.w * w!
		const rh = parsed.data.h * h!
		ctx.beginPath()
		ctx.rect(x, y, rw, rh)
		ctx.fill()
		ctx.stroke()
		return
	}

	// freehand
	const pts = parsed.data.points
	if (pts.length < 2) return
	ctx.beginPath()
	ctx.moveTo(pts[0].x * w!, pts[0].y * h!)
	for (let i = 1; i < pts.length; i++) {
		ctx.lineTo(pts[i].x * w!, pts[i].y * h!)
	}
	if (parsed.data.closed) {
		ctx.closePath()
		ctx.fill()
	}
	ctx.stroke()
}

/**
 *
 */
function syncObservers(): void {
	const media = getViewerMedia()
	const active = document.querySelector('.viewer__file.viewer__file--active')
	const observeTarget: Element | null = media ?? active
	const container = getOverlayContainer()
	if (observeTarget === lastObserveTarget && container === lastObserveContainer && resizeObs) return
	lastObserveTarget = observeTarget
	lastObserveContainer = container

	if (resizeObs) {
		try { resizeObs.disconnect() } catch { /* */ }
		resizeObs = null
	}
	if (typeof ResizeObserver !== 'function') return
	resizeObs = new ResizeObserver(() => render())
	if (observeTarget) resizeObs.observe(observeTarget)
	if (container) resizeObs.observe(container)
}

/**
 *
 */
export function initViewerCanvasOverlay(): () => void {
	// Some unit tests run with a stubbed `window` that lacks event APIs.
	if (typeof window?.addEventListener !== 'function' || typeof document?.addEventListener !== 'function') {
		return () => {}
	}
	if (unsubBus) return () => {}

	unsubBus = onOverlayBus({
		onSet: (overlayData) => {
			activeOverlayRaw = overlayData
			syncObservers()
			render()
		},
		onClear: () => {
			activeOverlayRaw = null
			render()
		},
	})

	const onResize = () => { syncObservers(); render() }
	window.addEventListener('resize', onResize)
	document.addEventListener('fullscreenchange', onResize)
	// Hidden mobile Viewer images can finish loading without changing their zero-size box.
	document.addEventListener('load', onResize, true)

	// Scope the MutationObserver to the Viewer container where possible to avoid
	// firing on every Nextcloud UI DOM mutation.
	const observer = new MutationObserver(() => {
		syncObservers()
		if (activeOverlayRaw) render()
	})
	const viewerEl = document.getElementById('viewer')
	if (viewerEl) {
		// Observe the viewer subtree for media swaps + body shallowly for viewer appearing/disappearing.
		observer.observe(viewerEl, { childList: true, subtree: true })
		observer.observe(document.body, { childList: true, subtree: false })
	} else {
		// Viewer not yet in DOM — observe body shallowly until it appears.
		observer.observe(document.body, { childList: true, subtree: false })
	}

	return () => {
		if (unsubBus) unsubBus()
		unsubBus = null
		activeOverlayRaw = null
		clearCanvas()
		if (resizeObs) {
			try { resizeObs.disconnect() } catch { /* */ }
			resizeObs = null
		}
		try { observer.disconnect() } catch { /* */ }
		window.removeEventListener('resize', onResize)
		document.removeEventListener('fullscreenchange', onResize)
		document.removeEventListener('load', onResize, true)
	}
}
