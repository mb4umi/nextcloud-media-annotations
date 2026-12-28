/**
 * Browser-side, read-only allowlist. Keep self-contained for page.evaluate.
 * @param {number} targetFileId
 */
export function collectViewerOpenDiagnostics(targetFileId) {
	function read(getter, fallback) {
		try { return getter() } catch { return fallback }
	}
	function record(value) {
		return value !== null && typeof value === 'object' ? value : null
	}
	function fileId(value) {
		const number = typeof value === 'number' ? value
			: typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN
		return Number.isSafeInteger(number) && number > 0 ? number : null
	}
	function bool(value) {
		return typeof value === 'boolean' ? value : null
	}
	const browser = window
	const scopes = read(() => record(browser._nc_files_scope), null)
	const viewer = read(() => record(record(browser.OCA)?.Viewer), null)
	const filesActions = (scopeName) => read(() => {
		const actions = record(scopes?.[scopeName])?.fileActions
		if (!(actions instanceof Map)) return null
		const items = []
		for (const value of actions.values()) {
			if (items.length === 60) break
			const action = record(value)
			const id = read(() => action?.id, undefined)
			const flag = read(() => action?.default, undefined)
			items.push({
				// Only software identifier syntax, never display names or other fields.
				id: typeof id === 'string' && /^[a-zA-Z][a-zA-Z0-9:_-]{0,79}$/.test(id) ? id : null,
				defaultDefined: flag !== undefined,
				default: flag === undefined ? null : flag === 'default' || flag === 'hidden' ? flag : 'other',
			})
		}
		return { count: actions.size, items }
	}, null)
	const filesListVirtual = read(() => {
		const surface = document.querySelector('main.app-content, #app-content') ?? document.body
		if (!surface) return null
		const elements = [surface, ...Array.from(surface.querySelectorAll('*')).slice(0, 1000)]
		const seen = new Set()
		for (const element of elements) {
			let instance = read(() => record(element.__vue__), null)
			for (let depth = 0; instance && depth < 8 && !seen.has(instance); depth++) {
				seen.add(instance)
				const options = read(() => record(instance?.$options), null)
				if ([options?.name, options?.__name, options?._componentTag].includes('FilesListVirtual')) {
					const nodes = read(() => instance?.nodes, undefined)
					return {
						isEmpty: read(() => bool(instance?.isEmpty), null),
						fileId: read(() => fileId(instance?.fileId), null),
						openFile: read(() => bool(instance?.openFile), null),
						openDetails: read(() => bool(instance?.openDetails), null),
						nodesCount: Array.isArray(nodes) ? nodes.length : null,
						targetPresent: Array.isArray(nodes) && fileId(targetFileId) !== null
							? read(() => nodes.some(node => fileId(record(node)?.fileid) === targetFileId), null) : null,
					}
				}
				instance = read(() => record(instance?.$parent), null)
			}
		}
		return null
	}, null)
	return {
		documentReadyState: read(() => ['loading', 'interactive', 'complete'].includes(document.readyState) ? document.readyState : 'unknown', 'unknown'),
		documentVisibilityState: read(() => ['visible', 'hidden', 'prerender'].includes(document.visibilityState) ? document.visibilityState : 'unknown', 'unknown'),
		viewerElementPresent: read(() => document.getElementById('viewer') !== null, false),
		viewerApiAvailable: viewer !== null,
		viewerOpenAvailable: read(() => typeof viewer?.open === 'function', false),
		viewerFileRequested: read(() => typeof viewer?.file === 'string' && viewer.file.length > 0, false),
		viewerFileInfoRequested: read(() => record(viewer?.fileInfo) !== null, false),
		filesActions: { v4: filesActions('v4_0'), v3: filesActions('v3_0') },
		filesListVirtual,
	}
}

/**
 * Diagnostic failures must never replace the original Viewer assertion failure.
 * @param {Pick<import('@playwright/test').Page, 'evaluate'>} page
 * @param {number} targetFileId
 * @param {() => Pick<import('@playwright/test').TestInfo, 'attach'>} info
 * @returns {Promise<void>}
 */
export async function attachViewerOpenDiagnostics(page, targetFileId, info) {
	let snapshot = { snapshotAvailable: false }
	try { snapshot = await page.evaluate(collectViewerOpenDiagnostics, targetFileId) }
	catch { /* An unavailable page is reported without potentially sensitive error text. */ }
	try {
		await info().attach('viewer-open-diagnostics', { body: Buffer.from(JSON.stringify(snapshot)), contentType: 'application/json' })
	} catch { /* A failed attachment must not replace the original assertion error. */ }
}
