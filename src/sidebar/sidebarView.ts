import { tr } from '../services/i18n'
import { el } from './dom'
import { createToastHost } from './feedback'
import type { Annotation, AnnotationData, MediaStatus, MediaStatusRecord, PublicAnnotation } from '../types'
import { MEDIA_STATUS_LABELS, formatTimestamp } from '../types'
import {
	createAnnotation,
	createPublicAnnotation,
	deletePublicAnnotation,
	deleteAnnotation,
	acceptAnnotation,
	updateAnnotation,
	updatePublicAnnotation,
	reopenAnnotation,
} from '../services/annotationApi'
import { filterReplies, filterRootAnnotations, type AnnotationViewMode } from './annotationData'
import { handleTextareaSubmitKeydown, sortRootAnnotations } from './commentBehavior'
import { linkify } from '../services/linkify'
import { commentValidation } from './commentValidation'
import type { ThreadDrafts } from './threadDrafts'

/**
 * LocalStorage key for guest author name.
 *
 * @param shareToken Share token
 */
function guestNameStorageKey(shareToken: string): string {
	return `ma:guestName:${shareToken}`
}

/**
 * Load stored guest author name.
 *
 * @param shareToken Share token
 */
export function getStoredGuestAuthorName(shareToken: string): string {
	const key = guestNameStorageKey(shareToken)
	try {
		const existing = (window.localStorage?.getItem(key) ?? '').trim()
		return existing
	} catch {
		return ''
	}
}

/**
 * Persist guest author name.
 *
 * @param shareToken Share token
 * @param authorName Guest name
 */
export function setStoredGuestAuthorName(shareToken: string, authorName: string): void {
	const key = guestNameStorageKey(shareToken)
	try {
		window.localStorage?.setItem(key, authorName)
	} catch {
		// ignore
	}
}

/**
 * LocalStorage key for delete secret.
 *
 * @param token Share token
 * @param id Annotation id
 */
function deleteSecretKey(token: string, id: number) {
	return `ma:deleteSecret:${token}:${id}`
}

/**
 * Persist public delete secret.
 *
 * @param token Share token
 * @param id Annotation id
 * @param secret Delete secret
 */
export function storeDeleteSecret(token: string, id: number, secret: string) {
	try {
		window.localStorage?.setItem(deleteSecretKey(token, id), secret)
	} catch {
		// ignore
	}
}

/**
 * Load stored public delete secret.
 *
 * @param token Share token
 * @param id Annotation id
 */
export function getDeleteSecret(token: string, id: number): string | null {
	try {
		return window.localStorage?.getItem(deleteSecretKey(token, id)) ?? null
	} catch {
		return null
	}
}

/**
 * Remove stored public delete secret.
 *
 * @param token Share token
 * @param id Annotation id
 */
export function clearDeleteSecret(token: string, id: number): void {
	try {
		window.localStorage?.removeItem(deleteSecretKey(token, id))
	} catch {
		// ignore
	}
}

/**
 * Create an element with optional class.
 *
 * @param tag Tag name
 * @param className CSS class
 */
/**
 * Render text with linkified URLs.
 *
 * @param target Target element
 * @param text Raw text
 */
function setLinkifiedContent(target: HTMLElement, text: string) {
	target.innerHTML = ''
	for (const part of linkify(text)) {
		if (part.type === 'text') {
			target.appendChild(document.createTextNode(part.text))
		} else {
			const a = document.createElement('a')
			a.href = part.href
			a.textContent = part.text
			a.target = '_blank'
			a.rel = 'noopener noreferrer'
			target.appendChild(a)
		}
	}
}

/**
 * Create an icon-only button.
 *
 * @param params Button props
 * @param params.title Tooltip/label
 * @param params.className Button class
 * @param params.iconClassName Icon class
 * @param params.onClick Click handler
 */
function iconButton(params: {
	title: string
	className: string
	iconClassName: string
	onClick: (e: MouseEvent, btn: HTMLButtonElement) => void | Promise<void>
}): HTMLButtonElement {
	const btn = el('button', params.className) as HTMLButtonElement
	btn.type = 'button'
	btn.title = params.title
	btn.setAttribute('aria-label', params.title)
	const icon = el('span', `ma-icon ${params.iconClassName}`) as HTMLSpanElement
	icon.setAttribute('aria-hidden', 'true')
	btn.appendChild(icon)
	btn.addEventListener('click', (e) => {
		Promise.resolve(params.onClick(e as MouseEvent, btn)).catch(() => {
			createToastHost(btn.closest('.ma-sidebar') as HTMLElement ?? document.body).show('Unable to save changes. Please try again.', { variant: 'danger' })
		})
	})
	return btn
}

/**
 * Build view mode filter row.
 *
 * @param params Row props
 * @param params.mode Active mode
 * @param params.showDeleted Include the deleted filter for signed-in users
 * @param params.onChangeMode Mode handler
 */
export function buildFilterRow(params: {
	mode: AnnotationViewMode
	showDeleted: boolean
	onChangeMode: (m: AnnotationViewMode) => void
}): HTMLElement {
	const row = el('div', 'ma-filter')

	const group = el('div', 'ma-view-toggle') as HTMLDivElement
	group.setAttribute('role', 'radiogroup')
	group.setAttribute('aria-label', tr('Annotation view'))
	group.dataset.activeMode = params.mode

	const syncActive = (activeMode: AnnotationViewMode) => {
		for (const child of group.querySelectorAll<HTMLButtonElement>('.ma-view-toggle__btn')) {
			const isActive = child.classList.contains(`ma-view-toggle__btn--${activeMode}`)
			child.classList.toggle('is-active', isActive)
			child.setAttribute('aria-checked', isActive ? 'true' : 'false')
			child.tabIndex = isActive ? 0 : -1
		}
		group.dataset.activeMode = activeMode
	}

	const mk = (label: string, mode: AnnotationViewMode) => {
		const btn = el('button', `ma-view-toggle__btn ma-view-toggle__btn--${mode}${params.mode === mode ? ' is-active' : ''}`) as HTMLButtonElement
		btn.type = 'button'
		btn.textContent = label
		btn.setAttribute('role', 'radio')
		btn.setAttribute('aria-checked', params.mode === mode ? 'true' : 'false')
		btn.tabIndex = params.mode === mode ? 0 : -1
		btn.addEventListener('click', () => {
			if (group.dataset.activeMode === mode) return
			syncActive(mode)
			params.onChangeMode(mode)
		})
		return btn
	}

	group.append(
		mk(tr('Open'), 'open'),
		mk(tr('Done'), 'accepted'),
	)
	if (params.showDeleted) group.appendChild(mk(tr('Deleted'), 'deleted'))
	group.addEventListener('keydown', (event) => {
		const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>('[role="radio"]'))
		const index = buttons.indexOf(event.target as HTMLButtonElement)
		if (index < 0) return
		let next: number
		const rtl = getComputedStyle(group).direction === 'rtl'
		switch (event.key) {
		case 'ArrowRight': next = (index + (rtl ? -1 : 1) + buttons.length) % buttons.length; break
		case 'ArrowLeft': next = (index + (rtl ? 1 : -1) + buttons.length) % buttons.length; break
		case 'ArrowDown': next = (index + 1) % buttons.length; break
		case 'ArrowUp': next = (index - 1 + buttons.length) % buttons.length; break
		case 'Home': next = 0; break
		case 'End': next = buttons.length - 1; break
		default: return
		}
		event.preventDefault()
		event.stopPropagation()
		buttons[next].focus()
		buttons[next].click()
	})

	row.appendChild(group)
	return row
}

/**
 * Build workflow status selector row.
 *
 * @param current Current status
 * @param onChange Change handler
 */
export function buildStatusRow(current: MediaStatusRecord | null, onChange: (s: MediaStatus) => Promise<void>): HTMLElement {
	const row = el('div', 'ma-status')
	row.dataset.reviewStatus = current?.status ?? 'none'
	const select = el('select', 'ma-status__select') as HTMLSelectElement
	select.setAttribute('aria-label', tr('Review status'))

	for (const [key, value] of Object.entries(MEDIA_STATUS_LABELS)) {
		const option = document.createElement('option')
		option.value = key
		option.textContent = tr(value)
		select.appendChild(option)
	}

	select.value = current?.status ?? 'none'
	select.disabled = current?.canManage === false
	select.addEventListener('change', async () => {
		// A pending refresh replaces this row. Do not start another approval on it.
		if (select.disabled) return
		select.disabled = true
		try {
			await onChange(select.value as MediaStatus)
		} finally {
			if (row.isConnected) {
				select.value = current?.status ?? 'none'
				select.disabled = false
			}
		}
	})

	const dot = el('span', 'ma-status__dot')
	dot.setAttribute('aria-hidden', 'true')
	row.append(dot, select)
	return row
}

/**
 * Render annotation threads list.
 *
 * @param root Threads container
 * @param data API response
 * @param isVideo Video mode
 * @param opts Render options
 * @param opts.signal Session cancellation
 * @param opts.currentUserId Authenticated author
 * @param opts.readOnly Archived review
 * @param opts.mediaVersion Expected media revision
 * @param opts.canWrite File write permission
 * @param opts.guestName Read and validate the active guest name
 * @param opts.drafts Session-local drafts for the selected file revision
 * @param opts.mode View mode
 * @param opts.isPublic Public share
 * @param opts.navigate Open or seek the active media
 * @param opts.fileId Active file id
 * @param opts.shareToken Share token
 * @param opts.canModerateAnnotations Allow deletions
 * @param onRefresh Refresh callback
 * @param toast Toast helpers
 * @param toast.show Show toast
 * @param confirm Confirm helper
 * @param overlayState Overlay selection state
 * @param overlayState.selectedRootId Selected root id
 * @param overlayState.setSelectedRootId Selection setter
 */
export function renderThreads(
	root: HTMLElement,
	data: AnnotationData,
	isVideo: boolean,
	opts: { navigate: (timestampMs: number | null) => void; mode: AnnotationViewMode; isPublic: boolean; fileId: number; shareToken: string | null; canModerateAnnotations: boolean; signal?: AbortSignal; currentUserId?: string; readOnly?: boolean; mediaVersion?: string; canWrite?: boolean; drafts: ThreadDrafts; guestName: () => string },
	onRefresh: () => void | Promise<void>,
	toast: ReturnType<typeof createToastHost>,
	confirm: (params: { title: string; message: string; confirmLabel: string }) => Promise<boolean>,
	overlayState: { selectedRootId: number | null; setSelectedRootId: (id: number | null) => void },
) {
	const drafts = opts.drafts
	const focusAction = (action: string) => {
		Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-ma-action]')).find(button => button.dataset.maAction === action)?.focus()
	}
	const focused = root.contains(document.activeElement) && document.activeElement instanceof HTMLTextAreaElement
		? { selector: document.activeElement.dataset.maDraft, start: document.activeElement.selectionStart, end: document.activeElement.selectionEnd }
		: null
	root.innerHTML = ''

	const isInteractive = (target: HTMLElement | null) => {
		if (!target) return false
		// Do not treat the comment card itself as interactive (it uses role="button" when seekable).
		return !!target.closest('a,button,input,textarea,select,summary,[data-ma-no-seek]')
	}

	const addEditButton = (annotation: Annotation | PublicAnnotation, actions: HTMLElement, content: HTMLElement) => {
		const receipt = opts.isPublic && opts.shareToken && annotation.belongsToCurrentShare === true
			? getDeleteSecret(opts.shareToken, annotation.id)
			: null
		const own = opts.isPublic ? !!receipt : !!opts.currentUserId && 'userId' in annotation && annotation.userId === opts.currentUserId && opts.canWrite !== false
		if (!own || opts.readOnly || annotation.status === 'deleted') return
		const openEdit = (focus: boolean) => {
			if (content.querySelector('textarea')) return
			const form = el('div', 'ma-comment-edit')
			const input = el('textarea') as HTMLTextAreaElement
			input.value = drafts.edits.get(annotation.id) ?? annotation.content
			input.dataset.maDraft = `edit-${annotation.id}`
			drafts.edits.set(annotation.id, input.value)
			input.addEventListener('input', () => drafts.edits.set(annotation.id, input.value))
			input.setAttribute('aria-label', tr('Edit comment'))
			const validation = commentValidation(input)
			const save = el('button', 'ma-btn ma-btn--primary') as HTMLButtonElement
			save.type = 'button'
			save.textContent = tr('Save')
			const cancel = el('button', 'ma-btn') as HTMLButtonElement
			cancel.type = 'button'
			cancel.textContent = tr('Cancel')
			const restore = () => {
				drafts.edits.delete(annotation.id)
				setLinkifiedContent(content, annotation.content)
				editButton.focus()
			}
			cancel.addEventListener('click', restore)
			input.addEventListener('keydown', (event) => {
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); restore() } else handleTextareaSubmitKeydown(event, () => save.click())
			})
			save.addEventListener('click', async () => {
				if (save.disabled || drafts.savingEdits.has(annotation.id) || !validation.validate()) return
				const submitted = input.value
				const text = submitted.trim()
				save.disabled = true
				drafts.savingEdits.add(annotation.id)
				try {
					if (opts.isPublic) await updatePublicAnnotation(opts.shareToken!, annotation.id, text, receipt!)
					else await updateAnnotation(annotation.id, text)
					const unchanged = drafts.edits.get(annotation.id) === submitted
					if (unchanged) drafts.edits.delete(annotation.id)
					await onRefresh()
					if (unchanged && !opts.signal?.aborted) focusAction(`edit-${annotation.id}`)
				} catch {
					if (!opts.signal?.aborted) validation.show(tr('Unable to save changes. Please try again.'))
				} finally {
					drafts.savingEdits.delete(annotation.id)
					save.disabled = false
				}
			})
			form.append(input, validation.error, save, cancel)
			content.replaceChildren(form)
			if (focus) input.focus()
		}
		const editButton = iconButton({
			title: tr('Edit comment'),
			className: 'ma-action ma-action--edit',
			iconClassName: 'icon-rename',
			onClick: () => openEdit(true),
		})
		editButton.dataset.maAction = `edit-${annotation.id}`
		actions.appendChild(editButton)
		if (drafts.edits.has(annotation.id)) openEdit(false)
	}

	const authorMeta = (annotation: Annotation | PublicAnnotation) => {
		const meta = el('div', 'ma-comment__meta')
		const author = el('span', 'ma-comment__author')
		author.textContent = annotation.authorName
		meta.appendChild(author)
		if ('userId' in annotation ? annotation.userId === null : annotation.isGuest) {
			const guest = el('span', 'ma-comment__guest')
			guest.textContent = tr('Guest')
			meta.appendChild(guest)
		}
		return meta
	}

	const roots = sortRootAnnotations(
		filterRootAnnotations(data.annotations, opts.mode, data.threads),
	)
	for (const ann of roots) {
		const thread = el('div', 'ma-thread')
		thread.dataset.annotationId = String(ann.id)
		thread.classList.toggle('ma-thread--selected', overlayState.selectedRootId === ann.id)

		const header = el('div', 'ma-comment__header')
		const meta = authorMeta(ann)

		if (!opts.readOnly && isVideo && ann.timestampMs !== null) {
			const timestamp = el('span', 'ma-comment__timestamp')
			timestamp.textContent = formatTimestamp(ann.timestampMs)
			meta.appendChild(timestamp)
		}

		if (ann.overlayData && ann.overlayData.trim() !== '') {
			const indicator = el('span', 'ma-comment__drawing-indicator')
			indicator.title = tr('Has drawing overlay')
			indicator.setAttribute('aria-label', tr('Has drawing overlay'))
			indicator.innerHTML = '<svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true"><path d="M9 1.5 L11.5 4 L5.5 10 L3 10.5 L3.5 8 Z" stroke="currentColor" stroke-width="1" stroke-linejoin="round" fill="currentColor" fill-opacity="0.25"/><path d="M7.5 3 L10 5.5" stroke="currentColor" stroke-width="0.9" stroke-linecap="round"/></svg>'
			meta.appendChild(indicator)
		}

		const content = el('p', 'ma-comment__content')
		setLinkifiedContent(content, ann.content)

		const actions = el('div', 'ma-comment__actions')
		if (ann.status !== 'deleted' && opts.mode !== 'deleted' && !opts.isPublic && !opts.readOnly && opts.canWrite !== false) {
			const acceptBtn = iconButton({
				title: ann.status === 'accepted' ? tr('Re-open') : tr('Mark as done'),
				className: ann.status === 'accepted'
					? 'ma-action ma-action--accepted'
					: 'ma-action ma-action--resolve',
				iconClassName: 'icon-checkmark',
				onClick: async (e) => {
					const anchor = e.currentTarget as HTMLElement | null
					const anchorRect = anchor?.getBoundingClientRect?.() ?? null
					acceptBtn.disabled = true
					try {
						if (ann.status === 'accepted') {
							await reopenAnnotation(ann.id)
							if (!opts.signal?.aborted) toast.show(tr('Comment re-opened'), { anchor, anchorRect, variant: 'success' })
						} else {
							await acceptAnnotation(ann.id)
							if (!opts.signal?.aborted) toast.show(tr('Comment marked as done'), { anchor, anchorRect, variant: 'success' })
						}
						await onRefresh()

					} finally {
						acceptBtn.disabled = false
					}
				},
			})
			actions.appendChild(acceptBtn)
		} else if (ann.status === 'deleted') {
			const deletedBadge = el('span', 'ma-action ma-action--deleted')
			deletedBadge.textContent = tr('Deleted')
			actions.appendChild(deletedBadge)
		}

		addEditButton(ann, actions, content)
		const publicCanDeleteThis = !!opts.isPublic && !!opts.shareToken && ann.belongsToCurrentShare === true && (opts.canModerateAnnotations || !!getDeleteSecret(opts.shareToken, ann.id))
		if (!opts.readOnly && (opts.isPublic ? publicCanDeleteThis : opts.canWrite !== false) && ann.status !== 'deleted' && opts.mode !== 'deleted') {
			const delBtn = iconButton({
				title: tr('Delete'),
				className: 'ma-action ma-action--delete',
				iconClassName: 'icon-delete',
				onClick: async (e) => {
					const anchor = e.currentTarget as HTMLElement | null
					const anchorRect = anchor?.getBoundingClientRect?.() ?? null
					const ok = await confirm({
						title: tr('Delete comment thread?'),
						message: tr('This will mark the thread as deleted.'),
						confirmLabel: tr('Delete'),
					})
					if (!ok) return
					delBtn.disabled = true
					try {
						if (opts.isPublic) {
							await deletePublicAnnotation(opts.shareToken!, ann.id, opts.canModerateAnnotations ? null : getDeleteSecret(opts.shareToken!, ann.id))
							clearDeleteSecret(opts.shareToken!, ann.id)
						} else {
							await deleteAnnotation(ann.id)
						}
						if (!opts.signal?.aborted) toast.show(tr('Comment deleted'), { anchor, anchorRect, variant: 'danger', announcement: 'polite' })
						await onRefresh()

					} finally {
						delBtn.disabled = false
					}
				},
			})
			actions.appendChild(delBtn)
		}

		header.append(meta, actions)

		const rootComment = el('div', ann.status === 'accepted' ? 'ma-comment ma-comment--resolved' : 'ma-comment')
		const isSeekable = !opts.readOnly && isVideo && ann.timestampMs !== null
		const isSelectable = !opts.readOnly && (!opts.isPublic || isSeekable || !!ann.overlayData)
		if (isSelectable) {
			rootComment.classList.add('ma-comment--seekable')
			rootComment.setAttribute('role', 'button')
			rootComment.tabIndex = 0
		}
		rootComment.append(header, content)
		const selectComment = () => {
			if (isSelectable) opts.navigate(isSeekable ? ann.timestampMs : null)
			overlayState.setSelectedRootId(ann.id)
		}
		rootComment.addEventListener('click', (e) => {
			const target = e.target as HTMLElement | null
			if (isInteractive(target) || target?.closest?.('.ma-comment__actions')) return
			selectComment()
		})
		rootComment.addEventListener('keydown', (e) => {
			if (!isSelectable) return
			if (e.key !== 'Enter' && e.key !== ' ') return
			const target = e.target as HTMLElement | null
			if (isInteractive(target)) return
			e.preventDefault()
			selectComment()
		})
		thread.appendChild(rootComment)

		const replies = filterReplies(data.threads[ann.id] ?? [], opts.mode)
		if (replies.length) {
			const repliesEl = el('div', 'ma-thread__replies')
			for (const reply of replies) {
				const replyEl = el('div', 'ma-comment')
				const rHeader = el('div', 'ma-comment__header')
				const rMeta = authorMeta(reply)
				const rContent = el('p', 'ma-comment__content')
				setLinkifiedContent(rContent, reply.content)
				const rActions = el('div', 'ma-comment__actions')
				addEditButton(reply, rActions, rContent)
				if (reply.status === 'deleted') {
					const deletedBadge = el('span', 'ma-action ma-action--deleted')
					deletedBadge.textContent = tr('Deleted')
					rActions.appendChild(deletedBadge)
				} else {
					const publicCanDeleteReply = !!opts.isPublic && !!opts.shareToken && reply.belongsToCurrentShare === true && (opts.canModerateAnnotations || !!getDeleteSecret(opts.shareToken, reply.id))
					if (opts.readOnly || (!opts.isPublic && opts.canWrite === false) || (opts.isPublic && !publicCanDeleteReply)) {
						// Don't show delete UI for public comments without a stored receipt.
						// (Deletes would be forbidden anyway.)
						rHeader.append(rMeta, rActions)
						replyEl.append(rHeader, rContent)
						repliesEl.appendChild(replyEl)
						continue
					}
					const rDel = iconButton({
						title: tr('Delete'),
						className: 'ma-action ma-action--delete',
						iconClassName: 'icon-delete',
						onClick: async (e) => {
							const anchor = e.currentTarget as HTMLElement | null
							const anchorRect = anchor?.getBoundingClientRect?.() ?? null
							const ok = await confirm({
								title: tr('Delete reply?'),
								message: tr('This will mark the reply as deleted.'),
								confirmLabel: tr('Delete'),
							})
							if (!ok) return
							rDel.disabled = true
							try {
								if (opts.isPublic) {
									await deletePublicAnnotation(opts.shareToken!, reply.id, opts.canModerateAnnotations ? null : getDeleteSecret(opts.shareToken!, reply.id))
									clearDeleteSecret(opts.shareToken!, reply.id)
								} else {
									await deleteAnnotation(reply.id)
								}
								if (!opts.signal?.aborted) toast.show(tr('Comment deleted'), { anchor, anchorRect, variant: 'danger', announcement: 'polite' })
								await onRefresh()

							} finally {
								rDel.disabled = false
							}
						},
					})
					rActions.appendChild(rDel)
				}
				rHeader.append(rMeta, rActions)
				replyEl.append(rHeader, rContent)
				repliesEl.appendChild(replyEl)
			}
			thread.appendChild(repliesEl)
		}

		// reply UI (collapsed by default)
		const replyArea = el('div', 'ma-reply') as HTMLDivElement
		replyArea.id = `ma-reply-${ann.id}`
		const replyDraft = drafts.replies.get(ann.id) ?? { text: '', open: false }
		replyArea.hidden = !replyDraft.open
		replyArea.classList.toggle('ma-reply--open', replyDraft.open)
		const replyBox = el('textarea', 'ma-thread__reply-input') as HTMLTextAreaElement
		replyBox.value = replyDraft.text
		replyBox.dataset.maDraft = `reply-${ann.id}`
		replyBox.addEventListener('input', () => drafts.replies.set(ann.id, { text: replyBox.value, open: !replyArea.hidden }))
		replyBox.placeholder = tr('Write a reply…')
		replyBox.setAttribute('aria-label', tr('Write a reply…'))
		replyBox.rows = 2
		const validation = commentValidation(replyBox)
		const replyActions = el('div', 'ma-thread__reply-actions')
		const replyBtn = el('button', 'ma-btn ma-btn--primary') as HTMLButtonElement
		replyBtn.type = 'button'
		replyBtn.textContent = tr('Reply')
		let replyToggle: HTMLButtonElement | undefined
		const setReplyOpen = (open: boolean) => {
			replyArea.hidden = !open
			replyArea.classList.toggle('ma-reply--open', open)
			replyToggle?.setAttribute('aria-expanded', String(open))
			drafts.replies.set(ann.id, { text: replyBox.value, open })
		}

		if (!opts.readOnly && (opts.isPublic || opts.canWrite !== false) && ann.status !== 'deleted' && opts.mode !== 'deleted') {
			replyToggle = iconButton({
				title: tr('Reply'),
				className: 'ma-action ma-action--reply',
				iconClassName: 'icon-comment',
				onClick: () => {
					setReplyOpen(replyArea.hidden)
					if (!replyArea.hidden) {
						replyBox.focus()
					}
				},
			})
			replyToggle.setAttribute('aria-expanded', String(!replyArea.hidden))
			replyToggle.setAttribute('aria-controls', replyArea.id)
			replyToggle.dataset.maAction = `reply-${ann.id}`
			actions.prepend(replyToggle)
		}

		replyBox.addEventListener('keydown', (e) => {
			if (e.key === 'Escape') {
				e.preventDefault()
				e.stopImmediatePropagation()
				setReplyOpen(false)
				replyToggle?.focus()
				return
			}
			handleTextareaSubmitKeydown(e, () => replyBtn.click())
		}, { capture: true })

		replyBtn.addEventListener('click', async () => {
			if (replyBtn.disabled || drafts.savingReplies.has(ann.id) || !validation.validate()) return
			const submitted = replyBox.value
			const txt = submitted.trim()
			replyBtn.disabled = true
			drafts.savingReplies.add(ann.id)
			try {
				if (opts.isPublic) {
					const author = opts.guestName()
					if (!author) return
					const created = await createPublicAnnotation(opts.shareToken!, { content: txt, parentId: ann.id, authorName: author, mediaVersion: opts.mediaVersion })
					setStoredGuestAuthorName(opts.shareToken!, author)
					if (created?.deleteSecret) {
						storeDeleteSecret(opts.shareToken!, created.id, created.deleteSecret)
					}
				} else {
					await createAnnotation({ fileId: opts.fileId, content: txt, parentId: ann.id, mediaVersion: opts.mediaVersion })
				}
				const unchanged = drafts.replies.get(ann.id)?.text === submitted
				if (unchanged) {
					replyBox.value = ''
					setReplyOpen(false)
					drafts.replies.delete(ann.id)
				}
				await onRefresh()
				if (unchanged && !opts.signal?.aborted) focusAction(`reply-${ann.id}`)

			} catch {
				if (!opts.signal?.aborted) validation.show(tr('Unable to save changes. Please try again.'))
			} finally {
				drafts.savingReplies.delete(ann.id)
				replyBtn.disabled = false
			}
		})
		replyActions.appendChild(replyBtn)
		replyArea.append(replyBox, validation.error, replyActions)
		if (!opts.readOnly && (opts.isPublic || opts.canWrite !== false) && ann.status !== 'deleted' && opts.mode !== 'deleted') {
			thread.appendChild(replyArea)
		}

		root.appendChild(thread)
	}

	if (!roots.length) {
		const empty = el('div', 'ma-sidebar__empty')
		empty.textContent = tr('No annotations match the current filters.')
		root.appendChild(empty)
	}
	if (focused?.selector) {
		const field = Array.from(root.querySelectorAll<HTMLTextAreaElement>('textarea[data-ma-draft]')).find(area => area.dataset.maDraft === focused.selector)
		if (field && !field.closest('[hidden]')) { field.focus(); field.setSelectionRange(focused.start, focused.end) }
	}
}
