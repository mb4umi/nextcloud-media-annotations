import { describe, expect, it } from 'vitest'
import { formatTimestamp, isMediaMime, isVideoMime } from '../src/types'

describe('types helpers', () => {
	it('detects media mimes', () => {
		expect(isMediaMime('image/jpeg')).toBe(true)
		expect(isMediaMime('video/mp4')).toBe(true)
		expect(isMediaMime('application/pdf')).toBe(false)
	})

	it('detects video mimes', () => {
		expect(isVideoMime('video/mp4')).toBe(true)
		expect(isVideoMime('image/png')).toBe(false)
	})

	it('formats timestamps as m:ss', () => {
		expect(formatTimestamp(null)).toBe('')
		expect(formatTimestamp(0)).toBe('0:00')
		expect(formatTimestamp(1000)).toBe('0:01')
		expect(formatTimestamp(61000)).toBe('1:01')
	})
})

