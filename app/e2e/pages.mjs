/**
 * Verifies the GitHub Pages build: the app served from a repo subpath rather
 * than the root. The risk this covers is asset URLs and router paths silently
 * assuming "/", and deep links, which Pages can only serve via 404.html.
 *
 * Run with `npm run test:pages`.
 */
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://localhost:4180/OpenQuiz'
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined
const b = await chromium.launch(EXECUTABLE ? { executablePath: EXECUTABLE } : {})
const p = await b.newPage({ viewport: { width: 1280, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text().slice(0, 160)))
p.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('favicon')) errs.push(`HTTP ${r.status()} ${r.url()}`) })

await p.goto(`${BASE}/`, { waitUntil: 'networkidle' })
await p.getByRole('heading', { name: 'Bắt đầu với bộ thẻ đầu tiên' }).waitFor({ timeout: 8000 })
console.log('home at subpath: OK')

await p.getByRole('link', { name: 'Tự nhập từng thẻ' }).click()
await p.getByLabel('Tên bộ thẻ').fill('Pages Test')
await p.getByRole('button', { name: 'Nhập dữ liệu' }).click()
await p.getByLabel('Dữ liệu cần nhập').fill('a\t1\nb\t2\nc\t3\nd\t4')
await p.getByRole('button', { name: /nhập 4 thẻ/i }).click()
await p.getByRole('button', { name: 'Lưu bộ thẻ' }).click()
await p.getByRole('heading', { name: 'Pages Test' }).waitFor({ timeout: 8000 })
const setUrl = p.url()
console.log('set created at:', setUrl)

// The real Pages risk: a hard load of a deep link, served via 404.html.
await p.goto(`${setUrl}/flashcards`, { waitUntil: 'networkidle' })
await p.getByText('Nhấn vào thẻ để lật').waitFor({ timeout: 8000 })
console.log('deep-link hard load (404.html fallback): OK')

await p.goto(`${BASE}/library`, { waitUntil: 'networkidle' })
await p.getByRole('heading', { name: 'Thư viện' }).waitFor({ timeout: 8000 })
console.log('library hard load: OK')

const styled = await p.evaluate(() => getComputedStyle(document.querySelector('h1')).fontFamily)
console.log('CSS applied (font):', styled.split(',')[0])
console.log('\nerrors:', errs.length ? errs.join('\n  ') : 'none')
await b.close()
process.exit(errs.length ? 1 : 0)
