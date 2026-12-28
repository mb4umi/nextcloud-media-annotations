// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { getViewerMedia } from '../src/overlays/overlayViewerDom'
import { getVideoElement, onPlaybackTimestampMs } from '../src/services/playerSync'

afterEach(() => { document.body.innerHTML = '' })
describe('active Viewer media', () => {
 it('ignores a preloaded video when the active file is an image', () => {
  document.body.innerHTML = '<div id="viewer"><div class="viewer__file"><video></video></div><div class="viewer__file viewer__file--active"><img class="viewer__content"></div></div>'
  expect(getViewerMedia()).toBe(document.querySelector('img'))
  expect(getVideoElement()).toBeNull()
 })
 it('changes the selected video when the active slide changes', () => {
  document.body.innerHTML = '<div id="viewer"><div id="one" class="viewer__file viewer__file--active"><video></video></div><div id="two" class="viewer__file"><video></video></div></div>'
  expect(getVideoElement()).toBe(document.querySelector('#one video'))
  document.querySelector('#one')!.classList.remove('viewer__file--active')
  document.querySelector('#two')!.classList.add('viewer__file--active')
  expect(getVideoElement()).toBe(document.querySelector('#two video'))
  expect(getViewerMedia()).toBe(document.querySelector('#two video'))
 })
})

it('maps mobile drawing coordinates onto the centered, cropped Files preview', async () => {
 const { getViewerMediaRect, getOverlayContainer, getMobileSidebarPreview } = await import('../src/overlays/overlayViewerDom')
 document.body.innerHTML = '<div id="viewer"><div class="viewer__file viewer__file--active"><img></div></div><div class="app-sidebar"><div class="app-sidebar-header__figure" style="background-image:url(preview.png);background-size:cover"></div><div class="ma-sidebar"></div></div>'
 const image = document.querySelector('img')!
 Object.defineProperties(image, { naturalWidth: { value: 320 }, naturalHeight: { value: 180 } })
 const preview = document.querySelector<HTMLElement>('.app-sidebar-header__figure')!
 document.getElementById('viewer')!.getBoundingClientRect = () => new DOMRect(0, 0, 0.33, 839)
 preview.getBoundingClientRect = () => new DOMRect(1, 0, 411, 250)
 expect(getOverlayContainer()).toBe(preview)
 const rect = getViewerMediaRect()!
 expect(rect.height).toBe(250)
 expect(rect.width).toBeCloseTo(444.444)
 expect(rect.left).toBeCloseTo(-15.722)
 preview.style.backgroundSize = 'contain'
 const contained = getViewerMediaRect()!
 expect(contained.width).toBe(411)
 expect(contained.top).toBeCloseTo((250 - 411 * 180 / 320) / 2)
 document.getElementById('viewer')!.getBoundingClientRect = () => new DOMRect(0, 0, 412, 839)
 expect(getMobileSidebarPreview()).toBeNull()
 expect(getOverlayContainer()).toBe(document.querySelector('.viewer__file--active'))
})


it('follows a late or replaced active player and removes its listeners on disposal', async () => {
 document.body.innerHTML = '<div id="viewer"><div class="viewer__file viewer__file--active"></div></div>'
 const values: Array<number | null> = []
 const stop = onPlaybackTimestampMs(value => values.push(value))
 const active = document.querySelector('.viewer__file--active')!
 const first = document.createElement('video'); first.currentTime = 1; active.append(first)
 await Promise.resolve()
 expect(values.at(-1)).toBe(1000)
 const replacement = document.createElement('video'); replacement.currentTime = 2; active.replaceChildren(replacement)
 await Promise.resolve()
 expect(values.at(-1)).toBe(2000)
 replacement.currentTime = 3; replacement.dispatchEvent(new Event('timeupdate'))
 expect(values.at(-1)).toBe(3000)
 stop()
 replacement.currentTime = 4; replacement.dispatchEvent(new Event('timeupdate'))
 first.dispatchEvent(new Event('timeupdate'))
 expect(values.at(-1)).toBe(3000)
})

it('maps guest drawings to the visible mobile public preview while the original image is covered', async () => {
 const { getOverlayContainer, getViewerMediaRect } = await import('../src/overlays/overlayViewerDom')
 document.body.innerHTML = '<div id="viewer"><div class="viewer__file viewer__file--active"><img></div></div><div class="ma-public-sidebar--open"><div class="ma-public-sidebar__preview" style="background-image:url(image.png);background-size:contain"></div></div>'
 const image = document.querySelector('img')!
 Object.defineProperties(image, { naturalWidth: { value: 320 }, naturalHeight: { value: 180 } })
 const preview = document.querySelector<HTMLElement>('.ma-public-sidebar__preview')!
 document.getElementById('viewer')!.getBoundingClientRect = () => new DOMRect(0, 0, 393, 852)
 preview.getBoundingClientRect = () => new DOMRect(40, 100, 332, 124)
 expect(getOverlayContainer()).toBe(preview)
 const rect = getViewerMediaRect()!
 expect(rect.width).toBeCloseTo(320 * 124 / 180)
 expect(rect.left).toBeCloseTo(40 + (332 - rect.width) / 2)
 expect(rect.top).toBe(100)
 expect(rect.height).toBe(124)
})
