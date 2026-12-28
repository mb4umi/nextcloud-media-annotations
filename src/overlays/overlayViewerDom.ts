/**
 * Shared DOM helpers for the overlay subsystem.
 * Imported by both viewerCanvasOverlay.ts and drawingSession.ts to avoid duplication.
 */

/**
 *
 * @param root
 */
function largestVisibleImgIn(root: Element): HTMLImageElement | null {
	const imgs = Array.from(root.querySelectorAll('img'))
	let best: HTMLImageElement | null = null
	let bestArea = 0
	for (const img of imgs) {
		try {
			const st = window.getComputedStyle(img)
			if (st.visibility === 'hidden' || st.display === 'none') continue
			if (Number(st.opacity) === 0) continue
			const r = img.getBoundingClientRect()
			const area = r.width * r.height
			if (area > bestArea) {
				bestArea = area
				best = img
			}
		} catch {
			// ignore
		}
	}
	// Ignore tiny chrome icons (NC33 may include multiple <img> in the viewer chrome).
	if (!best || bestArea < 48 * 48) return null
	return best
}

/**
 *
 */
export function getViewerMedia(): HTMLVideoElement | HTMLImageElement | null {
	const viewer = document.getElementById('viewer')
	if (viewer) {
		// Viewer preloads neighbouring files; only use the currently active slide.
		const active = viewer.querySelector('.viewer__file.viewer__file--active')
		const scope = active ?? viewer
		const video = scope.querySelector('video')
		if (video) return video
		const branded = scope.querySelector<HTMLImageElement>('img.viewer__content')
		if (branded) return branded
		const best = largestVisibleImgIn(scope)
		if (best) return best
		// A full-width Files sidebar hides the active image without unloading it.
		// Keep that image available for its natural dimensions and the preview overlay.
		if (active) return scope.querySelector<HTMLImageElement>('img')
	}

	// Public share previews don't always use #viewer; fall back to common preview containers.
	const candidates: Array<HTMLElement | null> = [
		document.getElementById('imgframe'),
		document.getElementById('preview'),
		document.querySelector<HTMLElement>('.publicpreview'),
		document.querySelector<HTMLElement>('#app-content'),
		document.querySelector<HTMLElement>('main'),
	]
	for (const el of candidates) {
		if (!el) continue
		const video = el.querySelector('video')
		if (video) return video as HTMLVideoElement
		const img = el.querySelector('img')
		if (img) return img as HTMLImageElement
	}

	return null
}

/** Use a visible sidebar preview when the original image is hidden or covered. */
export function getMobileSidebarPreview(): HTMLElement | null {
	const publicPreview = document.querySelector<HTMLElement>('.ma-public-sidebar--open .ma-public-sidebar__preview')
	if (publicPreview && window.getComputedStyle(publicPreview).backgroundImage !== 'none') {
		const rect = publicPreview.getBoundingClientRect()
		const media = getViewerMedia()
		if (rect.width > 0 && rect.height > 0 && media instanceof HTMLImageElement && media.naturalWidth > 0 && media.naturalHeight > 0) return publicPreview
	}
	const viewer = document.getElementById('viewer')
	if (!viewer || viewer.getBoundingClientRect().width > 1) return null
	if (!document.querySelector('.app-sidebar .ma-sidebar')) return null
	const media = getViewerMedia()
	if (!(media instanceof HTMLImageElement) || !media.naturalWidth || !media.naturalHeight) return null
	const preview = document.querySelector<HTMLElement>('.app-sidebar-header__figure')
	if (!preview || window.getComputedStyle(preview).backgroundImage === 'none') return null
	const rect = preview.getBoundingClientRect()
	return rect.width > 0 && rect.height > 0 ? preview : null
}

/**
 * Best-effort bounding rect for the *visible media surface* (video or image).
 *
 * On Nextcloud 33 image viewer pages, the main displayed image is not always discoverable
 * as a stable `<img>` element, so consumers (drawing overlays) should use this rect instead
 * of relying on a specific tag.
 */
export function getViewerMediaRect(): DOMRect | null {
	const media = getViewerMedia()
	const preview = getMobileSidebarPreview()
	if (preview && media instanceof HTMLImageElement) {
		const rect = preview.getBoundingClientRect()
		const style = window.getComputedStyle(preview)
		const ratios = [rect.width / media.naturalWidth, rect.height / media.naturalHeight]
		const scale = style.backgroundSize === 'contain' ? Math.min(...ratios) : Math.max(...ratios)
		const width = media.naturalWidth * scale
		const height = media.naturalHeight * scale
		return new DOMRect(rect.left + (rect.width - width) / 2, rect.top + (rect.height - height) / 2, width, height)
	}
	if (media) {
		try {
			const rect = media.getBoundingClientRect()
			if (rect.width > 0 && rect.height > 0) return rect
		} catch {
			// ignore
		}
	}

	const viewer = document.getElementById('viewer')
	if (viewer) {
		const active = viewer.querySelector<HTMLElement>('.viewer__file.viewer__file--active')
		if (active) {
			const bestImg = largestVisibleImgIn(active)
			if (bestImg) {
				try {
					const rect = bestImg.getBoundingClientRect()
					if (rect.width > 0 && rect.height > 0) return rect
				} catch {
					// ignore
				}
			}
			try {
				const rect = active.getBoundingClientRect()
				if (rect.width > 0 && rect.height > 0) return rect
			} catch {
				// ignore
			}
		}
	}

	// Fallback: if we are on a public share page, use any known preview container.
	const candidates: Array<HTMLElement | null> = [
		document.getElementById('imgframe'),
		document.getElementById('preview'),
		document.querySelector<HTMLElement>('.publicpreview'),
		document.querySelector<HTMLElement>('#app-content'),
		document.querySelector<HTMLElement>('main'),
	]
	for (const el of candidates) {
		if (!el) continue
		try {
			const rect = el.getBoundingClientRect()
			if (rect.width > 0 && rect.height > 0) return rect
		} catch {
			// ignore
		}
	}
	return null
}

/**
 *
 */
export function getOverlayContainer(): HTMLElement | null {
	// The button may still be on the share overview (even an avatar) while
	// Viewer mounts. Drawings must follow the active media independently.
	return getMobileSidebarPreview()
		?? document.querySelector<HTMLElement>('#viewer .viewer__file--active')
		?? document.getElementById('viewer')
		?? document.querySelector<HTMLElement>('.ma-overlay')?.parentElement
		?? null
}
