import type { Annotation, AnnotationsResponse } from '../types'
import { formatTimestamp } from '../types'

/** Quote every field and neutralize spreadsheet formulas, including whitespace prefixes. */
function csvCell(value: unknown): string {
	let text = String(value ?? '')
	if (/^[\s]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text
	return '"' + text.replace(/"/g, '""') + '"'
}

/**
 *
 */
export function feedbackCsv(data: AnnotationsResponse, openOnly = false): string {
	const rows = [['Version', 'Comment ID', 'Parent ID', 'Timecode', 'Author', 'Comment', 'Status', 'Created (UTC)']]
	const append = (a: Annotation, root: Annotation) => {
		if (a.status === 'deleted' || (openOnly && a.status !== 'open')) return
		// A reply without its own timestamp inherits the thread's, exactly like the SRT export.
		const timestampMs = a.timestampMs ?? root.timestampMs
		rows.push([a.mediaVersion ?? data.mediaVersion ?? '', String(a.id), a.parentId === null ? '' : String(a.parentId),
			formatTimestamp(timestampMs) + (timestampMs && timestampMs % 1000 ? '.' + String(timestampMs % 1000).padStart(3, '0') : ''), a.authorName, a.content, a.status === 'accepted' ? 'done' : a.status,
			new Date(a.createdAt * 1000).toISOString()])
	}
	for (const root of data.annotations) {
		if (root.status === 'deleted') continue
		append(root, root)
		for (const reply of data.threads[root.id] ?? []) append(reply, root)
	}
	return '\ufeff' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

/** Export one-second subtitles, inheriting the thread timestamp for replies. */
export function feedbackSrt(data: AnnotationsResponse, openOnly = false): string {
	const entries: { annotation: Annotation; timestamp: number }[] = []
	for (const root of data.annotations) {
		if (root.status === 'deleted') continue
		for (const annotation of [root, ...(data.threads[root.id] ?? [])]) {
			if (annotation.status === 'deleted' || (openOnly && annotation.status !== 'open')) continue
			entries.push({ annotation, timestamp: Math.max(0, Math.floor(annotation.timestampMs ?? root.timestampMs ?? 0)) })
		}
	}
	entries.sort((a, b) => a.timestamp - b.timestamp || a.annotation.id - b.annotation.id)
	const time = (ms: number) => {
		const hours = Math.floor(ms / 3600000).toString().padStart(2, '0')
		const minutes = (Math.floor(ms / 60000) % 60).toString().padStart(2, '0')
		const seconds = (Math.floor(ms / 1000) % 60).toString().padStart(2, '0')
		return `${hours}:${minutes}:${seconds},${(ms % 1000).toString().padStart(3, '0')}`
	}
	// Blank lines delimit SRT cues; keep each comment inside its own cue.
	const text = (value: string) => value.replace(/\r\n?/g, '\n').replace(/\n\s*\n/g, '\n').trim()
	return entries.map(({ annotation: a, timestamp }, index) =>
		`${index + 1}\r\n${time(timestamp)} --> ${time(timestamp + 1000)}\r\n${a.id} | ${text(a.authorName)} | ${text(a.content).replace(/\n/g, '\r\n')}\r\n\r\n`,
	).join('')
}

/** Download the selected feedback format and scope. */
export function downloadFeedback(data: AnnotationsResponse, fileId: number, format: 'csv' | 'srt' = 'csv', openOnly = false): void {
	const content = format === 'srt' ? feedbackSrt(data, openOnly) : feedbackCsv(data, openOnly)
	const url = URL.createObjectURL(new Blob([content], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/x-subrip;charset=utf-8' }))
	const link = document.createElement('a')
	link.href = url
	link.download = `feedback-${fileId}-${(data.mediaVersion ?? 'current').slice(0, 12)}${openOnly ? '-open' : ''}.${format}`
	link.click()
	window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
