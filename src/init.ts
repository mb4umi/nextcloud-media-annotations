import { registerInternalAnnotationAction } from './sidebar/internalAnnotationAction'
import { tr } from './services/i18n'
import { isolateDrawerEvents } from './sidebar/drawerEvents'
import { createToastHost } from './sidebar/feedback'
import { getSidebar } from '@nextcloud/files'
import { translate as t } from '@nextcloud/l10n'
import '../css/styles.scss'
import { isMediaMime } from './types'
import { mountSidebar, disposeSidebar } from './sidebar/mountSidebar'
import { clearOverlayButton, renderOverlayButton, setOverlayHidden } from './sidebar/overlayButton'
import { registerPublicAnnotationAction } from './sidebar/publicAnnotationAction'
import {
	buildDavSourceUrl,
	getViewerFileInfoFromOca,
	inferMimeFromPath,
} from './sidebar/viewerInfo'
import { extractShareTokenFromUrl } from './services/publicShare'
import { fetchPublicConfig } from './services/annotationApi'
import { registerShareSidebarConfigUi } from './share/shareConfigUi'
import { initViewerCanvasOverlay } from './overlays/viewerCanvasOverlay'
import { getViewerMedia } from './overlays/overlayViewerDom'
import {
	registerAnnotationsTabOnNewApi,
	observeViewerSidebarLayout,
	reconcileViewerSidebar,
	requestOpenSidebarOnNewApi,
} from './sidebar/newSidebarApi'

/**
 * Viewer file info payload (varies by Nextcloud version/runtime).
 */
type ViewerFileInfo = {
	id?: unknown
	fileid?: unknown
	source?: unknown
	davPath?: unknown
	filename?: unknown
	name?: unknown
	basename?: unknown
	mimetype?: unknown
	mime?: unknown
}

/**
 * Resolve viewer file info (id + mime) from OCA or URL.
 */
function getViewerFileInfo(): ViewerFileInfo | null {
	const fromOca = getViewerFileInfoFromOca((globalThis as unknown as { OCA?: unknown }).OCA) as ViewerFileInfo | null
	if (fromOca) return fromOca

	// Fallback for Viewer implementations that only expose a path string (no mime/id object).
	// Example URL: /apps/files/files/148?dir=/&editing=false&openfile=true
	try {
		const m = window.location.pathname.match(/\/apps\/files\/files\/(\d+)/)
		const id = m ? Number(m[1]) : 0
		if (!id) return null

		// Only infer media type from within the Viewer, otherwise we can pick up unrelated
		// page images (app menu icons, avatars) and wrongly "activate" the overlay.
		const viewer = document.getElementById('viewer')
		if (!viewer) return null
		const isVideo = !!viewer.querySelector('video')
		const isImage = !isVideo && !!viewer.querySelector('img.viewer__content, img')
		let mimetype = isVideo ? 'video/mp4' : (isImage ? 'image/jpeg' : '')

		// When the Viewer has mounted but the media element hasn't rendered yet,
		// try to infer mime from OCA.Viewer.file extension so the overlay can
		// appear immediately on first open.
		if (!mimetype) {
			const oca = (globalThis as unknown as { OCA?: { Viewer?: { file?: unknown } } }).OCA
			const viewerFile = typeof oca?.Viewer?.file === 'string' ? oca.Viewer.file : ''
			if (viewerFile) {
				mimetype = inferMimeFromPath(viewerFile)
			}
		}

		if (!mimetype || !isMediaMime(mimetype)) return null

		return { id, mimetype }
	} catch {
		return null
	}
}

/**
 * Show a transient toast message.
 *
 * @param message Message
 * @param variant Visual variant
 */
function showToast(message: string, variant: 'neutral' | 'success' | 'danger' = 'neutral'): void {
	createToastHost(document.body).show(message, { variant })
}

/**
 * Auto-render the overlay button based on sidebar/viewer state.
 *
 */
function registerOverlayAutoRender(): void {
	if (typeof window.MutationObserver !== 'function') return
	const stopLayoutObserver = observeViewerSidebarLayout()
	window.addEventListener('pagehide', stopLayoutObserver, { once: true })

	let lastKey = ''
	let scheduled = false
	let inFlightKey = ''
	let lastHidden: boolean | null = null
	let viewerWasOpen = false
	let containerUpgradeTimer: ReturnType<typeof setTimeout> | null = null
	const raf = (cb: () => void) => {
		if (typeof window.requestAnimationFrame === 'function') {
			window.requestAnimationFrame(cb)
			return
		}
		globalThis.setTimeout(cb, 0)
	}

	const isViewerCurrentlyOpen = (): boolean => {
		const v = document.getElementById('viewer')
		if (!v) return false
		if (v.getAttribute('aria-hidden') === 'true') return false
		try {
			const s = window.getComputedStyle(v)
			if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false
		} catch { /* */ }
		return true
	}

	const closeSidebarIfOpen = () => {
		try { getSidebar().close() } catch { /* Files may not be mounted yet. */ }
	}

	const syncOverlayVisibility = () => {
		// NOTE: we intentionally do NOT hide the overlay on fullscreen. In native
		// fullscreen the overlay gets re-mounted inside `document.fullscreenElement`
		// by `renderOverlayButton`, so keeping it visible is the correct behavior.
		// The only time we force-hide is when the annotations sidebar is actually
		// mounted inside the Files `.app-sidebar` (to avoid the floating button
		// overlapping the mounted UI).
		const sidebarEl = document.querySelector<HTMLElement>('.app-sidebar')
		const rect = sidebarEl?.getBoundingClientRect()
		const sidebarOpen = !!sidebarEl && !!rect && rect.width > 0 && rect.height > 0
		const maMounted = !!sidebarEl?.querySelector('.ma-sidebar')
		const hidden = sidebarOpen && maMounted
		if (hidden !== lastHidden) {
			lastHidden = hidden
			setOverlayHidden(hidden)
		}
	}

	const overlayNeedsUpgrade = (): boolean => {
		const root = document.querySelector<HTMLElement>('.ma-overlay')
		if (!root) return false
		if (root.classList.contains('ma-overlay--fixed')) return true
		if (root.parentElement?.id === 'viewer') return true
		const activeFile = document.querySelector('.viewer__file.viewer__file--active')
		if (activeFile && root.parentElement !== activeFile && !document.fullscreenElement) return true
		return false
	}

	const betterContainerAvailable = (): boolean => {
		const activeFile = document.querySelector<HTMLElement>('.viewer__file.viewer__file--active')
		const rect = activeFile?.getBoundingClientRect()
		if (rect && rect.width > 0 && rect.height > 0) return true
		const viewer = document.getElementById('viewer')
		if (!viewer) return false
		if (viewer.querySelector('video')?.parentElement) return true
		if (viewer.querySelector('img.viewer__content, img')?.parentElement) return true
		return false
	}

	const cancelContainerUpgradeTimer = () => {
		if (containerUpgradeTimer !== null) {
			clearTimeout(containerUpgradeTimer)
			containerUpgradeTimer = null
		}
	}

	const startContainerUpgradePoller = () => {
		cancelContainerUpgradeTimer()
		let attempts = 0
		const maxAttempts = 20
		const intervalMs = 250
		const poll = () => {
			containerUpgradeTimer = null
			attempts++
			if (!overlayNeedsUpgrade()) return
			if (betterContainerAvailable()) {
				scheduleSync()
				return
			}
			if (attempts < maxAttempts) {
				containerUpgradeTimer = setTimeout(poll, intervalMs)
			}
		}
		containerUpgradeTimer = setTimeout(poll, intervalMs)
	}

	const syncOverlay = () => {
		scheduled = false
		syncOverlayVisibility()

		const viewerOpen = isViewerCurrentlyOpen()

		if (!viewerOpen && viewerWasOpen) {
			viewerWasOpen = false
			lastKey = ''
			inFlightKey = ''
			cancelContainerUpgradeTimer()
			clearOverlayButton()
			closeSidebarIfOpen()
			return
		}
		viewerWasOpen = viewerOpen

		if (viewerOpen) reconcileViewerSidebar()

		const fileInfo = getViewerFileInfo()
		if (!fileInfo) {
			if (!viewerOpen) {
				lastKey = ''
				inFlightKey = ''
				cancelContainerUpgradeTimer()
				clearOverlayButton()
			}
			return
		}

		const key = String(fileInfo?.id ?? fileInfo?.fileid ?? fileInfo?.source ?? fileInfo?.davPath ?? fileInfo?.filename ?? fileInfo?.name ?? fileInfo?.basename ?? '')
		if (!key) return

		// The NC33 Files tab owns its node and sidebar lifecycle. Remounting it
		// from Viewer observers races with typing and discards the active composer.

		const hasOverlay = !!document.querySelector('.ma-overlay')
		const needsUpgrade = overlayNeedsUpgrade()
		const canUpgrade = needsUpgrade && betterContainerAvailable()
		const shouldRender = key !== lastKey || !hasOverlay || canUpgrade
		if (!shouldRender) return
		if (inFlightKey === key) return
		inFlightKey = key

		renderOverlayButton({
			fileInfo,
			openSidebar: async (clickedFileInfo?: unknown) => {
				const payload = clickedFileInfo ?? fileInfo
				const source = buildDavSourceUrl(payload as never, window.location.origin)
				if (source && await requestOpenSidebarOnNewApi(source)) {
					return
				}
				showToast(t('mediaannotations', 'Unable to open annotations. Please try again.'), 'danger')
			},
		}).then((res) => {
			inFlightKey = ''
			if (res.rendered) {
				lastKey = key
				if (overlayNeedsUpgrade()) {
					startContainerUpgradePoller()
				} else {
					cancelContainerUpgradeTimer()
				}
			}
		}).catch(() => {
			inFlightKey = ''
		})
	}

	const scheduleSync = () => {
		if (scheduled) return
		scheduled = true
		raf(() => syncOverlay())
	}

	// Fullscreen transitions require the overlay to be re-parented: on enter,
	// the overlay must move inside `document.fullscreenElement` (the browser
	// only paints that subtree); on exit, it must return to the regular media
	// container. A plain visibility sync is not enough — we need an
	// unconditional re-render. Detach the existing root and reset the render
	// cache so `shouldRender` becomes true on the next tick.
	document.addEventListener('fullscreenchange', () => {
		lastKey = ''
		inFlightKey = ''
		cancelContainerUpgradeTimer()
		clearOverlayButton()
		scheduleSync()
	})

	const observer = new window.MutationObserver(() => scheduleSync())
	// Avoid observing the full document body unless we have no other choice:
	// the Viewer mutates heavily and `document.body` observation is costly.
	const initialRoot: HTMLElement = (
		document.getElementById('viewer')
		|| document.querySelector<HTMLElement>('#app-content')
		|| document.querySelector<HTMLElement>('#content')
		|| document.body
	)
	observer.observe(initialRoot, { childList: true, subtree: true })
	scheduleSync()
}

/**
 *
 */
function registerSidebarTab() {
	// Avoid doing any of this work on non-Files pages.
	// Public share pages are handled separately via token detection below.
	const shouldBootstrap = (): boolean => {
		try {
			// Unit tests and some Nextcloud entrypoints don't have stable URLs; fall back
			// to detecting the relevant globals.
			const oca = (globalThis as unknown as { OCA?: { Files?: { Sidebar?: unknown }; Viewer?: unknown } }).OCA
			if (oca?.Viewer) return true

			const p = window.location.pathname
			if (p.includes('/apps/files')) return true
			if (p.includes('/apps/viewer')) return true
			if (p.includes('/s/')) return true
			if (p.includes('/index.php/s/')) return true
		} catch { /* */ }
		return false
	}

	if (!shouldBootstrap()) {
		return
	}

	// Share sidebar integration (Files → Sharing tab): per-link override UI.
	// Safe no-op on pages without the sharing sidebar.
	registerShareSidebarConfigUi()

	// Viewer overlay display (drawing overlays): time-synced to playback position.
	initViewerCanvasOverlay()

	// Public share fallback: mount a lightweight sidebar for /s/<token> pages
	const token = extractShareTokenFromUrl(window.location.href)
	if (token) {
		registerPublicShareUI(token).catch(() => {})
		return
	}

	registerInternalAnnotationAction()
	registerOverlayAutoRender()

	// Register synchronously before Files computes the available tabs.
	registerAnnotationsTabOnNewApi()
}

/**
 *
 * @param token
 */
async function registerPublicShareUI(token: string): Promise<void> {
	// Public share pages can execute app scripts before Nextcloud's router/axios are fully ready.
	// Retry a bit so we don't abort mounting just because generateOcsUrl isn't initialized yet.
	let cfg: Awaited<ReturnType<typeof fetchPublicConfig>> | null = null
	{
		const start = Date.now()
		while (Date.now() - start < 5_000) {
			cfg = await fetchPublicConfig(token).catch(() => null)
			if (cfg) break
			await new Promise((resolve) => window.setTimeout(resolve, 250))
		}
	}
	if (!cfg?.enablePublicShareAnnotations) {
		return
	}

	const isViewerOpen = (viewer: HTMLElement | null): boolean => {
		if (!viewer) return false
		if (viewer.getAttribute('aria-hidden') === 'true') return false
		try {
			const s = window.getComputedStyle(viewer)
			if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false
		} catch { /* */ }
		return true
	}

	const waitForPreviewMedia = async (timeoutMs = 7_500): Promise<void> => {
		// "Real" media = an actual <video> or <img> inside a plausible preview container.
		// We prefer this signal over the bare `.viewer__file--active` shell because the
		// shell sometimes mounts before the real element does, which would race the
		// mime inference into image mode for videos.
		const hasRealMedia = () => {
			const candidates: Array<HTMLElement | null> = [
				document.getElementById('viewer'),
				document.getElementById('imgframe'),
				document.getElementById('preview'),
				document.querySelector<HTMLElement>('.publicpreview'),
				document.querySelector<HTMLElement>('#app-content'),
				document.querySelector<HTMLElement>('main'),
			]
			for (const el of candidates) {
				if (!el) continue
				if (el.querySelector('video, img')) return true
			}
			return !!document.querySelector('video, img')
		}
		const hasActiveFileShell = () => !!document.querySelector('.viewer__file.viewer__file--active')

		if (hasRealMedia()) return
		await new Promise<void>((resolve) => {
			let done = false
			let observer: MutationObserver | null = null
			let poller: number | null = null
			let hardTimeout: number | null = null
			let graceTimer: number | null = null

			const finish = () => {
				if (done) return
				done = true
				if (observer) { try { observer.disconnect() } catch { /* */ } }
				if (poller !== null) window.clearInterval(poller)
				if (hardTimeout !== null) window.clearTimeout(hardTimeout)
				if (graceTimer !== null) window.clearTimeout(graceTimer)
				resolve()
			}

			const check = () => {
				if (done) return
				if (hasRealMedia()) {
					finish()
					return
				}
				// If only the active-file shell is up but no <video>/<img> yet, give the
				// Viewer a short grace period to mount the real element. This keeps image
				// previews from blocking on the full timeout while still letting a late
				// <video> win the mime race.
				if (hasActiveFileShell() && graceTimer === null) {
					graceTimer = window.setTimeout(() => {
						graceTimer = null
						finish()
					}, 500)
				}
			}

			if (typeof window.MutationObserver === 'function') {
				observer = new window.MutationObserver(() => check())
				observer.observe(document.body, { childList: true, subtree: true })
			} else {
				poller = window.setInterval(() => check(), 250)
			}
			hardTimeout = window.setTimeout(finish, timeoutMs)
			check()
		})
	}

	const inferPublicShareMime = (): string => {
		// Prefer viewer-scoped media so we don't pick up unrelated page videos/images.
		const viewer = document.getElementById('viewer')
		const candidates: Array<HTMLElement | null> = [
			viewer,
			document.getElementById('imgframe'),
			document.getElementById('preview'),
			document.querySelector<HTMLElement>('.publicpreview'),
			document.querySelector<HTMLElement>('#app-content'),
			document.querySelector<HTMLElement>('main'),
		]

		// Video ALWAYS wins: check every plausible candidate container and the whole
		// document for any <video> element. This runs BEFORE any image fallback so a
		// late-mounting active-file shell can never silently flip a video preview
		// into image mode.
		for (const el of candidates) {
			if (!el) continue
			if (el.querySelector('video')) return 'video/mp4'
		}
		if (document.querySelector('video')) return 'video/mp4'

		// Fall back to image detection only after we've confirmed no <video> exists.
		for (const el of candidates) {
			if (!el) continue
			// Avoid matching random icons within #viewer; prefer explicit viewer content.
			const viewerImg = el.querySelector?.('img.viewer__content')
			if (viewerImg) return 'image/jpeg'
			// Public share preview containers typically contain the actual <img>.
			if (el.id === 'imgframe' || el.id === 'preview' || el.classList.contains('publicpreview')) {
				if (el.querySelector('img')) return 'image/jpeg'
			}
		}

		// Some public-share Viewer builds render the active file without an <img> tag.
		// As a last resort, if the Viewer is open and an active file container exists,
		// treat it as an image so the annotations UI can still mount. Video has already
		// been ruled out above, so this can't mis-classify a video preview.
		if (document.querySelector('.viewer__file.viewer__file--active')) return 'image/jpeg'

		// Unknown / not a supported media preview.
		return ''
	}

	const container = document.createElement('div')
	container.className = 'ma-public-sidebar'
	container.setAttribute('aria-label', tr('Media Annotations sidebar'))

	// On public share pages, Nextcloud often renders the preview inside the Viewer modal (`#viewer`)
	// which uses a focus-trap. If we mount outside that subtree, inputs cannot be typed into.
	const viewer = document.getElementById('viewer') as HTMLElement | null
	let host: HTMLElement = (() => {
		if (!isViewerOpen(viewer)) return document.body
		const modalWrapper = viewer!.querySelector<HTMLElement>('.modal-wrapper')
		return modalWrapper ?? viewer!
	})()

	// Make the Viewer root non-focusable while the drawer is open so inputs can receive
	// real focus (correct highlight) even when Viewer uses a focus-trap.
	let viewerRoot = document.getElementById('viewer') as HTMLElement | null
	let viewerOriginalTabIndex: string | null = viewerRoot?.getAttribute('tabindex') ?? null

	const publicSidebarClassTargets = (): HTMLElement[] => {
		const targets = new Set<HTMLElement>()
		targets.add(document.body)
		if (viewerRoot) targets.add(viewerRoot)
		targets.add(host)
		return Array.from(targets)
	}
	const setPublicSidebarOpenClass = (open: boolean) => {
		for (const el of publicSidebarClassTargets()) {
			el.classList.toggle('ma-public-sidebar-open', open)
		}
	}

	// A Viewer can still be fading in when the public drawer opens. Anchor by
	// DOM ownership, not opacity, and preserve the active draft when reparenting.
	const anchorDrawerToViewer = () => {
		const currentViewer = document.getElementById('viewer')
		if (!currentViewer || currentViewer.getAttribute('aria-hidden') === 'true') return
		const nextHost = currentViewer.querySelector<HTMLElement>('.modal-wrapper') ?? currentViewer
		if (viewerRoot !== currentViewer) {
			viewerRoot = currentViewer
			viewerOriginalTabIndex = currentViewer.getAttribute('tabindex')
		}
		host = nextHost
		if (container.parentElement === host) return
		const focused = document.activeElement instanceof HTMLElement && container.contains(document.activeElement) ? document.activeElement : null
		host.appendChild(container)
		if (container.classList.contains('ma-public-sidebar--open')) {
			setPublicSidebarOpenClass(true)
			viewerRoot.setAttribute('tabindex', '-1')
		}
		focused?.focus({ preventScroll: true })
	}

	const closeBtn = document.createElement('button')
	closeBtn.type = 'button'
	closeBtn.className = 'ma-public-sidebar__close'
	closeBtn.setAttribute('aria-label', tr('Close annotations'))
	closeBtn.title = tr('Close')
	const closeIcon = document.createElement('span')
	closeIcon.className = 'ma-icon icon-close'
	closeIcon.setAttribute('aria-hidden', 'true')
	closeBtn.appendChild(closeIcon)
	closeBtn.addEventListener('click', () => {
		container.classList.remove('ma-public-sidebar--open')
		disposeSidebar(content)
		setPublicSidebarOpenClass(false)
		try {
			if (viewerRoot) {
				if (viewerOriginalTabIndex === null) viewerRoot.removeAttribute('tabindex')
				else viewerRoot.setAttribute('tabindex', viewerOriginalTabIndex)
				// Defensive: strip any `inert` attribute in case a previous build applied it.
				// The current code never sets `inert` (it breaks native <video> controls), but we
				// want to clean up state if users upgrade with the drawer previously opened.
				viewerRoot.removeAttribute('inert')
			}
		} catch { /* */ }
		setOverlayHidden(false)
	})
	container.appendChild(closeBtn)

	const preview = document.createElement('div')
	preview.className = 'ma-public-sidebar__preview'
	preview.setAttribute('aria-hidden', 'true')
	container.appendChild(preview)
	const syncPreview = () => {
		const media = getViewerMedia()
		if (!(media instanceof HTMLImageElement)) {
			preview.style.backgroundImage = ''
			preview.hidden = true
			return
		}
		preview.hidden = false
		const image = `url(${JSON.stringify(media.currentSrc || media.src)})`
		if (preview.style.backgroundImage !== image) preview.style.backgroundImage = image
	}

	const content = document.createElement('div')
	content.className = 'ma-public-sidebar__content'
	container.appendChild(content)

	isolateDrawerEvents(container)

	// Some Viewer builds enforce focus on `#viewer` itself. Keep typing usable by restoring
	// focus to the last input/textarea inside our drawer.
	let lastDrawerField: HTMLInputElement | HTMLTextAreaElement | null = null
	const setPseudoFocus = (field: HTMLInputElement | HTMLTextAreaElement | null) => {
		const prev = container.querySelector<HTMLElement>('.ma-pseudo-focus')
		if (prev) prev.classList.remove('ma-pseudo-focus')
		if (field) field.classList.add('ma-pseudo-focus')
	}
	container.addEventListener('pointerdown', (e) => {
		const t = e.target as HTMLElement | null
		if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) {
			lastDrawerField = t as HTMLInputElement | HTMLTextAreaElement
			setPseudoFocus(lastDrawerField)
		}
	}, { capture: true })
	container.addEventListener('focusin', (e) => {
		const t = e.target as HTMLElement | null
		if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) {
			lastDrawerField = t as HTMLInputElement | HTMLTextAreaElement
			setPseudoFocus(lastDrawerField)
		}
	}, { capture: true })
	// Prefer disabling Viewer interactions while the drawer is open; the CSS class
	// `ma-public-sidebar-open` is applied below and keeps inputs usable without key replay.

	host.appendChild(container)

	// Ensure the preview DOM has had a chance to mount before we infer mimetype.
	await waitForPreviewMedia().catch(() => {})

	const inferredMime = inferPublicShareMime()
	// Some public-share pages (NC 33+) lazily render the preview via JS and may not expose a stable <img>/<video>
	// node early enough for us to infer the type. In that case, still mount with a safe media mimetype so the
	// overlay/drawer exists and the UI can be opened once the preview finishes loading.
	if (inferredMime && !isMediaMime(inferredMime)) {
		return
	}
	const mimetype = inferredMime && isMediaMime(inferredMime) ? inferredMime : 'image/jpeg'
	const fileInfo = { id: 0, mimetype }
	// Debuggable hook (also useful for tests and support).
	container.dataset.maMimetype = fileInfo.mimetype

	const open = () => {
		reopenSidebar = false
		// Public previews mount asynchronously. Resolve the focus-trap host again
		// now, rather than retaining the body chosen before the Viewer existed.
		anchorDrawerToViewer()
		syncPreview()
		container.classList.add('ma-public-sidebar--open')
		setPublicSidebarOpenClass(true)
		setOverlayHidden(true)
		try {
			// Keep tabindex=-1 on the Viewer root so it cannot steal sequential focus
			// via Tab. We deliberately do NOT set `inert` here: `inert` removes the
			// entire Viewer subtree (including the <video> and its native controls)
			// from hit-testing and the a11y tree, which would disable play/pause,
			// seek, volume, and fullscreen on the player. Focus theft from Viewer's
			// focus-trap is handled via the `lastDrawerField` + `focusin` logic below.
			viewerRoot?.setAttribute('tabindex', '-1')
		} catch { /* */ }

		// Re-infer the mimetype at mount time. The Viewer can mount the <video> element
		// after our initial mime inference ran (common on NC 33 public shares), so
		// checking again right before `mountSidebar` lets a late-arriving <video> flip
		// the sidebar into video mode so timestamp chips render correctly.
		const remimed = inferPublicShareMime()
		const resolvedMime = remimed && isMediaMime(remimed) ? remimed : fileInfo.mimetype
		const fileInfoForMount = resolvedMime === fileInfo.mimetype
			? fileInfo
			: { ...fileInfo, mimetype: resolvedMime }
		container.dataset.maMimetype = fileInfoForMount.mimetype

		mountSidebar(content, fileInfoForMount, { shareToken: token, canModerateAnnotations: !!cfg?.canModerateAnnotations }).catch(() => {})

		// Focus the first field for usability (and to anchor the focus-hold logic).
		window.setTimeout(() => {
			const first = container.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
			if (first) {
				lastDrawerField = first
				setPseudoFocus(first)
				try { first.focus({ preventScroll: true }) } catch { /* */ }
			}
		}, 0)
	}

	const openAnnotations = () => {
		if (!isDetailOpen()) {
			// Reuse Nextcloud's file action so its Viewer opens before mounting the drawer.
			const fileAction = document.querySelector<HTMLButtonElement>('button.files-list__row-name-link')
			if (fileAction) {
				reopenSidebar = true
				fileAction.click()
				return
			}
		}
		open()
	}
	const renderButton = () => renderOverlayButton({
		fileInfo,
		openSidebar: openAnnotations,
		shareToken: token,
		publicShare: true,
	})
		.then(() => setOverlayHidden(container.classList.contains('ma-public-sidebar--open')))
		.catch(() => {})

	// Tear down UI when the public share "detail view" is closed.
	const hasPreviewMedia = (): boolean => {
		if (document.querySelector('.viewer__file.viewer__file--active')) return true
		return !!document.querySelector([
			'#imgframe video', '#imgframe img',
			'#preview video', '#preview img',
			'.publicpreview video', '.publicpreview img',
			'#app-content video', 'main video',
		].join(','))
	}
	const hasDetailQueryFlag = (): boolean => {
		// Nextcloud public share pages use slightly different query params depending on
		// version/app: some toggle `openfile=true`, others `opendetails=true`.
		// We treat both as a "detail view is open" hint so the overlay button can render,
		// but we keep it hidden in the folder overview (no flag).
		try {
			const u = new URL(window.location.href)
			const openfile = u.searchParams.get('openfile')
			if (openfile === 'true') return true
			const opendetails = u.searchParams.get('opendetails')
			if (opendetails === 'true') return true
		} catch { /* */ }
		return false
	}
	const isDetailOpen = (): boolean => {
		// Prefer query param flags over computed-style checks (which can flap during transitions).
		if (hasDetailQueryFlag()) return true
		const v = document.getElementById('viewer') as HTMLElement | null
		if (v) return isViewerOpen(v)
		return hasPreviewMedia()
	}

	// Avoid MutationObserver-based teardown (Viewer DOM mutates heavily and can flap).
	let wasOpen = isDetailOpen()
	let reopenSidebar = false
	registerPublicAnnotationAction(token, openAnnotations)
	renderButton()
	const hasActiveViewerMedia = () => !!document.querySelector('#viewer .viewer__file--active video, #viewer .viewer__file--active img')
	const syncOpenState = (nowOpen: boolean) => {
		// Closing the media restores the overview count without attaching it to a thumbnail.
		if (!nowOpen) {
			reopenSidebar = container.classList.contains('ma-public-sidebar--open')
			try { container.classList.remove('ma-public-sidebar--open'); disposeSidebar(content) } catch { /* */ }
			try { setPublicSidebarOpenClass(false) } catch { /* */ }
			try {
				if (viewerRoot) {
					if (viewerOriginalTabIndex === null) viewerRoot.removeAttribute('tabindex')
					else viewerRoot.setAttribute('tabindex', viewerOriginalTabIndex)
					// Defensive: strip any `inert` left over from a previous build.
					viewerRoot.removeAttribute('inert')
				}
			} catch { /* */ }
			try { setOverlayHidden(false) } catch { /* */ }
			try { renderButton() } catch { /* */ }
			return
		}
		// Detail view is open: make sure the overlay is rendered (it will upgrade from centered
		// fixed fallback to anchored placement once the media container has layout).
		try { renderButton() } catch { /* */ }
		if (reopenSidebar && hasActiveViewerMedia()) open()
	}
	const checkClose = () => {
		const nowOpen = isDetailOpen()
		if (nowOpen) {
			// The Viewer shell precedes its video/image; wait before inferring the media type.
			if (reopenSidebar && !container.classList.contains('ma-public-sidebar--open') && hasActiveViewerMedia()) open()
			if (container.classList.contains('ma-public-sidebar--open')) anchorDrawerToViewer()
			syncPreview()
		}
		if (wasOpen !== nowOpen) {
			syncOpenState(nowOpen)
		} else if (nowOpen) {
			// Viewer can mount/recreate after URL flags already report an open file.
			// Re-anchor only when needed; do not refetch the badge on every poll.
			const active = document.querySelector('#viewer .viewer__file--active')
			const buttonParent = document.querySelector('.ma-overlay')?.parentElement
			if (!buttonParent || (active && buttonParent !== active)) renderButton()
			if (!container.isConnected && container.classList.contains('ma-public-sidebar--open')) open()
		} else if (!document.querySelector('.ma-overlay') && !document.querySelector('.ma-public-file-action')) {
			renderButton()
		}
		wasOpen = nowOpen
	}
	window.addEventListener('popstate', checkClose)
	const detailTimer = window.setInterval(checkClose, 500)
	document.addEventListener('fullscreenchange', () => {
		clearOverlayButton()
		renderButton()
	})
	window.addEventListener('pagehide', () => {
		window.clearInterval(detailTimer)
		window.removeEventListener('popstate', checkClose)
		disposeSidebar(content)
	}, { once: true })

	// Discoverability: auto-open the drawer once per token (session-scoped).
	try {
		const key = `ma_public_autopen_${token}`
		if (!window.sessionStorage.getItem(key)) {
			window.sessionStorage.setItem(key, '1')
			// Only auto-open when the detail view is open; never in folder overview.
			window.setTimeout(() => {
				if (isDetailOpen()) open()
			}, 450)
		}
	} catch {
		// ignore (sessionStorage may be blocked)
	}

}

if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', registerSidebarTab)
} else {
	registerSidebarTab()
}
