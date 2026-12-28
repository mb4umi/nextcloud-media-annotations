import { describe, expect, it } from 'vitest'
import type { Annotation } from '../src/types'
import { countTotalComments, filterReplies, filterRootAnnotations } from '../src/sidebar/annotationData'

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

describe('annotation data helpers', () => {
	it('shows only open root threads by default', () => {
		const filtered = filterRootAnnotations([
			makeAnnotation({ id: 1, status: 'open' }),
			makeAnnotation({ id: 2, status: 'accepted' }),
			makeAnnotation({ id: 3, status: 'deleted' }),
			makeAnnotation({ id: 4, status: 'open' }),
		], 'open')

		expect(filtered.map((annotation) => annotation.id)).toEqual([1, 4])
	})

	it('shows only accepted root threads in accepted view', () => {
		const filtered = filterRootAnnotations([
			makeAnnotation({ id: 1, status: 'open' }),
			makeAnnotation({ id: 2, status: 'accepted' }),
			makeAnnotation({ id: 3, status: 'open' }),
			makeAnnotation({ id: 4, status: 'deleted' }),
		], 'accepted')

		expect(filtered.map((annotation) => annotation.id)).toEqual([2])
	})

	it('shows only deleted root threads in deleted view', () => {
		const filtered = filterRootAnnotations([
			makeAnnotation({ id: 1, status: 'open' }),
			makeAnnotation({ id: 2, status: 'accepted' }),
			makeAnnotation({ id: 3, status: 'deleted' }),
			makeAnnotation({ id: 4, status: 'deleted' }),
		], 'deleted')

		expect(filtered.map((annotation) => annotation.id)).toEqual([3, 4])
	})

	it('shows only open replies in open view', () => {
		const filtered = filterReplies([
			makeAnnotation({ id: 1, status: 'open', parentId: 10 }),
			makeAnnotation({ id: 2, status: 'deleted', parentId: 10 }),
		], 'open')

		expect(filtered.map((annotation) => annotation.id)).toEqual([1])
	})

	it('counts root annotations and replies for the overlay badge without deleted entries', () => {
		expect(countTotalComments({
			annotations: [
				makeAnnotation({ id: 1 }),
				makeAnnotation({ id: 2, status: 'deleted' }),
			],
			threads: {
				1: [makeAnnotation({ id: 3, parentId: 1 })],
				2: [
					makeAnnotation({ id: 4, parentId: 2, status: 'deleted' }),
					makeAnnotation({ id: 5, parentId: 2 }),
				],
			},
		})).toBe(3)
	})
	it('retains live roots as context for deleted replies', () => {
		const roots = [makeAnnotation({ id: 1 }), makeAnnotation({ id: 2 })]
		const threads = { 1: [makeAnnotation({ parentId: 1, status: 'deleted' })] }
		expect(filterRootAnnotations(roots, 'deleted', threads).map((root) => root.id)).toEqual([1])
	})

	it('retains open replies when the root thread is accepted', () => {
		expect(filterReplies([makeAnnotation({ status: 'open', parentId: 1 })], 'accepted')).toHaveLength(1)
	})

})
