// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { registerFileAction } from '@nextcloud/files'
import { fetchFolderReviews } from '../src/services/statusApi'
import { registerInternalAnnotationAction } from '../src/sidebar/internalAnnotationAction'

vi.mock('@nextcloud/files', () => ({ registerFileAction: vi.fn(), getSidebar: () => ({ open: vi.fn() }) }))
vi.mock('@nextcloud/l10n', () => ({ translate: (_app: string, text: string) => text }))
vi.mock('../src/services/statusApi', () => ({ fetchFolderReviews: vi.fn() }))

it('batches a folder summary, omits reaction totals, and refreshes after edits', async () => {
 vi.mocked(fetchFolderReviews).mockResolvedValue([
  { fileId: 8, comments: 4, thumbsUp: 2, review: { status: 'in_review' } },
  { fileId: 9, comments: 3, thumbsUp: 1, review: { status: 'approved' } },
 ] as any)
 registerInternalAnnotationAction()
 const action = vi.mocked(registerFileAction).mock.calls[0]![0]
 const context = (fileid: number, mime: string) => ({ nodes: [{ fileid, mime }], folder: { fileid: 1 } }) as any
 const [photo, video] = await Promise.all([
  action.renderInline!(context(8, 'image/jpeg')), action.renderInline!(context(9, 'video/mp4')),
 ])
 document.body.append(photo!, video!)
 expect(fetchFolderReviews).toHaveBeenCalledTimes(1)
 expect(photo!.textContent).toBe('4')
 expect(video!.textContent).toBe('3')
 expect(photo!.querySelector('svg')).not.toBeNull()
 expect(photo!.getAttribute('aria-label')).toBe('All comments · 4 · In review')
 expect(photo!.querySelector('.ma-status__dot')?.getAttribute('data-review-status')).toBe('in_review')
 expect(video!.querySelector('.ma-status__dot')?.getAttribute('data-review-status')).toBe('approved')
 expect(video!.getAttribute('aria-label')).toContain('Approved')
 document.dispatchEvent(new Event('mediaannotations:changed'))
 await vi.waitFor(() => expect(fetchFolderReviews).toHaveBeenCalledTimes(2))
 document.body.replaceChildren()
})
