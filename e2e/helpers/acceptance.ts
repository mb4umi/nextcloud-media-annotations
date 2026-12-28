import { expect, type Page, type TestInfo } from '@playwright/test'
import type { NextcloudCredentials } from './nextcloud'
import { createPublicLinkShare } from './ocsShare'

export const baseURL = () => (process.env.NC_BASE_URL ?? 'http://localhost:8080').replace(/\/$/, '')
export const imagePath = () => process.env.NC_PUBLIC_SHARE_PATH ?? `/${process.env.NC_MEDIA_FILE ?? 'Nextcloud.png'}`
export const appURL = (path: string) => `${baseURL()}/ocs/v2.php/apps/mediaannotations/api/v1${path}?format=json`
export const ownerHeaders = (creds: NextcloudCredentials) => ({ 'OCS-APIRequest': 'true', Authorization: `Basic ${Buffer.from(`${creds.username}:${creds.password}`).toString('base64')}` })

export async function openPublic(page: Page, creds: NextcloudCredentials, path = imagePath(), permissions = 1) {
 const share = await createPublicLinkShare(baseURL(), creds.username, creds.password, path, { permissions })
 await page.goto(share.url)
 await expect(page.locator('.ma-public-sidebar .ma-sidebar')).toBeVisible({ timeout: 30_000 })
 return share
}

export async function capture(page: Page, info: TestInfo, name: string) {
 const path = info.outputPath(`${name}.png`)
 await page.screenshot({ path, fullPage: false, animations: 'disabled' })
 await info.attach(name, { path, contentType: 'image/png' })
}

export async function assertInViewport(page: Page, selector: string) {
 const bounds = await page.locator(selector).boundingBox()
 expect(bounds).not.toBeNull()
 const viewport = page.viewportSize()!
 expect(bounds!.width).toBeGreaterThan(30)
 expect(bounds!.x).toBeGreaterThanOrEqual(-1)
 expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width + 1)
 expect(bounds!.y).toBeGreaterThanOrEqual(-1)
 expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height + 1)
}
