/**
 * Longer user flows the journey does not cover: editing a saved set, starring,
 * a full Learn round, folders, duplication, export/import, browser history,
 * keyboard shortcuts and awkward content.
 */
import { chromium } from 'playwright'
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined
const b = await chromium.launch(EXECUTABLE ? { executablePath: EXECUTABLE } : {})
const p = await b.newPage({ viewport: { width: 1280, height: 900 } })
const issues = []
p.on('pageerror', (e) => issues.push(`PAGEERROR: ${e.message}`))
p.on('console', (m) => m.type() === 'error' && issues.push(`CONSOLE: ${m.text().slice(0, 200)}`))

const check = async (name, fn) => {
  try { await fn(); console.log(`ok    ${name}`) }
  catch (e) {
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/fail-${name.slice(0, 20).replace(/\W+/g, '-')}.png` }).catch(() => {})
    const lines = String(e.message).split('\n')
    const r = lines.slice(0, 6).join(' | ')
    console.log(`BUG   ${name}: ${r}`)
    issues.push(`${name}: ${lines[0]}`)
  }
}

async function makeSet(title, pairs) {
  await p.goto(`${BASE}/create`, { waitUntil: 'networkidle' })
  await p.getByLabel('Tên bộ thẻ').fill(title)
  await p.getByRole('button', { name: 'Nhập dữ liệu' }).click()
  await p.getByLabel('Dữ liệu cần nhập').fill(pairs.map(([a, c]) => `${a}\t${c}`).join('\n'))
  await p.getByRole('button', { name: new RegExp(`nhập ${pairs.length} thẻ`, 'i') }).click()
  await p.getByRole('button', { name: 'Lưu bộ thẻ' }).click()
  await p.getByRole('heading', { name: title }).waitFor({ timeout: 8000 })
  return p.url()
}

const PAIRS = [
  ['mitochondria', 'powerhouse of the cell'],
  ['ribosome', 'builds proteins'],
  ['nucleus', 'holds the DNA'],
  ['chloroplast', 'site of photosynthesis'],
  ['vacuole', 'stores water'],
  ['lysosome', 'breaks down waste'],
]

await p.goto(BASE, { waitUntil: 'networkidle' })
let setUrl = ''
await check('create a set', async () => { setUrl = await makeSet('Cell Biology', PAIRS) })

await check('edit set: add a term and keep the others', async () => {
  await p.goto(`${setUrl}/edit`, { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: /thêm thẻ/i }).click()
  const n = await p.locator('input[aria-label^="Thuật ngữ "]').count()
  await p.getByLabel(`Thuật ngữ ${n}`, { exact: true }).fill('golgi')
  await p.getByLabel(`Định nghĩa ${n}`, { exact: true }).fill('packages proteins')
  await p.getByRole('button', { name: 'Lưu bộ thẻ' }).click()
  await p.getByRole('heading', { name: 'Cell Biology' }).waitFor({ timeout: 8000 })
  await p.getByText('golgi').waitFor({ timeout: 5000 })
  if ((await p.getByText('7 thẻ').count()) === 0) throw new Error('term count did not update')
})

await check('edit set: remove a term', async () => {
  await p.goto(`${setUrl}/edit`, { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: 'Xóa thẻ 7' }).click()
  await p.getByRole('button', { name: 'Lưu bộ thẻ' }).click()
  await p.getByRole('heading', { name: 'Cell Biology' }).waitFor({ timeout: 8000 })
  if ((await p.getByText('6 thẻ').count()) === 0) throw new Error('term count did not shrink')
})

await check('star a term then filter to starred', async () => {
  await p.goto(setUrl, { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: /^Gắn sao mitochondria$/ }).click()
  await p.getByRole('button', { name: /Gắn sao \(1\)/ }).waitFor({ timeout: 5000 })
  await p.getByRole('button', { name: /Gắn sao \(/ }).click()
  await p.waitForTimeout(300)
  const rows = await p.locator('li').filter({ hasText: 'mitochondria' }).count()
  if (rows === 0) throw new Error('starred filter hides the starred term')
})

await check('learn: complete a full round and reach the summary', async () => {
  await p.goto(`${setUrl}/learn`, { waitUntil: 'networkidle' })
  for (let i = 0; i < 30; i++) {
    if (await p.getByText(/Xong lượt \d+/i).count()) break
    // Each question takes two steps: answer, then continue.
    if (await p.getByRole('button', { name: 'Tiếp tục', exact: true }).count()) {
      await p.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
    } else if (await p.locator('button').filter({ hasText: /^[1-4]\S/ }).count()) {
      await p.locator('button').filter({ hasText: /^[1-4]\S/ }).first().click()
    } else if (await p.getByLabel('Câu trả lời của bạn').count()) {
      await p.getByLabel('Câu trả lời của bạn').fill('x')
      await p.keyboard.press('Enter')
    }
    // Longer than the 200ms question transition: acting mid-transition means
    // clicking a node AnimatePresence is in the middle of swapping out.
    await p.waitForTimeout(400)
  }
  await p.getByText(/Xong lượt \d+/i).waitFor({ timeout: 6000 })
  await p.getByRole('button', { name: 'Học lượt tiếp theo' }).click()
  await p.getByText(/Câu \d+ \/ \d+/).first().waitFor({ timeout: 6000 })
})

await check('progress survives a mid-session refresh', async () => {
  await p.goto(`${setUrl}/write`, { waitUntil: 'networkidle' })
  const prompt = await p.getByTestId('prompt').textContent()
  const def = PAIRS.find(([t]) => t === prompt)?.[1]
  if (!def) throw new Error(`unknown prompt ${prompt}`)
  await p.getByLabel('Câu trả lời của bạn').fill(def)
  await p.keyboard.press('Enter')
  await p.getByText(/^Chính xác$/i).waitFor({ timeout: 5000 })
  await p.reload({ waitUntil: 'networkidle' })
  await p.getByTestId('prompt').waitFor({ timeout: 5000 })
})

await check('test mode with matching questions', async () => {
  await p.goto(`${setUrl}/test`, { waitUntil: 'networkidle' })
  for (const label of ['Tự viết', 'Trắc nghiệm', 'Đúng hoặc sai']) {
    const t = p.getByRole('switch', { name: label })
    if ((await t.getAttribute('aria-checked')) === 'true') await t.click()
  }
  const m = p.getByRole('switch', { name: 'Nối cặp' })
  if ((await m.getAttribute('aria-checked')) !== 'true') await m.click()
  await p.getByRole('button', { name: 'Bắt đầu làm bài' }).click()
  await p.getByText('Câu 1').waitFor({ timeout: 6000 })
  const selects = p.locator('select')
  const n = await selects.count()
  if (n === 0) throw new Error('matching produced no selects')
  for (let i = 0; i < n; i++) await selects.nth(i).selectOption({ index: 1 })
  await p.getByRole('button', { name: 'Nộp bài' }).click()
  await p.getByText('Kết quả').waitFor({ timeout: 6000 })
})

await check('reset progress clears the mastery bar', async () => {
  await p.goto(setUrl, { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: 'Thao tác khác' }).click()
  await p.getByRole('menuitem', { name: /đặt lại tiến độ/i }).click()
  const rows = () =>
    p.evaluate(async () => {
      const req = indexedDB.open('openquiz')
      const db = await new Promise((res) => (req.onsuccess = () => res(req.result)))
      const all = db.transaction('progress').objectStore('progress').count()
      return new Promise((res) => (all.onsuccess = () => res(all.result)))
    })
  // Nothing is lost until the question is answered.
  if ((await rows()) === 0) throw new Error('progress went before it was confirmed')
  await p.getByRole('dialog').getByRole('button', { name: 'Đặt lại' }).click()
  await p.waitForTimeout(600)
  if ((await rows()) !== 0) throw new Error('progress is still there')
})

await check('duplicate a set', async () => {
  await p.goto(setUrl, { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: 'Thao tác khác' }).click()
  await p.getByRole('menuitem', { name: /nhân bản bộ thẻ/i }).click()
  await p.getByRole('heading', { name: 'Cell Biology (bản sao)' }).waitFor({ timeout: 8000 })
})

await check('folders: create, assign, and see the set in it', async () => {
  await p.goto(`${BASE}/library`, { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: /Thư mục/ }).click()
  await p.getByRole('button', { name: 'Tạo thư mục' }).first().click()
  await p.getByLabel('Tên thư mục').fill('Science')
  // Scoped to the dialog: the top nav also has a "Create" button.
  await p.locator('[role="dialog"]').getByRole('button', { name: 'Tạo' }).click()
  await p.getByText('Science').waitFor({ timeout: 5000 })
  await p.goto(setUrl, { waitUntil: 'networkidle' })
  await p.locator('select').first().selectOption({ label: 'Science' })
  await p.waitForTimeout(500)
  await p.goto(`${BASE}/library`, { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: /Thư mục/ }).click()
  await p.getByText('1 bộ thẻ').waitFor({ timeout: 5000 })
})

await check('single-term set: modes degrade instead of breaking', async () => {
  const url = await makeSet('Tiny', [['a', 'one'], ['b', 'two']])
  for (const mode of ['flashcards', 'learn', 'write', 'spell', 'test', 'match', 'gravity']) {
    await p.goto(`${url}/${mode}`, { waitUntil: 'networkidle' })
    await p.waitForTimeout(250)
    const body = (await p.textContent('body')) ?? ''
    if (body.trim().length < 20) throw new Error(`${mode} rendered blank for a 2-term set`)
  }
})

await check('long text and special characters do not break layout', async () => {
  const url = await makeSet('Edge', [
    ['a'.repeat(160), 'b'.repeat(300)],
    ['<script>alert(1)</script>', 'café — naïve “quotes” & <b>tags</b>'],
    ['emoji 🎉🧬', 'multi space   text'],
    ['d', 'four'],
  ])
  await p.goto(`${url}/flashcards`, { waitUntil: 'networkidle' })
  await p.waitForTimeout(700)
  const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  if (over > 1) throw new Error(`flashcards overflows by ${over}px with long text`)
  if ((await p.getByText('alert(1)').count()) === 0 && (await p.getByText('<script>').count()) === 0) {
    // term should render as text somewhere on the set page
  }
})

await check('browser back returns from a study mode', async () => {
  await p.goto(setUrl, { waitUntil: 'networkidle' })
  await p.getByRole('link', { name: /Thẻ ghi nhớ/ }).click()
  await p.getByText('Nhấn vào thẻ để lật').waitFor({ timeout: 6000 })
  await p.goBack({ waitUntil: 'networkidle' })
  await p.getByRole('heading', { name: 'Cell Biology' }).waitFor({ timeout: 6000 })
})

await check('export then re-import a set', async () => {
  await p.goto(setUrl, { waitUntil: 'networkidle' })
  const data = await p.evaluate(async () => {
    const req = indexedDB.open('openquiz')
    const db = await new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = rej })
    const tx = db.transaction('sets', 'readonly')
    const all = await new Promise((res, rej) => { const r = tx.objectStore('sets').getAll(); r.onsuccess = () => res(r.result); r.onerror = rej })
    return JSON.stringify({ format: 'openquiz-set', version: 1, title: all[0].title, description: '', termLang: 'en-US', defLang: 'en-US', terms: all[0].terms })
  })
  await p.goto(`${BASE}/settings`, { waitUntil: 'networkidle' })
  await p.setInputFiles('input[type=file]', { name: 's.json', mimeType: 'application/json', buffer: Buffer.from(data) })
  await p.getByText(/đã khôi phục 1 bộ thẻ/i).waitFor({ timeout: 6000 })
})

await check('keyboard: space flips, arrows navigate', async () => {
  await p.goto(`${setUrl}/flashcards`, { waitUntil: 'networkidle' })
  await p.getByText('Nhấn vào thẻ để lật').waitFor({ timeout: 6000 })
  await p.keyboard.press('Space')
  await p.getByRole('button', { name: /xem thuật ngữ/i }).waitFor({ timeout: 5000 })
  await p.keyboard.press('ArrowRight')
  await p.getByText('2 / 6').waitFor({ timeout: 5000 })
})

await check('keyboard: Enter on Exit leaves instead of flipping the card', async () => {
  await p.goto(`${setUrl}/flashcards`, { waitUntil: 'networkidle' })
  await p.getByText('Nhấn vào thẻ để lật').waitFor({ timeout: 6000 })
  for (let i = 0; i < 20; i++) {
    await p.keyboard.press('Tab')
    const label = await p.evaluate(() => document.activeElement?.getAttribute('aria-label'))
    if (label === 'Thoát') break
  }
  await p.keyboard.press('Enter')
  await p.waitForURL(setUrl, { timeout: 5000 })
})

await check('keyboard: Enter picks the answer that has focus', async () => {
  await p.goto(`${setUrl}/learn`, { waitUntil: 'networkidle' })
  const option = p.locator('button').filter({ hasText: /^2\S/ }).first()
  await option.waitFor({ timeout: 6000 })
  await p.waitForTimeout(300)
  await option.focus()
  await p.keyboard.press('Enter')
  await p.getByText(/^(Chính xác|Chưa chính xác)$/).waitFor({ timeout: 5000 })
})

await check('keyboard: a dialog takes focus, keeps it and gives it back', async () => {
  await p.goto(`${setUrl}/flashcards`, { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: 'Tùy chọn' }).click()
  await p.getByRole('dialog').waitFor({ timeout: 5000 })
  for (let i = 0; i < 14; i++) {
    await p.keyboard.press('Tab')
    const inside = await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))
    if (!inside) throw new Error(`Tab ${i + 1} left the dialog`)
  }
  await p.keyboard.press('Escape')
  await p.getByRole('dialog').waitFor({ state: 'detached', timeout: 5000 })
  const back = await p.evaluate(() => document.activeElement?.getAttribute('aria-label'))
  if (back !== 'Tùy chọn') throw new Error(`focus went to ${back}`)
})

await check('a test in progress survives the back button and a reload', async () => {
  await p.goto(setUrl, { waitUntil: 'networkidle' })
  await p.getByRole('link', { name: /Kiểm tra/ }).click()
  for (const type of ['Trắc nghiệm', 'Đúng hoặc sai', 'Nối cặp']) {
    const toggle = p.getByRole('switch', { name: type })
    if ((await toggle.getAttribute('aria-checked')) === 'true') await toggle.click()
  }
  await p.getByRole('button', { name: 'Bắt đầu làm bài' }).click()
  const first = p.getByLabel('Câu trả lời cho câu 1', { exact: true })
  await first.waitFor({ timeout: 5000 })
  const top = await p.evaluate(() => window.scrollY)
  if (top !== 0) throw new Error(`test opened scrolled to ${top}`)
  await first.fill('giữ lại')
  await p.goBack()
  await p.getByRole('heading', { name: 'Cell Biology' }).waitFor({ timeout: 5000 })
  await p.getByRole('link', { name: /Kiểm tra/ }).click()
  await first.waitFor({ timeout: 5000 })
  if ((await first.inputValue()) !== 'giữ lại') throw new Error('lost after going back')
  await p.reload({ waitUntil: 'networkidle' })
  await first.waitFor({ timeout: 5000 })
  if ((await first.inputValue()) !== 'giữ lại') throw new Error('lost after a reload')
  await p.getByRole('button', { name: 'Thoát' }).click()
  await p.getByRole('button', { name: 'Bỏ bài' }).click()
  await p.waitForURL(setUrl, { timeout: 5000 })
})

await check('back after leaving a mode does not reopen it', async () => {
  await p.goto(`${BASE}/library`, { waitUntil: 'networkidle' })
  await p.getByRole('link', { name: /Cell Biology/ }).first().click()
  await p.getByRole('link', { name: /Thẻ ghi nhớ/ }).click()
  await p.getByRole('button', { name: 'Thoát' }).click()
  await p.getByRole('heading', { name: 'Cell Biology' }).waitFor({ timeout: 5000 })
  await p.goBack()
  await p.getByRole('heading', { name: 'Thư viện' }).waitFor({ timeout: 5000 })
})

await check('unsaved cards survive leaving the editor', async () => {
  await p.goto(`${BASE}/create`, { waitUntil: 'networkidle' })
  await p.getByLabel('Tên bộ thẻ').fill('Bản nháp')
  await p.getByLabel('Thuật ngữ 1', { exact: true }).fill('nháp')
  await p.getByRole('link', { name: 'Thư viện' }).click()
  await p.getByRole('heading', { name: 'Thư viện' }).waitFor({ timeout: 5000 })
  await p.goBack()
  await p.getByText('Đã khôi phục nội dung bạn chưa lưu.').waitFor({ timeout: 5000 })
  if ((await p.getByLabel('Thuật ngữ 1', { exact: true }).inputValue()) !== 'nháp') {
    throw new Error('draft card is gone')
  }
  await p.getByRole('button', { name: 'Bỏ bản nháp' }).click()
})

await check('a double click on Exit stops at the set page, in every mode', async () => {
  for (const mode of ['flashcards', 'learn', 'write', 'spell', 'test', 'match', 'gravity']) {
    for (const gap of [60, 350]) {
      await p.goto(setUrl, { waitUntil: 'networkidle' })
      await p.locator(`a[href$="/${mode}"]`).click()
      const box = await p.getByRole('button', { name: 'Thoát' }).boundingBox()
      await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await p.mouse.down()
      await p.mouse.up()
      await p.waitForTimeout(gap)
      await p.mouse.down({ clickCount: 2 })
      await p.mouse.up({ clickCount: 2 })
      await p.waitForTimeout(250)
      if (p.url() !== setUrl) throw new Error(`${mode}, ${gap}ms apart, went to ${p.url()}`)
    }
  }
  // The same spot works again after a pause.
  await p.waitForTimeout(800)
  await p.getByRole('link', { name: 'Tạo bộ thẻ' }).click()
  await p.waitForURL('**/create', { timeout: 5000 })
})

await check('back closes the import box first, and nothing loses its text', async () => {
  const field = p.getByLabel('Dữ liệu cần nhập')
  await p.goto(`${BASE}/library`, { waitUntil: 'networkidle' })
  await p.goto(`${BASE}/create?import=1`, { waitUntil: 'networkidle' })
  await field.fill('một\tone\nhai\ttwo')
  await p.goBack()
  await field.waitFor({ state: 'detached', timeout: 5000 })
  if (new URL(p.url()).pathname !== '/create') throw new Error(`back went to ${p.url()}`)
  await p.goForward()
  await field.waitFor({ timeout: 5000 })
  await p.reload({ waitUntil: 'networkidle' })
  if (!(await field.inputValue()).startsWith('một')) throw new Error('lost after a reload')
  await p.keyboard.press('Escape')
  await field.waitFor({ state: 'detached', timeout: 5000 })

  await p.goto(`${setUrl}/edit?import=1`, { waitUntil: 'networkidle' })
  if (await field.inputValue()) throw new Error('text of the new set showed up in another set')
  await p.goto(`${BASE}/create`, { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: 'Nhập dữ liệu (còn dở)' }).click()
  await p.getByRole('button', { name: 'Bỏ nội dung' }).click()
  await field.waitFor({ state: 'detached', timeout: 5000 })
  await p.getByRole('button', { name: 'Nhập dữ liệu', exact: true }).waitFor()
  await p.goBack()
  await p.goBack()
})

await check('fill in goes to the card that lacks a side, however far down', async () => {
  const pairs = Array.from({ length: 60 }, (_, i) => [`từ ${i + 1}`, i === 45 ? '' : `word ${i + 1}`])
  const url = await makeSet('Bộ thiếu nghĩa', pairs)
  await p.getByRole('link', { name: 'Bổ sung' }).click()
  const field = p.getByLabel('Định nghĩa 46', { exact: true })
  await field.waitFor({ timeout: 5000 })
  await p.waitForTimeout(400)
  const { y } = await field.boundingBox()
  if (y < 60 || y > 840) throw new Error(`the empty field sits at y=${Math.round(y)}`)
  await p.keyboard.type('word 46')
  await p.getByRole('button', { name: 'Lưu', exact: true }).click()
  await p.waitForURL(url, { timeout: 5000 })
  if (await p.getByRole('link', { name: 'Bổ sung' }).count()) throw new Error('still incomplete')
})

await b.close()
console.log('\n--- issues ---')
console.log(issues.length ? issues.join('\n') : 'none')
process.exit(issues.length ? 1 : 0)
