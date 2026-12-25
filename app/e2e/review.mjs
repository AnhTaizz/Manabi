// MNB-007 in a real browser: what is due over several days, with the clock moved by hand.
// Run against a production build: BASE_URL=http://127.0.0.1:4173 node app/e2e/review.mjs
import { readFileSync } from 'node:fs'
import { chromium } from '../node_modules/playwright/index.mjs'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const errors = []
const context = await browser.newContext({
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
})
const p = await context.newPage()
p.setDefaultTimeout(8000)
p.on('pageerror', (e) => errors.push(e.message))

const check = async (name, fn) => {
  await fn()
  console.log('  ok  ', name)
}
const must = (condition, message) => {
  if (!condition) throw new Error(message)
}
// Only `Date` is moved. Playwright's own clock also replaces the timers, and the
// animation between two pages then never ended. Takes effect on the next page load.
const at = (date, time = '12:00') =>
  p.addInitScript((shift) => {
    const Real = window.RealDate ?? Date
    window.RealDate = Real
    window.Date = class extends Real {
      constructor(...args) {
        super(...(args.length > 0 ? args : [Real.now() + shift]))
      }
      static now() {
        return Real.now() + shift
      }
    }
  }, new Date(`${date}T${time}:00`).getTime() - Date.now())
const go = (path) => p.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
const fits = async (where) => {
  const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${where}.png` })
  must(over <= 0, `${where} is ${over}px wider than the screen`)
}
/** On screen and not under anything. */
const inView = async (locator, where) => {
  await locator.waitFor()
  const seen = await locator.evaluate((e) => {
    const box = e.getBoundingClientRect()
    return e.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
  })
  must(seen, `${where} is off screen or covered`)
}
/** Local dates each card is due on, by its term. */
const dueDates = () =>
  p.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('openquiz')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    const all = (store) =>
      new Promise((resolve) => {
        const get = db.transaction(store).objectStore(store).getAll()
        get.onsuccess = () => resolve(get.result)
      })
    const [sets, rows] = [await all('sets'), await all('progress')]
    db.close()
    const terms = new Map(sets.flatMap((s) => s.terms.map((term) => [term.id, term.term])))
    return Object.fromEntries(
      rows.map((r) => [terms.get(r.termId), new Date(r.review.due * 86_400_000).toISOString().slice(0, 10)]),
    )
  })
const createSet = async (title, rows) => {
  await go('/create?import=1')
  await p.getByLabel('Dữ liệu cần nhập').fill(rows.map((r) => r.join('\t')).join('\n'))
  await p.getByRole('button', { name: `Nhập ${rows.length} thẻ` }).click()
  await p.getByLabel('Tên bộ thẻ').fill(title)
  await p.getByRole('button', { name: 'Lưu bộ thẻ' }).click()
  await p.waitForURL(/\/set\/[^/]+$/)
  return new URL(p.url()).pathname
}
const answers = { dog: 'con chó', cat: 'con mèo', bird: 'con chim', 水: 'nước', 火: 'lửa' }
const prompt = async () => (await p.getByTestId('prompt').innerText()).trim()
const field = () => p.getByLabel('Câu trả lời của bạn')
const type = async (text) => {
  await field().fill(text)
  await field().press('Enter')
  await p.getByRole('status').waitFor()
}

try {
  const long = 'Từvựngrấtdài'.repeat(12)

  await check('day 1: studied cards are for tomorrow, cards never studied are not', async () => {
    await at('2027-01-30', '23:30')
    const a = await createSet(long, [['dog', answers.dog], ['cat', answers.cat], ['bird', answers.bird], ['fish', 'con cá']])
    const b = await createSet('N5', [['水', answers['水']], ['火', answers['火']]])
    for (const [set, count] of [[a, 3], [b, 2]]) {
      await go(`${set}/flashcards`)
      for (let i = 1; i <= count; i++) {
        await p.getByText(new RegExp(`^${i} / `)).waitFor()
        await p.getByRole('button', { name: 'Đã nhớ', exact: true }).click()
        await p.waitForTimeout(500)
      }
    }
    await go('/')
    await p.getByText('Ngày mai có 5 thẻ', { exact: false }).waitFor()
    must((await p.getByRole('link', { name: /^Ôn \d+ thẻ$/ }).count()) === 0, 'Offered a review on the first day')
    must(new Set(Object.values(await dueDates())).size === 1, 'Not all due on one day')
    must((await dueDates()).dog === '2027-01-31', 'Not due the day after')
  })

  await check('half past midnight is the next day, and both sets are in one session', async () => {
    await at('2027-01-31', '00:30')
    await go('/')
    await p.getByText('5 thẻ đến hạn ôn').waitFor()
    await p.getByText('Từ 2 bộ thẻ').waitFor()
    await fits('home')
    await p.getByRole('link', { name: 'Ôn 5 thẻ' }).click()
    await p.getByText('Câu 1/5').waitFor()
    await fits('review-question')
  })

  let forgotten = ''
  await check('a forgotten card comes back in the same session until it is right', async () => {
    forgotten = await prompt()
    await type('không nhớ')
    await fits('review-wrong')
    await p.getByRole('button', { name: /Tiếp tục/ }).click()
    for (let i = 2; i <= 5; i++) {
      await p.getByText(`Câu ${i}/6`).waitFor()
      await type(answers[await prompt()])
      await p.getByRole('button', { name: /Tiếp tục/ }).click()
    }
    await p.getByText('Câu 6/6').waitFor()
    await p.getByText('Hỏi lại', { exact: true }).waitFor()
    must((await prompt()) === forgotten, 'Another card was asked again')
    await type(answers[forgotten])
    await p.getByRole('button', { name: /Tiếp tục/ }).click()
    await p.getByRole('heading', { name: 'Xong buổi ôn' }).waitFor()
    await p.getByText('1 thẻ quên sẽ quay lại vào ngày mai', { exact: false }).waitFor()
    await fits('review-done')
  })

  await check('the dates are the ones worked out by hand, also after a reload', async () => {
    await p.reload({ waitUntil: 'networkidle' })
    await p.getByRole('heading', { name: 'Hôm nay không có thẻ nào cần ôn' }).waitFor()
    for (const [term, due] of Object.entries(await dueDates())) {
      const want = term === forgotten ? '2027-02-01' : '2027-02-03'
      must(due === want, `${term} is due ${due}, not ${want}`)
    }
  })

  await check('leaving halfway keeps the answers already given', async () => {
    await at('2027-02-03')
    await go('/review')
    await p.getByText('Câu 1/5').waitFor()
    await type(answers[await prompt()])
    await p.getByRole('button', { name: 'Thoát' }).click()
    await p.getByText('4 thẻ đến hạn ôn').waitFor()
  })

  await check('flipping instead of typing, on a phone held sideways', async () => {
    await go('/review')
    await p.getByRole('button', { name: 'Tùy chọn' }).click()
    const dialog = p.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Lật thẻ' }).or(dialog.getByRole('radio', { name: 'Lật thẻ' })).first().click()
    await p.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await p.setViewportSize({ width: 844, height: 390 })
    const show = p.getByRole('button', { name: 'Xem đáp án' })
    await inView(show, 'Show answer at 844x390')
    must((await p.getByRole('button', { name: 'Đã nhớ', exact: true }).count()) === 0, 'A verdict before the answer')
    await show.click()
    await p.waitForTimeout(500)
    await inView(p.getByRole('button', { name: 'Đã nhớ', exact: true }), 'Verdict at 844x390')
    await fits('flip-sideways')
    await p.setViewportSize({ width: 390, height: 844 })
    await fits('flip')
    for (let i = 1; i <= 4; i++) {
      await p.getByText(`Câu ${i}/4`).waitFor()
      if (i > 1) await p.getByRole('button', { name: 'Xem đáp án' }).click()
      await p.getByRole('button', { name: 'Đã nhớ', exact: true }).click()
    }
    await p.getByRole('heading', { name: 'Xong buổi ôn' }).waitFor()
  })

  await check('844x200: a typed answer and its buttons can be reached', async () => {
    await at('2027-06-01')
    await go('/review')
    await p.getByRole('button', { name: 'Tùy chọn' }).click()
    const dialog = p.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Tự viết' }).or(dialog.getByRole('radio', { name: 'Tự viết' })).first().click()
    await p.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await p.setViewportSize({ width: 844, height: 200 })
    await field().fill('sai')
    const send = p.getByRole('button', { name: 'Trả lời', exact: true })
    await send.scrollIntoViewIfNeeded()
    await inView(send, 'Submit at 844x200')
    await send.click()
    const next = p.getByRole('button', { name: /Tiếp tục/ })
    await next.scrollIntoViewIfNeeded()
    await inView(next, 'Continue at 844x200')
    await fits('low')
    await p.setViewportSize({ width: 390, height: 844 })
  })

  await check('the session size from Settings is kept', async () => {
    await go('/settings')
    await p.getByText('Số thẻ mỗi buổi ôn').waitFor()
    await p.getByRole('button', { name: '50', exact: true }).or(p.getByRole('radio', { name: '50', exact: true })).first().click()
    await fits('settings')
    await p.reload({ waitUntil: 'networkidle' })
    const chosen = p.getByRole('button', { name: '50', exact: true }).or(p.getByRole('radio', { name: '50', exact: true })).first()
    must((await chosen.getAttribute('aria-pressed') ?? (await chosen.getAttribute('aria-checked'))) === 'true', '50 was not kept')
  })

  await check('exam questions come back when due, and only those answered', async () => {
    await at('2027-06-02')
    await go('/banks/import')
    await p.getByLabel('Nội dung ngân hàng đề').fill(readFileSync(new URL('../../samples/exam.json', import.meta.url), 'utf8'))
    await p.getByRole('button', { name: 'Kiểm tra & Xem trước' }).click()
    await p.getByRole('button', { name: /Lưu ngân hàng \(4 câu\)/ }).click()
    await p.waitForURL('**/bank/*')
    const bank = new URL(p.url()).pathname
    await go(`${bank}/exam`)
    await p.getByRole('button', { name: 'Bắt đầu thi thử' }).click()
    for (let i = 0; i < 2; i++) {
      await p.locator('button').filter({ hasText: /^A\./ }).first().click()
      await p.getByRole('button', { name: 'Câu tiếp' }).click()
    }
    await p.locator('header').getByRole('button', { name: 'Nộp bài' }).click()
    await p.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click()
    await p.waitForURL('**/result/*')
    await go(bank)
    await p.getByText('2/4 câu', { exact: false }).or(p.getByText('Đã làm 2', { exact: false })).first().waitFor()
    must((await p.getByRole('button', { name: /câu đến hạn/ }).count()) === 0, 'Due on the same day')
    await at('2027-06-03')
    await go(bank)
    await fits('bank')
    await p.getByRole('button', { name: 'Ôn 2 câu đến hạn' }).click()
    await p.getByText('Câu 1 / 2').waitFor()
  })

  must(errors.length === 0, 'Page errors: ' + errors.join('; '))
  console.log('\nAll review checks passed.')
} catch (error) {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/failed.png` })
  throw error
} finally {
  await browser.close()
}
