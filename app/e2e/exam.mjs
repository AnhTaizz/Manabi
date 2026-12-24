// End-to-end verification for Question Bank & Exam Engine (C01-12)
// Run against production build preview: BASE_URL=http://127.0.0.1:4173 node app/e2e/exam.mjs
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from '../node_modules/playwright/index.mjs'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173'
const EXE = process.env.CHROMIUM_PATH || undefined
const readSample = (name) => readFileSync(resolve(process.cwd(), 'samples', name), 'utf8')

const browser = await chromium.launch({ executablePath: EXE })
const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' })
const page = await context.newPage()
page.setDefaultTimeout(15000)

const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(e.message))

const check = async (name, fn) => {
  await fn()
  console.log('  ok  ', name)
}

try {
  // 1. Import samples/exam.json
  let examBankUrl = ''
  await check('import samples/exam.json (4 questions, B C A D)', async () => {
    await page.goto(`${BASE}/banks/import`, { waitUntil: 'networkidle' })
    await page.getByLabel('Nội dung ngân hàng đề').fill(readSample('exam.json'))
    await page.getByRole('button', { name: 'Kiểm tra & Xem trước' }).click()
    await page.getByText('Ôn nhanh kiến thức CNTT').or(page.locator('#bank-title')).first().waitFor()
    await page.getByRole('button', { name: /Lưu ngân hàng \(4 câu\)/ }).click()
    await page.waitForURL('**/bank/*', { timeout: 10000 })
    examBankUrl = page.url()
    await page.getByRole('heading', { name: 'Ôn nhanh kiến thức CNTT' }).waitFor()
  })

  // 2. Mock Exam: select all A in original order -> 1/4 = 2,5 / 10 điểm
  await check('mock exam: all-A original order scores 1/4 (2,5 / 10) + reload keeps answers + retry wrong takes 3 wrong', async () => {
    await page.goto(`${examBankUrl}/exam`, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Bắt đầu thi thử' }).click()
    for (let i = 0; i < 4; i++) {
      await page.locator('button').filter({ hasText: /^A\./ }).first().click()
      if (i === 1) {
        // Reload mid-exam to verify IndexedDB autosave & recovery
        await page.reload({ waitUntil: 'networkidle' })
        await page.locator('aside').getByText('Danh sách câu (2/4)').waitFor()
      }
      if (i < 3) await page.getByRole('button', { name: 'Câu tiếp' }).click()
    }
    // Submit via confirmation modal (double-click guard)
    await page.locator('header').getByRole('button', { name: 'Nộp bài' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click()
    await page.waitForURL('**/result/*', { timeout: 10000 })
    await page.getByText('2,5 / 10 điểm').waitFor()
    // Retry wrong questions -> should load exact 3 wrong questions
    await page.getByRole('button', { name: 'Làm lại 3 câu sai' }).click()
    await page.waitForURL('**/practice', { timeout: 10000 })
    await page.getByText('Câu 1 / 3').waitFor()
  })

  // 3. Mock Exam: all blank -> 0/4 = 0 / 10 điểm (4 unanswered, 0 wrong)
  await check('mock exam: all blank scores 0/4 (0 / 10 điểm) with unanswered warning', async () => {
    await page.goto(`${examBankUrl}/exam`, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Bắt đầu thi thử' }).click()
    await page.locator('header').getByRole('button', { name: 'Nộp bài' }).click()
    await page.getByText('Bạn còn 4 câu chưa trả lời').waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click()
    await page.waitForURL('**/result/*', { timeout: 10000 })
    await page.getByText('0 / 10 điểm').waitFor()
  })

  // 4. Import samples/question-bank-v1.json (KaTeX + multiple_choice + true_false + positional lock)
  await check('import question-bank-v1.json and render KaTeX formulas without errors', async () => {
    await page.goto(`${BASE}/banks/import`, { waitUntil: 'networkidle' })
    await page.getByLabel('Nội dung ngân hàng đề').fill(readSample('question-bank-v1.json'))
    await page.getByRole('button', { name: 'Kiểm tra & Xem trước' }).click()
    await page.getByRole('button', { name: /Lưu ngân hàng \(6 câu\)/ }).click()
    await page.waitForURL('**/bank/*', { timeout: 10000 })
    const katexCount = await page.locator('.katex').count()
    if (katexCount < 3) throw new Error(`Expected KaTeX formulas rendered, got ${katexCount}`)
  })

  // 5. Import samples/question-bank-v1.csv (commas, quotes, multiline)
  await check('import question-bank-v1.csv (RFC-4180 quotes & multiline)', async () => {
    await page.goto(`${BASE}/banks/import`, { waitUntil: 'networkidle' })
    await page.getByLabel('Nội dung ngân hàng đề').fill(readSample('question-bank-v1.csv'))
    await page.getByRole('button', { name: 'Kiểm tra & Xem trước' }).click()
    await page.getByRole('button', { name: /Lưu ngân hàng \(4 câu\)/ }).click()
    await page.waitForURL('**/bank/*', { timeout: 10000 })
    await page.getByText('4 câu').first().waitFor()
  })

  if (pageErrors.length > 0) throw new Error('Page errors: ' + pageErrors.join('; '))
  console.log('\nAll Question Bank & Exam Engine E2E checks passed.')
} finally {
  await browser.close()
}
