// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
vi.mock('@nextcloud/l10n', () => ({ translate: (_app: string, text: string) => text }))
vi.mock('@nextcloud/event-bus', () => ({ emit: vi.fn() }))
import { confirmInSidebar, createToastHost } from '../src/sidebar/feedback'
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = '' })
it('handles Tab before the Viewer focus trap, cancels with Escape and restores focus', async () => {
 const container = document.createElement('div')
 const trigger = document.createElement('button')
 container.append(trigger); document.body.append(container); trigger.focus()
 const result = confirmInSidebar(container, { title: 'Delete?', message: 'Confirm deletion', confirmLabel: 'Delete' })
 const dialog = container.querySelector('[role="alertdialog"]')!
 const [cancel, confirm] = dialog.querySelectorAll<HTMLButtonElement>('button')
 expect(document.activeElement).toBe(confirm)
 const viewerTrap = vi.fn()
 document.addEventListener('keydown', viewerTrap, true)
 confirm.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
 expect(document.activeElement).toBe(cancel)
 expect(viewerTrap).not.toHaveBeenCalled()
 cancel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }))
 expect(document.activeElement).toBe(confirm)
 confirm.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
 expect(await result).toBe(false)
 expect(document.activeElement).toBe(trigger)
 expect(container.querySelector('[role="alertdialog"]')).toBeNull()
 document.removeEventListener('keydown', viewerTrap, true)
})
it('removes the dialog on session abort without focusing disposed controls', async () => {
 const container = document.createElement('div'); document.body.append(container)
 const trigger = document.createElement('button'); container.append(trigger); trigger.focus()
 const focus = vi.spyOn(trigger, 'focus'); const abort = new AbortController()
 const result = confirmInSidebar(container, { title: 'Delete?', message: 'Confirm', confirmLabel: 'Delete' }, abort.signal)
 abort.abort()
 expect(await result).toBe(false); expect(focus).not.toHaveBeenCalled()
 expect(container.querySelector('[role="alertdialog"]')).toBeNull()
})

it('announces success politely and keeps it visually brief', () => {
 vi.useFakeTimers()
 const container = document.createElement('div'); document.body.append(container)
 const toast = createToastHost(container)

 toast.show('Saved', { variant: 'success' })

 expect(document.body.querySelector('#ma-toast-host #ma-toast-status')?.getAttribute('aria-live')).toBe('polite')
 expect(document.body.querySelector('#ma-toast-status')?.textContent).toBe('Saved')
 expect(document.body.querySelector('#ma-toast-alert')?.textContent).toBe('')
 expect(document.querySelector('.ma-toast')?.textContent).toBe('Saved')
 vi.advanceTimersByTime(2400)
 expect(document.querySelector('.ma-toast')).toBeNull()
})

it('announces danger assertively and keeps it until an accessible dismiss action', () => {
 vi.useFakeTimers()
 const container = document.createElement('div'); document.body.append(container)
 const trigger = document.createElement('button'); container.append(trigger); trigger.focus()
 const toast = createToastHost(container)

 toast.show('Unable to save changes.', { variant: 'danger' })

 const alertRegion = document.querySelector<HTMLElement>('#ma-toast-alert')
 expect(alertRegion?.getAttribute('role')).toBe('alert')
 expect(alertRegion?.getAttribute('aria-live')).toBe('assertive')
 expect(alertRegion?.textContent).toBe('Unable to save changes.')
 const dismiss = document.querySelector<HTMLButtonElement>('.ma-toast__dismiss')!
 expect(dismiss.type).toBe('button')
 expect(dismiss.getAttribute('aria-label')).toBe('Dismiss notification')
	 expect(dismiss.getAttribute('aria-describedby')).toBe('ma-toast-alert')
	 expect(dismiss.querySelector('svg[aria-hidden="true"]')).toBeTruthy()
 expect(dismiss.tabIndex).toBe(0)

 vi.advanceTimersByTime(5000)
 expect(document.querySelector('.ma-toast')).toBeTruthy()

 dismiss.focus()
 dismiss.click()
 expect(document.querySelector('.ma-toast')).toBeNull()
 expect(document.activeElement).toBe(trigger)
})

it('keeps polite danger feedback brief and without an error dismiss control', () => {
 vi.useFakeTimers()
 const container = document.createElement('div'); document.body.append(container)
 const toast = createToastHost(container)

 toast.show('Comment deleted', { variant: 'danger', announcement: 'polite' })

 expect(document.querySelector('.ma-toast')?.className).toMatch(/ma-toast--danger/)
 expect(document.querySelector('#ma-toast-status')?.textContent).toBe('Comment deleted')
 expect(document.querySelector('#ma-toast-alert')?.textContent).toBe('')
 expect(document.querySelector('.ma-toast__dismiss')).toBeNull()

 vi.advanceTimersByTime(2400)
 expect(document.querySelector('.ma-toast')).toBeNull()
})
