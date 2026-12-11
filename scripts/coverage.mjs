import { CoverageReport } from 'monocart-coverage-reports'
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const sourceRoot = pathToFileURL(resolve('src') + '/').href
const app = pathToFileURL(resolve('dist/app.js')).href
const report = new CoverageReport({
  outputDir: 'coverage',
  reports: ['json-summary', 'console-details'],
  entryFilter: (entry) => entry.url.startsWith(sourceRoot) || entry.url === app,
  sourceFilter: (path) => path.startsWith('src/'),
  all: { dir: 'src', filter: '**/*.{ts,tsx}' },
})
await report.addFromDir('coverage/tmp')
const source = await readFile('dist/app.js', 'utf8')
for (const file of await readdir('coverage/browser')) {
  const { result } = JSON.parse(
    await readFile('coverage/browser/' + file, 'utf8'),
  )
  await report.add(result.map((entry) => ({ ...entry, source })))
}
await report.generate()
const { total } = JSON.parse(
  await readFile('coverage/coverage-summary.json', 'utf8'),
)
if (total.lines.pct < 80)
  throw Error('Line coverage below 80%: ' + total.lines.pct)
