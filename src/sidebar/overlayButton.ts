import { tr } from '../services/i18n'
import { fetchAnnotations, fetchPublicAnnotations } from '../services/annotationApi'
import { isMediaMime } from '../types'
import { countTotalComments } from './annotationData'
import { getNumericFileId } from './viewerInfo'

export type OpenSidebarFn = (fileInfo?: unknown) => void
type OverlayRenderParams = {
	fileInfo: unknown
	openSidebar: OpenSidebarFn
	shareToken?: string | null
	publicShare?: boolean
}

let lastRenderParams: OverlayRenderParams | null = null

type OverlayRenderResult =
	| { rendered: true; containerType: 'activeFile' | 'viewerRoot' | 'videoParent' | 'imgParent' | 'fullscreen' }
	| { rendered: false; reason: 'unsupported_mime' | 'no_container' | 'native_file_action' }

type OverlayContainerType = 'activeFile' | 'viewerRoot' | 'videoParent' | 'imgParent' | 'fullscreen'

type FixedFallbackMode = 'corner' | 'center'

/**
 *
 * @param viewer
 */
function isViewerOpen(viewer: HTMLElement | null): boolean {
	if (!viewer) return false
	try {
		const style = window.getComputedStyle(viewer)
		if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false
		if (viewer.getAttribute('aria-hidden') === 'true') return false
		// Do NOT require a non-zero bounding box: in some Viewer flows the node is present
		// before it has a final layout size. We still want to mount the overlay (with fixed
		// fallback) during that phase.
		return true
	} catch {
		return true
	}
}

// HTML elements that either cannot host children at all (replaced elements) or
// whose children are not user-visible (e.g. <video> can hold <track> but not a UI overlay).
// If `document.fullscreenElement` is one of these we must re-parent to an ancestor.
const VOID_OR_REPLACED_MEDIA_TAGS = new Set(['VIDEO', 'AUDIO', 'IMG', 'IFRAME', 'EMBED', 'OBJECT', 'CANVAS'])

/**
 *
 * @param el
 */
function isVoidMediaElement(el: Element | null): boolean {
	return !!el && VOID_OR_REPLACED_MEDIA_TAGS.has(el.tagName)
}

/**
 * Resolve a container that lives inside (or equals) `document.fullscreenElement`
 * so the browser actually paints our overlay while fullscreen is active.
 *
 * Algorithm:
 *  - If there is no `fullscreenElement`, return null (no native fullscreen; caller
 *    falls back to the normal container resolver which handles class-based
 *    "viewer--fullscreen" expansions).
 *  - If the fullscreen target is a replaced element like `<video>` or `<img>`
 *    (which cannot host arbitrary DOM children), use its `parentElement` as the
 *    starting point.
 *  - Walk up from there looking for the first element that has measurable
 *    layout; stop at `document.body` or when we run out of parents.
 *  - Return null if nothing usable is found so the caller can short-circuit.
 */
function findFullscreenContainer(): HTMLElement | null {
	const fsEl = document.fullscreenElement as HTMLElement | null
	if (!fsEl) return null

	let start: HTMLElement | null = fsEl
	if (isVoidMediaElement(fsEl)) {
		start = fsEl.parentElement as HTMLElement | null
	}
	if (!start) return null

	let node: HTMLElement | null = start
	while (node && node !== document.documentElement) {
		try {
			const rect = node.getBoundingClientRect()
			if (rect.width > 0 && rect.height > 0) return node
		} catch {
			// ignore measurement errors and keep walking up
		}
		if (node === document.body) break
		node = node.parentElement
	}

	// Fallback: return the initial candidate even if unmeasurable — better than
	// nothing once layout settles. Caller will still render; if truly unusable
	// we return null below.
	return start || null
}

/**
 *
 * @param hidden
 */
export function setOverlayHidden(hidden: boolean): void {
	const root = document.querySelector<HTMLElement>('.ma-overlay')
	if (!root) return
	root.classList.toggle('ma-overlay--hidden', hidden)
}

/**
 *
 */
export function clearOverlayButton(): void {
	const root = document.querySelector<HTMLElement>('.ma-overlay')
	if (!root?.parentElement) return
	root.parentElement.removeChild(root)
}

/**
 *
 */
function findPublicShareMediaContainer(): HTMLElement | null {
	// Nextcloud public share pages do not necessarily use the Files Viewer (#viewer).
	// Prefer share preview containers, then fall back to any media element on the page.
	const containerCandidates: Array<HTMLElement | null> = [
		document.getElementById('imgframe'),
		document.getElementById('preview'),
		document.querySelector<HTMLElement>('.publicpreview'),
		document.querySelector<HTMLElement>('[data-testid="preview"]'),
	]

	for (const el of containerCandidates) {
		if (!el) continue
		const media = el.querySelector('video, img')
		if (media?.parentElement) return media.parentElement as HTMLElement
	}

	return document.body
}

/**
 *
 * @param opts
 * @param opts.publicShare
 */
function findMediaContainerWithType(opts?: { publicShare?: boolean }): { container: HTMLElement | null; type: OverlayContainerType } {
	const viewer = document.getElementById('viewer') as HTMLElement | null
	if (!isViewerOpen(viewer) && opts?.publicShare) {
		return { container: findPublicShareMediaContainer(), type: 'viewerRoot' }
	}
	if (!isViewerOpen(viewer)) {
		return { container: null, type: 'viewerRoot' }
	}
	if (!viewer) {
		return { container: null, type: 'viewerRoot' }
	}

	const activeFile = document.querySelector<HTMLElement>('.viewer__file.viewer__file--active')
	if (activeFile) {
		// In some Viewer flows the active file element exists early but still has no layout.
		// If it has no size yet, fall back to #viewer so the button becomes visible immediately.
		const rect = activeFile.getBoundingClientRect()
		if (rect.width > 0 && rect.height > 0) {
			return { container: activeFile, type: 'activeFile' }
		}
	}

	// Before the active slide is ready, neighbouring preload images can be offscreen.
	// Keep the button on the Viewer until its active container has layout.

	return { container: viewer, type: 'viewerRoot' }
}

/**
 *
 * @param container
 */
function ensureOverlayRoot(container: HTMLElement): HTMLElement {
	let root = document.querySelector<HTMLElement>('.ma-overlay')
	if (root?.parentElement === container) return root

	// Ensure container is position:relative so overlay can be placed.
	if (container !== document.body) {
		const style = window.getComputedStyle(container)
		if (style.position === 'static') {
			container.style.position = 'relative'
		}
	}

	if (!root) {
		root = document.createElement('div')
		root.className = 'ma-overlay'
	}
	container.appendChild(root)
	return root
}

/**
 *
 * @param root
 * @param mode
 */
function applyFixedFallbackMode(root: HTMLElement, mode: FixedFallbackMode): void {
	root.classList.toggle('ma-overlay--fixed-center', mode === 'center')
}

/**
 *
 * @param button
 * @param count
 */
export function setBadgeCount(button: HTMLElement, count: number): void {
	let badge = button.querySelector<HTMLElement>('.ma-overlay__badge')
	if (!badge) {
		badge = document.createElement('span')
		badge.className = 'ma-overlay__badge'
		button.appendChild(badge)
	}
	badge.textContent = String(count)
	badge.style.display = count === 0 ? 'none' : ''
}

/**
 *
 * @param params
 */
export async function renderOverlayButton(params: OverlayRenderParams): Promise<OverlayRenderResult> {
	const { fileInfo, shareToken } = params

	const f = fileInfo as { mimetype?: unknown; mime?: unknown } | null
	const mime = typeof f?.mimetype === 'string' ? f.mimetype : (typeof f?.mime === 'string' ? f.mime : '')
	if (!isMediaMime(mime)) {
		return { rendered: false, reason: 'unsupported_mime' }
	}
	lastRenderParams = params
	if ((params.publicShare || shareToken) && !isViewerOpen(document.getElementById('viewer'))
		&& document.querySelector('.ma-public-file-action')) {
		clearOverlayButton()
		return { rendered: false, reason: 'native_file_action' }
	}

	// Native fullscreen short-circuit: the browser only paints
	// `document.fullscreenElement` and its descendants while fullscreen is
	// active. Any overlay anchored elsewhere (e.g. `#viewer`, `body`, or the
	// public-share `.publicpreview` wrapper) would not be visible. Resolve a
	// container that lives inside the fullscreen subtree and use it as the
	// mount target, overriding the normal media-container resolution.
	const nativeFullscreenEl = document.fullscreenElement as HTMLElement | null
	let fullscreenContainer: HTMLElement | null = null
	if (nativeFullscreenEl) {
		fullscreenContainer = findFullscreenContainer()
		if (!fullscreenContainer) {
			// Nothing inside the fullscreen subtree can host the overlay —
			// give up cleanly rather than leaving a stale root behind.
			clearOverlayButton()
			return { rendered: false, reason: 'no_container' }
		}
		// If there is already a root attached outside the fullscreen subtree,
		// remove it so we don't keep two roots around or paint into a stacking
		// context that is not rendered.
		const existingRoot = document.querySelector<HTMLElement>('.ma-overlay')
		if (existingRoot && !fullscreenContainer.contains(existingRoot)) {
			clearOverlayButton()
		}
	}

	const { container, type } = fullscreenContainer
		? { container: fullscreenContainer, type: 'fullscreen' as OverlayContainerType }
		: findMediaContainerWithType({ publicShare: !!params.publicShare || !!shareToken })
	if (!container) {
		// If the viewer is closed, make sure we don't leave an overlay attached elsewhere.
		clearOverlayButton()
		return { rendered: false, reason: 'no_container' }
	}

	// If the chosen container currently has no layout, render a fixed fallback in the viewport
	// so the button is still discoverable before the viewer finishes sizing.
	// We skip the fixed fallback while native fullscreen is active — `<body>` is
	// outside the fullscreen subtree and would not be painted.
	let targetContainer = container
	const publicOverview = !!(params.publicShare || shareToken) && !isViewerOpen(document.getElementById('viewer')) && container === document.body
	let fixedFallback = publicOverview
	let fixedFallbackMode: FixedFallbackMode = 'corner'
	if (type !== 'fullscreen') {
		try {
			const rect = targetContainer.getBoundingClientRect()
			if (rect.width === 0 || rect.height === 0) {
				targetContainer = document.body
				fixedFallback = true
				fixedFallbackMode = 'center'
			}
		} catch {
			// ignore
		}
	}
	// NOTE: We intentionally do NOT force public-share overlays into <body>.
	// On external share pages the overlay must be anchored to the media element when available.
	// The only time we render into <body> is the temporary "loading" state (0x0 layout) where
	// we show a centered button for discoverability, and then upgrade to the anchored container.
	// Future iterations: if we ever need to handle click-interception inside the Viewer again,
	// prefer mounting to the Viewer modal wrapper (`#viewer .modal-wrapper`) instead of <body>.

	// Preserve the same root/button when media metadata upgrades its anchor.

	const root = ensureOverlayRoot(targetContainer)
	root.classList.remove('ma-overlay--hidden')
	root.classList.toggle('ma-overlay--fixed', fixedFallback)
	root.classList.toggle('ma-overlay--public-overview', publicOverview)
	applyFixedFallbackMode(root, fixedFallbackMode)

	let btn = root.querySelector<HTMLButtonElement>('.ma-overlay__button')
	if (!btn) {
		btn = document.createElement('button')
		btn.type = 'button'
		btn.className = 'ma-overlay__button'
		btn.title = tr('Open annotations')
		btn.setAttribute('aria-label', tr('Open annotations'))
		btn.addEventListener('click', () => {
			const current = lastRenderParams
			if (current) current.openSidebar(current.fileInfo)
		})
		const icon = document.createElement('span')
		icon.className = 'ma-icon icon-comment'
		icon.setAttribute('aria-hidden', 'true')
		btn.appendChild(icon)
		setBadgeCount(btn, 0)
		root.appendChild(btn)
	}

	(async () => {
		try {
			if (!shareToken) {
				const fileId = getNumericFileId(fileInfo)
				if (!fileId) {
					return
				}
			}

			const data = shareToken
				? await fetchPublicAnnotations(shareToken)
				: await fetchAnnotations(getNumericFileId(fileInfo))
			const count = countTotalComments(data)
			if (lastRenderParams === params) setBadgeCount(btn, count)
		} catch (e) {
			// ignore badge fetch errors (overlay button still usable)
		}
	})()

	return { rendered: true, containerType: type }
}

/**
 *
 */
export async function refreshOverlayButton(): Promise<void> {
	if (!lastRenderParams) return
	await renderOverlayButton(lastRenderParams)
}

/**
 * Update the badge from the sidebar's loaded data instead of fetching twice.
 * @param data
 */
export function updateOverlayBadge(data: Parameters<typeof countTotalComments>[0]): void {
	for (const button of document.querySelectorAll<HTMLElement>('.ma-overlay__button')) {
		setBadgeCount(button, countTotalComments(data))
	}
}
