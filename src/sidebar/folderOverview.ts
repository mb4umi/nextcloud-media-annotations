import { generateUrl } from '@nextcloud/router'
import { fetchFolderReviews } from '../services/statusApi'
import { MEDIA_STATUS_LABELS } from '../types'
import { tr } from '../services/i18n'
import { el } from './dom'
import { startReviewPolling } from './reviewPolling'

/**
 *
 */
export function mountFolderOverview(container: HTMLElement, folderId: number): void {
	const abort = new AbortController()
	;(container as HTMLElement & { __maDispose?: () => void }).__maDispose = () => abort.abort()
	container.classList.add('ma-sidebar')
	let snapshot = ''
	const load = async () => {
		const items = await fetchFolderReviews(folderId)
		if (abort.signal.aborted || JSON.stringify(items) === snapshot || container.contains(document.activeElement)) return
		snapshot = JSON.stringify(items)
		container.replaceChildren()
		const title = el('h3')
		title.textContent = tr('Folder reviews')
		container.appendChild(title)
		if (!items.length) { const empty = el('p'); empty.textContent = tr('No media files in this folder.'); container.appendChild(empty) }
		for (const item of items) {
			const row = el('div', 'ma-folder-review')
			const button = el('a', 'ma-folder-review__file') as HTMLAnchorElement
			button.textContent = item.name
			button.href = generateUrl('/f/{fileId}', { fileId: item.fileId }) + '?opendetails=true'

			const summary = el('p')
			summary.textContent = `${tr(MEDIA_STATUS_LABELS[item.review.status])} · ${tr('{count} open comments', { count: item.openComments })}${item.review.editorUid ? ' · ' + item.review.editorUid : ''}`
			row.append(button, summary)
			container.appendChild(row)
		}
	}
	const retry = () => {
		load().catch(() => {
			if (abort.signal.aborted) return
			container.replaceChildren()
			const button = el('button', 'ma-btn')
			button.textContent = tr('Unable to load folder reviews. Try again.')
			button.addEventListener('click', retry)
			container.appendChild(button)
		})
	}
	retry()
	startReviewPolling(load, abort.signal)
}
