// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

vi.mock('@nextcloud/router', () => ({
	generateOcsUrl: (p: string) => `/ocs/${p}`,
}))

const getMock = vi.fn(async (url: string) => {
	if (url === '/ocs/apps/mediaannotations/api/v1/public/config') {
		return { data: { ocs: { data: { enablePublicShareAnnotations: false, allowPublicShareDeletions: false } } } }
	}
	return { data: { ocs: { data: { shareId: 123, enabled: 1, allowDeletions: 0 } } } }
})

const putMock = vi.fn(async () => ({
	data: { ocs: { data: { shareId: 123, enabled: 0, allowDeletions: null } } },
}))

vi.mock('@nextcloud/axios', () => ({
	default: {
		get: (...args: any[]) => getMock(...args),
		put: (...args: any[]) => putMock(...args),
	},
}))

import { registerShareSidebarConfigUi } from '../src/share/shareConfigUi'

describe('share sidebar config UI', () => {
	it('mounts Media Annotations controls for link share entries', async () => {
		document.body.innerHTML = `
			<ul class="sharing-link-list">
				<li class="sharing-entry sharing-entry__link sharing-entry--share">
					<a href="http://localhost:8080/s/fig9MZYfNC5XBF8">copy</a>
				</li>
			</ul>
		`

		registerShareSidebarConfigUi()

		// allow async dynamic imports + fetch to resolve
		await new Promise((r) => setTimeout(r, 0))

		expect(getMock).toHaveBeenCalledTimes(2)
		// Share config + global defaults (effective checkbox state)
		expect(getMock.mock.calls[0][0]).toBe('/ocs/apps/mediaannotations/api/v1/shares/by-token/fig9MZYfNC5XBF8/config')
		expect(getMock.mock.calls[1][0]).toBe('/ocs/apps/mediaannotations/api/v1/public/config')

		const panel = document.querySelector('.ma-sharecfg')
		expect(panel).toBeTruthy()

		const checkboxes = Array.from(document.querySelectorAll<HTMLInputElement>('.ma-sharecfg__checkbox'))
		expect(checkboxes.length).toBe(2)
		// enabled from mock config is 1
		expect(checkboxes[0]!.checked).toBe(true)
		// allowDeletions from mock config is 0
		expect(checkboxes[1]!.checked).toBe(false)

		checkboxes[0]!.checked = false
		checkboxes[0]!.dispatchEvent(new Event('change'))
		await new Promise((r) => setTimeout(r, 0))

		expect(putMock).toHaveBeenCalledTimes(1)
		expect(putMock.mock.calls[0][0]).toBe('/ocs/apps/mediaannotations/api/v1/shares/by-token/fig9MZYfNC5XBF8/config')
		expect(putMock.mock.calls[0][1]).toEqual({ enabled: 0, allowDeletions: 0 })

		const toast = document.querySelector('#ma-toast-host .ma-toast')
		expect(toast).toBeTruthy()
		expect(toast!.textContent).toBe('Saved')
		expect(toast!.className).toMatch(/ma-toast--success/)
	})

	it('mounts on NC33-style sharing markup (non-li entry)', async () => {
		document.body.innerHTML = `
			<div id="sidebar">
				<div class="sharing-tab">
					<div class="share-entry">
						<a href="http://localhost:8080/index.php/s/fig9MZYfNC5XBF8">copy</a>
					</div>
				</div>
			</div>
		`

		getMock.mockClear()
		putMock.mockClear()

		registerShareSidebarConfigUi()

		await new Promise((r) => setTimeout(r, 0))

		const panel = document.querySelector('.ma-sharecfg')
		expect(panel).toBeTruthy()
		expect(getMock).toHaveBeenCalledTimes(2)
	})
})

