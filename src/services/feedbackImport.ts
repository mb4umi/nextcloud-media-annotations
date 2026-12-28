import type { Annotation } from '../types'
import { tr } from './i18n'

export type TimedComment = { timestampMs: number; content: string }
export type ImportRow = TimedComment & { status: 'new' | 'duplicate' | 'similar' | 'invalid'; error?: string }

export const maxImportBytes = 2 * 1024 * 1024
const maxComments = 500

/** Accept elapsed minutes or hours, and fractional seconds with either separator. */
function parseTime(value: string) {
	const match = /^(?:(\d+):)?(\d+):([0-5]\d)(?:[.,](\d{1,3}))?$/.exec(value)
	if (!match || (match[1] && !/^[0-5]\d$/.test(match[2]))) return NaN
	return ((Number(match[1] || 0) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000
		+ Number((match[4] || '').padEnd(3, '0'))
}

/** Show the full position even when the sidebar shows only seconds. */
export function importTime(ms: number) {
	const pad = (n: number) => String(n).padStart(2, '0')
	const hours = Math.floor(ms / 3600000)
	return (hours ? pad(hours) + ':' : '') + pad(Math.floor(ms / 60000) % 60) + ':' + pad(Math.floor(ms / 1000) % 60) + '.' + String(ms % 1000).padStart(3, '0')
}

/** Parse quoted CSV including escaped quotes and embedded line breaks. */
function csvRows(text: string, separator: string) {
	const rows: string[][] = []
	let row: string[] = []
	let field = ''
	let quoted = false
	let closed = false
	for (let i = 0; i <= text.length; i++) {
		const c = text[i] ?? '\n'
		if (quoted) {
			if (c !== '"') field += c
			else if (text[i + 1] === '"') { field += '"'; i++ } else { quoted = false; closed = true }
		} else if (c === separator || c === '\n') {
			row.push(field)
			field = ''
			closed = false
			if (c === '\n') {
				if (row.some(Boolean)) rows.push(row)
				row = []
			}
		} else if (closed || (c === '"' && field)) {
			throw new Error(tr('Invalid CSV quoting.'))
		} else if (c === '"') quoted = true
		else field += c
	}
	if (quoted) throw new Error(tr('Invalid CSV quoting.'))
	return rows
}

/** Read the app export as new comments. Never import author identities or workflow state. */
function csvComments(text: string, separator: string): TimedComment[] {
	const [columns, ...rows] = csvRows(text, separator)
	const names = columns.map(c => c.trim().toLowerCase())
	const time = names.indexOf('timecode')
	const comment = names.indexOf('comment')
	const exported = names.includes('comment id') && names.includes('version')
	if (time < 0 || comment < 0) throw new Error(tr('CSV requires Timecode and Comment columns.'))
	return rows.map(row => {
		const content = row[comment] ?? ''
		return {
			timestampMs: row.length === columns.length ? parseTime(row[time].trim()) : NaN,
			content: exported ? content.replace(/^'(?=\s*[=+@-])/, '') : content,
		}
	})
}

/** Each subtitle cue becomes a single comment at the cue start. */
function subtitles(text: string, vtt: boolean): TimedComment[] {
	const blocks = text.split(/\n[ \t]*\n+/)
	if (vtt && !blocks[0].includes('-->')) blocks.shift()
	return blocks.filter(b => !(vtt && /^(?:NOTE|STYLE|REGION)(?:\s|$)/.test(b))).map(block => {
		const lines = block.split('\n')
		if (!lines[0].includes('-->') && (vtt || /^\d+$/.test(lines[0]))) lines.shift()
		const cue = /^(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/.exec(lines.shift()?.trim() ?? '')
		const start = cue ? parseTime(cue[1]) : NaN
		const end = cue ? parseTime(cue[2]) : NaN
		const body = lines.join('\n')
		return {
			timestampMs: end > start ? start : NaN,
			content: vtt ? body : body.replace(/^\d+ \| [^\n]*? \| /, ''),
		}
	})
}

/** Detect the format from the pasted content, independent of file extension. */
function readRows(text: string, target?: { fileId: number; version: string }): TimedComment[] {
	if (text.startsWith('{') || text.startsWith('[')) {
		let data
		try { data = JSON.parse(text) } catch { throw new Error(tr('Invalid JSON.')) }
		if (target && ((data?.fileId !== undefined && data.fileId !== target.fileId)
			|| (data?.mediaVersion !== undefined && data.mediaVersion !== target.version))) {
			throw new Error(tr('This JSON belongs to a different file or version.'))
		}
		const list = Array.isArray(data) ? data : data?.annotations
		if (!Array.isArray(list)) throw new Error(tr('Expected a list of comments.'))
		return list.map(row => ({
			timestampMs: typeof row?.timestampMs === 'number' ? row.timestampMs : NaN,
			content: typeof row?.content === 'string' ? row.content : '',
		}))
	}
	const header = text.split('\n', 1)[0]
	if (/^WEBVTT(?:\s|$)/.test(header)) return subtitles(text, true)
	if (/^(?:\d+\n)?\d+:\S+\s+-->/.test(text)) return subtitles(text, false)
	if (/^"?[a-z][^\n]*[,;]/i.test(header)) return csvComments(text, header.includes(';') ? ';' : ',')
	return text.split('\n').filter(line => line.trim()).map(line => {
		const match = /^(\S+)\s+(.+)$/.exec(line.trim())
		return { timestampMs: match ? parseTime(match[1]) : NaN, content: match?.[2] ?? line }
	})
}

/** Exact repeats are skipped. Similar positions require explicit opt-in. */
export function previewImport(source: string, existing: Annotation[], durationMs?: number, target?: { fileId: number; version: string }): ImportRow[] {
	if (new Blob([source]).size > maxImportBytes) throw new Error(tr('The import exceeds 2 MiB.'))
	const text = source.replace(/\r\n?/g, '\n').trim()
	if (!text) return []
	const rows = readRows(text, target)
	if (!rows.length || rows.length > maxComments) throw new Error(tr('Use between 1 and 500 comments.'))
	const seen = new Map<string, Set<number>>()
	const remember = (content: string, ms: number) => {
		if (!seen.has(content)) seen.set(content, new Set())
		seen.get(content)!.add(ms)
	}
	for (const item of existing) {
		if (item.status !== 'deleted' && item.parentId === null && item.timestampMs !== null) remember(item.content, item.timestampMs)
	}
	return rows.map(row => {
		const { timestampMs } = row
		const content = row.content.trim()
		const item = { timestampMs, content }
		if (!Number.isSafeInteger(timestampMs) || timestampMs < 0) return { ...item, status: 'invalid', error: tr('Invalid timecode') }
		if (durationMs !== undefined && timestampMs >= durationMs) return { ...item, status: 'invalid', error: tr('Outside the video') }
		if (!content || content.includes('\0') || Array.from(content).length > 5000) return { ...item, status: 'invalid', error: tr('Use 1 to 5,000 characters.') }
		const times = seen.get(content)
		if (times?.has(timestampMs)) return { ...item, status: 'duplicate' }
		const similar = times && Array.from(times).some(ms => Math.abs(ms - timestampMs) < 1000)
		remember(content, timestampMs)
		return { ...item, status: similar ? 'similar' : 'new' }
	})
}
