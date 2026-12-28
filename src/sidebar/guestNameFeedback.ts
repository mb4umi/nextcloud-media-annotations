import { el } from './dom'
import { tr } from '../services/i18n'

let hintId = 0

/**
 * Show public comment validation beside the name field, preserving the draft.
 * @param container Active sidebar
 */
export function showGuestNameHint(container: HTMLElement): void {
	const input = container.querySelector<HTMLInputElement>('.ma-new-comment__guest-input')
	const row = input?.parentElement
	if (!input || !row) return
	row.style.display = ''
	let hint = row.querySelector<HTMLElement>('.ma-guest-name-hint')
	if (!hint) {
		hint = el('div', 'ma-guest-name-hint')
		hint.id = `ma-guest-name-hint-${++hintId}`
		hint.setAttribute('role', 'alert')
		hint.textContent = tr('Please enter your name to comment.')
		row.appendChild(hint)
		const clearHint = () => {
			if (!input.value.trim()) return
			row.querySelector('.ma-guest-name-hint')?.remove()
			input.removeAttribute('aria-invalid')
			input.removeAttribute('aria-describedby')
			input.removeEventListener('input', clearHint)
		}
		input.addEventListener('input', clearHint)
	}
	input.setAttribute('aria-invalid', 'true')
	input.setAttribute('aria-describedby', hint.id)
	input.focus({ preventScroll: true })
}
