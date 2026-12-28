import axios from '@nextcloud/axios'
import type { TimedComment } from './feedbackImport'
import { generateOcsUrl } from '@nextcloud/router'
import type { Annotation, AnnotationsResponse, PublicAnnotation, PublicAnnotationsResponse, PublicConfig } from '../types'

const baseUrl = (path: string) => generateOcsUrl('apps/mediaannotations/api/v1' + path)
const publicBaseUrl = (token: string) => generateOcsUrl(`apps/mediaannotations/api/v1/public/${encodeURIComponent(token)}/annotations`)
const publicConfigUrl = () => generateOcsUrl('apps/mediaannotations/api/v1/public/config')
const publicTokenConfigUrl = (token: string) => generateOcsUrl(`apps/mediaannotations/api/v1/public/${encodeURIComponent(token)}/config`)

/**
 * Fetch annotations for a file.
 *
 * @param fileId File id
 * @param includeDeleted Include deleted
 * @param updatedSince Updated since (Unix seconds, inclusive; merge by annotation id)
 */
export async function fetchAnnotations(fileId: number, includeDeleted = false, updatedSince?: number | null, mediaVersion?: string): Promise<AnnotationsResponse> {
	const response = await axios.get(baseUrl(`/annotations/${fileId}`), {
		timeout: 30_000,
		params: {
			...(includeDeleted ? { includeDeleted: 'true' } : {}),
			...(mediaVersion ? { mediaVersion } : {}),
			...(typeof updatedSince === 'number' && Number.isFinite(updatedSince) && updatedSince > 0 ? { updatedSince } : {}),
		},
	})
	return response.data.ocs.data
}

/**
 * Create an annotation.
 *
 * @param params Annotation input
 * @param params.mediaVersion Expected media revision
 * @param params.fileId File id
 * @param params.content Comment text
 * @param params.timestampMs Timestamp (ms)
 * @param params.parentId Parent id
 * @param params.overlayData Overlay data
 */
export async function createAnnotation(params: {
	fileId: number
	mediaVersion?: string
	content: string
	timestampMs?: number | null
	parentId?: number | null
	overlayData?: string | null
}): Promise<Annotation> {
	const response = await axios.post(baseUrl('/annotations'), params)
	return response.data.ocs.data
}

/**
 * Update annotation content.
 *
 * @param id Annotation id
 * @param content Comment text
 */
export async function updateAnnotation(id: number, content: string): Promise<Annotation> {
	const response = await axios.put(baseUrl(`/annotations/${id}`), { content })
	return response.data.ocs.data
}

/**
 * Delete an annotation.
 *
 * @param id Annotation id
 */
export async function deleteAnnotation(id: number): Promise<void> {
	await axios.delete(baseUrl(`/annotations/${id}`))
}

/**
 * Accept an annotation.
 *
 * @param id Annotation id
 */
export async function acceptAnnotation(id: number): Promise<Annotation> {
	const response = await axios.post(baseUrl(`/annotations/${id}/accept`))
	return response.data.ocs.data
}

/**
 * Reopen an annotation.
 *
 * @param id Annotation id
 */
export async function reopenAnnotation(id: number): Promise<Annotation> {
	const response = await axios.post(baseUrl(`/annotations/${id}/reopen`))
	return response.data.ocs.data
}

/**
 * Fetch public-share annotations.
 *
 * @param token Share token
 * @param updatedSince Updated since (Unix seconds, inclusive; merge by annotation id)
 */
export async function fetchPublicAnnotations(token: string, updatedSince?: number | null, mediaVersion?: string): Promise<PublicAnnotationsResponse> {
	// Bypass caches so deletes resolve quickly for all viewers.
	const response = await axios.get(publicBaseUrl(token), {
		timeout: 30_000,
		params: {
			t: Date.now(),
			...(mediaVersion ? { mediaVersion } : {}),
			...(typeof updatedSince === 'number' && Number.isFinite(updatedSince) && updatedSince > 0 ? { updatedSince } : {}),
		},
		headers: { 'Cache-Control': 'no-cache' },
	})
	return response.data.ocs.data
}

/**
 * Create a public-share annotation.
 *
 * @param token Share token
 * @param params Annotation input
 * @param params.mediaVersion Expected media revision
 * @param params.content Comment text
 * @param params.timestampMs Timestamp (ms)
 * @param params.parentId Parent id
 * @param params.authorName Guest name
 * @param params.overlayData Overlay data
 */
export async function createPublicAnnotation(token: string, params: {
	mediaVersion?: string
	content: string
	timestampMs?: number | null
	parentId?: number | null
	authorName: string
	overlayData?: string | null
}): Promise<PublicAnnotation & { deleteSecret: string }> {
	const response = await axios.post(publicBaseUrl(token), params)
	return response.data.ocs.data
}

/**
 * Delete a public-share annotation.
 *
 * @param token Share token
 * @param id Annotation id
 * @param deleteSecret Delete secret
 */
export async function deletePublicAnnotation(token: string, id: number, deleteSecret?: string | null): Promise<void> {
	await axios.delete(
		generateOcsUrl(`apps/mediaannotations/api/v1/public/${encodeURIComponent(token)}/annotations/${id}`),
		{ headers: deleteSecret ? { 'X-MediaAnnotations-Receipt': deleteSecret } : undefined },
	)
}

/**
 * Fetch public-share configuration.
 *
 * @param token Share token
 */
export async function fetchPublicConfig(token?: string): Promise<PublicConfig> {
	const url = token ? publicTokenConfigUrl(token) : publicConfigUrl()
	try {
		const response = await axios.get(url)
		return response.data.ocs.data
	} catch {
		// Public share pages can run before Nextcloud's router/axios globals are ready.
		// Fall back to a direct OCS fetch.
		const root = (() => {
			try {
				const oc = (globalThis as unknown as { OC?: { getRootPath?: () => string } }).OC
				return typeof oc?.getRootPath === 'function' ? (oc.getRootPath() || '') : ''
			} catch {
				return ''
			}
		})()
		const fallbackUrl = token
			? `${root}/ocs/v2.php/apps/mediaannotations/api/v1/public/${encodeURIComponent(token)}/config?format=json`
			: `${root}/ocs/v2.php/apps/mediaannotations/api/v1/public/config?format=json`
		const res = await fetch(fallbackUrl, { headers: { 'OCS-APIRequest': 'true' } })
		const json = await res.json() as { ocs?: { data?: PublicConfig } }
		return (json?.ocs?.data ?? { enablePublicShareAnnotations: false, allowPublicShareDeletions: false }) as PublicConfig
	}
}

/** Edit a guest comment using the receipt issued on creation. */
export async function updatePublicAnnotation(token: string, id: number, content: string, deleteSecret: string): Promise<PublicAnnotation> {
	const response = await axios.put(`${publicBaseUrl(token)}/${id}`, { content, deleteSecret })
	return response.data.ocs.data
}

export type BatchResult = { ids: number[]; skipped: number[]; receipt: string | null }

/** Submit a complete, revision-pinned list with one request. */
export async function importAnnotations(fileId: number, mediaVersion: string, annotations: TimedComment[], durationMs?: number): Promise<BatchResult> {
	const response = await axios.post(baseUrl('/annotations/batch'), { fileId, mediaVersion, annotations, durationMs })
	return response.data.ocs.data
}

/** Only the rows covered by this server receipt are eligible for undo. */
export async function undoImport(fileId: number, mediaVersion: string, { ids, receipt }: BatchResult): Promise<void> {
	await axios.post(baseUrl('/annotations/batch/undo'), { fileId, mediaVersion, ids, receipt })
}
