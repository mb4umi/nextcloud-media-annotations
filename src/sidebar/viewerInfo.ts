import { encodePath } from '@nextcloud/paths'
import { isMediaMime } from '../types'

const EXTENSION_MIME_MAP: Record<string, string> = {
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	gif: 'image/gif',
	webp: 'image/webp',
	svg: 'image/svg+xml',
	bmp: 'image/bmp',
	tiff: 'image/tiff',
	mp4: 'video/mp4',
	webm: 'video/webm',
	ogv: 'video/ogg',
	mov: 'video/quicktime',
	avi: 'video/x-msvideo',
	mkv: 'video/x-matroska',
	m4v: 'video/mp4',
}

/**
 * Infer a media MIME type from a file path extension.
 * Returns empty string when the extension is unknown or non-media.
 * @param path
 */
export function inferMimeFromPath(path: string): string {
	const dot = path.lastIndexOf('.')
	if (dot === -1 || dot === path.length - 1) return ''
	const ext = path.slice(dot + 1).toLowerCase()
	return EXTENSION_MIME_MAP[ext] ?? ''
}

type UnknownRecord = Record<string, unknown>

export type ViewerFileInfo = UnknownRecord & {
	mimetype?: string
	mime?: string
	path?: string
	davPath?: string
	source?: string
	filename?: string
	name?: string
	basename?: string
}

/**
 * Narrow unknown values to plain object records.
 *
 * @param value Value to inspect.
 */
function isRecord(value: unknown): value is UnknownRecord {
	return typeof value === 'object' && value !== null
}

/**
 *
 */
function getCurrentUserUid(): string | null {
	try {
		const oc = (globalThis as unknown as { OC?: { getCurrentUser?: () => { uid?: string } } }).OC
		const uid = oc?.getCurrentUser?.()?.uid
		return typeof uid === 'string' && uid.length > 0 ? uid : null
	} catch {
		return null
	}
}

/**
 * Build the `remote.php/dav/files/{uid}{path}` source URL used by the NC 33
 * Files sidebar/Pinia store to look up a node. Matches what the Viewer emits
 * on `viewer:sidebar:open`. Returns `null` when we can't determine a usable
 * path or user id.
 * @param fileInfo
 * @param origin
 */
export function buildDavSourceUrl(
	fileInfo: ViewerFileInfo | null | undefined,
	origin: string,
): string | null {
	if (typeof fileInfo?.source === 'string') {
		try {
			const url = new URL(fileInfo.source, origin)
			if (url.origin === origin && url.pathname.includes('/remote.php/dav/files/')) return url.href
		} catch { /* Fall back to a Files-relative path. */ }
	}
	const uid = getCurrentUserUid()
	if (!uid) return null
	const relative = deriveSidebarPathForOpen(fileInfo, origin)
		?? getSidebarOpenTarget(fileInfo, origin)
	if (!relative) return null
	const withLeading = relative.startsWith('/') ? relative : `/${relative}`
	const root = (globalThis as { OC?: { getRootPath?: () => string } }).OC?.getRootPath?.() ?? ''
	const base = origin.replace(/\/+$/, '') + root.replace(/\/+$/, '')
	// `encodePath` preserves slashes and matches the encoding used by
	// `@nextcloud/files` for node `source` URLs (derived from WebDAV
	// PROPFIND responses), so a Map lookup keyed by source will hit.
	return `${base}/remote.php/dav/files/${encodeURIComponent(uid)}${encodePath(withLeading)}`
}

/**
 * Strip viewer/DAV prefixes `/uid` and `/files/uid` to produce Files-relative DAV paths
 * (relative to `dav/files/{uid}/`). Examples: `/admin` → `/`, `/admin/Unterordner` → `/Unterordner`,
 * `/files/admin/Photos/x` → `/Photos/x`.
 * @param path
 */
export function normalizeFilesPathForSidebar(path: string): string {
	if (!path.startsWith('/')) {
		return path
	}
	const uid = getCurrentUserUid()
	const p = path.endsWith('/') && path.length > 1 ? path.slice(0, -1) : path
	if (!uid) {
		return p
	}
	const prefixes = [`/files/${uid}`, `/${uid}`]
	for (const prefix of prefixes) {
		if (p === prefix) {
			return '/'
		}
		if (p.startsWith(`${prefix}/`)) {
			const rest = p.slice(prefix.length)
			return rest.length > 0 ? rest : '/'
		}
	}
	return p
}

/**
 * Extract a numeric file id from any of the common legacy/current fields.
 *
 * Nextcloud surfaces file ids inconsistently depending on which layer provides
 * the object (`id`, `fileId`, or legacy `fileid`). We normalize to a single
 * number here. When the Viewer omits ids, the Files URL (`/apps/files/files/<id>`,
 * `openfile`, `fileid`) is used as a fallback.
 * @param fileInfo
 */
export function getNumericFileId(fileInfo: unknown): number {
	if (isRecord(fileInfo)) {
		const raw = (fileInfo as UnknownRecord).id
			?? (fileInfo as UnknownRecord).fileId
			?? (fileInfo as UnknownRecord).fileid
			?? (fileInfo as UnknownRecord).file_id
		const num = typeof raw === 'number' ? raw : Number(raw ?? 0)
		if (Number.isFinite(num) && num > 0) {
			return num
		}
	}
	if (typeof globalThis.window === 'undefined' || !window.location) {
		return 0
	}
	try {
		const m = window.location.pathname.match(/\/apps\/files\/files\/(\d+)/)
		const fromPath = m ? Number(m[1]) : 0
		if (Number.isFinite(fromPath) && fromPath > 0) {
			return fromPath
		}
		const params = new URLSearchParams(window.location.search)
		for (const key of ['openfile', 'fileid', 'fileId']) {
			const v = params.get(key)
			if (v) {
				const n = Number(v)
				if (Number.isFinite(n) && n > 0) {
					return n
				}
			}
		}
	} catch {
		// ignore
	}
	return 0
}

/**
 * Reads the active Viewer file metadata from its public OCA.Viewer integration.
 *
 * @param oca The current global `OCA` value.
 */
/**
 * Turn a WebDAV URL from the DAV layer into a Files-relative path suitable for
 * `OCA.Files.Sidebar.open()` (e.g. `/remote.php/dav/files/alice/Photos/a.jpg` → `/Photos/a.jpg`).
 * @param davPath
 */
export function normalizeDavPathToSidebarPath(davPath: string): string | null {
	const marker = '/remote.php/dav/files/'
	const start = davPath.indexOf(marker)
	if (start < 0) {
		return null
	}
	const rest = davPath.slice(start + marker.length)
	const slash = rest.indexOf('/')
	if (slash === -1) {
		return '/'
	}
	const rel = rest.slice(slash)
	try { return decodeURIComponent(rel) || '/' } catch { return null }
}

/**
 *
 * @param path
 */
export function pathBasenameLooksLikeFile(path: string): boolean {
	const trimmed = path.endsWith('/') ? path.slice(0, -1) : path
	const last = trimmed.slice(trimmed.lastIndexOf('/') + 1)
	return last.includes('.') && !last.endsWith('.')
}

/**
 *
 * @param oca
 */
export function getViewerFileInfoFromOca(oca: unknown): ViewerFileInfo | null {
	if (!isRecord(oca)) {
		return null
	}

	const viewer = isRecord(oca.Viewer) ? oca.Viewer : null
	if (viewer === null) {
		return null
	}

	const fileInfo = (isRecord(viewer.fileInfo) ? viewer.fileInfo : null)
		?? (isRecord(viewer.file) ? viewer.file : null)

	if (fileInfo !== null) {
		const mime = typeof fileInfo.mimetype === 'string'
			? fileInfo.mimetype
			: typeof fileInfo.mime === 'string'
				? fileInfo.mime
				: ''
		return isMediaMime(mime) ? (fileInfo as ViewerFileInfo) : null
	}

	// OCA.Viewer.file is a string path (e.g. "/Folder/photo.jpg") when the Viewer
	// was opened via OCA.Viewer.open({ path }). Build a synthetic ViewerFileInfo
	// so downstream path-resolution (getSidebarOpenTarget) has a filename to work with.
	// Infer mime from the file extension first (available immediately), falling back
	// to DOM media detection (which may lag behind Viewer mount).
	if (typeof viewer.file === 'string' && viewer.file.length > 0) {
		let mime = inferMimeFromPath(viewer.file as string)
		if (!mime) {
			const viewerEl = typeof document !== 'undefined' ? document.getElementById('viewer') : null
			const isVideo = !!viewerEl?.querySelector('video')
			const isImage = !isVideo && !!viewerEl?.querySelector('img')
			mime = isVideo ? 'video/mp4' : (isImage ? 'image/jpeg' : '')
		}
		if (isMediaMime(mime)) {
			let fileId: unknown = isRecord(viewer.fileInfo)
				? (viewer.fileInfo as { fileid?: unknown }).fileid
				: undefined
			if (fileId == null && typeof globalThis.window !== 'undefined') {
				fileId = getNumericFileId({}) || undefined
			}
			return {
				filename: viewer.file as string,
				mimetype: mime,
				...(fileId != null ? { id: fileId } : {}),
			} as ViewerFileInfo
		}
	}

	return null
}

/**
 * Resolve the current Files directory for Viewer path metadata.
 * @param fileInfo Viewer file metadata.
 * @param origin Page origin.
 */
export function getFilesListDirForViewerFile(fileInfo: unknown, origin: string): string {
	const fi = fileInfo as { path?: unknown; source?: unknown }
	let dir = '/'
	const path = typeof fi.path === 'string' ? fi.path.replace(/\/$/, '') : ''
	if (path) {
		const lastSlash = path.lastIndexOf('/')
		const lastSeg = path.slice(lastSlash + 1)
		const looksLikeFile = lastSeg.includes('.') && !lastSeg.endsWith('.')
		dir = looksLikeFile ? (lastSlash <= 0 ? '/' : path.slice(0, lastSlash)) : path
	} else if (typeof fi.source === 'string') {
		try {
			const d = new URL(fi.source, origin).searchParams.get('dir')
			if (d) {
				dir = d
			}
		} catch {
			// ignore
		}
	}
	if (dir === '/' && typeof globalThis.window !== 'undefined' && typeof window.location?.search === 'string') {
		try {
			const d = new URLSearchParams(window.location.search).get('dir')
			if (d) {
				dir = d
			}
		} catch {
			// ignore
		}
	}
	return normalizeFilesPathForSidebar(dir)
}

/**
 * Builds a Files-relative DAV path when
 * `getSidebarOpenTarget` is null (e.g. directory-only `path` plus a file id).
 * Requires `name` or `basename` on `fileInfo` to combine with the resolved list directory.
 * @param fileInfo
 * @param origin
 */
export function deriveSidebarPathForOpen(
	fileInfo: ViewerFileInfo | null | undefined,
	origin: string,
): string | null {
	const fileName = typeof fileInfo?.name === 'string' && fileInfo.name.length > 0
		? fileInfo.name
		: typeof fileInfo?.basename === 'string' && fileInfo.basename.length > 0
			? fileInfo.basename
			: null

	if (!fileName) {
		return null
	}

	const dir = getFilesListDirForViewerFile(fileInfo, origin)
	const d = dir.endsWith('/') ? dir.slice(0, -1) : dir
	if (d === '' || d === '/') {
		return `/${fileName}`
	}
	return `${d}/${fileName}`
}

/**
 *
 * @param fileInfo
 * @param origin
 */
export function getSidebarOpenTarget(
	fileInfo: ViewerFileInfo | null | undefined,
	origin: string,
): string | null {
	const fileId = getNumericFileId(fileInfo)

	const fileName = typeof fileInfo?.name === 'string' && fileInfo.name.length > 0
		? fileInfo.name
		: typeof fileInfo?.basename === 'string' && fileInfo.basename.length > 0
			? fileInfo.basename
			: null

	if (typeof fileInfo?.path === 'string' && fileInfo.path.length > 0) {
		if (fileName !== null) {
			const trimmed = fileInfo.path.endsWith('/') ? fileInfo.path.slice(0, -1) : fileInfo.path
			const normalizedPath = normalizeFilesPathForSidebar(trimmed)
			if (normalizedPath === '' || normalizedPath === '/') {
				return `/${fileName}`
			}

			if (normalizedPath.endsWith(`/${fileName}`)) {
				return normalizedPath
			}

			return normalizeFilesPathForSidebar(`${normalizedPath}/${fileName}`)
		}
	}

	// Viewer often exposes a full Files-relative path here even when `path` is wrong or absent.
	if (typeof fileInfo?.filename === 'string' && fileInfo.filename.length > 0) {
		return normalizeFilesPathForSidebar(fileInfo.filename)
	}

	if (typeof fileInfo?.path === 'string' && fileInfo.path.length > 0) {
		const normalizedPath = normalizeFilesPathForSidebar(
			fileInfo.path.endsWith('/') ? fileInfo.path.slice(0, -1) : fileInfo.path,
		)
		if (pathBasenameLooksLikeFile(normalizedPath)) {
			return normalizedPath
		}
		// Directory-only `path` breaks `Sidebar.open()` (WebDAV 404). Caller should use Files router + fileid.
		if (fileId > 0) {
			return null
		}
		// Never pass a bare folder (e.g. `/admin`) — sidebar shows that folder, not the open media file.
		return null
	}

	const directPath = typeof fileInfo?.davPath === 'string' && fileInfo.davPath.length > 0
		? fileInfo.davPath
		: null
	if (directPath && directPath.length > 0) {
		const normalized = normalizeDavPathToSidebarPath(directPath)
		return normalized ?? directPath
	}

	if (typeof fileInfo?.source === 'string' && fileInfo.source.length > 0) {
		try {
			const u = new URL(fileInfo.source, origin)
			const qid = u.searchParams.get('fileid')
			if (qid) {
				const n = Number(qid)
				if (Number.isFinite(n) && n > 0) {
					return null
				}
			}
			const davNormalized = normalizeDavPathToSidebarPath(u.pathname)
			if (davNormalized) {
				return davNormalized
			}
			return u.pathname
		} catch {
			return fileInfo.source
		}
	}

	return null
}
