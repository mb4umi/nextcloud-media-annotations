import { mountFolderOverview } from './folderOverview'
import { mountSidebar, disposeSidebar } from './mountSidebar'

import type { INode, IFolder, IView } from '@nextcloud/files'

export const FILES_SIDEBAR_TAB_TAG = 'mediaannotations-files-sidebar-tab'

type FilesSidebarNode = INode | null

type MinimalFileInfo = {
	id: number
	mimetype: string
}

/**
 *
 * @param node
 */
function toNumericFileId(node: FilesSidebarNode): number {
	const fileid = node?.fileid
	if (typeof fileid === 'number' && Number.isFinite(fileid) && fileid > 0) {
		return fileid
	}

	return 0
}

/**
 *
 * @param node
 */
function nodeKey(node: FilesSidebarNode): string {
	if (!node) return ''
	const id = toNumericFileId(node)
	if (id > 0) return `id:${id}`
	const src = typeof node.source === 'string' ? node.source : ''
	if (src) return `source:${src}`
	const base = typeof node.basename === 'string' ? node.basename : ''
	return base ? `basename:${base}` : ''
}

/**
 *
 */
export function ensureFilesSidebarTabElementDefined(): void {
	if (customElements.get(FILES_SIDEBAR_TAB_TAG)) return

	class MediaAnnotationsFilesSidebarTab extends HTMLElement {

		private _node: FilesSidebarNode = null
		private _folder: IFolder | null = null
		private _view: IView | null = null
		private _active: boolean = false
		private _root: (HTMLDivElement & { __maTimeUnsub?: unknown; __maOverlayTimeUnsub?: unknown }) | null = null
		private _scheduled = false
		private _renderedKey = ''

		get node(): FilesSidebarNode {
			return this._node
		}

		set node(next: FilesSidebarNode) {
			this._node = next
			this.scheduleRender()
		}

		// `@nextcloud/files` v4 passes `folder` and `view` to every sidebar tab
		// web component. We don't need them for rendering, but we accept and
		// store them so Vue-style property passing stays reactive and doesn't
		// warn about unknown attributes.
		get folder(): IFolder | null {
			return this._folder
		}

		set folder(next: IFolder) {
			this._folder = next
		}

		get view(): IView | null {
			return this._view
		}

		set view(next: IView) {
			this._view = next
		}

		get active(): boolean {
			return this._active
		}

		set active(next: boolean) {
			const wasActive = this._active
			this._active = !!next
			if (!this._active) this.removeAttribute('data-ma-active-media')
			if (!this._active && this._root) {
				disposeSidebar(this._root)
				this._renderedKey = ''
			}
			if (!wasActive && this._active) {
				// Force re-render when the tab becomes active even if the node
				// key hasn't changed (e.g. first activation after mount).
				this._renderedKey = ''
			}
			this.scheduleRender()
		}

		connectedCallback(): void {
			if (!this._root) {
				this._root = document.createElement('div') as HTMLDivElement & { __maTimeUnsub?: unknown; __maOverlayTimeUnsub?: unknown }
				this.appendChild(this._root)
			}
			this.scheduleRender()
		}

		disconnectedCallback(): void {
			if (this._root) disposeSidebar(this._root)
			this._renderedKey = ''
		}

		private scheduleRender(): void {
			if (this._scheduled) return
			this._scheduled = true
			queueMicrotask(() => {
				this._scheduled = false
				this.render().catch(() => {})
			})
		}

		private async render(): Promise<void> {
			if (!this._root || !this.isConnected) return

			// When inactive, avoid extra work but keep DOM mounted.
			if (!this._active) return

			const key = nodeKey(this._node)
			if (!key) {
				disposeSidebar(this._root)
				this.removeAttribute('data-ma-active-media')
				this._root.innerHTML = ''
				this._renderedKey = ''
				return
			}

			if (key === this._renderedKey) return

			const rawMime = this._node?.mime
			const mimetype = typeof rawMime === 'string' ? rawMime : ''
			const id = toNumericFileId(this._node)

			const fileInfo: MinimalFileInfo = { id, mimetype }
			this.toggleAttribute('data-ma-active-media', id > 0 && mimetype !== 'httpd/unix-directory')
			this._renderedKey = key
			disposeSidebar(this._root)
			if (mimetype === 'httpd/unix-directory') { mountFolderOverview(this._root, id); return }
			await mountSidebar(this._root, fileInfo, { filePath: this._node?.path })
		}

	}

	customElements.define(FILES_SIDEBAR_TAB_TAG, MediaAnnotationsFilesSidebarTab)
}
