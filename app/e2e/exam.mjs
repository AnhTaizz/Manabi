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
    await page.getByText('2,5 / 10 điểm', { exact: true }).waitFor()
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
    await page.getByText('0 / 10 điểm', { exact: true }).waitFor()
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

  // 6. Fractions and matrices cannot wrap, so on a phone they must scroll inside their own line
  await check('390px: long fraction and matrix never widen import preview, bank, exam or result', async () => {
    const long = (n, k) => Array.from({ length: n }, (_, i) => `${k}_{${i + 1}}`)
    const fraction = `$\\frac{${long(20, 'a').join('+')}}{b}$`
    const matrix = `$\\begin{pmatrix}${long(14, 'x').join('&')}\\\\${long(14, 'y').join('&')}\\end{pmatrix}$`
    // Enough questions for the save bar to float above the list instead of ending it
    const questions = Array.from({ length: 12 }, (_, i) => [fraction, matrix][i % 2]).map((m, i) => ({
      id: `w${i + 1}`, originalIndex: i + 1, type: 'single_choice', prompt: `Rút gọn ${m} rồi chọn.`,
      options: [{ id: 'a', content: m }, { id: 'b', content: '$2$' }], correctOptionIds: ['b'], explanation: `Vì ${m}.`,
    }))
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
    const p = await phone.newPage()
    p.setDefaultTimeout(8000)
    const fits = async (where) => {
      await p.locator('.katex').first().waitFor()
      const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      if (over > 0) throw new Error(`${where} is ${over}px wider than the screen`)
    }
    await p.goto(`${BASE}/banks/import`, { waitUntil: 'networkidle' })
    await p.getByLabel('Nội dung ngân hàng đề').fill(JSON.stringify({ format: 'manabi-question-bank', schemaVersion: 1, id: 'wide', title: 'Công thức dài', questions }))
    await p.getByRole('button', { name: 'Kiểm tra & Xem trước' }).click()
    await fits('Import preview')
    const save = p.getByRole('button', { name: /Lưu ngân hàng \(12 câu\)/ })
    const onTop = await save.evaluate((e) => {
      const box = e.getBoundingClientRect()
      return e.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    })
    if (!onTop) throw new Error('The save button is hidden behind the bottom navigation')
    await save.click()
    await p.waitForURL('**/bank/*')
    await fits('Bank page')
    await p.goto(p.url() + '/exam', { waitUntil: 'networkidle' })
    await p.getByRole('button', { name: 'Bắt đầu thi thử' }).click()
    await fits('Exam')
    const line = p.locator('button').filter({ hasText: /^A\./ }).locator('.katex').locator('xpath=ancestor::*[contains(@class,"flex-1")][1]')
    if (!(await line.evaluate((e) => { e.scrollLeft = 9999; return e.scrollLeft > 0 }))) throw new Error('The hidden part of the formula cannot be reached')
    await p.locator('header').getByRole('button', { name: 'Nộp bài' }).click()
    await p.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click()
    await p.waitForURL('**/result/*')
    await fits('Result')
    await phone.close()
  })

  // 7. MNB-005. Five wrong in the first chapter, three right in the second, two right without a chapter
  await check('390px: chapter and subject figures, combined filters, and two right answers in a row clear the review list', async () => {
    const weak = 'Chương 1: ' + 'Quản lý dịch vụ và hạ tầng công nghệ thông tin '.repeat(4) + 'x'.repeat(80)
    const subject = 'Quản trị dịch vụ ' + 's'.repeat(80)
    const questions = Array.from({ length: 10 }, (_, i) => ({
      id: `r${i + 1}`, originalIndex: i + 1, type: 'single_choice', prompt: `Câu hỏi số ${i + 1}?`,
      ...(i < 5 ? { chapter: weak } : i < 8 ? { chapter: 'Chương 2' } : {}),
      options: [{ id: 'a', content: 'Một' }, { id: 'b', content: 'Hai' }], correctOptionIds: [i < 5 ? 'b' : 'a'],
    }))
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
    const p = await phone.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => pageErrors.push(e.message))
    const shot = (name) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true })
    const fits = async (where) => {
      const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      if (over > 0) throw new Error(`${where} is ${over}px wider than the screen`)
      const small = await p.locator('select, input:not([type=checkbox]):not([type=radio])').evaluateAll((all) =>
        all.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).length)
      if (small > 0) throw new Error(`${where} has ${small} field(s) under 16px, which iPhone zooms in on`)
      await shot(where)
    }
    await p.goto(`${BASE}/banks/import`, { waitUntil: 'networkidle' })
    await p.getByLabel('Nội dung ngân hàng đề').fill(JSON.stringify({
      format: 'manabi-question-bank', schemaVersion: 1, id: 'review', title: 'Đề nhiều chương ' + 't'.repeat(80), subject, questions }))
    await p.getByRole('button', { name: 'Kiểm tra & Xem trước' }).click()
    await p.getByRole('button', { name: /Lưu ngân hàng \(10 câu\)/ }).waitFor()
    await fits('import')
    await p.getByRole('button', { name: /Lưu ngân hàng \(10 câu\)/ }).click()
    await p.waitForURL('**/bank/*')
    const bank = p.url()

    await p.goto(`${bank}/exam`, { waitUntil: 'networkidle' })
    await p.getByRole('button', { name: 'Bắt đầu thi thử' }).click()
    for (let i = 0; i < 10; i++) {
      await p.getByText(`Câu ${i + 1} / 10`).waitFor()
      await p.locator('button').filter({ hasText: /^A\./ }).click()
      if (i < 9) await p.getByRole('button', { name: 'Câu tiếp' }).click()
    }
    await p.locator('header').getByRole('button', { name: 'Nộp bài' }).click()
    await p.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click()
    await p.getByText('5 / 10 điểm', { exact: true }).waitFor()
    await fits('result')

    await p.goto(bank, { waitUntil: 'networkidle' })
    const rows = p.getByRole('region', { name: 'Theo chương' }).getByRole('listitem')
    const expectRow = async (n, ...texts) => {
      const text = await rows.nth(n).innerText()
      for (const want of texts) if (!text.includes(want)) throw new Error(`Chapter row ${n + 1}: no "${want}" in "${text}"`)
    }
    await expectRow(0, 'Chương 1', 'Đã làm 5/5 câu', 'Trả lời đúng 0%', '5 câu cần ôn')
    const others = (await rows.allInnerTexts()).slice(1).join('\n')
    for (const want of ['Chương 2', 'Đã làm 3/3 câu', 'Chưa phân chương', 'Đã làm 2/2 câu', 'chưa đủ dữ liệu'])
      if (!others.includes(want)) throw new Error(`No "${want}" in "${others}"`)
    await fits('bank')

    await p.goto(`${bank}/practice`, { waitUntil: 'networkidle' })
    await p.getByLabel('Phạm vi câu hỏi').selectOption({ label: 'Theo chương' })
    await p.getByLabel('Chọn chương').selectOption({ label: weak })
    await p.getByLabel('Trạng thái câu hỏi').selectOption({ label: 'Câu sai cần ôn' })
    await p.getByText('Có 5 câu phù hợp').waitFor()
    await p.getByLabel('Chọn chương').selectOption({ label: 'Chương 2' })
    await p.getByText('Không có câu nào phù hợp').waitFor()
    await fits('setup')

    for (const round of [1, 2]) {
      await p.goto(bank, { waitUntil: 'networkidle' })
      await p.getByRole('button', { name: 'Ôn 5 câu sai', exact: true }).click()
      for (let i = 0; i < 5; i++) {
        await p.getByText(`Câu ${i + 1} / 5`).waitFor()
        await p.locator('button').filter({ hasText: 'Hai' }).click()
        await p.getByRole('button', { name: 'Kiểm tra đáp án' }).click()
        await p.getByRole('button', { name: i < 4 ? 'Câu tiếp' : 'Hoàn thành' }).click()
      }
      await p.waitForURL('**/result/*')
      if (round === 1) await p.getByText('10 / 10 điểm', { exact: true }).waitFor()
    }
    await p.goto(bank, { waitUntil: 'networkidle' })
    await rows.first().waitFor()
    if (await p.getByRole('button', { name: /câu sai/ }).count()) throw new Error('The review list should be empty')
    await expectRow(0, 'Chương 1', 'Trả lời đúng 66,7%')

    // 5 wrong + 10 right in chapter 1, 5 right elsewhere: 15 of 20
    await p.goto(`${BASE}/stats`, { waitUntil: 'networkidle' })
    const subjects = p.getByRole('region', { name: 'Ngân hàng đề theo môn' })
    await subjects.getByText(subject).waitFor()
    if (!(await subjects.innerText()).includes('Trả lời đúng 75%')) throw new Error(await subjects.innerText())
    await fits('stats')
    for (const [path, name] of [['/', 'home'], ['/library', 'library']]) {
      await p.goto(BASE + path, { waitUntil: 'networkidle' })
      await p.getByText(/^Đề nhiều chương/).first().waitFor()
      await fits(name)
    }
    await phone.close()
  })

  if (pageErrors.length > 0) throw new Error('Page errors: ' + pageErrors.join('; '))
  console.log('\nAll Question Bank & Exam Engine E2E checks passed.')
} finally {
  await browser.close()
}
