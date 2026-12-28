import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/services/annotationApi', () => ({
	fetchAnnotations: vi.fn(),
	fetchPublicAnnotations: vi.fn(),
}))

vi.mock('../src/sidebar/mountSidebar', () => ({
	mountSidebar: vi.fn(),
}))

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string) => text,
}))

vi.mock('@nextcloud/files', () => ({
	registerSidebarTab: vi.fn(),
}))

class FakeClassList {
	private readonly values = new Set<string>()

	add(...tokens: string[]) {
		for (const token of tokens) this.values.add(token)
	}

	remove(...tokens: string[]) {
		for (const token of tokens) this.values.delete(token)
	}

	toggle(token: string, force?: boolean) {
		if (force === true) {
			this.values.add(token)
			return true
		}
		if (force === false) {
			this.values.delete(token)
			return false
		}
		if (this.values.has(token)) {
			this.values.delete(token)
			return false
		}
		this.values.add(token)
		return true
	}

	contains(token: string) {
		return this.values.has(token)
	}

	setFromClassName(value: string) {
		this.values.clear()
		for (const token of value.split(/\s+/).filter(Boolean)) {
			this.values.add(token)
		}
	}

	toString() {
		return Array.from(this.values).join(' ')
	}
}

class FakeElement {
	tagName: string
	children: FakeElement[] = []
	parentElement: FakeElement | null = null
	textContent = ''
	title = ''
	style: Record<string, string> = {}
	type = ''
	private listeners: Record<string, Array<() => void>> = {}
	private attrs = new Map<string, string>()
	private classNameValue = ''
	classList = new FakeClassList()
	dataset: Record<string, string> = {}
	private rect: { left: number; top: number; width: number; height: number } | null = null

	constructor(tagName: string, className = '') {
		this.tagName = tagName.toUpperCase()
		this.className = className
	}

	get className() {
		return this.classNameValue
	}

	set className(value: string) {
		this.classNameValue = value
		this.classList.setFromClassName(value)
	}

	get innerHTML() {
		return ''
	}

	set innerHTML(_value: string) {
		this.children = []
	}

	appendChild(child: FakeElement) {
		child.parentElement = this
		this.children.push(child)
		return child
	}

	removeChild(child: FakeElement) {
		this.children = this.children.filter((entry) => entry !== child)
		child.parentElement = null
		return child
	}

	append(...nodes: Array<FakeElement | string>) {
		for (const node of nodes) {
			if (typeof node === 'string') continue
			this.appendChild(node)
		}
	}

	setAttribute(name: string, value: string) {
		this.attrs.set(name, value)
	}

	getAttribute(name: string): string | null {
		return this.attrs.get(name) ?? null
	}

	addEventListener(name: string, handler: () => void) {
		this.listeners[name] ??= []
		this.listeners[name].push(handler)
	}

	querySelector(selector: string): FakeElement | null {
		return findInTree(this, selector)
	}

	querySelectorAll(selector: string): FakeElement[] {
		return findAllInTree(this, selector)
	}

	setBoundingClientRect(rect: { left: number; top: number; width: number; height: number }) {
		this.rect = rect
	}

	getBoundingClientRect() {
		const r = this.rect ?? { left: 0, top: 0, width: 320, height: 240 }
		return {
			...r,
			right: r.left + r.width,
			bottom: r.top + r.height,
		}
	}
}

class FakeDocument {
	body = new FakeElement('body')
	activeFile = new FakeElement('div', 'viewer__file viewer__file--active')
	viewer = new FakeElement('div')
	private activeMedia: FakeElement | null = null
	private domListeners: Record<string, Array<() => void>> = {}

	createElement(tagName: string) {
		return new FakeElement(tagName)
	}

	createTextNode(_text: string) {
		return new FakeElement('#text')
	}

	getElementById(id: string) {
		return id === 'viewer' ? this.viewer : null
	}

	setActiveMedia(media: FakeElement | null) {
		this.activeMedia = media
		this.activeFile.children = []
		if (media) {
			this.activeFile.appendChild(media)
		}
	}

	addEventListener(name: string, handler: () => void) {
		this.domListeners[name] ??= []
		this.domListeners[name].push(handler)
	}

	dispatchEvent(name: string) {
		for (const handler of this.domListeners[name] ?? []) {
			handler()
		}
	}

	querySelector(selector: string) {
		if (selector === '.ma-overlay') return this.body.querySelector(selector)
		if (selector === '.viewer__file.viewer__file--active') return this.activeFile
		if (selector === 'video') return this.activeMedia?.tagName === 'VIDEO' ? this.activeMedia : null
		if (selector === 'img.viewer__content, img') return this.activeMedia?.tagName === 'IMG' ? this.activeMedia : null
		return this.body.querySelector(selector)
	}
}

function matchesSelector(node: FakeElement, selector: string): boolean {
	if (selector.startsWith('.')) {
		const classes = selector
			.split('.')
			.filter(Boolean)
		return classes.every((name) => node.classList.contains(name))
	}
	return node.tagName.toLowerCase() === selector.toLowerCase()
}

function findInTree(root: FakeElement, selector: string): FakeElement | null {
	for (const child of root.children) {
		if (matchesSelector(child, selector)) return child
		const nested = findInTree(child, selector)
		if (nested) return nested
	}
	return null
}

function findAllInTree(root: FakeElement, selector: string): FakeElement[] {
	const matches: FakeElement[] = []
	for (const child of root.children) {
		if (matchesSelector(child, selector)) matches.push(child)
		matches.push(...findAllInTree(child, selector))
	}
	return matches
}

describe('overlay button rendering', () => {
	beforeEach(() => {
		vi.resetModules()
		vi.clearAllMocks()
	})

	it('shows a count badge with 0 when there are no annotations', async () => {
		const fakeDocument = new FakeDocument()
		const image = new FakeElement('img')
		const container = new FakeElement('div')
		container.appendChild(image)
		fakeDocument.body.appendChild(container)
		fakeDocument.body.appendChild(fakeDocument.activeFile)
		fakeDocument.setActiveMedia(image)
		vi.stubGlobal('document', fakeDocument)
		vi.stubGlobal('window', {
			getComputedStyle: () => ({ position: 'relative' }),
			localStorage: { getItem: () => '0' },
		})

		const { fetchAnnotations } = await import('../src/services/annotationApi')
		vi.mocked(fetchAnnotations).mockResolvedValue({
			annotations: [],
			threads: {},
		})

		const { renderOverlayButton } = await import('../src/sidebar/overlayButton')
		await renderOverlayButton({
			fileInfo: { id: 42, mimetype: 'image/jpeg' },
			openSidebar: vi.fn(),
		})

		const badge = fakeDocument.activeFile.querySelector('.ma-overlay__badge')
		expect(badge?.textContent).toBe('0')
	})

	it('refreshes the current overlay using the last render context', async () => {
		const fakeDocument = new FakeDocument()
		const image = new FakeElement('img')
		const container = new FakeElement('div')
		container.appendChild(image)
		fakeDocument.body.appendChild(container)
		fakeDocument.body.appendChild(fakeDocument.activeFile)
		fakeDocument.setActiveMedia(image)
		vi.stubGlobal('document', fakeDocument)
		vi.stubGlobal('window', {
			getComputedStyle: () => ({ position: 'relative' }),
			localStorage: { getItem: () => '0' },
		})

		const { fetchAnnotations } = await import('../src/services/annotationApi')
		vi.mocked(fetchAnnotations)
			.mockResolvedValueOnce({
				annotations: [],
				threads: {},
			})
			.mockResolvedValueOnce({
				annotations: [{ id: 1 }],
				threads: { 1: [{ id: 2 }, { id: 3 }] },
			} as any)

		const { refreshOverlayButton, renderOverlayButton } = await import('../src/sidebar/overlayButton')
		await renderOverlayButton({
			fileInfo: { id: 42, mimetype: 'image/jpeg' },
			openSidebar: vi.fn(),
		})
		const button = fakeDocument.activeFile.querySelector('.ma-overlay__button')
		await refreshOverlayButton()
		expect(fakeDocument.activeFile.querySelector('.ma-overlay__button')).toBe(button)

		const badge = fakeDocument.activeFile.querySelector('.ma-overlay__badge')
		expect(badge?.textContent).toBe('3')
	})
})
