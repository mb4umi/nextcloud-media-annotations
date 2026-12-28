/** Poll only while visible; serialize requests and back off after failures. */
export function startReviewPolling(refresh: () => Promise<void>, signal: AbortSignal, interval = 10_000): void {
	let timer: ReturnType<typeof setTimeout> | undefined
	let delay = interval
	let running = false
	const schedule = () => { if (!signal.aborted) timer = setTimeout(() => { poll().catch(() => {}) }, delay) }
	const poll = async () => {
		if (signal.aborted || running) return
		running = true
		try {
			if (document.visibilityState !== 'hidden') await refresh()
			delay = interval
		} catch {
			delay = Math.min(delay * 2, 60_000)
		} finally {
			running = false
			schedule()
		}
	}
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'hidden' || running || signal.aborted) return
		clearTimeout(timer)
		poll().catch(() => {})
	}, { signal })
	signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
	schedule()
}
