import { describe, expect, it, vi, beforeEach } from 'vitest'

vi.mock('@nextcloud/router', () => ({
	generateOcsUrl: (p: string) => `/ocs/${p}`,
}))

const getMock = vi.fn(async () => ({ data: { ocs: { data: { annotations: [], threads: {} } } } }))
const postMock = vi.fn(async () => ({ data: { ocs: { data: { id: 1 } } } }))
const delMock = vi.fn(async () => ({ data: { ocs: { data: null } } }))

vi.mock('@nextcloud/axios', () => ({
	default: {
		get: (...args: any[]) => getMock(...args),
		post: (...args: any[]) => postMock(...args),
		delete: (...args: any[]) => delMock(...args),
	},
}))

import { acceptAnnotation, createPublicAnnotation, deletePublicAnnotation, fetchPublicAnnotations, fetchPublicConfig, reopenAnnotation } from '../src/services/annotationApi'

describe('public annotation API client', () => {
	beforeEach(() => {
		getMock.mockClear()
		postMock.mockClear()
		delMock.mockClear()
	})

	it('GETs public annotations via token route without a deleted filter', async () => {
		await fetchPublicAnnotations('tok123', 123)
		expect(getMock).toHaveBeenCalledTimes(1)
		expect(getMock.mock.calls[0][0]).toBe('/ocs/apps/mediaannotations/api/v1/public/tok123/annotations')
		expect(getMock.mock.calls[0][1]).toEqual({
			timeout: 30_000,
			params: { t: expect.any(Number), updatedSince: 123 },
			headers: { 'Cache-Control': 'no-cache' },
		})
	})

	it('POSTs public annotation create via token route', async () => {
		await createPublicAnnotation('tok123', { content: 'hi', authorName: 'Guest' })
		expect(postMock).toHaveBeenCalledTimes(1)
		expect(postMock.mock.calls[0][0]).toBe('/ocs/apps/mediaannotations/api/v1/public/tok123/annotations')
		expect(postMock.mock.calls[0][1]).toEqual({ content: 'hi', authorName: 'Guest' })
	})

	it('GETs public config via token route when token is provided', async () => {
		await fetchPublicConfig('tok123')
		expect(getMock).toHaveBeenCalledTimes(1)
		expect(getMock.mock.calls[0][0]).toBe('/ocs/apps/mediaannotations/api/v1/public/tok123/config')
	})

	it('DELETEs public annotations with optional deleteSecret receipt', async () => {
		await deletePublicAnnotation('tok123', 7, 'sec')
		expect(delMock).toHaveBeenCalledTimes(1)
		expect(delMock.mock.calls[0][0]).toBe('/ocs/apps/mediaannotations/api/v1/public/tok123/annotations/7')
		expect(delMock.mock.calls[0][1]).toEqual({ headers: { 'X-MediaAnnotations-Receipt': 'sec' } })
	})

	it('POSTs the current accept endpoint for thread acceptance', async () => {
		await acceptAnnotation(17)
		expect(postMock).toHaveBeenCalledTimes(1)
		expect(postMock.mock.calls[0][0]).toBe('/ocs/apps/mediaannotations/api/v1/annotations/17/accept')
	})

	it('POSTs the reopen endpoint for accepted threads', async () => {
		await reopenAnnotation(17)
		expect(postMock).toHaveBeenCalledTimes(1)
		expect(postMock.mock.calls[0][0]).toBe('/ocs/apps/mediaannotations/api/v1/annotations/17/reopen')
	})
})
