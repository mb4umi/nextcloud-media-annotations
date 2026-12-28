import { tr } from '../services/i18n'
import { emit } from '@nextcloud/event-bus'
import { el } from './dom'
import { showGuestNameHint } from './guestNameFeedback'
import { isolateDrawerEvents } from './drawerEvents'
import { createToastHost, confirmInSidebar } from './feedback'
import { createReviewSession, type ReviewSnapshot } from './reviewSession'
import { getStoredGuestAuthorName, setStoredGuestAuthorName, storeDeleteSecret, buildFilterRow, renderThreads } from './sidebarView'
import type { AnnotationData } from '../types'
import { formatTimestamp, isVideoMime } from '../types'
import {
	fetchAnnotations,
	fetchPublicAnnotations,
	createAnnotation,
	createPublicAnnotation,
} from '../services/annotationApi'
import { fetchStatus } from '../services/statusApi'
import { createMediaNavigator, getCurrentTimestampMs, onTimeUpdate, getVideoElement, onPlaybackTimestampMs } from '../services/playerSync'
import { updateOverlayBadge } from './overlayButton'
import { type AnnotationViewMode } from './annotationData'
import { handleTextareaSubmitKeydown } from './commentBehavior'
import { getNumericFileId } from './viewerInfo'
import { renderReviewHeader } from './reviewHeader'
import { startVideoModePoll } from './videoModePoll'
import { startDrawingSession } from '../overlays/drawingSession'
import type { OverlayTool } from '../overlays/overlayData'
import { parseOverlayData, stringifyOverlayData } from '../overlays/overlayData'
import { emitOverlayClear, emitOverlaySet } from '../overlays/overlayBus'
import { commentValidation } from './commentValidation'

type MaSidebarContainer = HTMLElement & {
	__maDispose?: (() => void) | undefined
	__maTimeUnsub?: (() => void) | undefined
	__maOverlayTimeUnsub?: (() => void) | undefined
	__maVideoPollUnsub?: (() => void) | undefined
}

/**
 *
 * @param container
 */
export function disposeSidebar(container: HTMLElement): void {
	(container as MaSidebarContainer).__maDispose?.()
}

/**
 * Mount the Media Annotations sidebar.
 *
 * @param container Sidebar container
 * @param fileInfo Viewer file info
 * @param opts Mount options
 * @param opts.filePath Absolute Files path for opening the Viewer from the folder list
 * @param opts.shareToken Share token
 * @param opts.canModerateAnnotations Allow deletions
 */
export async function mountSidebar(container: HTMLElement, fileInfo: unknown, opts?: { filePath?: string; shareToken?: string | null; canModerateAnnotations?: boolean }) {
	const c = container as MaSidebarContainer
	disposeSidebar(c)
	let disposed = false
	// Dismiss toolbar popovers without interfering with the Viewer event guard.

	const abortController = new AbortController()
	document.addEventListener('click', (event) => {
		for (const menu of c.querySelectorAll<HTMLDetailsElement>('.ma-review-menu[open]')) {
			if (!menu.contains(event.target as Node)) menu.open = false
		}
	}, { capture: true, signal: abortController.signal })
	c.addEventListener('keydown', (event) => {
		if (event.key !== 'Escape') return
		const menu = c.querySelector<HTMLDetailsElement>('.ma-review-menu[open]')
		if (!menu) return
		event.preventDefault()
		event.stopPropagation()
		menu.open = false
		menu.querySelector<HTMLElement>('summary')?.focus()
	}, { signal: abortController.signal })
	isolateDrawerEvents(c, abortController.signal)
	let currentAnnotations: AnnotationData | null = null
	let writableVersion: string | undefined
	c.__maDispose = () => {
		disposed = true
		abortController.abort()
		for (const key of ['__maTimeUnsub', '__maOverlayTimeUnsub', '__maVideoPollUnsub'] as const) {
			c[key]?.()
			c[key] = undefined
		}
		c.__maDispose = undefined
		emitOverlayClear()
	}
	c.innerHTML = ''
	c.classList.add('ma-sidebar')
	if (document.getElementById('viewer') && !opts?.shareToken) {
		// Viewer may mount after the Files sidebar-open event. Explicitly include
		// this tab in its supported focus scope before exposing interactive controls.
		emit('viewer:trapElements:changed', c)
	}

	const f = fileInfo as { mimetype?: unknown; mime?: unknown } | null
	const fileId = getNumericFileId(fileInfo)
	const mime = typeof f?.mimetype === 'string' ? f.mimetype : (typeof f?.mime === 'string' ? f.mime : '')
	let isVideo = isVideoMime(mime)
	const shareToken = opts?.shareToken ?? null
	const isPublic = !!shareToken
	const canModerateAnnotations = !!opts?.canModerateAnnotations

	const toast = createToastHost(c)
	const confirm = (p: { title: string; message: string; confirmLabel: string }) => confirmInSidebar(c, p, abortController.signal)

	if (!isPublic && !fileId) {
		const msg = el('div', 'ma-sidebar__empty')
		msg.textContent = tr('Select a media file to see annotations.')
		c.appendChild(msg)
		return
	}

	// Public shares can mis-report the mimetype; use the presence of a playable <video>
	// on the page as a fallback so timestamp comments still work.
	// Important: never treat real images as video (some pages contain unrelated <video> tags).
	if (!mime.startsWith('image/')) {
		isVideo = isVideo || !!getVideoElement()
	}

	const scrollPane = el('div', 'ma-sidebar__scroll')
	const header = el('div', 'ma-sidebar__header')
	c.appendChild(scrollPane)

	const filterRow = buildFilterRow({
		mode: 'open',
		showDeleted: !isPublic,
		onChangeMode: (m) => {
			threadsRoot.replaceChildren()
			refresh({ mode: m }).catch(() => {})
		},
	})
	const threadsRoot = el('div', 'ma-sidebar__threads')
	scrollPane.append(header, filterRow, threadsRoot)
	let previousScrollTop = 0
	scrollPane.addEventListener('scroll', () => {
		// Clamp Safari's rubber-band overscroll before comparing positions.
		const maxScrollTop = Math.max(0, scrollPane.scrollHeight - scrollPane.clientHeight)
		const scrollTop = Math.max(0, Math.min(scrollPane.scrollTop, maxScrollTop))
		if (scrollTop === previousScrollTop) return
		scrollPane.classList.toggle('ma-sidebar__scroll--down', scrollTop > previousScrollTop)
		previousScrollTop = scrollTop
	}, { passive: true, signal: abortController.signal })
	// Single source of truth for which root annotation is pinned (click-selected).
	let selectedOverlayRootId: number | null = null
	const overlayState = {
		get selectedRootId() { return selectedOverlayRootId },
		setSelectedRootId(id: number | null) {
			if (disposed) return
			selectedOverlayRootId = id
			for (const thread of threadsRoot.querySelectorAll<HTMLElement>('.ma-thread')) {
				thread.classList.toggle('ma-thread--selected', thread.dataset.annotationId === String(id))
			}
			if (pendingOverlayData !== null || drawingInProgress) return
			const data = currentAnnotations?.annotations.find((annotation) => annotation.id === id)?.overlayData
			if (data) emitOverlaySet(data)
			else emitOverlayClear()
		},
	}
	threadsRoot.addEventListener('click', (e) => {
		const t = e.target as HTMLElement | null
		if (!t?.closest?.('.ma-thread')) {
			overlayState.setSelectedRootId(null)
		}
	})

	const composer = el('div', 'ma-new-comment')
	composer.hidden = true

	let guestNameInput: HTMLInputElement | null = null
	if (isPublic) {
		const existingName = getStoredGuestAuthorName(shareToken!).trim()
		const nameRow = el('div', 'ma-new-comment__guest')
		const label = el('label', 'ma-new-comment__guest-label')
		label.textContent = tr('Your name')
		const inp = el('input', 'ma-new-comment__guest-input') as HTMLInputElement
		inp.setAttribute('aria-label', tr('Your name'))
		inp.type = 'text'
		inp.autocomplete = 'name'
		inp.placeholder = tr('Enter your name…')
		inp.maxLength = 255
		if (existingName) {
			inp.value = existingName
		}

		nameRow.append(label, inp)
		guestNameInput = inp
		composer.appendChild(nameRow)
	}

	const input = el('textarea', 'ma-new-comment__input') as HTMLTextAreaElement
	const inputLabel = tr('Add a comment…')
	input.setAttribute('aria-label', inputLabel)
	input.rows = 3
	const navigate = createMediaNavigator(opts?.filePath, abortController.signal)
	let annotating: HTMLVideoElement | null = null
	const restorePlayer = () => {
		annotating?.classList.remove('ma-annotating')
		annotating?.removeEventListener('play', restorePlayer)
		annotating = null
	}
	const pauseForComment = () => {
		if (!isVideo || (!isPublic && !document.getElementById('viewer'))) return
		const video = getVideoElement()
		if (!video) return
		if (!video.paused) video.pause()
		if (annotating === video) return
		restorePlayer()
		annotating = video
		video.classList.add('ma-annotating')
		video.addEventListener('play', restorePlayer)
	}
	input.addEventListener('focus', pauseForComment, { signal: abortController.signal })
	input.addEventListener('click', pauseForComment, { signal: abortController.signal })
	input.addEventListener('blur', restorePlayer)
	abortController.signal.addEventListener('abort', restorePlayer, { once: true })
	const validation = commentValidation(input)
	const actions = el('div', 'ma-new-comment__actions')

	// --- Drawing tools ---
	let pendingOverlayData: string | null = null
	let drawingInProgress = false

	const toolsRow = el('div', 'ma-draw-tools')

	const syncDrawState = (activeBtn: HTMLButtonElement | null) => {
		for (const btn of toolsRow.querySelectorAll<HTMLButtonElement>('.ma-draw-tool-btn')) {
			btn.classList.toggle('has-drawing', btn === activeBtn)
		}
		if (pendingOverlayData !== null) {
			emitOverlaySet(pendingOverlayData)
		}
	}

	const toolDefs: { tool: OverlayTool; title: string; svg: string }[] = [
		{
			tool: 'point',
			title: tr('Draw point'),
			svg: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="2.8" fill="currentColor"/><circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5"/></svg>',
		},
		{
			tool: 'rect',
			title: tr('Draw rectangle'),
			svg: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="4" width="12" height="8" rx="1.5" stroke="currentColor" stroke-width="1.5"/></svg>',
		},
		{
			tool: 'freehand',
			title: tr('Draw freehand'),
			svg: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2 13 C3 11 5 9 7 8 C9 7 10 8.5 12 7 C13.5 5.5 14 4 14 3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="2.5" cy="13.5" r="1.5" fill="currentColor"/></svg>',
		},
	]
	for (const def of toolDefs) {
		const btn = el('button', 'ma-draw-tool-btn') as HTMLButtonElement
		btn.type = 'button'
		btn.title = def.title
		btn.setAttribute('aria-label', def.title)
		btn.innerHTML = def.svg
		btn.addEventListener('click', async () => {
			if (!writableVersion || disposed) return
			// Clicking the highlighted button clears the drawing.
			if (btn.classList.contains('has-drawing')) {
				pendingOverlayData = null
				emitOverlayClear()
				syncDrawState(null)
				return
			}
			if (drawingInProgress) return
			const video = isVideo ? getVideoElement() : null
			const frameTimeMs = isVideo ? getCurrentTimestampMs() : null
			if (isVideo && (!video || !video.paused)) {
				toast.show(tr('Pause the video to draw an overlay.'), { variant: 'neutral' })
				return
			}
			drawingInProgress = true
			btn.classList.add('is-active')
			try {
				const overlay = await startDrawingSession({ tool: def.tool, frameTimeMs, signal: abortController.signal })
				if (overlay && !disposed) {
					pendingOverlayData = stringifyOverlayData(overlay)
					syncDrawState(btn)
				}
			} finally {
				drawingInProgress = false
				btn.classList.remove('is-active')
			}
		})
		toolsRow.appendChild(btn)
	}

	const submit = el('button', 'ma-btn primary ma-new-comment__submit') as HTMLButtonElement
	submit.type = 'button'
	submit.title = tr('Comment')
	submit.setAttribute('aria-label', submit.title)
	submit.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 5v7a2 2 0 0 1-2 2H4m5-5-5 5 5 5"/></svg>'
	const thumbsUp = el('button', 'ma-btn ma-thumbs-up') as HTMLButtonElement
	thumbsUp.type = 'button'
	thumbsUp.textContent = '👍🏻'
	thumbsUp.title = tr('Thumbs up')
	thumbsUp.setAttribute('aria-label', tr('Thumbs up'))
	toolsRow.appendChild(thumbsUp)
	actions.appendChild(toolsRow)
	const field = el('div', 'ma-new-comment__field')
	field.append(input, submit)
	composer.append(field, validation.error, actions)
	c.appendChild(composer)

	const updateComposerTimestamp = (ms: number | null) => {
		const prompt = tr('Comment at {time}', { time: formatTimestamp(ms ?? 0) })
		if (input.placeholder === prompt) return
		input.placeholder = prompt
		input.setAttribute('aria-description', prompt)
	}

	if (isVideo) {
		updateComposerTimestamp(getCurrentTimestampMs())
		c.__maTimeUnsub = onTimeUpdate(updateComposerTimestamp)
	} else {
		input.placeholder = inputLabel
	}

	type OverlayFrame = { frameTimeMs: number; overlayData: string }
	let overlayFrames: OverlayFrame[] = []
	let activeOverlay: string | null = null
	const enterToleranceMs = 250
	const exitToleranceMs = 350

	const syncOverlayForTime = (nowMs: number | null) => {
		if (disposed || pendingOverlayData !== null || drawingInProgress) return
		if (!isVideo || nowMs == null || !overlayFrames.length) {
			if (activeOverlay !== null) {
				activeOverlay = null
				emitOverlayClear()
			}
			return
		}

		// Binary search to find nearest frame time.
		let lo = 0
		let hi = overlayFrames.length - 1
		while (lo <= hi) {
			const mid = (lo + hi) >> 1
			const t = overlayFrames[mid].frameTimeMs
			if (t < nowMs) lo = mid + 1
			else if (t > nowMs) hi = mid - 1
			else {
				lo = mid
				hi = mid
				break
			}
		}

		const candidates: OverlayFrame[] = []
		if (hi >= 0 && hi < overlayFrames.length) candidates.push(overlayFrames[hi])
		if (lo >= 0 && lo < overlayFrames.length) candidates.push(overlayFrames[lo])
		if (!candidates.length) {
			if (activeOverlay !== null) {
				activeOverlay = null
				emitOverlayClear()
			}
			return
		}

		let best: OverlayFrame | null = null
		let bestDelta = Number.POSITIVE_INFINITY
		for (const cand of candidates) {
			const d = Math.abs(nowMs - cand.frameTimeMs)
			if (d < bestDelta) {
				best = cand
				bestDelta = d
			}
		}

		if (best === null) return

		const tol = activeOverlay ? exitToleranceMs : enterToleranceMs
		if (bestDelta <= tol) {
			if (activeOverlay !== best.overlayData) {
				activeOverlay = best.overlayData
				emitOverlaySet(best.overlayData)
			}
		} else if (activeOverlay !== null) {
			activeOverlay = null
			emitOverlayClear()
		}
	}

	const guestName = () => {
		const name = guestNameInput?.value.trim() ?? ''
		if (!name) showGuestNameHint(c)
		return name
	}

	const loadReview = async ({ mode, version }: { mode: AnnotationViewMode; version?: string }) => {
		if (shareToken) {
			const annotations = await fetchPublicAnnotations(shareToken)
			return { annotations, status: annotations.review ?? null, isPublic: true } as const
		}
		const [status, annotations] = await Promise.all([
			fetchStatus(fileId, version),
			fetchAnnotations(fileId, mode === 'deleted', undefined, version),
		])
		return { annotations, status, isPublic: false } as const
	}

	const clearReview = () => {
		writableVersion = undefined
		composer.hidden = true
		currentAnnotations = null
		overlayFrames = []
		activeOverlay = null
		selectedOverlayRootId = null
		emitOverlayClear()
		header.querySelectorAll(':scope > :not(.ma-review-versions)').forEach(element => element.remove())
		threadsRoot.replaceChildren()
	}

	const renderReview = (response: ReviewSnapshot) => {
		const { annotations, mode, version: selectedVersion, archive, drafts } = response
		const { canWrite, currentUserId } = response.isPublic ? {} : response.annotations
		currentAnnotations = annotations
		if (!isPublic) document.dispatchEvent(new Event('mediaannotations:changed'))
		updateOverlayBadge(annotations)

		renderReviewHeader(header, response, {
			fileId,
			isVideo,
			signal: abortController.signal,
			toast,
			confirm,
			refresh: () => refresh({ preserveScroll: true }).catch(() => {}),
			selectVersion: (version) => {
				clearReview()
				refresh({ version }).catch(() => {})
			},
		})
		composer.hidden = archive || (!isPublic && canWrite === false)
		writableVersion = composer.hidden ? undefined : selectedVersion
		if (writableVersion && pendingOverlayData) emitOverlaySet(pendingOverlayData)

		renderThreads(threadsRoot, annotations, isVideo, { navigate, mode, isPublic, fileId, shareToken, canModerateAnnotations, signal: abortController.signal, currentUserId, readOnly: archive, mediaVersion: selectedVersion, canWrite, drafts, guestName }, refreshAfterWrite, toast, confirm, overlayState)

		threadsRoot.setAttribute('aria-busy', 'false')

		// Build overlay index for time-driven display (video only).
		overlayFrames = []
		if (archive) { activeOverlay = null; emitOverlayClear() }
		if (isVideo && !archive) {
			for (const ann of annotations.annotations) {
				if (ann.status === 'deleted' || typeof ann.overlayData !== 'string' || ann.overlayData.trim() === '') continue
				const parsed = parseOverlayData(ann.overlayData)
				const frame = (parsed?.frameTimeMs ?? ann.timestampMs)
				if (typeof frame === 'number' && Number.isFinite(frame)) {
					overlayFrames.push({ frameTimeMs: frame, overlayData: ann.overlayData })
				}
			}
			overlayFrames.sort((a, b) => a.frameTimeMs - b.frameTimeMs)
			// Resync immediately after refresh so seek-to-comment shows the overlay without hover.
			syncOverlayForTime(getCurrentTimestampMs())
		}
	}

	const session = createReviewSession({
		signal: abortController.signal,
		read: loadReview,
		canPoll: () => c.isConnected && !c.closest('[hidden]') && !drawingInProgress && !pendingOverlayData
			&& !(c.contains(document.activeElement) && document.activeElement?.matches('input, textarea, select'))
			&& !c.querySelector('.ma-comment-edit, .ma-reply--open, [role="alertdialog"], [role="dialog"], details[open]')
			&& !Array.from(c.querySelectorAll('textarea')).some(area => area.value.trim()),
		render: (review, preserveScroll) => {
			const prevTop = scrollPane.scrollTop
			const wasAtBottom = prevTop > 0 && prevTop + scrollPane.clientHeight >= scrollPane.scrollHeight - 2
			renderReview(review)
			if (!preserveScroll) return
			const maxTop = Math.max(0, scrollPane.scrollHeight - scrollPane.clientHeight)
			scrollPane.scrollTop = wasAtBottom ? maxTop : Math.min(prevTop, maxTop)
			previousScrollTop = scrollPane.scrollTop
			if (previousScrollTop === 0) scrollPane.classList.remove('ma-sidebar__scroll--down')
		},
		onLoading: () => {
			threadsRoot.setAttribute('aria-busy', 'true')
			if (!currentAnnotations) {
				const loading = el('div', 'ma-sidebar__empty')
				loading.textContent = tr('Loading…')
				threadsRoot.replaceChildren(loading)
			}
		},
		onFailure: () => {
			const message = el('div', 'ma-sidebar__empty')
			message.setAttribute('role', 'alert')
			message.textContent = tr('Unable to load annotations.')
			const retry = el('button', 'ma-btn')
			retry.textContent = tr('Try again')
			retry.addEventListener('click', () => { refresh().catch(() => {}) })
			threadsRoot.replaceChildren(message, retry)
			threadsRoot.setAttribute('aria-busy', 'false')
		},
		onReplaced: () => {
			clearReview()
			filterRow.hidden = true
			c.__maVideoPollUnsub?.()
			const notice = el('p', 'ma-review-notice')
			notice.setAttribute('role', 'alert')
			notice.textContent = tr('The file version changed. Reopen the file before continuing the review.')
			threadsRoot.replaceChildren(notice)
			threadsRoot.setAttribute('aria-busy', 'false')
		},
	})
	const refresh = session.refresh
	// A successful write stays successful if the following read needs a retry.
	const refreshAfterWrite = (preserveScroll = true) => refresh({ preserveScroll }).catch(() => {
		if (!disposed) toast.show(tr('Changes saved. Retry loading to see them.'), { variant: 'neutral' })
	})

	c.__maOverlayTimeUnsub = isVideo ? onPlaybackTimestampMs((ms) => syncOverlayForTime(ms)) : undefined

	// Late-arriving <video> upgrade: on public-share pages the Viewer sometimes mounts
	// the <video> element AFTER `mountSidebar` has already run (especially when the
	// drawer auto-opens via the discoverability timer). When that happens the initial
	// `isVideo` is false and timestamps never appear. Poll briefly for `getVideoElement`
	// becoming truthy and, when it does, upgrade the sidebar to video mode by wiring up
	// the time-update + overlay-time subscriptions, updating the composer
	// placeholder, and re-rendering the threads list so timestamp chips / seekable
	// cards render. This is opportunistic: for true photos a <video> never appears and
	// the poll simply times out without changing anything.
	const upgradeToVideoMode = () => {
		if (disposed || isVideo) return
		isVideo = true

		// Replace any prior subscriptions (they should be unset since we just flipped
		// from image mode, but be defensive to avoid leaks).
		const prevTime = c.__maTimeUnsub
		if (typeof prevTime === 'function') prevTime()
		c.__maTimeUnsub = undefined
		const prevOverlay = c.__maOverlayTimeUnsub
		if (typeof prevOverlay === 'function') prevOverlay()
		c.__maOverlayTimeUnsub = undefined

		updateComposerTimestamp(getCurrentTimestampMs())
		c.__maTimeUnsub = onTimeUpdate(updateComposerTimestamp)
		c.__maOverlayTimeUnsub = onPlaybackTimestampMs((ms) => syncOverlayForTime(ms))

		// Re-render threads so timestamp chips and seekable cards appear.
		refresh().catch(() => {})
	}

	if (isPublic && !isVideo) {
		// ~8s bounded window: long enough for NC 33 Viewer builds that mount the
		// <video> asynchronously after opening the drawer, short enough that pure
		// image previews don't keep a timer alive for the session lifetime.
		// onStop drops the stale stopper so a re-mount never calls into a dead poller.
		c.__maVideoPollUnsub = startVideoModePoll({
			hasVideo: () => !!getVideoElement(),
			onUpgrade: upgradeToVideoMode,
			onStop: () => { c.__maVideoPollUnsub = undefined },
			intervalMs: 500,
			maxWaitMs: 8_000,
		})
	}

	// Keep Enter local to the comment box: Enter submits, Shift+Enter inserts a newline.
	input.addEventListener('keydown', (e) => {
		handleTextareaSubmitKeydown(e, () => submit.click())
	}, { capture: true })

	const saveComment = async (quickThumb = false) => {
		if (submit.disabled || !writableVersion || disposed || drawingInProgress) return
		const selectedVersion = writableVersion
		const submittedText = input.value
		if (!quickThumb && !validation.validate()) return
		const txt = quickThumb ? '👍🏻' : input.value.trim()
		if (!txt) return
		const overlayData = quickThumb ? null : pendingOverlayData
		const ts = isVideo ? (parseOverlayData(overlayData)?.frameTimeMs ?? getCurrentTimestampMs()) : null
		submit.disabled = true
		thumbsUp.disabled = true
		try {
			if (isPublic) {
				const author = guestName()
				if (!author) return
				setStoredGuestAuthorName(shareToken!, author)
				const created = await createPublicAnnotation(shareToken!, { content: txt, timestampMs: ts, authorName: author, overlayData, mediaVersion: selectedVersion })
				if (created?.deleteSecret) {
					storeDeleteSecret(shareToken!, created.id, created.deleteSecret)
				}
			} else {
				await createAnnotation({ fileId, content: txt, timestampMs: ts, overlayData, mediaVersion: selectedVersion })
			}
			if (disposed) return
			if (!quickThumb && input.value === submittedText) {
				input.value = ''
				validation.clear()
			}
			if (!quickThumb && pendingOverlayData === overlayData) {
				pendingOverlayData = null
				emitOverlayClear()
				syncDrawState(null)
			}
			await refreshAfterWrite(false)
		} catch {
			if (!disposed) {
				if (quickThumb) toast.show(tr('Unable to save changes. Please try again.'), { variant: 'danger' })
				else validation.show(tr('Unable to save changes. Please try again.'))
			}
		} finally {
			submit.disabled = false
			thumbsUp.disabled = false
		}
	}
	submit.addEventListener('click', async () => { await saveComment() })
	thumbsUp.addEventListener('click', async () => { await saveComment(true) })

	await refresh()
}
