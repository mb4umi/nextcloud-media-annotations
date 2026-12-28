// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feedbackCsv, feedbackSrt } from '../src/services/feedbackExport'
import { startReviewPolling } from '../src/sidebar/reviewPolling'
import type { Annotation } from '../src/types'

const annotation = (overrides: Partial<Annotation> = {}): Annotation => ({
 id: 1, fileId: 42, mediaVersion: 'version-a', userId: null, authorName: 'Guest', content: 'Change this', timestampMs: 62000,
 parentId: null, status: 'open', overlayData: null, belongsToCurrentShare: true, createdAt: 1, updatedAt: 1, resolvedBy: null, resolvedAt: null, ...overrides,
})

describe('feedback export', () => {
 it('exports only open comments and excludes deleted threads', () => {
  const data = { annotations: [annotation({ status: 'accepted' }), annotation({ id: 3 }), annotation({ id: 4, status: 'deleted' })], threads: { 1: [annotation({ id: 2, parentId: 1, content: 'open reply' })], 4: [annotation({ id: 5, parentId: 4, content: 'hidden reply' })] } }
  const csv = feedbackCsv(data, true)
  expect(csv).not.toContain('"done"')
  expect(csv).toContain('open reply')
  expect(csv).not.toContain('hidden reply')
  expect(feedbackSrt(data, true)).not.toContain('1 | Guest')
  expect(feedbackSrt(data, true)).toContain('2 | Guest | open reply')
 })
 it('writes chronological one-second SRT cues with millisecond precision and inherited timestamps', () => {
  const data = { annotations: [annotation({ timestampMs: 3599999 }), annotation({ id: 3, timestampMs: null, content: 'Untimed' })], threads: { 1: [annotation({ id: 2, parentId: 1, timestampMs: null, content: 'First\n\nSecond' })] } }
  expect(feedbackSrt(data)).toBe('1\r\n00:00:00,000 --> 00:00:01,000\r\n3 | Guest | Untimed\r\n\r\n2\r\n00:59:59,999 --> 01:00:00,999\r\n1 | Guest | Change this\r\n\r\n3\r\n00:59:59,999 --> 01:00:00,999\r\n2 | Guest | First\r\nSecond\r\n\r\n')
 })

 it('includes a version, replies and done state, but no deleted feedback', () => {
  const csv = feedbackCsv({ annotations: [annotation({ status: 'accepted' }), annotation({ id: 4, status: 'deleted', content: 'deleted root' })], threads: {
   1: [annotation({ id: 2, parentId: 1, content: 'reply' }), annotation({ id: 3, parentId: 1, status: 'deleted', content: 'deleted reply' })],
  } })
  expect(csv).toContain('"version-a"')
  expect(csv).toContain('"1:02"')
  expect(csv).toContain('"done"')
  expect(csv).toContain('"reply"')
  expect(csv).not.toContain('deleted root')
  expect(csv).not.toContain('deleted reply')
 })
 it('quotes newlines and commas and blocks spreadsheet formulas in user text', () => {
  const csv = feedbackCsv({ annotations: [annotation({ authorName: '=HYPERLINK("evil")', content: '  +SUM(1,2)\n"quoted"' })], threads: {} })
  expect(csv).toContain('"\'=HYPERLINK(""evil"")"')
  expect(csv).toContain('"\'  +SUM(1,2)\n""quoted"""')
 })
})

describe('review polling', () => {
 afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })
 it('serializes requests and cancels on disposal', async () => {
  vi.useFakeTimers()
  let release!: () => void
  const refresh = vi.fn(() => new Promise<void>(resolve => { release = resolve }))
  const abort = new AbortController()
  startReviewPolling(refresh, abort.signal)
  await vi.advanceTimersByTimeAsync(10_000)
  expect(refresh).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(refresh).toHaveBeenCalledTimes(1)
  release(); await Promise.resolve()
  abort.abort()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(refresh).toHaveBeenCalledTimes(1)
 })
 it('backs off after errors and skips hidden pages', async () => {
  vi.useFakeTimers()
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const refresh = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
  const abort = new AbortController()
  startReviewPolling(refresh, abort.signal)
  await vi.advanceTimersByTimeAsync(10_000)
  await vi.advanceTimersByTimeAsync(19_999)
  expect(refresh).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(refresh).toHaveBeenCalledTimes(2)
  visibility.mockReturnValue('hidden')
  await vi.advanceTimersByTimeAsync(10_000)
  expect(refresh).toHaveBeenCalledTimes(2)
  abort.abort()
 })
})
