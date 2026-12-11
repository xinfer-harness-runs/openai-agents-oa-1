import { test as base } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'
export { expect } from '@playwright/test'
export const test = base.extend<{ collectCoverage: void }>({
  collectCoverage: [
    async ({ page }, use) => {
      await page.coverage.startJSCoverage({ resetOnNavigation: false })
      await use()
      const scripts = await page.coverage.stopJSCoverage()
      const result = scripts
        .filter((s) => s.url.endsWith('/app.js'))
        .map(({ functions, scriptId }) => ({
          functions,
          scriptId,
          url: pathToFileURL(resolve('dist/app.js')).href,
        }))
      await mkdir('coverage/browser', { recursive: true })
      await writeFile(
        'coverage/browser/browser-' + randomUUID() + '.json',
        JSON.stringify({ result }),
      )
    },
    { auto: true },
  ],
})
