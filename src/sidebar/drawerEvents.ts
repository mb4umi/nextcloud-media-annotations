/**
 * Let field handlers run before shielding them from Viewer shortcuts.
 * @param container
 * @param signal Session cleanup
 */
export function isolateDrawerEvents(container: HTMLElement, signal?: AbortSignal): void {
	// The native Files sidebar is outside the Viewer modal. During its opening
	// transition the Viewer's capture listener can steal focus before Files pauses
	// the trap. Permit focus in this active annotation session from the outset.
	window.addEventListener('focusin', (event) => {
		const viewer = document.getElementById('viewer')
		const target = event.target as Node | null
		if (viewer && target && container.contains(target) && !viewer.contains(target)) event.stopPropagation()
	}, { capture: true, signal })
	for (const type of ['pointerdown', 'mousedown', 'focusin']) {
		container.addEventListener(type, (event) => event.stopPropagation(), { signal })
	}
	for (const type of ['keydown', 'keyup']) {
		container.addEventListener(type, (event) => {
			const field = event.target as HTMLElement | null
			if (field?.matches('input, textarea, select')) event.stopPropagation()
		}, { signal })
	}
}
