import axios from '@nextcloud/axios'
import { generateOcsUrl } from '@nextcloud/router'
import type { MediaStatus, MediaStatusRecord } from '../types'

const baseUrl = (path: string) => generateOcsUrl('apps/mediaannotations/api/v1' + path)

/**
 *
 * @param fileId
 */
export async function fetchStatus(fileId: number, mediaVersion?: string): Promise<MediaStatusRecord> {
	const response = await axios.get(baseUrl(`/status/${fileId}`), { timeout: 30_000, params: mediaVersion ? { mediaVersion } : {} })
	return response.data.ocs.data
}

/**
 *
 * @param fileId
 * @param status
 */
export async function updateStatus(fileId: number, status: MediaStatus, mediaVersion?: string): Promise<MediaStatusRecord> {
	const response = await axios.put(baseUrl(`/status/${fileId}`), { status, mediaVersion })
	return response.data.ocs.data
}

/**
 *
 */
export async function assignEditor(fileId: number, editorUid: string, mediaVersion: string): Promise<MediaStatusRecord> {
	const response = await axios.put(baseUrl(`/status/${fileId}/editor`), { editorUid, mediaVersion })
	return response.data.ocs.data
}

/**
 *
 */
export interface FolderReview {
	fileId: number
	name: string
	mime: string
	openComments: number
	thumbsUp: number
	comments: number
	review: MediaStatusRecord
}

/**
 *
 */
export async function fetchFolderReviews(folderId: number): Promise<FolderReview[]> {
	const response = await axios.get(baseUrl(`/folders/${folderId}/reviews`))
	return response.data.ocs.data
}
