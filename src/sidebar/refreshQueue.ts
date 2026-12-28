/**
 * Coalesce bursts, but retain invalidations received while a load is running.
 * @param load
 * @param delay
 */
export function createRefreshQueue(load: (preserveScroll: boolean) => Promise<void>, delay = 60) {
	let disposed = false
	let dirty = false
	let preserve = true
	let timer: ReturnType<typeof setTimeout> | undefined
	let running: Promise<void> | null = null
	let resolveBatch: (() => void) | undefined
	let rejectBatch: ((error: unknown) => void) | undefined

	const drain = async () => {
		let error: unknown
		let failed = false
		while (dirty) {
			if (disposed) break
			const preserveThisLoad = preserve
			dirty = false
			preserve = true
			try {
				await load(preserveThisLoad)
				failed = false
			} catch (caught) {
				error = caught
				failed = true
			}
		}
		const resolve = resolveBatch
		const reject = rejectBatch
		running = null
		resolveBatch = undefined
		rejectBatch = undefined
		if (failed && !disposed) reject?.(error)
		else resolve?.()
	}

	return {
		request(preserveScroll = false): Promise<void> {
			if (disposed) return Promise.resolve()
			dirty = true
			preserve = preserve && preserveScroll
			if (!running) {
				running = new Promise<void>((resolve, reject) => {
					resolveBatch = resolve
					rejectBatch = reject
				})
				timer = setTimeout(() => { timer = undefined; drain() }, delay)
			}
			return running
		},
		dispose() {
			disposed = true
			dirty = false
			if (timer !== undefined) clearTimeout(timer)
			resolveBatch?.()
		},
	}
}
