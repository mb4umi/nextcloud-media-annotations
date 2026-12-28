// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startVideoModePoll } from '../src/sidebar/videoModePoll'

afterEach(() => { vi.useRealTimers() })

/**
 * Public image shares poll for a late-mounted <video> and switch to video mode.
 * The poller is bounded and cancellable, and a re-mount must be able to stop the
 * previous one — the leak finding 8 in the 2026-10-24 review could not be
 * reproduced, so these tests pin the contract instead.
 */
describe('late-video poller', () => {
	it('upgrades once when the video appears, then stops polling', () => {
		vi.useFakeTimers()
		const onUpgrade = vi.fn()
		let videoPresent = false
		startVideoModePoll({ hasVideo: () => videoPresent, onUpgrade, intervalMs: 500, maxWaitMs: 8000 })
		vi.advanceTimersByTime(1000)
		expect(onUpgrade).not.toHaveBeenCalled()
		videoPresent = true
		vi.advanceTimersByTime(500)
		expect(onUpgrade).toHaveBeenCalledTimes(1)
		vi.advanceTimersByTime(30_000)
		expect(onUpgrade).toHaveBeenCalledTimes(1)
		expect(vi.getTimerCount()).toBe(0)
	})

	it('gives up after the bounded window and leaves no timer behind', () => {
		vi.useFakeTimers()
		const onUpgrade = vi.fn()
		startVideoModePoll({ hasVideo: () => false, onUpgrade, intervalMs: 500, maxWaitMs: 8000 })
		vi.advanceTimersByTime(8_000)
		expect(onUpgrade).not.toHaveBeenCalled()
		expect(vi.getTimerCount()).toBe(0)
	})

	it('stops both timers when the caller cancels (re-mount or dispose)', () => {
		vi.useFakeTimers()
		const onUpgrade = vi.fn()
		const stop = startVideoModePoll({ hasVideo: () => false, onUpgrade, intervalMs: 500, maxWaitMs: 8000 })
		expect(vi.getTimerCount()).toBe(2)
		stop()
		expect(vi.getTimerCount()).toBe(0)
		vi.advanceTimersByTime(30_000)
		expect(onUpgrade).not.toHaveBeenCalled()
	})

	it('reports when polling ends so the caller can drop its stale stopper', () => {
		vi.useFakeTimers()
		const onStop = vi.fn()
		startVideoModePoll({ hasVideo: () => true, onUpgrade: vi.fn(), onStop, intervalMs: 500, maxWaitMs: 8000 })
		vi.advanceTimersByTime(500)
		expect(onStop).toHaveBeenCalledTimes(1)
		expect(vi.getTimerCount()).toBe(0)
	})
})
