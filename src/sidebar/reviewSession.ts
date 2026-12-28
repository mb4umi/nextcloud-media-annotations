import type { AnnotationsResponse, MediaStatusRecord, PublicAnnotationsResponse } from '../types'
import type { AnnotationViewMode } from './annotationData'
import { createRefreshQueue } from './refreshQueue'
import { startReviewPolling } from './reviewPolling'
import { createThreadDrafts, type ThreadDrafts } from './threadDrafts'

type Selection = { mode: AnnotationViewMode; version?: string }
type Review = { isPublic: false; annotations: AnnotationsResponse; status: MediaStatusRecord }
	| { isPublic: true; annotations: PublicAnnotationsResponse; status: PublicAnnotationsResponse['review'] | null }

export type ReviewSnapshot = Review & {
	version: string
	mode: AnnotationViewMode
	archive: boolean
	viewerChanged: boolean
	drafts: ThreadDrafts
}

type Options = {
	signal: AbortSignal
	read: (selection: Selection) => Promise<Review>
	canPoll: () => boolean
	render: (snapshot: ReviewSnapshot, preserveScroll: boolean) => void
	onLoading: () => void
	onFailure: () => void
	onReplaced: () => void
}

/** One revision pin per Viewer mount. Only a coherent, still requested read may publish. */
export function createReviewSession({ signal, read, canPoll, render, onLoading, onFailure, onReplaced }: Options) {
	const drafts = new Map<string, ThreadDrafts>()
	let selection: Selection = { mode: 'open' }
	let viewerVersion: string | undefined
	let previous = ''
	let polling: AbortController | undefined
	let pending = false
	let replaced = false
	let generation = 0

	const load = async (preserveScroll: boolean, background = false) => {
		const request = generation
		const requested = selection
		const obsolete = () => signal.aborted || request !== generation || replaced
		try {
			const review = await read(requested)
			if (obsolete() || (background && (!canPoll() || document.visibilityState === 'hidden'))) return
			const version = review.annotations.mediaVersion
			const current = review.isPublic ? version : review.annotations.currentVersion
			if (!version || (review.status?.mediaVersion && review.status.mediaVersion !== version)
				|| (!review.isPublic && ((requested.version && requested.version !== version)
					|| (review.status?.currentVersion && review.status.currentVersion !== current)))) {
				throw new Error('Inconsistent review revisions')
			}
			const viewerChanged = !!viewerVersion && !!current && current !== viewerVersion
			if (review.isPublic && viewerChanged) {
				replaced = true
				polling?.abort()
				onReplaced()
				return
			}
			const fingerprint = JSON.stringify(review)
			if (background && fingerprint === previous) return
			viewerVersion ??= version
			selection = { ...requested, version }
			const threadDrafts = drafts.get(version) ?? createThreadDrafts()
			drafts.set(version, threadDrafts)
			render({
				...review,
				version,
				mode: selection.mode,
				drafts: threadDrafts,
				archive: viewerChanged || (!!current && version !== current),
				viewerChanged,
			}, preserveScroll)
			previous = fingerprint
			if (!polling) {
				polling = new AbortController()
				startReviewPolling(poll, polling.signal)
			}
		} catch (error) {
			if (obsolete()) return
			if (!background) {
				previous = ''
				onFailure()
			}
			throw error
		} finally {
			if (!background && request === generation) pending = false
		}
	}
	const poll = async () => {
		if (!pending && !replaced && canPoll()) await load(true, true)
	}
	const queue = createRefreshQueue(load)
	signal.addEventListener('abort', () => {
		polling?.abort()
		queue.dispose()
	}, { once: true })

	return {
		refresh({ mode, version, preserveScroll = false }: Partial<Selection> & { preserveScroll?: boolean } = {}) {
			if (signal.aborted || replaced) return Promise.resolve()
			selection = { mode: mode ?? selection.mode, version: version ?? selection.version }
			generation++
			pending = true
			onLoading()
			return queue.request(preserveScroll)
		},
	}
}
