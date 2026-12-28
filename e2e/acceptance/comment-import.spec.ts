import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test, expect } from '../fixtures'
import { openMediaAndAnnotationsTab } from '../helpers/nextcloud'

const video = Buffer.from(readFileSync('e2e/fixtures/nextcloud.mp4.base64', 'utf8'), 'base64')

// Separate DAV files keep these tests safe on persistent previews.
test('timecoded import, duplicate protection and undo @acceptance', async ({ page, baseURL, creds }) => {
	const fileName = 'import-' + randomUUID() + '.mp4'
	const path = baseURL + '/remote.php/dav/files/' + encodeURIComponent(creds.username) + '/' + fileName
	const headers = { Authorization: 'Basic ' + Buffer.from(creds.username + ':' + creds.password).toString('base64'), 'OCS-APIRequest': 'true' }
	const put = await page.request.put(path, { headers: { ...headers, 'Content-Type': 'video/mp4', 'If-None-Match': '*' }, data: video })
	expect(put.status()).toBe(201)
	try {
		await openMediaAndAnnotationsTab(page, { baseURL: baseURL!, fileName })
		const menu = page.locator('.ma-review-export')
		const open = async () => {
			await menu.locator('summary').click()
			await expect(menu.locator('[data-export]')).toHaveCount(4)
			await menu.locator('.ma-review-menu__import').click()
		}
		await open()
		const modal = page.locator('dialog.ma-import')
		const input = modal.locator('textarea')
		const submit = modal.locator('.ma-import__actions button').last()
		await expect(input).toBeFocused()
		expect(await modal.evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true)
		await input.fill('00:00.001 Good\n00:00.123 <b>literal</b>\n00:01.123 Again')
		await expect(modal.locator('li b')).toHaveCount(0)
		await modal.locator('li input').first().uncheck()
		await expect(submit).toContainText('2')
		await input.fill('00:60 Invalid')
		await expect(submit).toBeDisabled()
		await input.press('Escape')
		await expect(modal).toHaveCount(0)
		await expect(menu.locator('summary')).toBeFocused()
		await open()
		const files = [
			['timed.srt', '1\n00:00:00,125 --> 00:00:00,900\nOne\nTwo'],
			['timed.vtt', 'WEBVTT\n\n00:00.125 --> 00:00.900\nOne'],
			['timed.csv', 'Timecode,Comment\n00:00.125,"One, two"'],
			['timed.json', '[{"timestampMs":125,"content":"One"}]'],
		]
		for (const [name, text] of files) {
			await modal.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })
			await expect(input).toHaveValue(text)
			await expect(modal.locator('strong')).toHaveText('00:00.125')
			await expect(submit).toBeEnabled()
		}
		await input.fill('00:00.123 „Hallo“\n00:00.123 „Hallo“\n00:00.456 „Hallo“\n00:01.100 Ende')
		await expect(modal.locator('[data-status="duplicate"] input')).toBeDisabled()
		await expect(modal.locator('[data-status="similar"] input')).not.toBeChecked()
		await expect(submit).toContainText('2')
		const post = page.waitForResponse(r => r.url().includes('/annotations/batch') && r.request().method() === 'POST')
		await submit.click()
		const response = await post
		expect(response.status(), await response.text()).toBe(201)
		const data = (await response.json()).ocs.data
		expect(data.ids).toHaveLength(2)
		const target = response.request().postDataJSON()
		expect(target.annotations.map((a: { timestampMs: number }) => a.timestampMs)).toEqual([123, 1100])
		await expect(page.locator('.ma-comment__content')).toHaveText(['„Hallo“', 'Ende'])
		const undo = page.waitForResponse(r => r.url().includes('/batch/undo'))
		await submit.click()
		const undone = await undo
		expect(undone.status(), await undone.text()).toBe(200)
		await expect(page.locator('.ma-comment__content')).toHaveCount(0)
		await modal.locator('.ma-import__actions button').first().click()
		await expect(modal).toHaveCount(0)
		await open()
		const times = Array.from({ length: 27 }, (_, i) => i * 61)
		await input.fill(times.map((ms, i) => '00:' + (ms / 1000).toFixed(3).padStart(6, '0') + ' Cue ' + i).join('\n'))
		await expect(submit).toContainText('27')
		expect(await modal.evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true)
		const bulk = page.waitForResponse(r => r.url().includes('/annotations/batch') && r.request().method() === 'POST')
		await submit.click()
		const result = await bulk
		expect(result.status()).toBe(201)
		expect(result.request().postDataJSON().annotations.map((a: { timestampMs: number }) => a.timestampMs)).toEqual(times)
		await expect(page.locator('.ma-comment__content')).toHaveCount(27)
		await modal.locator('.ma-import__actions button').first().click()
		await open()
		await input.fill('00:00.000 Cue 0')
		await expect(modal.locator('[data-status="duplicate"] input')).toBeDisabled()
		await expect(submit).toBeDisabled()
		await input.press('Escape')
	} finally {
		expect((await page.request.delete(path, { headers })).ok()).toBeTruthy()
	}
})
