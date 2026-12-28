import { emit } from '@nextcloud/event-bus'
import type { OverlayDataV1, OverlayTool } from './overlayData'
import { clamp01 } from './overlayData'
import { getViewerMediaRect } from './overlayViewerDom'

/** Match overlay button / public drawer stacking so drawing sits above Viewer chrome. */
const DRAW_LAYER_Z_INDEX = '2147483000'

type DrawingLayer = {
	container: HTMLElement
	host: HTMLElement
	canvas: HTMLCanvasElement
	ctx: CanvasRenderingContext2D
	mediaRect: DOMRect
}

/**
 *
 * @param e
 */
function isPrimaryDrawPointer(e: PointerEvent): boolean {
	if (e.pointerType === 'touch' || e.pointerType === 'pen') return true
	return e.pointerType === 'mouse' && e.button === 0
}

/**
 *
 */
function ensureDrawingLayer(): DrawingLayer | null {
	const mediaRect = getViewerMediaRect()
	if (!mediaRect || mediaRect.width <= 0 || mediaRect.height <= 0) return null

	const body = document.body
	if (!body) return null

	// Mount on `body` with `position: fixed` so we paint above Nextcloud 33 Viewer's
	// image zoom/pan layer (which otherwise captures pointer/touch in a higher stacking context).
	const existing = document.querySelector<HTMLElement>('.ma-overlay-draw--toplayer')
	const host = existing ?? document.createElement('div')
	if (!existing) {
		host.className = 'ma-overlay-draw ma-overlay-draw--toplayer'
		host.style.position = 'fixed'
		host.style.boxSizing = 'border-box'
		host.style.pointerEvents = 'auto'
		host.style.zIndex = DRAW_LAYER_Z_INDEX
		host.style.touchAction = 'none'
		host.style.userSelect = 'none'
		body.appendChild(host)
		emit('viewer:trapElements:changed', host)
	}

	host.style.left = `${Math.round(mediaRect.left)}px`
	host.style.top = `${Math.round(mediaRect.top)}px`
	host.style.width = `${Math.round(mediaRect.width)}px`
	host.style.height = `${Math.round(mediaRect.height)}px`
	host.style.cursor = 'crosshair'

	let canvas = host.querySelector<HTMLCanvasElement>('canvas')
	if (!canvas) {
		canvas = document.createElement('canvas')
		canvas.className = 'ma-overlay-draw__el'
		canvas.style.display = 'block'
		canvas.style.width = '100%'
		canvas.style.height = '100%'
		canvas.style.touchAction = 'none'
		host.appendChild(canvas)
	}
	const ctx = canvas.getContext('2d')
	if (!ctx) return null

	const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1))
	canvas.width = Math.max(1, Math.floor(mediaRect.width * dpr))
	canvas.height = Math.max(1, Math.floor(mediaRect.height * dpr))
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

	ctx.clearRect(0, 0, mediaRect.width, mediaRect.height)
	ctx.lineCap = 'round'
	ctx.lineJoin = 'round'
	ctx.strokeStyle = 'rgba(255, 215, 0, 0.95)'
	ctx.fillStyle = 'rgba(255, 215, 0, 0.16)'
	ctx.lineWidth = 2
	ctx.shadowColor = 'rgba(0, 0, 0, 0.55)'
	ctx.shadowBlur = 8
	ctx.shadowOffsetX = 0
	ctx.shadowOffsetY = 2

	return { container: body, host, canvas, ctx, mediaRect }
}

/**
 *
 * @param layer
 * @param clientX
 * @param clientY
 */
function normFromClient(layer: DrawingLayer, clientX: number, clientY: number): { x: number; y: number } {
	return {
		x: clamp01((clientX - layer.mediaRect.left) / layer.mediaRect.width),
		y: clamp01((clientY - layer.mediaRect.top) / layer.mediaRect.height),
	}
}

const POINTER_OPTS: AddEventListenerOptions = { capture: true, passive: false }

/**
 *
 * @param params
 * @param params.signal
 * @param params.tool
 * @param params.frameTimeMs
 */
export function startDrawingSession(params: {
	signal?: AbortSignal
	tool: OverlayTool
	frameTimeMs: number | null
}): Promise<OverlayDataV1 | null> {
	return new Promise((resolve) => {
		if (params.signal?.aborted) {
			resolve(null)
			return
		}
		const layer = ensureDrawingLayer()
		if (!layer) {
			resolve(null)
			return
		}

		let drawing = false
		let start: { x: number; y: number } | null = null
		let points: { x: number; y: number }[] = []
		let settled = false

		const blockViewerZoom = (e: WheelEvent) => {
			e.preventDefault()
			e.stopPropagation()
		}

		const cleanup = (result: OverlayDataV1 | null) => {
			params.signal?.removeEventListener('abort', onAbort)
			if (settled) return
			settled = true
			layer.canvas.removeEventListener('pointerdown', onPointerDown, POINTER_OPTS)
			layer.canvas.removeEventListener('pointermove', onPointerMove, POINTER_OPTS)
			layer.canvas.removeEventListener('pointerup', onPointerUp, POINTER_OPTS)
			layer.canvas.removeEventListener('pointercancel', onPointerCancel, POINTER_OPTS)
			window.removeEventListener('wheel', blockViewerZoom, { capture: true } as AddEventListenerOptions)
			window.removeEventListener('keydown', onKey, { capture: true } as AddEventListenerOptions)
			try { layer.host.remove() } catch { /* */ }
			resolve(result)
		}

		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.preventDefault()
				cleanup(null)
			}
		}
		const onAbort = () => cleanup(null)
		params.signal?.addEventListener('abort', onAbort, { once: true })
		window.addEventListener('keydown', onKey, { capture: true })
		window.addEventListener('wheel', blockViewerZoom, { capture: true, passive: false })

		const { ctx, mediaRect: { width: mw, height: mh } } = layer

		const drawPoint = (p: { x: number; y: number }) => {
			ctx.clearRect(0, 0, mw, mh)
			ctx.beginPath()
			ctx.arc(p.x * mw, p.y * mh, 6, 0, Math.PI * 2)
			ctx.fill()
			ctx.stroke()
		}

		const drawRect = (a: { x: number; y: number }, b: { x: number; y: number }) => {
			ctx.clearRect(0, 0, mw, mh)
			ctx.beginPath()
			ctx.rect(
				Math.min(a.x, b.x) * mw,
				Math.min(a.y, b.y) * mh,
				Math.abs(a.x - b.x) * mw,
				Math.abs(a.y - b.y) * mh,
			)
			ctx.fill()
			ctx.stroke()
		}

		const drawFreehand = (pts: { x: number; y: number }[]) => {
			if (pts.length < 2) return
			ctx.clearRect(0, 0, mw, mh)
			ctx.beginPath()
			ctx.moveTo(pts[0].x * mw, pts[0].y * mh)
			for (let i = 1; i < pts.length; i++) {
				ctx.lineTo(pts[i].x * mw, pts[i].y * mh)
			}
			ctx.stroke()
		}

		const onPointerDown = (e: PointerEvent) => {
			if (!isPrimaryDrawPointer(e)) return
			e.preventDefault()
			e.stopPropagation()
			layer.canvas.setPointerCapture(e.pointerId)
			drawing = true
			const p = normFromClient(layer, e.clientX, e.clientY)
			start = p
			points = [p]
			if (params.tool === 'point') {
				drawPoint(p)
				cleanup({ v: 1, tool: 'point', frameTimeMs: params.frameTimeMs, data: p })
			}
		}

		const onPointerMove = (e: PointerEvent) => {
			if (!drawing) return
			e.preventDefault()
			e.stopPropagation()
			const p = normFromClient(layer, e.clientX, e.clientY)
			if (params.tool === 'rect' && start) {
				drawRect(start, p)
			} else if (params.tool === 'freehand') {
				points.push(p)
				drawFreehand(points)
			}
		}

		const onPointerUp = (e: PointerEvent) => {
			if (!drawing) return
			if (!isPrimaryDrawPointer(e)) return
			e.preventDefault()
			e.stopPropagation()
			drawing = false
			try { layer.canvas.releasePointerCapture(e.pointerId) } catch { /* */ }
			const p = normFromClient(layer, e.clientX, e.clientY)

			if (params.tool === 'rect' && start) {
				drawRect(start, p)
				cleanup({
					v: 1,
					tool: 'rect',
					frameTimeMs: params.frameTimeMs,
					data: {
						x: Math.min(start.x, p.x),
						y: Math.min(start.y, p.y),
						w: Math.abs(start.x - p.x),
						h: Math.abs(start.y - p.y),
					},
				})
				return
			}

			if (params.tool === 'freehand') {
				points.push(p)
				drawFreehand(points)
				cleanup({ v: 1, tool: 'freehand', frameTimeMs: params.frameTimeMs, data: { points, closed: false } })
			}
		}

		const onPointerCancel = (e: PointerEvent) => {
			e.preventDefault()
			cleanup(null)
		}

		layer.canvas.addEventListener('pointerdown', onPointerDown, POINTER_OPTS)
		layer.canvas.addEventListener('pointermove', onPointerMove, POINTER_OPTS)
		layer.canvas.addEventListener('pointerup', onPointerUp, POINTER_OPTS)
		layer.canvas.addEventListener('pointercancel', onPointerCancel, POINTER_OPTS)
	})
}
