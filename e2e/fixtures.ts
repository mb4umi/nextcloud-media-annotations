import { test as base, type Page, type BrowserContext } from '@playwright/test'
import { getWorkerCredentials, type NextcloudCredentials, loginIfNeeded } from './helpers/nextcloud'

type Fixtures = { creds: NextcloudCredentials; guestPage: Page }
type Workers = { authState: Awaited<ReturnType<BrowserContext['storageState']>> }

export const test = base.extend<Fixtures, Workers>({
 creds: async ({}, use, testInfo) => { await use(getWorkerCredentials(testInfo)) },
 authState: [async ({ browser }, use, workerInfo) => {
  // In memory, scoped to this server, engine and worker; no stale cookie files.
  const creds = getWorkerCredentials(workerInfo)
  const context = await browser.newContext({ serviceWorkers: 'block' })
  let state: Awaited<ReturnType<BrowserContext['storageState']>>
  try {
   const page = await context.newPage()
   const baseURL = process.env.NC_BASE_URL ?? String(workerInfo.project.use.baseURL ?? 'http://localhost:8080')
   await loginIfNeeded(page, { baseURL, ...creds })
   state = await context.storageState()
  } finally { await context.close() }
  await use(state)
 }, { scope: 'worker' }],
 storageState: async ({ authState }, use) => { await use(authState) },
 guestPage: async ({ browser, baseURL, viewport, userAgent, isMobile, hasTouch, deviceScaleFactor }, use) => {
  // Preserve the project's actual viewport/touch profile in anonymous tests.
  const context = await browser.newContext({ baseURL, viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, serviceWorkers: 'block', storageState: { cookies: [], origins: [] } })
  // Playwright's runner instruments every context, including this anonymous one.
  try { await use(await context.newPage()) } finally { await context.close() }
 },
})
export { expect } from '@playwright/test'
