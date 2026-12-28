import { describe, expect, it } from 'vitest'
import { parseOverlayData, stringifyOverlayData } from '../src/overlays/overlayData'
import type { OverlayDataV1 } from '../src/overlays/overlayData'

describe('overlayData v1', () => {
	it('returns null for empty/invalid JSON', () => {
		expect(parseOverlayData(null)).toBe(null)
		expect(parseOverlayData('')).toBe(null)
		expect(parseOverlayData('not json')).toBe(null)
		expect(parseOverlayData(JSON.stringify({}))).toBe(null)
	})

	it('parses a point overlay', () => {
		const raw = JSON.stringify({ v: 1, tool: 'point', frameTimeMs: 5200, data: { x: 0.2, y: 0.3 } })
		const parsed = parseOverlayData(raw)
		expect(parsed).toEqual({ v: 1, tool: 'point', frameTimeMs: 5200, data: { x: 0.2, y: 0.3 } })
	})

	it('parses a rect overlay', () => {
		const raw = JSON.stringify({ v: 1, tool: 'rect', frameTimeMs: null, data: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } })
		const parsed = parseOverlayData(raw)
		expect(parsed).toEqual({ v: 1, tool: 'rect', frameTimeMs: null, data: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } })
	})

	it('round-trips stringify/parse', () => {
		const v: OverlayDataV1 = {
			v: 1,
			tool: 'freehand',
			frameTimeMs: 123,
			data: { points: [{ x: 0.1, y: 0.2 }, { x: 0.2, y: 0.4 }], closed: false },
		}
		expect(parseOverlayData(stringifyOverlayData(v))).toEqual(v)
	})
})


it('fits long freehand strokes into both create endpoints while retaining endpoints and corners', () => {
	const points = Array.from({ length: 10_001 }, (_, i) => ({ x: i / 10_000, y: i === 4271 ? 1 : 0.123456789 }))
	const raw = stringifyOverlayData({ v: 1, tool: 'freehand', frameTimeMs: 54321, data: { points, closed: true } })
	expect(new TextEncoder().encode(raw).length).toBeLessThanOrEqual(20_000)
	const parsed = parseOverlayData(raw)
	if (parsed?.tool !== 'freehand') throw new Error('Expected freehand')
	expect(parsed.frameTimeMs).toBe(54321)
	expect(parsed.data.closed).toBe(true)
	expect(parsed.data.points.at(0)).toEqual({ x: 0, y: 0.12346 })
	expect(parsed.data.points.at(-1)).toEqual({ x: 1, y: 0.12346 })
	expect(parsed.data.points).toContainEqual({ x: 0.4271, y: 1 })
})
