import { importAnnotations, undoImport, type BatchResult } from '../services/annotationApi'
import { importTime, maxImportBytes, previewImport, type ImportRow } from '../services/feedbackImport'
import { tr } from '../services/i18n'
import { getVideoElement } from '../services/playerSync'
import type { Annotation } from '../types'
import { el } from './dom'

type Options = {
	fileId: number
	version: string
	existing: Annotation[]
	signal: AbortSignal
	refresh: () => Promise<void>
}

/** Keep the dialog outside the header so a successful refresh cannot remove the undo action. */
export function openImportDialog(trigger: HTMLElement, { fileId, version, existing, signal, refresh }: Options) {
	const sidebar = trigger.closest('.ma-sidebar')
	if (!sidebar || signal.aborted) return
	const video = getVideoElement()
	video?.pause()
	const dialog = el('dialog', 'ma-import')
	dialog.setAttribute('role', 'dialog')
	dialog.setAttribute('aria-label', tr('Import comments'))
	const title = el('h2')
	title.textContent = tr('Import comments')
	const hint = el('p', 'ma-import__hint')
	hint.textContent = tr('Paste one timecode and comment per line, or choose a TXT, SRT, WebVTT, CSV or JSON file. Up to 500 comments, 2 MiB.')
	const input = el('textarea')
	input.rows = 4
	input.autofocus = true
	input.placeholder = '00:18.552 ' + tr('First comment') + '\n01:04 ' + tr('Second comment')
	input.setAttribute('aria-label', tr('Timecodes and comments'))
	const file = el('input')
	file.type = 'file'
	file.accept = '.txt,.srt,.vtt,.csv,.json'
	file.hidden = true
	const fileRow = el('div', 'ma-import__file')
	const choose = el('button')
	choose.type = 'button'
	choose.textContent = tr('Choose file')
	choose.addEventListener('click', () => file.click())
	const fileName = el('small')
	fileRow.append(choose, file, fileName)
	const status = el('p', 'ma-import__summary')
	status.role = 'status'
	const warning = el('p', 'ma-import__hint')
	const preview = el('ol', 'ma-import__rows')
	preview.setAttribute('aria-label', tr('Preview'))
	const error = el('p', 'ma-import__error')
	error.role = 'alert'
	const actions = el('div', 'ma-import__actions')
	const cancel = el('button')
	cancel.type = 'button'
	cancel.textContent = tr('Cancel')
	const submit = el('button', 'primary')
	submit.type = 'button'
	actions.append(cancel, submit)
	dialog.append(title, hint, input, fileRow, warning, status, preview, error, actions)
	sidebar.appendChild(dialog)
	let result: BatchResult | undefined
	let busy = false
	let rows: ImportRow[] = []
	let durationMs: number | undefined
	const selected = new Set<number>()
	const lifetime = new AbortController()
	const close = () => {
		lifetime.abort()
		dialog.close()
		dialog.remove()
		if (!signal.aborted) sidebar.querySelector<HTMLElement>('.ma-review-export summary')?.focus()
	}
	signal.addEventListener('abort', close, { once: true, signal: lifetime.signal })
	dialog.addEventListener('cancel', e => { e.preventDefault(); if (!busy) close() })
	dialog.addEventListener('keydown', e => {
		e.stopPropagation()
		if (e.key === 'Escape') { e.preventDefault(); if (!busy) close() }
	})
	cancel.addEventListener('click', close)

	const updateCount = () => {
		const invalid = rows.some(row => row.status === 'invalid')
		status.textContent = rows.length ? tr('{selected} of {total} selected', { selected: selected.size, total: rows.length }) : ''
		submit.textContent = tr('Import ({count})', { count: selected.size })
		submit.disabled = busy || invalid || !selected.size
	}
	const duration = () => video && Number.isFinite(video.duration) && video.duration > 0 ? Math.ceil(video.duration * 1000) : undefined
	const render = () => {
		if (busy || result) return
		durationMs = duration()
		warning.textContent = durationMs ? '' : tr('Video duration unavailable. Check the timecodes before importing.')
		selected.clear()
		preview.replaceChildren()
		error.textContent = ''
		rows = []
		try {
			rows = previewImport(input.value, existing, durationMs, { fileId, version })
		} catch (e) {
			error.textContent = (e as Error).message
		}
		rows.forEach((row, i) => {
			const entry = el('li')
			entry.dataset.status = row.status
			const label = el('label')
			const check = el('input')
			check.type = 'checkbox'
			check.disabled = row.status === 'duplicate' || row.status === 'invalid'
			check.checked = row.status === 'new'
			if (check.checked) selected.add(i)
			check.addEventListener('change', () => {
				if (check.checked) selected.add(i)
				else selected.delete(i)
				updateCount()
			})
			const position = el('strong')
			position.textContent = Number.isSafeInteger(row.timestampMs) && row.timestampMs >= 0 ? importTime(row.timestampMs) : '#' + (i + 1)
			const content = el('span')
			content.textContent = row.content
			const state = el('small')
			state.textContent = row.error ?? (row.status === 'duplicate' ? tr('Already present') : row.status === 'similar' ? tr('Possible duplicate') : tr('New'))
			label.append(check, position, state, content)
			entry.appendChild(label)
			preview.appendChild(entry)
		})
		updateCount()
	}
	input.addEventListener('input', () => { file.value = ''; fileName.textContent = ''; render() })
	video?.addEventListener('durationchange', () => {
		if (durationMs !== duration()) render()
	}, { signal: lifetime.signal })
	file.addEventListener('change', async () => {
		const chosen = file.files?.[0]
		if (!chosen) return
		fileName.textContent = chosen.name
		input.value = ''
		render()
		if (chosen.size > maxImportBytes) { error.textContent = tr('The import exceeds 2 MiB.'); return }
		try {
			const text = await chosen.text()
			if (file.files?.[0] !== chosen || lifetime.signal.aborted) return
			input.value = text
			render()
		} catch { error.textContent = tr('Unable to read this file.') }
	})
	submit.addEventListener('click', async () => {
		if (busy || signal.aborted || submit.disabled) return
		if (!result && durationMs !== duration()) { render(); return }
		busy = true
		cancel.disabled = submit.disabled = input.disabled = choose.disabled = file.disabled = true
		preview.inert = true
		dialog.setAttribute('aria-busy', 'true')
		error.textContent = ''
		try {
			if (result) {
				await undoImport(fileId, version, result)
				if (signal.aborted) return
				status.textContent = tr('Import undone.')
				submit.hidden = true
			} else {
				const comments = rows.filter((_, i) => selected.has(i)).map(({ timestampMs, content }) => ({ timestampMs, content }))
				result = await importAnnotations(fileId, version, comments, durationMs)
				if (signal.aborted) return
				status.textContent = tr('Imported {count}. Skipped {skipped}.', { count: result.ids.length, skipped: rows.length - result.ids.length })
				for (const node of [hint, input, fileRow, warning, preview]) node.remove()
				submit.hidden = !result.receipt
				submit.classList.remove('primary')
				submit.textContent = tr('Undo import')
				cancel.textContent = tr('Close')
			}
			await refresh()
		} catch (e) {
			const code = (e as { response?: { status?: number } }).response?.status
			if (result) error.textContent = tr('Unable to undo. Check permissions, replies and changes to the imported comments.')
			else if (code === 409) error.textContent = tr('The file version changed. Reopen the file before continuing the review.')
			else error.textContent = tr('Import could not be confirmed. Check the list and try again. Exact duplicates will be skipped.')
		} finally {
			dialog.removeAttribute('aria-busy')
			busy = false
			preview.inert = false
			cancel.disabled = submit.disabled = input.disabled = choose.disabled = file.disabled = false
			if (result && !signal.aborted) cancel.focus()
		}
	})
	render()
	dialog.showModal()
}
