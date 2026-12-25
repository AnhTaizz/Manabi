// MNB-008 in a real browser: pasting CSV and code blocks, and editing a very large set.
// Run against a production build: BASE_URL=http://127.0.0.1:4173 node app/e2e/editor.mjs
import { chromium } from '../node_modules/playwright/index.mjs'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const errors = []
const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' })
const p = await context.newPage()
p.setDefaultTimeout(10000)
p.on('pageerror', (e) => errors.push(e.message))

const check = async (name, fn) => {
  await fn()
  console.log('  ok  ', name)
}
const must = (condition, message) => {
  if (!condition) throw new Error(message)
}
const same = (got, want, what) =>
  must(JSON.stringify(got) === JSON.stringify(want), `${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`)
const field = (name, n) => p.getByLabel(`${name} ${n}`, { exact: true })
const terms = () => p.locator('[aria-label^="Thuật ngữ "]').evaluateAll((all) => all.map((e) => e.value))
const importText = async (text, count) => {
  await p.goto(`${BASE}/create?import=1`, { waitUntil: 'networkidle' })
  // A draft from the step before would come first.
  await p.evaluate(() => sessionStorage.clear())
  await p.goto(`${BASE}/create?import=1`, { waitUntil: 'networkidle' })
  await p.getByLabel('Dữ liệu cần nhập').fill(text)
  const tidy = p.getByRole('button', { name: 'Chuyển thành thẻ' })
  if (await tidy.count()) await tidy.click()
  await p.getByRole('button', { name: `Nhập ${count} thẻ`, exact: true }).click()
  await p.getByRole('dialog').waitFor({ state: 'detached' })
}
const filled = async () => (await terms()).filter(Boolean)

try {
  await check('CSV from Excel becomes cards and keeps commas and line breaks', async () => {
    await importText('Từ;Nghĩa\n"run; running";"chạy, đang chạy"\ndog;"dòng 1\ndòng 2"', 2)
    same(await filled(), ['run; running', 'dog'], 'Terms')
    must((await p.locator('textarea').evaluateAll((all) => all.map((e) => e.value))).includes('dòng 1\ndòng 2'), 'The line break is lost')
  })

  await check('a code block with a sentence around it becomes cards', async () => {
    await importText('Đây là danh sách:\n```\ndog\tcon chó\ncat\tcon mèo\nbird\tcon chim\n```\nChúc bạn học tốt!', 3)
    same(await filled(), ['dog', 'cat', 'bird'], 'Terms')
  })

  await check('romaji beside kana is left out, said so, and all of it fits small screens', async () => {
    const paste = '| Từ | Kana | Romaji | Nghĩa |\n|---|---|---|---|\n| 学校 | がっこう | gakkou | Trường học |\n| 先生 | せんせい | sensei | Giáo viên |'
    for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 200 }]) {
      await p.setViewportSize(viewport)
      await p.goto(`${BASE}/create?import=1`, { waitUntil: 'networkidle' })
      await p.evaluate(() => sessionStorage.clear())
      await p.goto(`${BASE}/create?import=1`, { waitUntil: 'networkidle' })
      await p.getByLabel('Dữ liệu cần nhập').fill(paste)
      const tidy = p.getByRole('button', { name: 'Chuyển thành thẻ' })
      await tidy.click()
      const go = p.getByRole('button', { name: 'Nhập 2 thẻ', exact: true })
      await go.waitFor()
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/romaji-${viewport.width}.png` })
      must(await p.getByRole('dialog').getByText('Cột romaji được bỏ vì đã có kana.').isVisible(), 'Nothing says that romaji was left out')
      must(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Overflows at ${viewport.width}`)
      await go.click()
      await p.getByRole('dialog').waitFor({ state: 'detached' })
      same(await filled(), ['学校', '先生'], 'Terms')
      same(await p.getByLabel(/^Cách đọc /).evaluateAll((all) => all.map((e) => e.value).filter(Boolean)), ['がっこう', 'せんせい'], 'Readings')
    }
    await p.setViewportSize({ width: 1366, height: 768 })
    await importText('dog\tcon chó\ncat\tcon mèo\nbird\tcon chim', 3)
  })

  await check('typing in the middle of a word keeps the caret there', async () => {
    const at = (await terms()).indexOf('bird') + 1
    const input = field('Thuật ngữ', at)
    await input.click()
    await input.evaluate((e) => e.setSelectionRange(2, 2))
    await p.keyboard.type('XYZ', { delay: 20 })
    same(await input.inputValue(), 'biXYZrd', 'Typed')
    same(await input.evaluate((e) => e.selectionStart), 5, 'Caret')
    for (let i = 0; i < 3; i++) await p.keyboard.press('Backspace')
    same(await input.inputValue(), 'bird', 'After deleting')
  })

  await check('dragging moves a card with what was just typed in it', async () => {
    const before = await terms()
    const from = before.indexOf('dog') + 1
    await field('Thuật ngữ', from).fill('dog!')
    const handle = (n) => p.getByTitle('Kéo để đổi thứ tự').nth(n - 1).or(p.locator('li').nth(n - 1).locator('.cursor-grab')).first()
    const a = await handle(from).boundingBox()
    const b = await handle(from + 1).boundingBox()
    await p.mouse.move(a.x + 10, a.y + 10)
    await p.mouse.down()
    await p.mouse.move(b.x + 10, b.y + 60, { steps: 25 })
    await p.waitForTimeout(150)
    await p.mouse.up()
    await p.waitForTimeout(400)
    same(await filled(), ['cat', 'dog!', 'bird'], 'Order')
  })

  await check('removing, bringing back and reloading keep the cards', async () => {
    const at = (await terms()).indexOf('cat') + 1
    await p.getByRole('button', { name: `Xóa thẻ ${at}`, exact: true }).click()
    await p.waitForFunction(() => ![...document.querySelectorAll('[aria-label^="Thuật ngữ "]')].some((e) => e.value === 'cat'))
    await p.getByRole('button', { name: 'Hoàn tác' }).click()
    await p.waitForTimeout(400)
    same(await filled(), ['cat', 'dog!', 'bird'], 'After undo')
    await p.reload({ waitUntil: 'networkidle' })
    same(await filled(), ['cat', 'dog!', 'bird'], 'After a reload')
  })

  await check('Enter on the last card adds one and goes there', async () => {
    const count = (await terms()).length
    await field('Định nghĩa', count).press('Enter')
    await field('Thuật ngữ', count + 1).waitFor()
    await p.waitForTimeout(200)
    same(await p.evaluate(() => document.activeElement?.getAttribute('aria-label')), `Thuật ngữ ${count + 1}`, 'Focus')
    await p.keyboard.type('new')
    same(await field('Thuật ngữ', count + 1).inputValue(), 'new', 'Typed')
  })

  await check('600 cards: typing stays quick, and everything typed is saved', async () => {
    await importText(Array.from({ length: 600 }, (_, i) => `word${i}\tnghĩa ${i}`).join('\n'), 600)
    const at = (await terms()).indexOf('word300') + 1
    const input = field('Thuật ngữ', at)
    await input.click()
    const times = []
    for (const letter of 'abcdefghijklmno') {
      times.push(
        await input.evaluate(
          (e, text) =>
            new Promise((done) => {
              const start = performance.now()
              document.execCommand('insertText', false, text)
              requestAnimationFrame(() => setTimeout(() => done(performance.now() - start)))
            }),
          letter,
        ),
      )
    }
    const median = times.sort((a, b) => a - b)[7]
    console.log(`        median ${Math.round(median)} ms a key`)
    // Far above what it takes, so that a busy computer does not fail it.
    must(median < 60, `A key takes ${Math.round(median)} ms`)
    const typed = await input.inputValue()
    must(typed.length === 'word300'.length + 15, `Letters were lost: ${typed}`)
    await p.getByLabel('Tên bộ thẻ').fill('Lớn')
    await p.getByRole('button', { name: 'Lưu bộ thẻ' }).click()
    await p.waitForURL(/\/set\/[^/]+$/)
    const saved = await p.evaluate(async () => {
      const db = await new Promise((r) => { const o = indexedDB.open('openquiz'); o.onsuccess = () => r(o.result) })
      const sets = await new Promise((r) => { const g = db.transaction('sets').objectStore('sets').getAll(); g.onsuccess = () => r(g.result) })
      db.close()
      return sets.find((s) => s.title === 'Lớn').terms.map((term) => term.term)
    })
    must(saved.length === 600 && saved[300] === typed, `Saved ${saved.length} cards, the edited one as ${saved[300]}`)
  })

  must(errors.length === 0, 'Page errors: ' + errors.join('; '))
  console.log('\nAll editor checks passed.')
} catch (error) {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/failed.png` })
  throw error
} finally {
  await browser.close()
}
