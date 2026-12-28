import { test, expect } from '../fixtures'
import type { Locator } from '@playwright/test'
type BoundingBox = { x: number; y: number; width: number; height: number }
import { openMediaAndAnnotationsTab } from '../helpers/nextcloud'

async function clickWithAnchor(button: Locator): Promise<BoundingBox> {
	// Playwright may scroll the button before clicking. Capture the same rectangle
	// as the application at dispatch time, even if refresh removes the button.
	const captured = await button.evaluateHandle(element => {
		const result: { box: BoundingBox | null } = { box: null }
		element.addEventListener('click', () => {
			const { x, y, width, height } = element.getBoundingClientRect()
			result.box = { x, y, width, height }
		}, { capture: true, once: true })
		return result
	})
	try {
		await button.click()
		const box = await captured.evaluate(result => result.box)
		expect(box, 'button rectangle at click dispatch').toBeTruthy()
		if (!box) throw new Error('Button click did not capture its rectangle')
		return box
	} finally {
		await captured.dispose()
	}
}

async function expectToastAnchoredAbove(pageToast: Locator, anchorBox: BoundingBox) {
	await expect(pageToast).toBeVisible()
	await expect(pageToast).toHaveClass(/is-in/)

	const host = pageToast.page().locator('#ma-toast-host')
	const toastBox = await pageToast.boundingBox()
	const hostBox = await host.boundingBox()
	expect(toastBox, 'toast bounding box').toBeTruthy()
	if (!toastBox) return

	const toastCx = toastBox.x + toastBox.width / 2
	const btnCx = anchorBox.x + anchorBox.width / 2
	const delta = Math.abs(toastCx - btnCx)

	// Toast should be horizontally centered on the triggering button.
	expect(delta, `toast not centered (delta=${delta}). anchor=${JSON.stringify(anchorBox)} toast=${JSON.stringify(toastBox)} host=${JSON.stringify(hostBox)}`).toBeLessThanOrEqual(8)

	// Toast should float above the button (allow a tiny tolerance for subpixel rounding).
	expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(anchorBox.y + 2)
}

test.describe('@smoke toast placement', () => {
	test('toasts float above accept/delete buttons', async ({ page, baseURL }) => {
		test.setTimeout(120_000)
		const base = baseURL ?? 'http://localhost:8080'
		const fileName = process.env.NC_MEDIA_FILE

		await openMediaAndAnnotationsTab(page, { baseURL: base, fileName })

		// Ensure we're in the Open view (new comments land there).
		const sidebar = page.locator('.app-sidebar .ma-sidebar')
		await expect(sidebar.getByRole('radio', { name: 'Open', exact: true })).toBeChecked()

		// DELETE flow: create a thread and delete it.
		const messageDelete = `toast-e2e delete ${Date.now()}`
		const commentBtn = sidebar.getByRole('button', { name: 'Comment', exact: true })
		await expect(commentBtn).toBeVisible({ timeout: 30_000 })
		const input = sidebar.getByRole('textbox', { name: 'Add a comment…', exact: true })
		await expect(input).toBeVisible({ timeout: 30_000 })
		await input.fill(messageDelete)
		await commentBtn.click()

		// Wait until the thread is actually rendered (submission can fail silently).
		await expect(page.getByText(messageDelete, { exact: true })).toBeVisible({ timeout: 30_000 })

		const threadDelete = page.locator('.ma-thread', { hasText: messageDelete }).first()

		const toast = page.locator('#ma-toast-host .ma-toast').first()

		// DELETE: show red toast above delete button.
		await threadDelete.locator('.ma-comment').first().hover()
		const deleteBtn = threadDelete.locator('button.ma-action--delete').first()
		await expect(deleteBtn).toBeVisible()
		const deleteBox = await clickWithAnchor(deleteBtn)

		// Confirmation dialog uses regular buttons; pick the confirm action by label.
		await sidebar.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click()
		await expect(toast).toHaveClass(/ma-toast--danger/)
		await expectToastAnchoredAbove(toast, deleteBox)

		// ACCEPT flow: create a new thread and accept it.
		const messageAccept = `toast-e2e accept ${Date.now()}`
		await input.fill(messageAccept)
		await commentBtn.click()
		await expect(page.getByText(messageAccept, { exact: true })).toBeVisible({ timeout: 30_000 })

		const threadAccept = page.locator('.ma-thread', { hasText: messageAccept }).first()
		const acceptOrReopenBtn = threadAccept.locator('button.ma-action--resolve, button.ma-action--accepted').first()
		await expect(acceptOrReopenBtn).toBeVisible()
		const acceptBox = await clickWithAnchor(acceptOrReopenBtn)

		await expect(toast).toHaveClass(/ma-toast--success/)
		await expectToastAnchoredAbove(toast, acceptBox)
	})
})

