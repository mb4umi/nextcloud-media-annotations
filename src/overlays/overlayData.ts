export type OverlayTool = 'point' | 'rect' | 'freehand'

export type OverlayPoint = { x: number; y: number }
export type OverlayRect = { x: number; y: number; w: number; h: number }
export type OverlayFreehand = { points: OverlayPoint[]; closed: boolean }

export type OverlayDataV1 =
	| { v: 1; tool: 'point'; frameTimeMs: number | null; data: OverlayPoint }
	| { v: 1; tool: 'rect'; frameTimeMs: number | null; data: OverlayRect }
	| { v: 1; tool: 'freehand'; frameTimeMs: number | null; data: OverlayFreehand }

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isBool = (v: unknown): v is boolean => typeof v === 'boolean'

/**
 *
 * @param v
 */
function isPoint(v: unknown): v is OverlayPoint {
	if (!v || typeof v !== 'object') return false
	const p = v as Record<string, unknown>
	return isNum(p.x) && isNum(p.y)
}

/**
 *
 * @param v
 */
function isRect(v: unknown): v is OverlayRect {
	if (!v || typeof v !== 'object') return false
	const r = v as Record<string, unknown>
	return isNum(r.x) && isNum(r.y) && isNum(r.w) && isNum(r.h)
}

/**
 *
 * @param v
 */
function isFreehand(v: unknown): v is OverlayFreehand {
	if (!v || typeof v !== 'object') return false
	const fh = v as Record<string, unknown>
	if (!Array.isArray(fh.points) || !isBool(fh.closed)) return false
	return fh.points.every(isPoint)
}

/**
 *
 * @param raw
 */
export function parseOverlayData(raw: string | null | undefined): OverlayDataV1 | null {
	if (!raw) return null
	let parsed: unknown
	try {
		parsed = JSON.parse(raw)
	} catch {
		return null
	}
	if (!parsed || typeof parsed !== 'object') return null
	const obj = parsed as Record<string, unknown>
	if (obj.v !== 1) return null
	if (obj.tool !== 'point' && obj.tool !== 'rect' && obj.tool !== 'freehand') return null
	const frameTimeMs = obj.frameTimeMs
	if (!(frameTimeMs === null || isNum(frameTimeMs))) return null

	if (obj.tool === 'point' && isPoint(obj.data)) {
		return { v: 1, tool: 'point', frameTimeMs, data: obj.data }
	}
	if (obj.tool === 'rect' && isRect(obj.data)) {
		return { v: 1, tool: 'rect', frameTimeMs, data: obj.data }
	}
	if (obj.tool === 'freehand' && isFreehand(obj.data)) {
		return { v: 1, tool: 'freehand', frameTimeMs, data: obj.data }
	}
	return null
}

/**
 *
 * @param data
 */
export function stringifyOverlayData(data: OverlayDataV1): string {
	const raw = JSON.stringify(data)
	if (data.tool !== 'freehand' || raw.length <= 20_000) return raw

	// Both create endpoints cap the ASCII JSON at 20,000 bytes. Keep endpoints,
	// then retain the sharpest turn in each interval of an oversized stroke.
	// At five decimal places each normalized point costs at most 26 bytes.
	const { points, closed } = data.data
	const limit = 750
	const sample = [points[0]]
	const intervals = Math.min(limit, points.length) - 2
	const step = (points.length - 2) / intervals
	for (let i = 0; i < intervals; i++) {
		const start = 1 + Math.floor(i * step)
		const end = Math.min(points.length - 1, 1 + Math.floor((i + 1) * step))
		const a = sample[sample.length - 1]
		const b = points[end]
		let best = points[start]
		let maxArea = -1
		for (let j = start; j < end; j++) {
			const p = points[j]
			const area = Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x))
			if (area > maxArea) {
				best = p
				maxArea = area
			}
		}
		sample.push(best)
	}
	sample.push(points[points.length - 1])
	const rounded = sample.map(({ x, y }) => ({ x: +x.toFixed(5), y: +y.toFixed(5) }))
	return JSON.stringify({ ...data, data: { points: rounded, closed } })
}

/**
 *
 * @param n
 */
export function clamp01(n: number): number {
	if (n < 0) return 0
	if (n > 1) return 1
	return n
}
