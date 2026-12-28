import { tr } from '../services/i18n'
import { emit } from '@nextcloud/event-bus'
import { el } from './dom'
type ToastVariant = 'neutral' | 'success' | 'danger'
type ToastAnchorRect = { left: number; top: number; width: number; height: number }
type ToastOptions = {
	anchor?: HTMLElement | null
	anchorRect?: ToastAnchorRect | null
	variant?: ToastVariant
	announcement?: 'polite' | 'assertive'
}

/**
 * Create a toast host anchored to a container.
 *
 * @param container Sidebar container
 */
function makeToastHost(container: HTMLElement): {
	show: (message: string, opts?: ToastOptions) => void
} {
	// Important: attach to `document.body` so `position: fixed` is viewport-relative.
	// Some Nextcloud sidebar containers use CSS transforms; in that case `fixed` inside them
	// behaves like `absolute` and positioning drifts.
	const doc = container.ownerDocument ?? document
	const existing = doc.getElementById('ma-toast-host') as HTMLElement | null
	const host = existing ?? (el('div', 'ma-toast-host') as HTMLElement)
	if (!existing) {
		host.id = 'ma-toast-host'
		doc.body?.appendChild(host)
	}
	let politeRegion = host.querySelector<HTMLElement>('#ma-toast-status')
	if (!politeRegion) {
		politeRegion = el('div', 'ma-live-region')
		politeRegion.id = 'ma-toast-status'
		politeRegion.setAttribute('role', 'status')
		politeRegion.setAttribute('aria-live', 'polite')
		politeRegion.setAttribute('aria-atomic', 'true')
		host.appendChild(politeRegion)
	}
	let assertiveRegion = host.querySelector<HTMLElement>('#ma-toast-alert')
	if (!assertiveRegion) {
		assertiveRegion = el('div', 'ma-live-region')
		assertiveRegion.id = 'ma-toast-alert'
		assertiveRegion.setAttribute('role', 'alert')
		assertiveRegion.setAttribute('aria-live', 'assertive')
		assertiveRegion.setAttribute('aria-atomic', 'true')
		host.appendChild(assertiveRegion)
	}
	for (const region of [politeRegion, assertiveRegion]) {
		region.style.position = 'absolute'
		region.style.width = '1px'
		region.style.height = '1px'
		region.style.padding = '0'
		region.style.margin = '-1px'
		region.style.overflow = 'hidden'
		region.style.clipPath = 'inset(50%)'
		region.style.whiteSpace = 'nowrap'
		region.style.border = '0'
	}
	// Defensive: ensure the positioning works even if global CSS wasn't loaded on this page.
	host.style.position = 'fixed'
	host.style.zIndex = '10000'
	host.style.pointerEvents = 'none'
	host.style.width = '0'
	host.style.height = '0'
	host.style.overflow = 'visible'

	let activeTimer: number | null = null
	let activeRemoveTimer: number | null = null
	let activeToast: HTMLElement | null = null
	let focusBeforeDanger: HTMLElement | null = null
	return {
		show: (message: string, opts?: ToastOptions) => {
			if (!host.isConnected) doc.body?.appendChild(host)
			if (activeToast?.contains(doc.activeElement) && focusBeforeDanger?.isConnected) focusBeforeDanger.focus()
			focusBeforeDanger = null
			if (activeTimer !== null) {
				window.clearTimeout(activeTimer)
				activeTimer = null
			}
			if (activeRemoveTimer !== null) {
				window.clearTimeout(activeRemoveTimer)
				activeRemoveTimer = null
			}
			politeRegion!.textContent = ''
			assertiveRegion!.textContent = ''
			activeToast?.remove()
			activeToast = null

			const rect = opts?.anchorRect ?? opts?.anchor?.getBoundingClientRect?.()
			if (rect) {
				host.style.left = `${rect.left + rect.width / 2}px`
				host.style.top = `${rect.top}px`
			} else {
				// Fallback: top-center of the visible sidebar container.
				const activeContainer = doc.querySelector<HTMLElement>('.ma-public-sidebar--open .ma-sidebar, .app-sidebar .ma-sidebar') ?? container
				const cRect = activeContainer.getBoundingClientRect()
				host.style.left = `${cRect.left + cRect.width / 2}px`
				host.style.top = `${cRect.top + 12}px`
			}

			const variant: ToastVariant = opts?.variant ?? 'neutral'
			const isError = variant === 'danger' && opts?.announcement !== 'polite'
			const toast = el('div', `ma-toast ma-toast--${variant}`)
			const messageText = tr(message)
			const messageNode = el('span', 'ma-toast__message')
			messageNode.textContent = messageText
			messageNode.setAttribute('aria-hidden', 'true')
			toast.appendChild(messageNode)
			if (isError) {
				focusBeforeDanger = doc.activeElement as HTMLElement | null
				const dismiss = el('button', 'ma-toast__dismiss') as HTMLButtonElement
				dismiss.type = 'button'
				dismiss.setAttribute('aria-label', tr('Dismiss notification'))
				dismiss.setAttribute('aria-describedby', assertiveRegion!.id)
				const closeIcon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
				closeIcon.setAttribute('viewBox', '0 0 20 20')
				closeIcon.setAttribute('width', '16')
				closeIcon.setAttribute('height', '16')
				closeIcon.setAttribute('aria-hidden', 'true')
				closeIcon.setAttribute('focusable', 'false')
				const closePath = doc.createElementNS('http://www.w3.org/2000/svg', 'path')
				closePath.setAttribute('d', 'M6 6l8 8M14 6l-8 8')
				closePath.setAttribute('fill', 'none')
				closePath.setAttribute('stroke', 'currentColor')
				closePath.setAttribute('stroke-width', '1.8')
				closePath.setAttribute('stroke-linecap', 'round')
				closeIcon.appendChild(closePath)
				dismiss.appendChild(closeIcon)
				dismiss.addEventListener('click', () => {
					if (activeTimer !== null) window.clearTimeout(activeTimer)
					if (activeRemoveTimer !== null) window.clearTimeout(activeRemoveTimer)
					activeTimer = null
					activeRemoveTimer = null
					toast.remove()
					if (activeToast === toast) activeToast = null
					if (focusBeforeDanger?.isConnected) focusBeforeDanger.focus()
					focusBeforeDanger = null
				})
				toast.appendChild(dismiss)
				assertiveRegion!.textContent = messageText
				// The Viewer maintains its own focus scope for controls outside its
				// modal subtree. Register this body-level dismiss control with it.
				emit('viewer:trapElements:changed', host)
			} else {
				politeRegion!.textContent = messageText
			}
			host.appendChild(toast)
			activeToast = toast

			// Defensive: center relative to host even if CSS is missing.
			toast.style.position = 'absolute'
			toast.style.left = '0'
			toast.style.top = '0'
			toast.style.width = 'max-content'
			toast.style.maxWidth = '320px'
			toast.style.whiteSpace = 'normal'
			toast.style.transform = 'translate(-50%, calc(-100% - 6px)) scale(0.98)'
			toast.style.opacity = '0'
			toast.style.transition = 'opacity 160ms ease, transform 160ms ease'
			toast.style.pointerEvents = 'auto'

			// Animate in (transition from base -> .is-in).
			// eslint-disable-next-line no-unused-expressions
			toast.offsetHeight
			toast.classList.add('is-in')
			toast.style.opacity = '1'
			toast.style.transform = 'translate(-50%, calc(-100% - 10px)) scale(1)'

			if (!isError) {
				activeTimer = window.setTimeout(() => {
					if (!activeToast) {
						toast.remove()
						activeTimer = null
						return
					}
					activeToast.classList.remove('is-in')
					activeToast.classList.add('is-out')
					activeToast.style.opacity = '0'
					activeToast.style.transform = 'translate(-50%, calc(-100% - 16px)) scale(0.98)'
					activeRemoveTimer = window.setTimeout(() => {
						toast.remove()
						activeToast = null
						activeRemoveTimer = null
					}, 180)
					activeTimer = null
				}, 2200)
			}
		},
	}
}

/**
 * Confirm dialog inside the sidebar container.
 *
 * @param container Sidebar container
 * @param params Dialog props
 * @param params.title Title
 * @param params.message Message
 * @param params.confirmLabel Confirm label
 * @param signal
 */
let dialogSequence = 0

/**
 *
 */
export function confirmInSidebar(container: HTMLElement, params: {
	title: string
	message: string
	confirmLabel: string
}, signal?: AbortSignal): Promise<boolean> {
	if (signal?.aborted) return Promise.resolve(false)
	return new Promise((resolve) => {
		const overlay = el('div', 'ma-confirm')
		const panel = el('div', 'ma-confirm__panel')
		const previousFocus = container.ownerDocument.activeElement as HTMLElement | null
		panel.setAttribute('role', 'alertdialog')
		panel.setAttribute('aria-modal', 'true')
		const h = el('div', 'ma-confirm__title')
		h.id = `ma-confirm-title-${++dialogSequence}`
		panel.setAttribute('aria-labelledby', h.id)
		h.textContent = params.title
		const p = el('div', 'ma-confirm__message')
		p.textContent = params.message

		const actions = el('div', 'ma-confirm__actions')
		const cancel = el('button', 'ma-btn ma-btn--secondary') as HTMLButtonElement
		cancel.type = 'button'
		cancel.textContent = tr('Cancel')
		const ok = el('button', 'ma-btn ma-btn--danger') as HTMLButtonElement
		ok.type = 'button'
		ok.textContent = params.confirmLabel

		let settled = false
		const cleanup = (result: boolean) => {
			if (settled) return
			settled = true
			signal?.removeEventListener('abort', onAbort)
			panel.removeEventListener('keydown', onKey)
			window.removeEventListener('keydown', onCaptureKey, true)
			overlay.remove()
			if (!signal?.aborted && previousFocus?.isConnected) previousFocus.focus()
			resolve(result)
		}
		cancel.addEventListener('click', () => cleanup(false))
		ok.addEventListener('click', () => cleanup(true))
		overlay.addEventListener('click', (e) => {
			if (e.target === overlay) cleanup(false)
		})

		const onKey = (e: KeyboardEvent) => {
			e.stopPropagation()
			if (e.key === 'Escape') {
				e.preventDefault()
				cleanup(false)
			} else if (e.key === 'Tab') {
				e.preventDefault()
				;(container.ownerDocument.activeElement === ok ? cancel : ok).focus()
			}
		}
		// The Viewer has its own document-level focus trap. Handle dialog navigation first.
		const onCaptureKey = (e: KeyboardEvent) => {
			if (panel.contains(container.ownerDocument.activeElement) && (e.key === 'Tab' || e.key === 'Escape')) onKey(e)
		}
		const onAbort = () => cleanup(false)
		signal?.addEventListener('abort', onAbort, { once: true })
		panel.addEventListener('keydown', onKey)
		window.addEventListener('keydown', onCaptureKey, true)

		actions.append(cancel, ok)
		panel.append(h, p, actions)
		overlay.appendChild(panel)
		container.appendChild(overlay)
		ok.focus()
	})
}

const toastHosts = new WeakMap<Document, ReturnType<typeof makeToastHost>>()
/**
 *
 * @param container
 */
export function createToastHost(container: HTMLElement) {
	const doc = container.ownerDocument ?? document
	let host = toastHosts.get(doc)
	if (!host) { host = makeToastHost(container); toastHosts.set(doc, host) }
	return host
}
