// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { registerFileAction } from '@nextcloud/files'
import { registerPublicAnnotationAction } from '../src/sidebar/publicAnnotationAction'
import { renderOverlayButton } from '../src/sidebar/overlayButton'

vi.mock('@nextcloud/files', () => ({ registerFileAction: vi.fn() }))
vi.mock('@nextcloud/l10n', () => ({ translate: (_app: string, text: string) => text }))
vi.mock('../src/services/annotationApi', () => ({
 fetchPublicAnnotations: vi.fn().mockResolvedValue({ annotations: [{ id: 1, status: 'open' }], threads: { 1: [{ id: 2, status: 'open' }] } }),
 fetchAnnotations: vi.fn(),
}))

afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks() })

it('uses a counted native file action and removes the floating overview duplicate', async () => {
 document.body.innerHTML = '<div class="ma-overlay"></div><table><tbody><tr><td class="files-list__row-actions"></td></tr></tbody></table>'
 const open = vi.fn()
 registerPublicAnnotationAction('token', open)
 const action = vi.mocked(registerFileAction).mock.calls[0]![0]
 const button = (await action.renderInline!({} as any))!
 document.querySelector('td')!.append(button)
 expect(button.querySelector('.ma-overlay__badge')?.textContent).toBe('2')
 const result = await renderOverlayButton({ fileInfo: { mimetype: 'video/mp4' }, shareToken: 'token', publicShare: true, openSidebar: open })
 expect(result).toEqual({ rendered: false, reason: 'native_file_action' })
 expect(document.querySelector('.ma-overlay')).toBeNull()
 button.click()
 expect(open).toHaveBeenCalledOnce()
})

it('keeps the separate Viewer overlay when an inline file action is rendered', async () => {
 document.body.innerHTML = '<div id="viewer"><div class="ma-overlay"></div></div>'
 registerPublicAnnotationAction('token', vi.fn())
 const action = vi.mocked(registerFileAction).mock.calls[0]![0]
 await action.renderInline!({} as any)
 expect(document.querySelector('#viewer .ma-overlay')).not.toBeNull()
})
