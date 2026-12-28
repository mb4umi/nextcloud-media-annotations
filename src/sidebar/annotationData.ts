import type { Annotation, AnnotationData, PublicAnnotation } from '../types'

export type AnnotationViewMode = 'open' | 'accepted' | 'deleted'

/**
 * Returns the root threads that should stay visible in the sidebar.
 *
 * @param annotations Root-level annotations for the active file.
 * @param mode The active view mode (open / accepted / deleted).
 * @param threads
 */
export function filterRootAnnotations(
	annotations: readonly (Annotation | PublicAnnotation)[],
	mode: AnnotationViewMode,
	threads: AnnotationData['threads'] = {},
): (Annotation | PublicAnnotation)[] {
	return annotations.filter((annotation) => annotation.status === mode
		|| (mode === 'deleted' && threads[annotation.id]?.some((reply) => reply.status === 'deleted')))
}

/**
 * Counts roots plus replies for the overlay badge.
 *
 * @param data Annotation response data from the API.
 */
export function countTotalComments(data: AnnotationData): number {
	let total = data.annotations.filter((annotation) => annotation.status !== 'deleted').length

	for (const replies of Object.values(data.threads ?? {})) {
		total += replies.filter((reply) => reply.status !== 'deleted').length
	}

	return total
}

/**
 *
 * @param replies
 * @param mode
 */
export function filterReplies(
	replies: readonly (Annotation | PublicAnnotation)[],
	mode: AnnotationViewMode,
): (Annotation | PublicAnnotation)[] {
	return replies.filter((reply) => mode === 'deleted' ? reply.status === 'deleted' : reply.status !== 'deleted')
}
