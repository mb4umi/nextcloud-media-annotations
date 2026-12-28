// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
vi.mock('@nextcloud/l10n', () => ({ translate: (_app: string, text: string, parameters: Record<string, string | number> = {}) => text.replace(/\{(\w+)\}/g, (match, key) => String(parameters[key] ?? match)) }))
import { commentValidation } from '../src/sidebar/commentValidation'

afterEach(() => { document.body.innerHTML = '' })

it('counts Unicode characters like the API rather than rejecting valid emoji at half the limit', () => {
	const input = document.createElement('textarea')
	const validation = commentValidation(input)
	document.body.append(input, validation.error)
	input.value = '😀'.repeat(5000)
	expect(validation.validate()).toBe(true)
	input.value += 'x'
	expect(validation.validate()).toBe(false)
	expect(validation.error.textContent).toContain('5000')
	expect(validation.error.hidden).toBe(false)
	expect(input.getAttribute('aria-invalid')).toBe('true')
	expect(document.activeElement).toBe(input)
	input.value = 'Corrected text'
	input.dispatchEvent(new Event('input'))
	expect(validation.error.hidden).toBe(true)
	expect(input.validity.valid).toBe(true)
})
