import { tr } from '../services/i18n'
import { el } from './dom'

const MAX_COMMENT_LENGTH = 5000
let fieldSequence = 0

/** Shared comment validation counts Unicode code points, like the API's mb_strlen. */
export function commentValidation(input: HTMLTextAreaElement) {
	const error = el('p', 'ma-comment-error')
	error.id = `ma-comment-error-${++fieldSequence}`
	error.hidden = true
	error.setAttribute('role', 'alert')
	input.setAttribute('aria-describedby', error.id)
	// Native maxlength counts UTF-16 units. Allow every valid 5,000-code-point
	// string (including emoji), and enforce the API's actual limit below.
	input.maxLength = MAX_COMMENT_LENGTH * 2
	const message = () => {
		const text = input.value.trim()
		if (!text) return tr('Enter some text before saving.')
		if (Array.from(text).length > MAX_COMMENT_LENGTH) return tr('Use {limit} characters or fewer.', { limit: MAX_COMMENT_LENGTH })
		return ''
	}
	const clear = () => {
		input.setCustomValidity('')
		input.removeAttribute('aria-invalid')
		error.hidden = true
		error.textContent = ''
	}
	const show = (text: string) => {
		input.setCustomValidity(text)
		input.setAttribute('aria-invalid', 'true')
		error.textContent = text
		error.hidden = false
	}
	input.addEventListener('input', () => {
		// Clear old errors as users correct them, without announcing new errors
		// on every keystroke or interrupting IME composition.
		if (!error.hidden && !message()) clear()
	})
	return {
		error,
		clear,
		show,
		validate: () => {
			const text = message()
			if (!text) { clear(); return true }
			show(text)
			input.focus()
			return false
		},
	}
}
