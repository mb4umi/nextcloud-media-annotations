import { afterEach, describe, expect, it, vi } from 'vitest'
import {
	buildDavSourceUrl,
	deriveSidebarPathForOpen,
	getFilesListDirForViewerFile,
	getNumericFileId,
	getSidebarOpenTarget,
	getViewerFileInfoFromOca,
	normalizeDavPathToSidebarPath,
	normalizeFilesPathForSidebar,
} from '../src/sidebar/viewerInfo'

describe('viewer info helpers', () => {
	afterEach(() => {
		vi.unstubAllGlobals()
	})
	it('returns the current media file info from OCA.Viewer.fileInfo', () => {
		expect(getViewerFileInfoFromOca({
			Viewer: {
				fileInfo: {
					id: 42,
					mimetype: 'image/jpeg',
					path: '/files/test/image.jpg',
				},
			},
		})).toEqual({
			id: 42,
			mimetype: 'image/jpeg',
			path: '/files/test/image.jpg',
		})
	})

	it('falls back to OCA.Viewer.file and ignores non-media entries', () => {
		expect(getViewerFileInfoFromOca({
			Viewer: {
				file: {
					id: 99,
					mime: 'video/mp4',
				},
			},
		})).toEqual({
			id: 99,
			mime: 'video/mp4',
		})

		expect(getViewerFileInfoFromOca({
			Viewer: {
				fileInfo: {
					id: 12,
					mimetype: 'application/pdf',
				},
			},
		})).toBeNull()
	})

	it('uses the concrete file path for sidebar.open even when a file id is present', () => {
		expect(getSidebarOpenTarget({
			id: 99,
			path: '/files/test/video.mp4',
		}, 'https://cloud.example')).toBe('/files/test/video.mp4')
	})

	it('returns null for directory-only paths when a file id is present (caller uses Files router)', () => {
		expect(getSidebarOpenTarget({
			path: '/admin',
			id: 5,
		}, 'https://cloud.example')).toBe(null)
	})

	it('returns null for bare user-folder paths without a file id (never sidebar.open the folder)', () => {
		expect(getSidebarOpenTarget({
			path: '/admin',
		}, 'https://cloud.example')).toBe(null)
	})

	it('normalizes WebDAV paths to Files-relative paths', () => {
		expect(normalizeDavPathToSidebarPath('/remote.php/dav/files/alice/Photos/x.mp4')).toBe('/Photos/x.mp4')
		expect(normalizeDavPathToSidebarPath('/files/local/x.mp4')).toBe(null)
	})

	it('strips /uid and /files/uid prefixes for sidebar paths (home and subfolders)', () => {
		expect(normalizeFilesPathForSidebar('/admin/Unterordner')).toBe('/admin/Unterordner')

		vi.stubGlobal('OC', { getCurrentUser: () => ({ uid: 'admin' }) })
		expect(normalizeFilesPathForSidebar('/admin')).toBe('/')
		expect(normalizeFilesPathForSidebar('/admin/Unterordner')).toBe('/Unterordner')
		expect(normalizeFilesPathForSidebar('/admin/Unterordner/video.mp4')).toBe('/Unterordner/video.mp4')
		expect(normalizeFilesPathForSidebar('/files/admin/Unterordner')).toBe('/Unterordner')
	})

	it('opens the correct path for media inside a subfolder when viewer uses /uid/... paths', () => {
		vi.stubGlobal('OC', { getCurrentUser: () => ({ uid: 'admin' }) })
		expect(getSidebarOpenTarget({
			path: '/admin/Unterordner',
			name: 'clip.mp4',
			id: 501,
		}, 'https://cloud.example')).toBe('/Unterordner/clip.mp4')

		expect(getFilesListDirForViewerFile({
			path: '/admin/Unterordner/movie.mp4',
		}, 'https://cloud.example')).toBe('/Unterordner')

		expect(deriveSidebarPathForOpen({
			path: '/admin/Unterordner',
			id: 501,
			name: 'movie.mp4',
		}, 'https://cloud.example')).toBe('/Unterordner/movie.mp4')
	})

	it('prefers direct sidebar targets from path-like fields when no file id', () => {
		expect(getSidebarOpenTarget({
			path: '/files/test/video.mp4',
		}, 'https://cloud.example')).toBe('/files/test/video.mp4')

		expect(getSidebarOpenTarget({
			path: '/admin',
			name: 'video.mp4',
		}, 'https://cloud.example')).toBe('/admin/video.mp4')

		vi.stubGlobal('OC', { getCurrentUser: () => ({ uid: 'admin' }) })
		expect(getSidebarOpenTarget({
			path: '/admin',
			name: 'video.mp4',
		}, 'https://cloud.example')).toBe('/video.mp4')

		expect(getSidebarOpenTarget({
			davPath: '/remote.php/dav/files/test/video.mp4',
		}, 'https://cloud.example')).toBe('/video.mp4')
	})

	it('uses the viewer filename as a sidebar open target', () => {
		expect(getSidebarOpenTarget({
			filename: '/Nextcloud.png',
		} as any, 'https://cloud.example')).toBe('/Nextcloud.png')
	})

	it('derives a sidebar target from source urls when needed', () => {
		expect(getSidebarOpenTarget({
			source: 'https://cloud.example/apps/files/?dir=/Videos&fileid=42',
		}, 'https://cloud.example')).toBe(null)

		expect(getSidebarOpenTarget({
			source: '/apps/files/?dir=/Videos&fileid=42',
		}, 'https://cloud.example')).toBe(null)

		expect(getSidebarOpenTarget({
			source: 'https://cloud.example/apps/files/',
		}, 'https://cloud.example')).toBe('/apps/files/')
	})

	it('normalizes DAV source URLs to Files-relative sidebar paths', () => {
		expect(getSidebarOpenTarget({
			source: 'https://cloud.example/remote.php/dav/files/admin/Photos/pic.jpg',
		}, 'https://cloud.example')).toBe('/Photos/pic.jpg')

		expect(getSidebarOpenTarget({
			source: 'https://cloud.example/remote.php/dav/files/admin/video.mp4',
		}, 'https://cloud.example')).toBe('/video.mp4')
	})

	it('builds synthetic fileInfo from OCA.Viewer.file when it is a string path', () => {
		vi.stubGlobal('document', {
			getElementById: (id: string) => id === 'viewer' ? {
				querySelector: (sel: string) => sel === 'video' ? null : (sel === 'img' ? {} : null),
			} : null,
		})

		const result = getViewerFileInfoFromOca({
			Viewer: {
				file: '/Unterordner/photo.jpg',
				fileInfo: null,
			},
		})
		expect(result).toEqual({
			filename: '/Unterordner/photo.jpg',
			mimetype: 'image/jpeg',
		})
	})

	it('returns null from OCA.Viewer.file string when no media is detected in viewer DOM', () => {
		vi.stubGlobal('document', {
			getElementById: () => ({
				querySelector: () => null,
			}),
		})

		expect(getViewerFileInfoFromOca({
			Viewer: {
				file: '/document.pdf',
				fileInfo: null,
			},
		})).toBeNull()
	})

	it('derives list dir for Files router from path, source, or /', () => {
		expect(getFilesListDirForViewerFile({
			path: '/files/test/video.mp4',
		}, 'https://cloud.example')).toBe('/files/test')

		expect(getFilesListDirForViewerFile({
			path: '/admin',
		}, 'https://cloud.example')).toBe('/admin')

		vi.stubGlobal('OC', { getCurrentUser: () => ({ uid: 'admin' }) })
		expect(getFilesListDirForViewerFile({
			path: '/admin',
		}, 'https://cloud.example')).toBe('/')

		expect(getFilesListDirForViewerFile({
			source: '/apps/files/?dir=/Photos&fileid=1',
		}, 'https://cloud.example')).toBe('/Photos')
	})

	it('deriveSidebarPathForOpen joins list dir and file name when direct target is unavailable', () => {
		expect(deriveSidebarPathForOpen({
			path: '/admin',
			id: 5,
			name: 'clip.mp4',
		}, 'https://cloud.example')).toBe('/admin/clip.mp4')

		vi.stubGlobal('OC', { getCurrentUser: () => ({ uid: 'admin' }) })
		expect(deriveSidebarPathForOpen({
			path: '/admin',
			id: 5,
			name: 'clip.mp4',
		}, 'https://cloud.example')).toBe('/clip.mp4')

		expect(deriveSidebarPathForOpen({
			path: '/admin',
			id: 5,
		}, 'https://cloud.example')).toBe(null)
	})

	it('extracts numeric file ids from id/fileId/fileid variants', () => {
		expect(getNumericFileId({ id: 12 })).toBe(12)
		expect(getNumericFileId({ fileId: 34 })).toBe(34)
		expect(getNumericFileId({ fileid: 56 })).toBe(56)
		expect(getNumericFileId({ fileid: '78' })).toBe(78)
		expect(getNumericFileId({ file_id: 90 })).toBe(90)
		expect(getNumericFileId({})).toBe(0)
	})

	it('falls back to file id from the Files URL when fileInfo omits id', () => {
		vi.stubGlobal('window', {
			location: {
				pathname: '/apps/files/files/999',
				search: '?dir=/&openfile=999',
			},
		})
		expect(getNumericFileId({})).toBe(999)

		vi.stubGlobal('window', {
			location: {
				pathname: '/apps/files',
				search: '?dir=/Photos&fileid=12',
			},
		})
		expect(getNumericFileId({})).toBe(12)
	})
	it('includes the Nextcloud webroot and encodes filenames once', () => {
		vi.stubGlobal('OC', { getCurrentUser: () => ({ uid: 'alice' }), getRootPath: () => '/nextcloud' })
		expect(buildDavSourceUrl({ path: '/Photos/100% view.jpg' }, 'https://cloud.example')).toBe('https://cloud.example/nextcloud/remote.php/dav/files/alice/Photos/100%25%20view.jpg')
	})

	it('preserves supplied DAV sources and decodes them only for Files-relative paths', () => {
		const source = 'https://cloud.example/nextcloud/remote.php/dav/files/alice/Photos/100%25%20view.jpg'
		expect(buildDavSourceUrl({ source }, 'https://cloud.example')).toBe(source)
		expect(normalizeDavPathToSidebarPath(new URL(source).pathname)).toBe('/Photos/100% view.jpg')
	})

})
