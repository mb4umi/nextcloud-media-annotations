/**
 * Nextcloud's Viewer mounts the <video> element asynchronously after a public
 * image share is opened, so the sidebar polls briefly for it and then switches to
 * video mode. Bounded by maxWaitMs and cancellable: stop() is idempotent, clears
 * both timers, and is what a re-mount or dispose calls so no timer outlives the
 * sidebar.
 */
export function startVideoModePoll(options: {
	hasVideo: () => boolean
	onUpgrade: () => void
	onStop?: () => void
	intervalMs?: number
	maxWaitMs?: number
}): () => void {
	const { hasVideo, onUpgrade, onStop, intervalMs = 500, maxWaitMs = 8_000 } = options
	let pollTimer: ReturnType<typeof setInterval> | null = null
	let stopTimer: ReturnType<typeof setTimeout> | null = null
	const stop = () => {
		if (pollTimer === null && stopTimer === null) return
		if (pollTimer !== null) {
			clearInterval(pollTimer)
			pollTimer = null
		}
		if (stopTimer !== null) {
			clearTimeout(stopTimer)
			stopTimer = null
		}
		onStop?.()
	}
	pollTimer = setInterval(() => {
		if (!hasVideo()) return
		stop()
		onUpgrade()
	}, intervalMs)
	stopTimer = setTimeout(stop, maxWaitMs)
	return stop
}
