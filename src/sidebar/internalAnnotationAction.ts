import { getSidebar, registerFileAction } from '@nextcloud/files'
import { fetchFolderReviews } from '../services/statusApi'
import { MEDIA_STATUS_LABELS, isMediaMime } from '../types'
import { tr } from '../services/i18n'

const commentIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2Z"/><path d="M7 8h10M7 12h7"/></svg>'

/** Native Files row summary, sharing one request across a folder's media rows. */
export function registerInternalAnnotationAction(): void {
	const requests = new Map<number, ReturnType<typeof fetchFolderReviews>>()
	const refreshers = new Set<() => void>()
	document.addEventListener('mediaannotations:changed', () => {
		requests.clear()
		for (const refresh of refreshers) refresh()
	})
	registerFileAction({
		id: 'mediaannotations-review-summary',
		displayName: () => tr('Annotations'),
		iconSvgInline: () => commentIcon,
		enabled: ({ nodes }) => nodes.length === 1 && isMediaMime(nodes[0]!.mime ?? ''),
		exec: async ({ nodes }) => { getSidebar().open(nodes[0], 'mediaannotations'); return null },
		order: 9,
		renderInline: async ({ nodes, folder }) => {
			const summary = document.createElement('button')
			summary.type = 'button'
			summary.className = 'ma-file-summary'
			summary.addEventListener('click', event => {
				event.stopPropagation()
				getSidebar().open(nodes[0], 'mediaannotations')
			})
			const folderId = folder.fileid
			if (!folderId) return null
			const refresh = async () => {
				if (!summary.isConnected) { refreshers.delete(refresh); return }
				await load()
			}
			const load = async () => {
				try {
					if (!requests.has(folderId)) requests.set(folderId, fetchFolderReviews(folderId))
					const item = (await requests.get(folderId)!).find(item => item.fileId === nodes[0].fileid)
					if (!item) return
					const statusLabel = tr(MEDIA_STATUS_LABELS[item.review.status])
					const dot = document.createElement('span')
					dot.className = 'ma-status ma-status__dot'
					dot.dataset.reviewStatus = item.review.status
					dot.setAttribute('aria-hidden', 'true')
					summary.innerHTML = commentIcon
					summary.append(String(item.comments), dot)
					summary.title = `${tr('All comments')} · ${item.comments} · ${statusLabel}`
					summary.setAttribute('aria-label', summary.title)
				} catch { requests.delete(folderId) }
			}
			await load()
			refreshers.add(refresh)
			return summary
		},
	})
}
