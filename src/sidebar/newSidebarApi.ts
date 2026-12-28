import { emit } from '@nextcloud/event-bus'
import { getSidebar, type ISidebarContext } from '@nextcloud/files'
import { getClient, getDefaultPropfind, getRemoteURL, getRootPath, resultToNode } from '@nextcloud/files/dav'
import { translate as t } from '@nextcloud/l10n'
import { isMediaMime } from '../types'
import { FILES_SIDEBAR_TAB_TAG, ensureFilesSidebarTabElementDefined } from './sidebarTabElement'

export const NEW_SIDEBAR_TAB_ID = 'mediaannotations'

const TAB_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M9 22a1 1 0 0 1-1-1v-3H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6.1l-3.7 3.7c-.2.2-.4.3-.7.3H9zM4 4v12h5v2.17L11.17 16H20V4H4z"/></svg>'

/** Register against the supported Nextcloud 33/34 Files API. */
export function registerAnnotationsTabOnNewApi(): boolean {
	try {
		ensureFilesSidebarTabElementDefined()
		getSidebar().registerTab({
			id: NEW_SIDEBAR_TAB_ID,
			displayName: t('mediaannotations', 'Annotations'),
			iconSvgInline: TAB_ICON_SVG,
			order: 50,
			tagName: FILES_SIDEBAR_TAB_TAG,
			enabled: (context: ISidebarContext) => isMediaMime(context.node.mime ?? '') || context.node.mime === 'httpd/unix-directory',
			onInit: async () => { ensureFilesSidebarTabElementDefined() },
		})
		return true
	} catch (error) {
		console.error('MediaAnnotations: Files sidebar operation failed', error)
		return false
	}
}

let openRequest = 0

/**
 * Resolve a complete DAV Node before passing it to the Files sidebar.
 * @param source
 */
export async function requestOpenSidebarOnNewApi(source: string): Promise<boolean> {
	const request = ++openRequest
	try {
		const sidebar = getSidebar()
		if (!sidebar.available) return false
		const remoteURL = getRemoteURL()
		const base = new URL(remoteURL, window.location.origin)
		const url = new URL(source, window.location.origin)
		const prefix = base.pathname.replace(/\/$/, '') + '/'
		if (url.origin !== base.origin || !url.pathname.startsWith(prefix)) return false
		const path = decodeURIComponent(url.pathname.slice(prefix.length - 1))
		const stat = await getClient(remoteURL).stat(path, { data: getDefaultPropfind(), details: true })
		if (request !== openRequest || !sidebar.available) return false
		const node = resultToNode('data' in stat ? stat.data : stat, getRootPath(), remoteURL)
		if (!isMediaMime(node.mime ?? '')) return false
		sidebar.open(node, NEW_SIDEBAR_TAB_ID)
		return true
	} catch (error) {
		console.error('MediaAnnotations: Files sidebar operation failed', error)
		return false
	}
}

const pendingAnimations = new WeakSet<Animation>()

/** Follow portal surfaces outside Files' app-content, including class-only layout changes. */
export function observeViewerSidebarLayout(): () => void {
	const observed = new WeakSet<Element>()
	const layout = new MutationObserver(() => reconcileViewerSidebar())
	const content = new MutationObserver(() => reconcileViewerSidebar())
	const watch = () => {
		for (const surface of [document.getElementById('viewer'), document.querySelector('aside.app-sidebar')]) {
			if (!surface || observed.has(surface)) continue
			observed.add(surface)
			layout.observe(surface, { attributes: true, attributeFilter: ['class', 'style', 'aria-hidden'] })
			content.observe(surface, { childList: true, subtree: true })
		}
		reconcileViewerSidebar()
	}
	const portals = new MutationObserver(watch)
	portals.observe(document.body, { childList: true })
	watch()
	return () => { portals.disconnect(); layout.disconnect(); content.disconnect() }
}

/** Reconcile a Viewer that subscribed after the Files sidebar opening event. */
export function reconcileViewerSidebar(): void {
	const viewer = document.getElementById('viewer')
	const aside = document.querySelector<HTMLElement>('aside.app-sidebar')
	const rect = aside?.getBoundingClientRect()
	// Do not replay an opening event while either surface is entering or closing.
	const animations = [viewer, aside].flatMap(element => element?.getAnimations?.() ?? [])
		.filter(animation => animation.playState === 'running')
	if (animations.length) {
		for (const animation of animations) {
			if (pendingAnimations.has(animation)) continue
			pendingAnimations.add(animation)
			animation.finished.catch(() => {}).then(() => {
				pendingAnimations.delete(animation)
				reconcileViewerSidebar()
			})
		}
		return
	}
	try {
		const sidebar = getSidebar()
		// NC33 exposes currentNode; the v4 SDK proxy reads NC34's node property.
		const legacy = window as unknown as { OCA?: { Files?: { _sidebar?: () => { currentNode?: unknown } } } }
		const node = sidebar.node ?? legacy.OCA?.Files?._sidebar?.().currentNode
		// A folder link opens the file's default tab before Annotations mounts.
		// Reconcile that open sidebar too, otherwise Viewer can cover the tab button.
		if (sidebar.isOpen && node && rect && rect.width > 0
			&& viewer && viewer.getBoundingClientRect().right > rect.left + 1) {
			emit('files:sidebar:opened', node)
		}
	} catch { /* Files may not be mounted yet. */ }
}
