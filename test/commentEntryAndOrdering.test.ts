import { describe, expect, it, vi } from 'vitest'
import type { Annotation } from '../src/types'
import { handleTextareaSubmitKeydown, sortRootAnnotations } from '../src/sidebar/commentBehavior'

function makeAnnotation(overrides: Partial<Annotation>): Annotation {
	return {
		id: overrides.id ?? 1,
		fileId: overrides.fileId ?? 10,
		userId: overrides.userId ?? 'user-1',
		authorName: overrides.authorName ?? 'Author',
		content: overrides.content ?? 'Comment',
		timestampMs: overrides.timestampMs ?? null,
		parentId: overrides.parentId ?? null,
		status: overrides.status ?? 'open',
		overlayData: overrides.overlayData ?? null,
		belongsToCurrentShare: overrides.belongsToCurrentShare ?? false,
		createdAt: overrides.createdAt ?? 1,
		updatedAt: overrides.updatedAt ?? 1,
		resolvedBy: overrides.resolvedBy ?? null,
		resolvedAt: overrides.resolvedAt ?? null,
	}
}

describe('comment entry keyboard behavior', () => {
	it('submits on Enter for comment textareas', () => {
		const submit = vi.fn()
		const preventDefault = vi.fn()
		const stopImmediatePropagation = vi.fn()

		handleTextareaSubmitKeydown({
			key: 'Enter',
			shiftKey: false,
			preventDefault,
			stopImmediatePropagation,
		}, submit)

		expect(stopImmediatePropagation).toHaveBeenCalledTimes(1)
		expect(preventDefault).toHaveBeenCalledTimes(1)
		expect(submit).toHaveBeenCalledTimes(1)
	})

	it('keeps Shift+Enter for multiline comments', () => {
		const submit = vi.fn()
		const preventDefault = vi.fn()
		const stopImmediatePropagation = vi.fn()

		handleTextareaSubmitKeydown({
			key: 'Enter',
			shiftKey: true,
			preventDefault,
			stopImmediatePropagation,
		}, submit)

		expect(stopImmediatePropagation).toHaveBeenCalledTimes(1)
		expect(preventDefault).not.toHaveBeenCalled()
		expect(submit).not.toHaveBeenCalled()
	})

	it.each([
		['isComposing', { isComposing: true }],
		['Safari keyCode 229', { isComposing: false, keyCode: 229 }],
	])('does not submit Enter while an IME is composing (%s)', (_label, compositionState) => {
		const submit = vi.fn()
		const preventDefault = vi.fn()
		const stopImmediatePropagation = vi.fn()

		handleTextareaSubmitKeydown({
			key: 'Enter',
			shiftKey: false,
			preventDefault,
			stopImmediatePropagation,
			...compositionState,
		}, submit)

		expect(stopImmediatePropagation).not.toHaveBeenCalled()
		expect(preventDefault).not.toHaveBeenCalled()
		expect(submit).not.toHaveBeenCalled()
	})
})

describe('thread ordering', () => {
	it('sorts timestamped roots by video time and leaves untimestamped ones last', () => {
		const sorted = sortRootAnnotations([
			makeAnnotation({ id: 1, timestampMs: null }),
			makeAnnotation({ id: 2, timestampMs: 5000 }),
			makeAnnotation({ id: 3, timestampMs: 1000 }),
			makeAnnotation({ id: 4, timestampMs: null }),
		])

		expect(sorted.map((annotation) => annotation.id)).toEqual([3, 2, 1, 4])
	})

	it('keeps the original order for equal timestamps', () => {
		const sorted = sortRootAnnotations([
			makeAnnotation({ id: 1, timestampMs: 1000 }),
			makeAnnotation({ id: 2, timestampMs: 1000 }),
			makeAnnotation({ id: 3, timestampMs: 2000 }),
		])

		expect(sorted.map((annotation) => annotation.id)).toEqual([1, 2, 3])
	})
})
