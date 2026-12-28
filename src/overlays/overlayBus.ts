export type OverlayBusSetDetail = {
	overlayData: string | null
}

const SET_EVENT = 'ma:overlay:set'
const CLEAR_EVENT = 'ma:overlay:clear'

/**
 *
 */
function hasDomEvents(): boolean {
	return typeof window?.addEventListener === 'function'
}

/**
 *
 * @param overlayData
 */
export function emitOverlaySet(overlayData: string | null): void {
	if (!hasDomEvents()) return
	window.dispatchEvent(new CustomEvent<OverlayBusSetDetail>(SET_EVENT, { detail: { overlayData } }))
}

/**
 *
 */
export function emitOverlayClear(): void {
	if (!hasDomEvents()) return
	window.dispatchEvent(new CustomEvent(CLEAR_EVENT))
}

/**
 *
 * @param params
 * @param params.onSet
 * @param params.onClear
 */
export function onOverlayBus(params: {
	onSet: (overlayData: string | null) => void
	onClear: () => void
}): () => void {
	if (!hasDomEvents()) return () => {}

	const onSet = (e: Event) => {
		const ce = e as CustomEvent<OverlayBusSetDetail>
		params.onSet(ce.detail?.overlayData ?? null)
	}
	const onClear = () => params.onClear()
	window.addEventListener(SET_EVENT, onSet as EventListener)
	window.addEventListener(CLEAR_EVENT, onClear as EventListener)
	return () => {
		window.removeEventListener(SET_EVENT, onSet as EventListener)
		window.removeEventListener(CLEAR_EVENT, onClear as EventListener)
	}
}
