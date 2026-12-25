// MNB-006 in a real browser: readings, strict marks, voices and small screens.
// Run against a production build: BASE_URL=http://127.0.0.1:4173 node app/e2e/language.mjs
import { chromium } from '../node_modules/playwright/index.mjs'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const errors = []

const open = async (width, height, voices) => {
  const context = await browser.newContext({
    viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', acceptDownloads: true,
  })
  await context.addInitScript((langs) => {
    window.spoken = []
    speechSynthesis.getVoices = () => langs.map((lang) => ({ lang, name: lang }))
    speechSynthesis.speak = (u) => window.spoken.push(u.text)
    // The stand-in voices are not real ones, which the browser would refuse.
    Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', { set() {}, get: () => null })
  }, voices)
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => errors.push(e.message))
  return page
}
const check = async (name, fn) => {
  await fn()
  console.log('  ok  ', name)
}
const must = (condition, message) => {
  if (!condition) throw new Error(message)
}
const fits = async (page, where) => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  must(over <= 0, `${where} is ${over}px wider than the screen`)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${where}.png` })
}

try {
  const p = await open(390, 844, ['ja-JP', 'vi-VN'])
  const long = 'がっこう'.repeat(25)
  let set = ''

  await check('390px: three pasted columns become cards with readings', async () => {
    await p.goto(`${BASE}/create?import=1`, { waitUntil: 'networkidle' })
    await p.getByLabel('Dữ liệu cần nhập').fill(`学校\tがっこう\tTrường học\n先生\tせんせい\tGiáo viên\n長い\t${long}\tdài\n駅\tえき\tNhà ga`)
    await fits(p, 'import')
    await p.getByRole('button', { name: 'Nhập 4 thẻ' }).click()
    await p.getByLabel('Tên bộ thẻ').fill('N5')
    must((await p.getByLabel('Cách đọc 1', { exact: true }).inputValue()) === 'がっこう', 'No reading in the editor')
    await fits(p, 'editor')
    await p.getByRole('button', { name: 'Lưu bộ thẻ' }).click()
    await p.waitForURL(/\/set\/[^/]+$/)
    set = p.url()
    await p.getByText(long).waitFor()
    await fits(p, 'set')
    must((await p.getByText(/chưa có giọng đọc/).count()) === 0, 'Warned about a voice that is there')
  })

  await check('the voice reads the kana, and the back of the card shows them', async () => {
    await p.goto(`${set}/flashcards`, { waitUntil: 'networkidle' })
    await p.getByRole('button', { name: 'Đọc thành tiếng' }).click()
    must((await p.evaluate(() => window.spoken.at(-1))) === 'がっこう', 'Did not read the kana')
    await p.getByRole('button', { name: /Xem định nghĩa/ }).first().click()
    await p.waitForTimeout(600)
    await fits(p, 'flashcard')
  })

  const answers = { 'Trường học': 'がっこう', 'Giáo viên': 'せんせい', dài: '長い', 'Nhà ga': '駅' }
  await check('Write takes kana for kanji and shows how the word is read', async () => {
    await p.goto(`${set}/write`, { waitUntil: 'networkidle' })
    await p.getByRole('button', { name: 'Tùy chọn' }).click()
    await p.getByRole('dialog').getByRole('button', { name: 'Thuật ngữ', exact: true }).or(p.getByRole('dialog').getByRole('radio', { name: 'Thuật ngữ' })).first().click()
    await p.keyboard.press('Escape')
    await p.getByRole('dialog').waitFor({ state: 'detached' })
    const prompt = (await p.getByTestId('prompt').innerText()).trim()
    must(answers[prompt], `Unknown prompt ${prompt}`)
    const field = p.getByLabel('Câu trả lời của bạn')
    await field.fill(answers[prompt])
    await field.press('Enter')
    await p.getByRole('status').getByText('Cách đọc:').waitFor()
    await p.getByText('Chính xác').or(p.getByText('Đúng', { exact: true })).first().waitFor()
    await fits(p, 'write')
  })

  await check('Vietnamese marks count: ma is not má, trường hoc is only a slip', async () => {
    await p.goto(`${BASE}/create?import=1`, { waitUntil: 'networkidle' })
    await p.getByLabel('Dữ liệu cần nhập').fill('cheek\tmá\nschool\ttrường học')
    await p.getByRole('button', { name: 'Nhập 2 thẻ' }).click()
    await p.getByLabel('Tên bộ thẻ').fill('Dấu')
    await p.getByRole('button', { name: 'Lưu bộ thẻ' }).click()
    await p.waitForURL(/\/set\/[^/]+$/)
    await p.goto(`${p.url()}/write`, { waitUntil: 'networkidle' })
    await p.getByRole('button', { name: 'Tùy chọn' }).click()
    await p.getByRole('dialog').getByRole('button', { name: 'Định nghĩa', exact: true }).or(p.getByRole('dialog').getByRole('radio', { name: 'Định nghĩa' })).first().click()
    await p.keyboard.press('Escape')
    await p.getByRole('dialog').waitFor({ state: 'detached' })
    for (let i = 0; i < 2; i++) {
      const prompt = (await p.getByTestId('prompt').innerText()).trim()
      const field = p.getByLabel('Câu trả lời của bạn')
      await field.fill(prompt === 'cheek' ? 'ma' : 'trường hoc')
      await field.press('Enter')
      await p.getByText(prompt === 'cheek' ? 'Đáp án đúng' : 'Gần đúng, xem lại chính tả', { exact: true }).waitFor()
      if (i === 1) break
      await p.getByRole('button', { name: /Tiếp tục/ }).click()
      // A miss has to be copied out once.
      if (prompt === 'cheek') {
        await p.getByLabel('Câu trả lời của bạn').fill('má')
        await p.getByLabel('Câu trả lời của bạn').press('Enter')
      }
      await p.getByTestId('prompt').filter({ hasText: prompt === 'cheek' ? 'school' : 'cheek' }).waitFor()
    }
  })
  await p.context().close()

  await check('844x200: the warning about cards with a side missing is in view', async () => {
    const low = await open(844, 200, [])
    await low.goto(`${BASE}/create?import=1`, { waitUntil: 'networkidle' })
    await low.getByLabel('Dữ liệu cần nhập').fill('学校\tTrường học\n先生')
    const warning = low.getByText('1 thẻ thiếu một mặt', { exact: false })
    await warning.waitFor()
    const seen = await warning.evaluate((e) => {
      const box = e.getBoundingClientRect()
      return e.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    })
    if (process.env.SHOTS) await low.screenshot({ path: `${process.env.SHOTS}/low.png` })
    must(seen, 'The warning is off screen or covered')
    await low.getByRole('button', { name: /Nhập 2 thẻ/ }).click({ trial: true })
    await low.context().close()
  })

  await check('a device without a Japanese voice says so', async () => {
    const mute = await open(390, 844, ['en-US'])
    await mute.goto(`${BASE}/create?import=1`, { waitUntil: 'networkidle' })
    await mute.getByLabel('Dữ liệu cần nhập').fill('学校\tTrường học\n先生\tGiáo viên')
    await mute.getByRole('button', { name: 'Nhập 2 thẻ' }).click()
    await mute.getByLabel('Tên bộ thẻ').fill('N5')
    await mute.getByRole('button', { name: 'Lưu bộ thẻ' }).click()
    await mute.waitForURL(/\/set\/[^/]+$/)
    await mute.getByText(/chưa có giọng đọc tiếng Nhật/).waitFor()
    await mute.goto(`${mute.url()}/spell`, { waitUntil: 'networkidle' })
    await mute.getByText(/chưa có giọng đọc tiếng Nhật/).waitFor()
    await fits(mute, 'spell')
    await mute.context().close()
  })

  must(errors.length === 0, 'Page errors: ' + errors.join('; '))
  console.log('\nAll language checks passed.')
} finally {
  await browser.close()
}
