/**
 * Phone layout checks against the built app.
 *
 * Asserts the things that actually break on small screens and on iOS in
 * particular: horizontal overflow, content clipped by a collapsing Safari
 * toolbar, controls too small to tap, and fields small enough to trigger
 * iOS's zoom-on-focus (which never zooms back out).
 */
import { chromium, devices } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined

const PROFILES = [
  ['iPhone SE', devices['iPhone SE']],
  ['iPhone 12', devices['iPhone 12']],
  ['iPhone 14 Pro Max', devices['iPhone 14 Pro Max']],
  ['iPhone 12 landscape', devices['iPhone 12 landscape']],
  ['Pixel 5', devices['Pixel 5']],
]

const failures = []
const browser = await chromium.launch(EXECUTABLE ? { executablePath: EXECUTABLE } : {})

function note(profile, message) {
  failures.push(`${profile}: ${message}`)
  console.log(`  FAIL ${profile}: ${message}`)
}

/** Anything wider than the viewport means a horizontal scrollbar on a phone. */
async function checkNoOverflow(page, profile, where) {
  const overflow = await page.evaluate(() => {
    const docWidth = document.documentElement.clientWidth
    const widest = [...document.querySelectorAll('body *')]
      .map((el) => {
        const r = el.getBoundingClientRect()
        return { right: Math.round(r.right), left: Math.round(r.left), el }
      })
      .filter((m) => m.right > docWidth + 1 || m.left < -1)
      .slice(0, 3)
      .map(
        (m) =>
          `<${(m.el.tagName || '').toLowerCase()} class="${String(m.el.className).slice(0, 70)}"> L${m.left} R${m.right}`,
      )
    // A scrolling element that is itself in-bounds can still push the page wide.
    const scrollers = [...document.querySelectorAll('body *')]
      // Deliberately does NOT skip clipped containers: clipping hides content
      // that is genuinely too wide, which is exactly what this should catch.
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .slice(0, 3)
      .map((el) => `scrollWidth <${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 60)}"> ${el.scrollWidth}>${el.clientWidth}`)
    widest.push(...scrollers)
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: docWidth,
      culprits: widest,
    }
  })
  if (overflow.scrollWidth > overflow.clientWidth + 1) {
    note(
      profile,
      `${where} overflows horizontally (${overflow.scrollWidth} > ${overflow.clientWidth}) — ${overflow.culprits.join('; ')}`,
    )
  }
}

/** iOS Safari zooms in on focus when a field renders below 16px. */
async function checkNoZoomOnFocus(page, profile, where) {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('input, select, textarea')]
      .filter((el) => {
        // Only editable text fields trigger the zoom; a file picker, range or
        // checkbox never receives text input.
        const exempt = ['file', 'range', 'checkbox', 'radio', 'color', 'submit', 'button']
        if (el.tagName === 'INPUT' && exempt.includes(el.type)) return false
        const style = getComputedStyle(el)
        return style.display !== 'none' && parseFloat(style.fontSize) < 16
      })
      .map((el) => `${el.tagName.toLowerCase()}[${el.getAttribute('aria-label') ?? el.id ?? ''}] ${getComputedStyle(el).fontSize}`)
      .slice(0, 4),
  )
  if (small.length > 0) note(profile, `${where} has sub-16px fields (iOS will zoom): ${small.join(', ')}`)
}

/**
 * Icon-sized controls should be comfortably tappable. Inline text links are
 * exempt — they are as tall as their line box by design — so this only flags
 * controls that are small in BOTH dimensions.
 */
async function checkTapTargets(page, profile, where) {
  const tiny = await page.evaluate(() =>
    [...document.querySelectorAll('button, a[href]')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        // 44px is the platform guidance; flag anything that misses it in
        // either direction once the control is not an inline run of text.
        // Sub-pixel layout at a 3x device ratio reports a 44px box as 43.99,
        // so allow half a pixel of slack rather than chasing rounding.
        const MIN = 43.5
        const isInlineText = (el.textContent ?? '').trim().length > 0 && el.tagName === 'A'
        if (isInlineText) return false
        return r.width > 0 && r.height > 0 && (r.height < MIN || r.width < MIN)
      })
      .map((el) => {
        const r = el.getBoundingClientRect()
        const size = (n) => n.toFixed(1)
        return `${el.tagName.toLowerCase()}[${el.getAttribute('aria-label') ?? (el.textContent ?? '').trim().slice(0, 20)}] ${size(r.width)}x${size(r.height)}`
      })
      .slice(0, 4),
  )
  if (tiny.length > 0) note(profile, `${where} has controls under 44px: ${tiny.join(', ')}`)
}

/**
 * The page must reach the bottom of the viewport. Study modes use `dvh` so that
 * holds while Safari's toolbar is collapsed as well as expanded.
 */
async function checkFillsViewport(page, profile, where) {
  const result = await page.evaluate(() => ({
    height: Math.round(document.body.getBoundingClientRect().height),
    inner: window.innerHeight,
  }))
  if (result.height < result.inner - 2) {
    note(profile, `${where} leaves ${result.inner - result.height}px of dead space below the fold`)
  }
}

/**
 * An open dialog must sit entirely inside the viewport, footer included.
 * Regression: the overlay's safe-area padding once replaced its 1rem frame
 * rather than adding to it, leaving the dialog flush against both edges.
 */
/** The warning about unusable cards has to be seen before "import" is pressed. */
async function checkImportWarning(page, profile) {
  const field = page.getByLabel('Dữ liệu cần nhập')
  const cards = await field.inputValue()
  await field.fill('mitochondria\tpowerhouse\nribosome\nnucleus\tholds the DNA')
  const hidden = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')
    const box = dialog.querySelector('[role="status"]')?.getBoundingClientRect()
    if (!box) return 'missing'
    const at = document.elementFromPoint(box.left + box.width / 2, box.bottom - 4)
    return at?.closest('[role="status"]') ? null : `covered or off screen at y=${Math.round(box.bottom)}`
  })
  if (hidden) note(profile, `import dialog: warning about a missing side is ${hidden}`)
  await field.fill(cards)
}

/** Judging a card is the point of the page, so it may not need scrolling. */
async function checkVerdictsVisible(page, profile) {
  const bottom = await page
    .getByRole('button', { name: 'Đã nhớ' })
    .evaluate((el) => Math.round(el.getBoundingClientRect().bottom))
  const height = page.viewportSize().height
  if (bottom > height) note(profile, `flashcards: verdict buttons end at ${bottom} of ${height}px`)
}

async function waitForDialogSettled(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const start = performance.now()
        let prev = ''
        let stable = 0
        const step = () => {
          const d = document.querySelector('[role="dialog"]')
          if (!d) return resolve()
          const r = d.getBoundingClientRect()
          const key = `${Math.round(r.top)},${Math.round(r.bottom)},${Math.round(r.left)},${Math.round(r.right)}`
          if (key === prev) stable++
          else {
            prev = key
            stable = 0
          }
          if (stable >= 3 || performance.now() - start > 800) return resolve()
          requestAnimationFrame(step)
        }
        requestAnimationFrame(step)
      }),
  )
}

async function checkDialogFits(page, profile, where) {
  await waitForDialogSettled(page)
  const box = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')
    if (!dialog) return null
    const r = dialog.getBoundingClientRect()
    const footer = dialog.querySelector('footer')
    return {
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      left: Math.round(r.left),
      right: Math.round(r.right),
      footerBottom: footer ? Math.round(footer.getBoundingClientRect().bottom) : null,
      vh: window.innerHeight,
      vw: window.innerWidth,
    }
  })
  if (!box) {
    note(profile, `${where}: expected an open dialog`)
    return
  }
  if (box.top < 0 || box.bottom > box.vh || box.left < 0 || box.right > box.vw) {
    note(profile, `${where}: dialog escapes the viewport (${JSON.stringify(box)})`)
  }
  if (box.footerBottom !== null && box.footerBottom > box.vh) {
    note(profile, `${where}: dialog footer is below the fold (${box.footerBottom} > ${box.vh})`)
  }
}

for (const [profile, device] of PROFILES) {
  const context = await browser.newContext({ ...device })
  const page = await context.newPage()
  page.on('pageerror', (e) => note(profile, `page error: ${e.message}`))

  // Straight into the app, nothing saved yet
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page
    .getByRole('heading', { name: 'Bắt đầu với bộ thẻ đầu tiên' })
    .waitFor({ timeout: 10000 })
  await checkNoOverflow(page, profile, 'empty home')
  await checkTapTargets(page, profile, 'empty home')

  // Build a set

  await page.getByRole('link', { name: 'Tự nhập từng thẻ' }).click()
  await page.getByLabel('Tên bộ thẻ').fill('Cell Biology')
  await checkNoZoomOnFocus(page, profile, 'editor')
  await checkNoOverflow(page, profile, 'editor')
  await checkTapTargets(page, profile, 'editor')
  await page.getByRole('button', { name: 'Nhập dữ liệu' }).click()
  await page
    .getByLabel('Dữ liệu cần nhập')
    .fill(
      [
        'mitochondria\tpowerhouse of the cell',
        'ribosome\tbuilds proteins',
        'nucleus\tholds the DNA',
        'chloroplast\tsite of photosynthesis',
        'vacuole\tstores water',
        'lysosome\tbreaks down waste',
      ].join('\n'),
    )
  await checkNoOverflow(page, profile, 'import dialog')
  await checkNoZoomOnFocus(page, profile, 'import dialog')
  await checkDialogFits(page, profile, 'import dialog')
  await checkImportWarning(page, profile)
  await page.getByRole('button', { name: /nhập 6 thẻ/i }).click()
  await page.getByRole('button', { name: 'Lưu bộ thẻ' }).click()
  await page.getByRole('heading', { name: 'Cell Biology' }).waitFor({ timeout: 10000 })
  const setUrl = page.url()
  await checkNoOverflow(page, profile, 'set page')
  await checkTapTargets(page, profile, 'set page')

  for (const mode of ['flashcards', 'learn', 'write', 'spell', 'test', 'match', 'gravity']) {
    await page.goto(`${setUrl}/${mode}`, { waitUntil: 'networkidle' })
    if (mode === 'test') await page.getByRole('button', { name: 'Bắt đầu làm bài' }).click()
    if (mode === 'match' || mode === 'gravity') {
      await page.getByRole('button', { name: 'Bắt đầu chơi' }).click()
    }
    await page.waitForTimeout(350)
    await checkNoOverflow(page, profile, mode)
    await checkNoZoomOnFocus(page, profile, mode)
    await checkFillsViewport(page, profile, mode)
    if (mode === 'flashcards') await checkVerdictsVisible(page, profile)
    await checkTapTargets(page, profile, mode)
  }

  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.getByText('Cell Biology').first().waitFor({ timeout: 10000 })
  await checkNoOverflow(page, profile, 'home')
  await checkTapTargets(page, profile, 'home')
  await page.goto(`${BASE}/library`, { waitUntil: 'networkidle' })
  await checkNoOverflow(page, profile, 'library')
  await checkNoZoomOnFocus(page, profile, 'library')
  await page.goto(`${BASE}/settings`, { waitUntil: 'networkidle' })
  await checkNoOverflow(page, profile, 'settings')
  await checkNoZoomOnFocus(page, profile, 'settings')
  await page.goto(`${BASE}/stats`, { waitUntil: 'networkidle' })
  await checkNoOverflow(page, profile, 'stats')

  console.log(`  ok   ${profile}`)
  await context.close()
}

/**
 * Heights no phone profile covers: small phones, landscape without the toolbar,
 * and roughly what an on-screen keyboard leaves. The last kind only resizes the
 * window; it says nothing about how a real keyboard scrolls the page.
 */
const LOW = [[320, 568], [683, 384], [390, 480], [844, 200]]
for (const [width, height] of LOW) {
  const profile = `${width}x${height}`
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => note(profile, `page error: ${e.message}`))
  await page.goto(`${BASE}/create?import=1`, { waitUntil: 'networkidle' })
  const field = page.getByLabel('Dữ liệu cần nhập')
  await field.fill('học\tstudy\nđọc\nviết\twrite\nnói\tspeak')
  await checkDialogFits(page, profile, 'import dialog')
  const covered = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')
    const reachable = (el) => {
      el.scrollIntoView({ block: 'center' })
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return el.contains(hit)
    }
    const parts = {
      warning: dialog.querySelector('[role="status"]'),
      field: dialog.querySelector('textarea'),
      'import button': [...dialog.querySelectorAll('footer button')].at(-1),
    }
    return Object.keys(parts).filter((name) => !parts[name] || !reachable(parts[name]))
  })
  if (covered.length) note(profile, `import dialog: cannot reach ${covered.join(', ')}`)
  await page.getByRole('button', { name: /^Nhập 4 thẻ/ }).click()
  await page.getByLabel('Tên bộ thẻ').fill('Màn thấp')
  await page.getByRole('button', { name: 'Lưu bộ thẻ' }).click()
  await page.getByRole('heading', { name: 'Màn thấp' }).waitFor()
  await checkNoOverflow(page, profile, 'set page')
  await page.getByRole('link', { name: /^Thẻ ghi nhớ/ }).click()
  const known = page.getByRole('button', { name: 'Đã nhớ' })
  await known.waitFor()
  await page.waitForTimeout(350)
  // 200px cannot hold a card and its buttons; there it only has to scroll.
  if (height > 300) await checkVerdictsVisible(page, profile)
  await checkNoOverflow(page, profile, 'flashcards')
  await known.click()
  await page.getByText('2 / 3').waitFor({ timeout: 5000 }).catch(() => note(profile, 'flashcards: verdict did not register'))
  console.log(`  ok   ${profile}`)
  await context.close()
}

await browser.close()

if (failures.length > 0) {
  console.error(`\n${failures.length} phone layout problem(s).`)
  process.exit(1)
}
console.log('\nAll phone profiles clean.')
