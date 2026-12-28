import { getSharingToken, isPublicShare } from '@nextcloud/sharing/public'

/**
 *
 * @param url
 */
export function extractShareTokenFromUrl(url: string): string | null {
	// Prefer Nextcloud's public-share initial state.
	try {
		// The URL fallback also works before the public-share initial state is loaded.
		// eslint-disable-next-line @typescript-eslint/no-use-before-define
		if (typeof isPublicShare === 'function' && isPublicShare() && typeof getSharingToken === 'function') {
			const token = getSharingToken()
			return token ? String(token) : null
		}
	} catch {
		// ignore and fall back to URL parsing
	}

	try {
		const u = new URL(url, 'http://localhost')
		const path = u.pathname
		// Support /s/<token> and /index.php/s/<token>
		const m = path.match(/\/(?:index\.php\/)?s\/([^/?#]+)\/?$/)
		if (!m?.[1]) return null
		return decodeURIComponent(m[1])
	} catch {
		return null
	}
}
