import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRefreshQueue } from '../src/sidebar/refreshQueue'

afterEach(() => vi.useRealTimers())

describe('refresh lifecycle', () => {
	it('loads again after invalidation during a pending request', async () => {
		vi.useFakeTimers()
		let complete!: () => void
		const load = vi.fn().mockImplementationOnce(() => new Promise<void>((resolve) => { complete = resolve })).mockResolvedValue(undefined)
		const queue = createRefreshQueue(load)
		const first = queue.request(true)
		await vi.advanceTimersByTimeAsync(60)
		const second = queue.request(false)
		complete()
		await Promise.all([first, second])
		expect(load.mock.calls).toEqual([[true], [false]])
	})

	it('rejects load errors and allows a later retry', async () => {
		vi.useFakeTimers()
		const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
		const queue = createRefreshQueue(load)
		const failed = expect(queue.request()).rejects.toThrow('offline')
		await vi.advanceTimersByTimeAsync(60)
		await failed
		const retry = queue.request()
		await vi.advanceTimersByTimeAsync(60)
		await retry
		expect(load).toHaveBeenCalledTimes(2)
	})

	it('settles and cancels a queued load on disposal', async () => {
		vi.useFakeTimers()
		const load = vi.fn()
		const queue = createRefreshQueue(load)
		const pending = queue.request()
		queue.dispose()
		await pending
		await vi.runAllTimersAsync()
		expect(load).not.toHaveBeenCalled()
	})
})
