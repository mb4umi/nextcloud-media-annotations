import { registerFileAction } from '@nextcloud/files'
import { tr } from '../services/i18n'
import { fetchPublicAnnotations } from '../services/annotationApi'
import { isMediaMime } from '../types'
import { countTotalComments } from './annotationData'
import { clearOverlayButton, setBadgeCount } from './overlayButton'

/**
 * Keep the public overview entry in Nextcloud's native file-actions column.
 * @param shareToken Public file share
 * @param openAnnotations Open its Viewer and annotations drawer
 */
export function registerPublicAnnotationAction(shareToken: string, openAnnotations: () => void): void {
	registerFileAction({
		id: 'mediaannotations-public-annotations',
		displayName: () => tr('Open annotations'),
		iconSvgInline: () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M4 3h16a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H8l-5 4V4a1 1 0 0 1 1-1zm1 2v13l2-2h12V5H5zm2 3h10v2H7zm0 4h8v2H7z"/></svg>',
		enabled: ({ nodes }) => nodes.length === 1 && isMediaMime(nodes[0]!.mime ?? ''),
		order: 10,
		exec: async () => { openAnnotations(); return null },
		renderInline: async () => {
			const button = document.createElement('button')
			button.type = 'button'
			button.className = 'ma-overlay__button ma-public-file-action'
			button.title = tr('Open annotations')
			button.setAttribute('aria-label', tr('Open annotations'))
			button.addEventListener('click', event => { event.stopPropagation(); openAnnotations() })
			const icon = document.createElement('span')
			icon.className = 'ma-icon icon-comment'
			icon.setAttribute('aria-hidden', 'true')
			button.appendChild(icon)
			setBadgeCount(button, 0)
			try {
				setBadgeCount(button, countTotalComments(await fetchPublicAnnotations(shareToken)))
			} catch { /* Keep the action available when the badge request fails. */ }
			// The native action replaces only the overview fallback, never a Viewer button.
			if (!document.getElementById('viewer')) clearOverlayButton()
			return button
		},
	})
}
