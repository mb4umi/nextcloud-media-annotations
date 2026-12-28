import { describe, expect, it } from 'vitest'
import { extractShareTokenFromUrl } from '../src/services/publicShare'

describe('public share token extraction', () => {
	it('extracts token from /s/<token>', () => {
		expect(extractShareTokenFromUrl('http://localhost:8080/s/abc123')).toBe('abc123')
	})

	it('extracts token from /index.php/s/<token>', () => {
		expect(extractShareTokenFromUrl('http://localhost:8080/index.php/s/xyz789')).toBe('xyz789')
	})

	it('extracts a token under an installation subpath', () => {
		expect(extractShareTokenFromUrl('https://example.test/nextcloud/index.php/s/abc%20123')).toBe('abc 123')
	})

	it('returns null when no token present', () => {
		expect(extractShareTokenFromUrl('http://localhost:8080/apps/files/')).toBeNull()
	})
})

