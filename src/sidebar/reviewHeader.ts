import { tr } from '../services/i18n'
import { assignEditor, updateStatus } from '../services/statusApi'
import { fetchAnnotations } from '../services/annotationApi'
import { downloadFeedback } from '../services/feedbackExport'
import { openImportDialog } from './importDialog'
import { el } from './dom'
import type { confirmInSidebar, createToastHost } from './feedback'
import type { ReviewSnapshot } from './reviewSession'
import { buildStatusRow } from './sidebarView'

type HeaderActions = {
	fileId: number
	isVideo: boolean
	signal: AbortSignal
	toast: ReturnType<typeof createToastHost>
	confirm: (options: Parameters<typeof confirmInSidebar>[1]) => Promise<boolean>
	refresh: () => Promise<void>
	selectVersion: (version: string) => void
}

/** Load the full revision for export independently of the visible filter. */
function buildExportMenu(review: ReviewSnapshot, { fileId, signal, toast, isVideo, refresh }: HeaderActions) {
	const selectedVersion = review.version
	const canImport = !review.isPublic && !review.archive && isVideo && review.annotations.canWrite === true
	const exportMenu = el('details', 'ma-review-menu ma-review-export')
	const exportTrigger = el('summary', 'ma-review-menu__trigger')
	exportTrigger.title = canImport ? tr('Export or import comments') : tr('Export')
	exportTrigger.setAttribute('aria-label', exportTrigger.title)
	exportTrigger.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/></svg>'
	const exportOptions = el('div', 'ma-review-menu__panel')
	for (const [scope, label] of [['all', tr('All comments')], ['open', tr('Open comments only')]]) {
		const heading = el('p', 'ma-review-menu__label')
		heading.textContent = label
		exportOptions.appendChild(heading)
		for (const format of ['csv', 'srt'] as const) {
			const option = el('button', 'ma-review-menu__option')
			option.type = 'button'
			option.textContent = format.toUpperCase()
			option.dataset.export = `${scope}-${format}`
			option.setAttribute('aria-label', `${label} · ${format.toUpperCase()}`)
			option.addEventListener('click', async () => {
				option.disabled = true
				try {
					const data = await fetchAnnotations(fileId, false, undefined, selectedVersion)
					if (!signal.aborted) downloadFeedback(data, fileId, format, scope === 'open')
				} catch { if (!signal.aborted) toast.show(tr('Unable to export feedback.'), { variant: 'danger' }) } finally { option.disabled = false; exportMenu.open = false }
			})
			exportOptions.appendChild(option)
		}
	}
	if (canImport) {
		const option = el('button', 'ma-review-menu__import')
		option.type = 'button'
		option.textContent = tr('Import comments')
		option.addEventListener('click', () => {
			exportMenu.open = false
			openImportDialog(exportTrigger, { fileId, version: selectedVersion, existing: review.annotations.annotations, signal, refresh })
		})
		exportOptions.appendChild(option)
	}
	exportMenu.append(exportTrigger, exportOptions)
	return exportMenu
}

/** Bind every command to the revision displayed when the control was created. */
export function renderReviewHeader(header: HTMLElement, response: ReviewSnapshot, actions: HeaderActions) {
	const { fileId, signal, toast, confirm, refresh, selectVersion, isVideo } = actions
	const { status, version: selectedVersion, archive, viewerChanged } = response
	header.replaceChildren()
	if (!response.isPublic) {
		const { versions, currentVersion } = response.annotations
		if (versions && versions.length > 1) {
			const versionSelect = el('select') as HTMLSelectElement
			versionSelect.setAttribute('aria-label', tr('Review version'))
			for (const version of versions) {
				const option = document.createElement('option')
				option.value = version
				option.textContent = version === currentVersion
					? tr('Current version')
					: version === 'legacy' ? tr('Legacy review') : tr('Earlier review {version}', { version: version.slice(0, 8) })
				versionSelect.appendChild(option)
			}
			versionSelect.value = selectedVersion
			versionSelect.addEventListener('change', () => {
				selectVersion(versionSelect.value)
			})
			versionSelect.className = 'ma-review-versions'
			header.appendChild(versionSelect)
		}
		const toolbar = el('div', 'ma-review-toolbar')
		header.appendChild(toolbar)
		if (archive) {
			const notice = el('p', 'ma-review-notice')
			notice.textContent = viewerChanged ? tr('The file version changed. Reopen the file before continuing the review.') : tr('Archived review. Comments and approval belong to an earlier file version.')
			header.appendChild(notice)
		}
		const status = response.status
		const statusRow = buildStatusRow(status, async (s) => {
			try {
				if (s === 'approved') {
					const ok = await confirm({ title: tr('Approve this file version?'), message: tr('Your name and the approval time will be saved for this version.'), confirmLabel: tr('Approve version') })
					if (!ok || signal.aborted || !statusRow.isConnected) { if (!signal.aborted) await refresh(); return }
				}
				await updateStatus(fileId, s, selectedVersion)
				await refresh()
			} catch {
				if (!signal.aborted) toast.show(tr('Unable to save changes. Please try again.'), { variant: 'danger' })
				await refresh()
			}
		})
		if (archive) statusRow.querySelector('select')!.disabled = true
		toolbar.appendChild(statusRow)
		const editor = el('select', 'ma-review-editor') as HTMLSelectElement
		editor.setAttribute('aria-label', tr('Responsible editor'))
		const candidates = [...(status?.editors ?? [])]
		const currentEditor = status?.editorUid ?? ''
		if (!candidates.some(candidate => candidate.uid === currentEditor)) candidates.unshift({ uid: currentEditor, displayName: currentEditor || tr('Responsible editor') })
		for (const candidate of candidates) {
			const option = el('option') as HTMLOptionElement
			option.value = candidate.uid
			option.textContent = candidate.displayName
			editor.appendChild(option)
		}
		editor.value = currentEditor
		editor.disabled = archive || status?.canManage === false
		editor.addEventListener('change', async () => {
			editor.disabled = true
			try { await assignEditor(fileId, editor.value, selectedVersion); await refresh() } catch {
				if (!signal.aborted) { editor.value = currentEditor; toast.show(tr('Editor must have write access to this file.'), { variant: 'danger' }) }
			} finally { editor.disabled = archive || status?.canManage === false }
		})
		const editorMenu = el('details', 'ma-review-menu ma-review-assignee')
		const editorTrigger = el('summary', 'ma-review-menu__trigger')
		editorTrigger.setAttribute('aria-label', tr('Responsible editor'))
		editorTrigger.title = `${tr('Responsible editor')}: ${editor.selectedOptions[0]?.textContent ?? ''}`
		editorTrigger.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg>'
		const editorPanel = el('div', 'ma-review-menu__panel')
		const editorLabel = el('label', 'ma-review-menu__label')
		editorLabel.append(tr('Responsible editor'), editor)
		editorPanel.appendChild(editorLabel)
		editorMenu.append(editorTrigger, editorPanel)
		toolbar.appendChild(editorMenu)
		toolbar.appendChild(buildExportMenu(response, actions))
	} else if (status && isVideo) {
		const publicReview = el('div', 'ma-public-review')
		const label = el('p')
		label.textContent = status.status === 'approved' ? tr('Video approved') : tr('Video awaiting approval')
		publicReview.appendChild(label)
		header.appendChild(publicReview)
	}
	if (status?.approvalAt) {
		const receipt = el('p', 'ma-review-approval')
		receipt.textContent = tr('Approved by {name} on {date}', { name: status.approvalName ?? '', date: new Date(status.approvalAt * 1000).toLocaleString() })
		header.appendChild(receipt)
	}
}
