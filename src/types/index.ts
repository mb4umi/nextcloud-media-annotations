export interface Annotation {
	id: number
	mediaVersion?: string
	fileId: number
	userId: string | null
	authorName: string
	content: string
	timestampMs: number | null
	parentId: number | null
	status: 'open' | 'accepted' | 'deleted'
	overlayData: string | null
	belongsToCurrentShare?: boolean
	createdAt: number
	updatedAt: number
	resolvedBy: string | null
	resolvedAt: number | null
}

export type PublicAnnotation = Pick<Annotation,
	'id' | 'authorName' | 'content' | 'timestampMs' | 'parentId' | 'overlayData' | 'createdAt' | 'updatedAt'
> & {
	status: Exclude<Annotation['status'], 'deleted'>
	isGuest: boolean
	belongsToCurrentShare: boolean
}

export interface AnnotationThread {
	root: Annotation
	replies: Annotation[]
}

export type MediaStatus = 'none' | 'in_review' | 'reviewed' | 'old_version' | 'approved'

export interface MediaStatusRecord {
	mediaVersion?: string
	currentVersion?: string
	canManage?: boolean
	editorUid?: string
	editors?: { uid: string; displayName: string }[]
	approvalName?: string
	approvalAt?: number
	id: number | null
	fileId: number
	status: MediaStatus
	updatedBy: string
	updatedAt: number
}

export const MEDIA_STATUS_LABELS: Record<MediaStatus, string> = {
	none: 'No status',
	in_review: 'In review',
	reviewed: 'Reviewed (without approval)',
	approved: 'Approved',
	old_version: 'Old version',
}

export interface AnnotationData<T extends Annotation | PublicAnnotation = Annotation | PublicAnnotation> {
	mediaVersion?: string
	annotations: T[]
	threads: Record<number, T[]>
}

export interface AnnotationsResponse extends AnnotationData<Annotation> {
	currentVersion?: string
	versions?: string[]
	currentUserId?: string
	canWrite?: boolean
}

export interface PublicAnnotationsResponse extends AnnotationData<PublicAnnotation> {
	review?: Pick<MediaStatusRecord, 'status' | 'mediaVersion' | 'approvalName' | 'approvalAt'>
}

export interface PublicConfig {
	canModerateAnnotations?: boolean
	enablePublicShareAnnotations: boolean
	allowPublicShareDeletions: boolean
}

/**
 *
 * @param mime
 */
export function isMediaMime(mime: string): boolean {
	return mime.startsWith('image/') || mime.startsWith('video/')
}

/**
 *
 * @param mime
 */
export function isVideoMime(mime: string): boolean {
	return mime.startsWith('video/')
}

/**
 *
 * @param ms
 */
export function formatTimestamp(ms: number | null): string {
	if (ms === null) return ''
	const totalSeconds = Math.floor(ms / 1000)
	const minutes = Math.floor(totalSeconds / 60)
	const seconds = totalSeconds % 60
	return `${minutes}:${seconds.toString().padStart(2, '0')}`
}
