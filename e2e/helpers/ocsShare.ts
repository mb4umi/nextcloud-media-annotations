export type OcsShare = { url: string; token: string; id: string }

/**
 * Create a public link share (shareType=3) for a path in the user's Files.
 *
 * @param baseURL Nextcloud base URL (e.g. http://localhost:8080)
 * @param username Nextcloud username
 * @param password Nextcloud password
 * @param path File path in the user's files (e.g. "/Nextcloud.png")
 */
export async function createPublicLinkShare(baseURL: string, username: string, password: string, path: string, options: { sharePassword?: string; permissions?: number } = {}): Promise<OcsShare> {
	const url = `${baseURL}/ocs/v2.php/apps/files_sharing/api/v1/shares?format=json`
	const body = new URLSearchParams()
	body.set('path', path)
	body.set('shareType', '3')
	// Read-only is sufficient for public comments in our app.
	body.set('permissions', String(options.permissions ?? 1))
	if (options.sharePassword) body.set('password', options.sharePassword)

	const auth = Buffer.from(`${username}:${password}`, 'utf-8').toString('base64')
	const res = await fetch(url, {
		method: 'POST',
		headers: {
			'OCS-APIRequest': 'true',
			Authorization: `Basic ${auth}`,
			'Content-Type': 'application/x-www-form-urlencoded',
		},
		body,
	})
	if (!res.ok) {
		const txt = await res.text().catch(() => '')
		throw new Error(`Failed to create share (${res.status}): ${txt}`)
	}

	const json = await res.json() as { ocs?: { data?: { url?: string; token?: string; id?: string } } }
	const shareUrl = json?.ocs?.data?.url
	const token = json?.ocs?.data?.token
	if (!shareUrl || !token) {
		throw new Error(`Unexpected share response: ${JSON.stringify(json)}`)
	}
	// Force the public share into "detail/viewer open" mode so media preview DOM exists
	// and our public-share overlay/drawer can mount deterministically.
	const entryUrl = shareUrl.includes('?') ? `${shareUrl}&openfile=true` : `${shareUrl}?openfile=true`
	return { url: entryUrl, token, id: String(json.ocs?.data?.id ?? '') }
}


export async function changeSharePassword(baseURL: string, username: string, password: string, id: string, newPassword: string): Promise<void> {
	const response = await fetch(`${baseURL}/ocs/v2.php/apps/files_sharing/api/v1/shares/${encodeURIComponent(id)}?format=json`, {
		method: 'PUT',
		headers: { 'OCS-APIRequest': 'true', Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({ password: newPassword }),
	})
	if (!response.ok) throw new Error(`Password update failed: ${response.status}`)
}
