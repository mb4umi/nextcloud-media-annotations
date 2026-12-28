import type { Annotation, PublicAnnotation } from '../types'

type TextareaSubmitKeyEvent = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'preventDefault' | 'stopImmediatePropagation'>
	& Partial<Pick<KeyboardEvent, 'isComposing' | 'keyCode'>>

/**
 *
 * @param event
 * @param onSubmit
 */
export function handleTextareaSubmitKeydown(
	event: TextareaSubmitKeyEvent,
	onSubmit: () => void,
): void {
	if (event.key !== 'Enter') return
	// Enter may be composing a character in an IME. Safari can report this
	// state through keyCode 229 even when isComposing is false.
	if (event.isComposing || event.keyCode === 229) return

	event.stopImmediatePropagation()
	if (event.shiftKey) return

	event.preventDefault()
	onSubmit()
}

/**
 *
 * @param annotations
 */
export function sortRootAnnotations(annotations: readonly (Annotation | PublicAnnotation)[]): (Annotation | PublicAnnotation)[] {
	return annotations
		.map((annotation, index) => ({ annotation, index }))
		.sort((left, right) => {
			const leftTimestamp = left.annotation.timestampMs
			const rightTimestamp = right.annotation.timestampMs

			if (leftTimestamp === null && rightTimestamp === null) {
				return left.index - right.index
			}

			if (leftTimestamp === null) return 1
			if (rightTimestamp === null) return -1

			return leftTimestamp - rightTimestamp || left.index - right.index
		})
		.map(({ annotation }) => annotation)
}
