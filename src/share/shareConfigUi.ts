import { tr } from '../services/i18n'
import { createToastHost } from '../sidebar/feedback'
import { extractShareTokenFromUrl } from '../services/publicShare'

type TriState = '' | '1' | '0' // '' = inherit

type ShareConfig = {
	shareId: number
	enabled: 1 | 0 | null
	allowDeletions: 1 | 0 | null
	updatedBy?: string
	updatedAt?: number
}

type PublicConfig = {
	enablePublicShareAnnotations: boolean
	allowPublicShareDeletions: boolean
}

/**
 *
 * @param token
 */
async function shareConfigByTokenUrl(token: string) {
	const { generateOcsUrl } = await import('@nextcloud/router')
	return generateOcsUrl(`apps/mediaannotations/api/v1/shares/by-token/${encodeURIComponent(token)}/config`)
}

/**
 *
 */
async function publicConfigUrl() {
	const { generateOcsUrl } = await import('@nextcloud/router')
	return generateOcsUrl('apps/mediaannotations/api/v1/public/config')
}

/**
 *
 * @param token
 */
async function fetchShareConfig(token: string): Promise<ShareConfig> {
	const { default: axios } = await import('@nextcloud/axios')
	const response = await axios.get(await shareConfigByTokenUrl(token))
	return response.data.ocs.data
}

/**
 *
 */
async function fetchGlobalPublicConfig(): Promise<PublicConfig> {
	const { default: axios } = await import('@nextcloud/axios')
	const response = await axios.get(await publicConfigUrl())
	return response.data.ocs.data
}

/**
 *
 * @param token
 * @param opts
 * @param opts.enabled
 * @param opts.allowDeletions
 */
async function updateShareConfig(token: string, opts: { enabled: TriState; allowDeletions: TriState }): Promise<ShareConfig> {
	const { default: axios } = await import('@nextcloud/axios')
	const response = await axios.put(await shareConfigByTokenUrl(token), {
		enabled: opts.enabled === '' ? null : Number(opts.enabled),
		allowDeletions: opts.allowDeletions === '' ? null : Number(opts.allowDeletions),
	})
	return response.data.ocs.data
}

/**
 *
 * @param label
 */
function createCheckboxField(label: string): { root: HTMLElement; input: HTMLInputElement } {
	const root = document.createElement('label')
	root.className = 'ma-sharecfg__field ma-sharecfg__field--checkbox'

	const title = document.createElement('span')
	title.className = 'ma-sharecfg__label'
	title.textContent = tr(label)

	const input = document.createElement('input')
	input.type = 'checkbox'
	input.className = 'ma-sharecfg__checkbox'

	root.appendChild(title)
	root.appendChild(input)
	return { root, input }
}

/**
 *
 */
function ensureStyles() {
	if (document.getElementById('ma-sharecfg-style')) return
	const style = document.createElement('style')
	style.id = 'ma-sharecfg-style'
	style.textContent = `
.ma-sharecfg {
	margin-bottom: 10px;
	padding: 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background: var(--color-main-background);
}
.ma-sharecfg__header {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 8px;
	margin-bottom: 8px;
}
.ma-sharecfg__title {
	font-weight: 600;
}
.ma-sharecfg__status {
	font-size: 12px;
	color: var(--color-text-maxcontrast);
}
.ma-sharecfg__fields {
	display: grid;
	grid-template-columns: 1fr;
	gap: 8px;
}
.ma-sharecfg__field {
	display: grid;
	gap: 4px;
}
.ma-sharecfg__field--checkbox {
	display: grid;
	grid-template-columns: 1fr auto;
	align-items: center;
	column-gap: 10px;
}
.ma-sharecfg__label {
	font-size: 12px;
	color: var(--color-text-maxcontrast);
}
.ma-sharecfg__checkbox {
	width: 18px;
	height: 18px;
	accent-color: var(--color-primary-element, var(--color-primary, #0082c9));
}
`
	document.head.appendChild(style)
}

/**
 *
 * @param entry
 */
function mountControlsForLinkEntry(entry: HTMLElement) {
	if (entry.dataset.maSharecfgMounted === '1') return

	const link = entry.querySelector<HTMLAnchorElement>('a[href*="/s/"]')
	if (!link?.href) return
	const token = extractShareTokenFromUrl(link.href)
	if (!token) return

	ensureStyles()
	entry.dataset.maSharecfgMounted = '1'

	const panel = document.createElement('div')
	panel.className = 'ma-sharecfg'

	const header = document.createElement('div')
	header.className = 'ma-sharecfg__header'
	const title = document.createElement('div')
	title.className = 'ma-sharecfg__title'
	title.textContent = tr('Media Annotations')
	const status = document.createElement('div')
	status.className = 'ma-sharecfg__status'
	status.textContent = tr('Loading…')
	header.appendChild(title)
	header.appendChild(status)
	panel.appendChild(header)

	const fields = document.createElement('div')
	fields.className = 'ma-sharecfg__fields'

	const enabledField = createCheckboxField(tr('Enable annotations'))
	fields.appendChild(enabledField.root)

	const allowDelField = createCheckboxField(tr('Allow deletions'))
	fields.appendChild(allowDelField.root)
	panel.appendChild(fields)

	const toast = createToastHost(panel)

	const setBusy = (busy: boolean) => {
		enabledField.input.disabled = busy
		allowDelField.input.disabled = busy
	}

	let globalDefaultEnabled: boolean | null = null
	let globalDefaultAllowDeletions: boolean | null = null
	let hasOverride: boolean | null = null
	let inFlight = false

	const formatStatus = (override: boolean, effective: boolean | null) => {
		if (override) return 'Custom for this link'
		if (effective === null) return 'Using admin default'
		return `Using admin default (currently: ${effective ? 'Enabled' : 'Disabled'})`
	}

	const ensureGlobalDefaultLoaded = async () => {
		if (globalDefaultEnabled !== null && globalDefaultAllowDeletions !== null) return
		const globalCfg = await fetchGlobalPublicConfig().catch(() => null)
		globalDefaultEnabled = globalCfg?.enablePublicShareAnnotations ?? false
		globalDefaultAllowDeletions = globalCfg?.allowPublicShareDeletions ?? false
	}

	const save = async () => {
		if (inFlight) return
		inFlight = true
		setBusy(true)
		try {
			await ensureGlobalDefaultLoaded()

			const desiredEnabled: TriState = enabledField.input.checked ? '1' : '0'
			// Only persist deletions when annotations are enabled (otherwise keep it off).
			const desiredAllowDel: TriState = (enabledField.input.checked && allowDelField.input.checked) ? '1' : '0'

			const updated = await updateShareConfig(token, { enabled: desiredEnabled, allowDeletions: desiredAllowDel })
			hasOverride = updated.enabled !== null
			status.textContent = formatStatus(Boolean(hasOverride), hasOverride ? null : globalDefaultEnabled)
			toast.show(tr('Saved'), { anchor: enabledField.input, variant: 'success' })
		} catch (e) {
			status.textContent = formatStatus(Boolean(hasOverride), hasOverride ? null : globalDefaultEnabled)
			toast.show(tr('Failed to save'), { anchor: enabledField.input, variant: 'danger' })
		} finally {
			inFlight = false
			setBusy(false)
		}
	}

	const syncDeletionVisibility = () => {
		// Only show the deletions toggle when annotations are effectively enabled.
		// (We gate on the checkbox state, which reflects the effective state after load.)
		allowDelField.root.style.display = enabledField.input.checked ? '' : 'none'
		if (!enabledField.input.checked) {
			allowDelField.input.checked = false
		}
	}

	enabledField.input.addEventListener('change', () => {
		syncDeletionVisibility()
		save().catch(() => {})
	})
	allowDelField.input.addEventListener('change', () => { save().catch(() => {}) })

	// Place above the sharing link row even when the entry is flex.
	panel.style.width = '100%'
	panel.style.flex = '0 0 100%'
	panel.style.order = '-1'
	panel.style.alignSelf = 'stretch'
	panel.style.display = 'block'

	const cs = window.getComputedStyle(entry)
	if (cs.display.includes('flex')) {
		entry.style.flexWrap = 'wrap'
	}
	entry.insertBefore(panel, entry.firstChild)

	// initial load
	;(async () => {
		try {
			setBusy(true)
			const cfg = await fetchShareConfig(token)
			hasOverride = cfg.enabled !== null

			await ensureGlobalDefaultLoaded()

			const effectiveEnabled = cfg.enabled === 1 ? true : cfg.enabled === 0 ? false : globalDefaultEnabled
			enabledField.input.checked = !!effectiveEnabled

			const effectiveAllowDel = cfg.allowDeletions === 1 ? true : cfg.allowDeletions === 0 ? false : globalDefaultAllowDeletions
			allowDelField.input.checked = !!effectiveAllowDel

			syncDeletionVisibility()

			status.textContent = formatStatus(Boolean(hasOverride), hasOverride ? null : effectiveEnabled ?? null)
		} catch {
			status.textContent = tr('Unavailable')
		} finally {
			setBusy(false)
		}
	})().catch(() => {})
}

/**
 *
 */
export function registerShareSidebarConfigUi(): void {
	const findLinkShareEntries = (root: ParentNode): HTMLElement[] => {
		const results = new Set<HTMLElement>()

		// Known Nextcloud structure (kept for performance).
		for (const li of Array.from(root.querySelectorAll<HTMLElement>('li.sharing-entry__link.sharing-entry--share'))) {
			results.add(li)
		}

		// Fallback: classnames drift between Nextcloud versions/themes (NC33 notably changed the
		// sidebar + sharing markup). Anchor-based detection is more stable as long as link shares
		// keep /s/<token> URLs.
		for (const a of Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href*="/s/"]'))) {
			// Prefer a "row-like" container if present, otherwise fall back to the anchor's parent.
			const entry = (
				a.closest('li, [role="listitem"], .sharing-entry, .share-entry') as HTMLElement | null
			) ?? (a.parentElement as HTMLElement | null)

			if (!entry) continue
			if (entry.closest('.ma-sharecfg')) continue
			results.add(entry)
		}

		return Array.from(results)
	}

	const scan = (root: ParentNode) => {
		for (const entry of findLinkShareEntries(root)) {
			mountControlsForLinkEntry(entry)
		}
	}

	const attachWhenReady = () => {
		// Observe the Nextcloud 33 Files sidebar subtree,
		// but fall back to body and let the entry finder filter aggressively.
		const sidebar = document.querySelector(
			'.app-sidebar',
		) ?? document.body
		// Only attach once the Sharing tab subtree exists.
		const sharingSurfaceSelector = 'ul.sharing-link-list, .sharing-tab, li.sharing-entry__link, .share-entry'

		// Prefer observing inside the sidebar subtree. In unit tests or minimal pages there
		// may be no sidebar root; in that case, observe the sharing surface itself (not <body>).
		let host: ParentNode = sidebar
		if (sidebar === document.body) {
			const surface = document.querySelector(sharingSurfaceSelector)
			if (!surface) return false
			host = surface
		} else {
			const hasSharingSurface = !!sidebar.querySelector(sharingSurfaceSelector)
			if (!hasSharingSurface) return false
		}

		const linkList = (host as HTMLElement).querySelector?.('ul.sharing-link-list') ?? host

		// Initial mount for any existing link entries (if the Sharing tab is already visible).
		scan(linkList)

		// Always observe: on NC 33 the Sharing tab often mounts lazily after sidebar open,
		// so entries may not exist yet when we first attach.
		if (typeof window.MutationObserver === 'function') {
			const obs = new window.MutationObserver(() => scan(linkList))
			obs.observe(linkList, { childList: true, subtree: true })
		}

		return true
	}

	// Sharing sidebar is often mounted lazily; poll briefly until it exists.
	if (attachWhenReady()) return
	let attempts = 0
	const maxAttempts = 30
	const timer = window.setInterval(() => {
		attempts++
		if (attachWhenReady() || attempts >= maxAttempts) {
			window.clearInterval(timer)
		}
	}, 500)
}
