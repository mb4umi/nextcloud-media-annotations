/**
 *
 */
function findVideoElement(): HTMLVideoElement | null {
	const viewer = document.getElementById('viewer')
	if (viewer) {
		const active = viewer.querySelector('.viewer__file.viewer__file--active')
		return (active ?? viewer).querySelector('video')
	}
	return document.querySelector('video')
}

/**
 *
 */
export function getVideoElement(): HTMLVideoElement | null {
	return findVideoElement()
}

/**
 *
 */
export function getCurrentTimestampMs(): number | null {
	const video = getVideoElement()
	if (!video) return null
	return Math.round(video.currentTime * 1000)
}

/**
 *
 */
export function pauseVideo(): boolean {
	const video = getVideoElement()
	if (!video) return false
	if (video.paused) return true
	video.pause()
	return true
}

/**
 *
 * @param timestampMs
 */
export function seekTo(timestampMs: number): boolean {
	const video = getVideoElement()
	if (!video) return false
	video.currentTime = timestampMs / 1000
	return true
}

/**
 * Subscribe only while this sidebar's video is active; no idle polling.
 * @param callback
 */
export function onPlaybackTimestampMs(callback: (ms: number | null) => void): () => void {
	let video: HTMLVideoElement | null = null
	let stopped = false
	let frame: number | null = null
	let lastMs: number | null = null
	const events = ['timeupdate', 'seeking', 'seeked', 'play', 'pause', 'ended', 'loadedmetadata']
	const emit = () => {
		if (stopped) return
		const ms = video && document.contains(video) ? Math.round(video.currentTime * 1000) : null
		if (ms !== lastMs) { lastMs = ms; callback(ms) }
	}
	const tick = () => {
		frame = null
		emit()
		if (!stopped && video && !video.paused && document.contains(video)) frame = window.requestAnimationFrame(tick)
	}
	const changed = () => {
		emit()
		if (video && !video.paused && frame === null) frame = window.requestAnimationFrame(tick)
		else if ((!video || video.paused) && frame !== null) { window.cancelAnimationFrame(frame); frame = null }
	}
	const detach = () => {
		if (frame !== null) { window.cancelAnimationFrame(frame); frame = null }
		for (const event of events) video?.removeEventListener(event, changed)
	}
	const sync = () => {
		if (stopped) return
		const current = getVideoElement()
		if (current === video) return
		detach()
		video = current
		for (const event of events) video?.addEventListener(event, changed)
		changed()
	}
	// Viewer can insert the player late or replace it after its initial render.
	const observer = new MutationObserver(sync)
	observer.observe(document.getElementById('viewer') ?? document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
	sync()
	return () => {
		stopped = true
		observer.disconnect()
		detach()
	}
}

/**
 * Composer labels update at most once per playback second.
 * @param callback
 */
export function onTimeUpdate(callback: (ms: number) => void): () => void {
	let lastSecond = -1
	return onPlaybackTimestampMs((ms) => {
		if (ms === null) return
		const second = Math.floor(ms / 1000)
		if (second !== lastSecond) { lastSecond = second; callback(second * 1000) }
	})
}

type FilesViewer = {
	file?: string
	open: (options: { path: string }) => void
}

/**
 * A Files sidebar can exist before Viewer mounts its player. Listen before
 * opening so even a cached video can be paused at the requested frame.
 * @param path Absolute path from the Files node, absent on public shares
 * @param signal Sidebar lifetime
 */
export function createMediaNavigator(path: string | undefined, signal: AbortSignal) {
	let pending: AbortController | undefined
	signal.addEventListener('abort', () => pending?.abort(), { once: true })
	return (timestampMs: number | null) => {
		if (signal.aborted) return
		pending?.abort()
		if (!path || document.getElementById('viewer')) {
			if (timestampMs !== null) seekTo(timestampMs)
			return
		}

		const viewer = (globalThis as typeof globalThis & { OCA?: { Viewer?: FilesViewer } }).OCA?.Viewer
		if (!viewer?.open || !path.startsWith('/')) return
		if (timestampMs !== null) {
			const request = new AbortController()
			pending = request
			const options = { signal: request.signal, capture: true }
			const cancel = () => request.abort()
			const timeout = window.setTimeout(cancel, 30000)
			request.signal.addEventListener('abort', () => window.clearTimeout(timeout), { once: true })
			const onMetadata = (event: Event) => {
				const video = event.target
				if (!(video instanceof HTMLVideoElement) || !video.closest('#viewer .viewer__file--active')) return
				if (viewer.file && viewer.file !== path) return
				document.removeEventListener('loadedmetadata', onMetadata, true)
				const holdFrame = () => {
					video.pause()
					video.currentTime = timestampMs / 1000
				}
				holdFrame()
				// Plyr can initiate autoplay after metadata. Let explicit user
				// interaction win, including the very first click on Play.
				document.addEventListener('pointerdown', cancel, options)
				document.addEventListener('keydown', cancel, options)
				document.addEventListener('click', cancel, options)
				video.addEventListener('play', () => {
					cancel()
					holdFrame()
				}, options)
			}
			document.addEventListener('loadedmetadata', onMetadata, options)
		}
		viewer.open({ path })
	}
}
