import { describe, expect, it, vi } from 'vitest'
import { feedbackCsv, feedbackSrt } from '../src/services/feedbackExport'
import { previewImport, importTime, maxImportBytes } from '../src/services/feedbackImport'
import type { Annotation } from '../src/types'

vi.mock('../src/services/i18n', () => ({ tr: (key: string) => key }))
const item = { id: 1, parentId: null, timestampMs: 196763, content: '„Im Sportladen.“', authorName: 'Ada', createdAt: 1, status: 'open' } as Annotation

describe('timecoded import', () => {
	it('keeps elapsed minutes, hours, fractions, and zero', () => {
		const rows = previewImport('00:00 Zero\r\n03:16.763 „Im Sportladen.“\n01:03:04,5 Later\n63:04.05 Last', [])
		expect(rows.map(r => r.timestampMs)).toEqual([0, 196763, 3784500, 3784050])
		expect(rows.map(r => importTime(r.timestampMs))).toEqual(['00:00.000', '03:16.763', '01:03:04.500', '01:03:04.050'])
		expect(rows[1].content).toBe(item.content)
	})
	it('keeps the original 27 audio description positions exact across a resumed import', () => {
		const ms = [18552,51318,130130,196763,413013,442809,471204,706239,732865,755121,1097663,1123089,1289955,1429695,1513545,1552551,1593258,1598664,1879311,2107639,2116147,2299364,2374305,2678576,2689921,2709340,2715479]
		const annotations = ms.map((timestampMs, i) => ({ ...item, id: i + 1, timestampMs, content: 'Cue ' + i }))
		const text = annotations.map(a => importTime(a.timestampMs) + ' ' + a.content).join('\n')
		const rows = previewImport(text, annotations.slice(0, 10), 2729000)
		expect(rows.filter(r => r.status === 'new').map(r => r.timestampMs)).toEqual(ms.slice(10))
		expect(previewImport(text, annotations).every(r => r.status === 'duplicate')).toBe(true)
	})
	it('distinguishes existing roots, close calls, exact repeats, different text and deleted rows', () => {
		const rows = previewImport('03:16.763 „Im Sportladen.“\n03:16.000 „Im Sportladen.“\n03:16.000 „Im Sportladen.“\n03:16.763 Other', [
			{ ...item, status: 'accepted' }, { ...item, content: 'Other', status: 'deleted' }, { ...item, content: 'Other', parentId: 1 },
		])
		expect(rows.map(r => r.status)).toEqual(['duplicate', 'similar', 'duplicate', 'new'])
	})
	it('reads multiline WebVTT with cue settings, ids and notes', () => {
		expect(previewImport('\uFEFFWEBVTT\n\nNOTE skip\n\nabc\n00:01.100 --> 00:02.500 align:start\nHallo\nWelt\n\n00:03.200 --> 00:04.000\nEnde', [])).toEqual([
			{ timestampMs: 1100, content: 'Hallo\nWelt', status: 'new' }, { timestampMs: 3200, content: 'Ende', status: 'new' },
		])
	})
	it('reads app CSV and SRT with precise positions, quotes, formulas and commas', () => {
		const content = '=1+2, "text"\nMore'
		const data = { annotations: [{ ...item, content }], threads: {} }
		for (const source of [feedbackCsv(data), feedbackSrt(data), 'Timecode;Comment\n03:16,763;"=1+2, ""text""\nMore"']) {
			expect(previewImport(source, [])).toEqual([{ timestampMs: 196763, content, status: 'new' }])
		}
	})
	it('reads JSON as plain text and never carries over authors or status', () => {
		for (const data of [[item], { annotations: [item] }]) {
			expect(previewImport(JSON.stringify(data), [])).toEqual([{ timestampMs: 196763, content: item.content, status: 'new' }])
		}
	})
	it('refuses JSON pinned to another video or version', () => {
		for (const mismatch of [{ fileId: 7 }, { mediaVersion: 'old' }]) {
			expect(() => previewImport(JSON.stringify({ ...mismatch, annotations: [item] }), [], undefined, { fileId: 42, version: 'v1' })).toThrow(/different file/)
		}
	})
	it.each(['00:60 Invalid', '1:61:01 Bad', '00:00.0012 Invalid', 'No time', '00:01', '00:01 ' + 'ä'.repeat(5001), '00:02 Late', '00:01.1 --> 00:00.4\nOops', '[null]', '[{"timestampMs":1.2,"content":"abc"}]'])('marks invalid entries without a partial submit %#', text => {
		expect(previewImport(text, [], 2000)[0].status).toBe('invalid')
	})
	it.each(['{"', '{}', '[]', 'Timecode,Comment\n0:00,"not closed', '00:00 line\n'.repeat(501), 'x'.repeat(maxImportBytes + 1)])('rejects broken or oversized input %#', text => {
		expect(() => previewImport(text, [])).toThrow()
	})
})
