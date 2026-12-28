// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startReviewPolling } from '../src/sidebar/reviewPolling'

let visibility: DocumentVisibilityState

beforeEach(() => {
	visibility = 'visible'
	Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
})

afterEach(() => { vi.useRealTimers() })

/**
 * The sidebar aborts its AbortController on dispose; polling must stop with it
 * (review 2026-10-24, finding 4). These tests pin that contract directly so a
 * future change cannot reintroduce a timer that outlives the sidebar.
 */
describe('review polling lifecycle', () => {
	it('refreshes on the interval while visible', async () => {
		vi.useFakeTimers()
		const refresh = vi.fn().mockResolvedValue(undefined)
		const controller = new AbortController()
		startReviewPolling(refresh, controller.signal, 1000)
		await vi.advanceTimersByTimeAsync(1000)
		expect(refresh).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(1000)
		expect(refresh).toHaveBeenCalledTimes(2)
		controller.abort()
	})

	it('stops refreshing and clears its timer when the sidebar disposes', async () => {
		vi.useFakeTimers()
		const refresh = vi.fn().mockResolvedValue(undefined)
		const controller = new AbortController()
		startReviewPolling(refresh, controller.signal, 1000)
		await vi.advanceTimersByTimeAsync(1000)
		expect(refresh).toHaveBeenCalledTimes(1)
		controller.abort()
		await vi.advanceTimersByTimeAsync(30_000)
		expect(refresh).toHaveBeenCalledTimes(1)
		expect(vi.getTimerCount()).toBe(0)
	})

	it('skips the refresh while the document is hidden and resumes when visible', async () => {
		vi.useFakeTimers()
		const refresh = vi.fn().mockResolvedValue(undefined)
		const controller = new AbortController()
		visibility = 'hidden'
		startReviewPolling(refresh, controller.signal, 1000)
		await vi.advanceTimersByTimeAsync(3000)
		expect(refresh).not.toHaveBeenCalled()
		visibility = 'visible'
		document.dispatchEvent(new Event('visibilitychange'))
		await vi.advanceTimersByTimeAsync(0)
		expect(refresh).toHaveBeenCalledTimes(1)
		controller.abort()
	})

	it('backs off after a failure and recovers on the next success', async () => {
		vi.useFakeTimers()
		const refresh = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
		const controller = new AbortController()
		startReviewPolling(refresh, controller.signal, 1000)
		await vi.advanceTimersByTimeAsync(1000)
		expect(refresh).toHaveBeenCalledTimes(1)
		// A failure doubles the delay, so nothing fires one interval later...
		await vi.advanceTimersByTimeAsync(1000)
		expect(refresh).toHaveBeenCalledTimes(1)
		// ...but the poll after the doubled delay runs and resets the backoff.
		await vi.advanceTimersByTimeAsync(1000)
		expect(refresh).toHaveBeenCalledTimes(2)
		controller.abort()
	})
})
