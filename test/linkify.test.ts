import { describe, expect, it } from 'vitest'
import { linkify } from '../src/services/linkify'

describe('linkify', () => {
	it('linkifies https URLs and www URLs, trimming trailing punctuation', () => {
		const parts = linkify('See https://example.com/test), and www.example.org.')
		const links = parts.filter((p) => p.type === 'link')
		expect(links).toEqual([
			{ type: 'link', text: 'https://example.com/test', href: 'https://example.com/test' },
			{ type: 'link', text: 'www.example.org', href: 'https://www.example.org' },
		])
	})
})

