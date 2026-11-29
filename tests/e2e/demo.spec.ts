import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const RULE = /approval limit/i

// A crash can leave a later step looking fine, so every test fails on any page error.
const pageErrors: string[] = []
test.beforeEach(({ page }) => {
  pageErrors.length = 0
  page.on('pageerror', (error) => pageErrors.push(error.message))
})
test.afterEach(() => expect(pageErrors).toEqual([]))
async function openRule(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('link', { name: RULE }).first().click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(RULE)
}

test('one rule shows three versions, and every citation opens its place', async ({ page }) => {
  await openRule(page)
  for (const name of ['SOP version', 'Staff version', 'Records version']) await expect(page.getByRole('region', { name })).toBeVisible()
  const url = page.url()
  const hrefs = await page.locator('.version figcaption a').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''))
  expect(hrefs.length).toBeGreaterThanOrEqual(3)
  for (const href of hrefs) {
    await page.goto(url)
    await page.locator(`.version a[href="${href}"]`).first().click()
    const cited = page.locator('[data-cited="true"]')
    const source = /#\/source\/((?:sop|int)-\d+:[SL]\d+)/.exec(href)?.[1]
    if (source) await expect(cited).toHaveAttribute('id', source)
    await expect(cited).toBeInViewport()
    await expect(cited.locator('mark').first()).not.toBeEmpty()
  }
})

test('deciding alone changes nothing, approval updates the SOP and search, reset removes it', async ({ page }) => {
  await openRule(page)
  await page.getByRole('radio', { name: /^Other/ }).check()
  await page.getByRole('textbox', { name: 'Your version' }).fill('Refunds over $175 need the manager. <img src=x onerror="document.title=1">')
  await page.getByRole('button', { name: 'Decide', exact: true }).click()
  await expect(page.getByText('Decided, not approved. The SOP')).toBeVisible()
  await page.getByRole('navigation').getByRole('link', { name: 'The brain' }).click()
  await expect(page.getByText('No answers yet')).toBeVisible()
  await expect(page.getByText('The SOPs are unchanged')).toBeVisible()
  await openRule(page)
  await page.getByRole('button', { name: 'Approve and update the SOP' }).click()
  await page.getByRole('link', { name: 'See it in the brain' }).click()
  await page.getByLabel('Search approved answers').fill('$175 manager')
  await expect(page.locator('.answers .card')).toHaveCount(1)
  await expect(page.locator('.diff ins')).toContainText('over $175')
  await expect(page.locator('.diff del')).toContainText('over $100')
  // The second cited section is listed too, and the template left it alone.
  await expect(page.locator('.diff')).toHaveCount(2)
  await expect(page.locator('.diff ins')).toHaveCount(1)
  await expect(page.locator('main img')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.diff ins')).toContainText('over $175')
  await page.getByRole('button', { name: 'Reset all decisions' }).click()
  await expect(page.getByText('No answers yet')).toBeVisible()
  await expect(page.locator('.diff')).toHaveCount(0)
})

test('the decision works with the keyboard alone', async ({ page }) => {
  await openRule(page)
  const tabTo = async (name: string): Promise<void> => {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab')
      const text = await page.evaluate(() => document.activeElement?.textContent ?? '')
      if (text.startsWith(name)) return
    }
    throw new Error(`cannot reach ${name}`)
  }
  await page.getByRole('radio').first().focus()
  await page.keyboard.press('Space')
  await tabTo('Decide')
  await page.keyboard.press('Enter')
  await tabTo('Approve and update')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('link', { name: 'See it in the brain' })).toBeVisible()
  await page.getByRole('navigation').getByRole('link', { name: 'The brain' }).click()
  await expect(page.locator('.answers .card')).toHaveCount(1)
})

test('the page works when storage is blocked', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied') } }) })
  await openRule(page)
  await page.getByRole('radio').first().check()
  await page.getByRole('button', { name: 'Decide', exact: true }).click()
  await expect(page.getByText('does not allow saving')).toBeVisible()
})

for (const path of ['#/', '#/questions', '#/brain', '#/source/sop-2:S1', '#/source/check:method_match:', 'rule']) {
  test(`labels, accessibility, width and requests: ${path}`, async ({ page }) => {
    const other: string[] = []
    page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1:4201/') && !r.url().startsWith('data:')) other.push(r.url()) })
    if (path === 'rule') {
      await openRule(page)
      await page.getByRole('radio').first().check()
      await page.getByRole('button', { name: 'Decide', exact: true }).click()
    } else await page.goto(`/${path}`)
    await expect(page.getByText('Demo data, invented company')).toBeVisible()
    await expect(page.locator('.labels')).toContainText(/Replay of a (recorded run|local tuning run \(not published\)) on \d{4}-/)
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([])
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    expect(other).toEqual([])
  })
}

test('changing the choice blocks approval, and a new draft keeps the old approval live', async ({ page }) => {
  await openRule(page)
  await page.getByRole('radio', { name: /^Staff/ }).check()
  await page.getByRole('button', { name: 'Decide', exact: true }).click()
  const approveButton = page.getByRole('button', { name: 'Approve and update the SOP' })
  await expect(approveButton).toBeEnabled()
  await page.getByRole('radio', { name: /^SOP/ }).check()
  await expect(approveButton).toBeDisabled()
  await page.getByRole('radio', { name: /^Staff/ }).check()
  await approveButton.click()
  await expect(page.getByRole('link', { name: 'See it in the brain' })).toBeVisible()
  await page.getByRole('radio', { name: /^Other/ }).check()
  await page.getByRole('textbox', { name: 'Your version' }).fill('Something else entirely.')
  await page.getByRole('button', { name: 'Decide', exact: true }).click()
  await expect(page.getByText('still the live one')).toBeVisible()
  await page.getByRole('navigation').getByRole('link', { name: 'The brain' }).click()
  await expect(page.locator('.answers .card')).toHaveCount(1)
  await expect(page.locator('main')).not.toContainText('Something else entirely.')
})

test('approving the SOP version changes no text', async ({ page }) => {
  await openRule(page)
  await page.getByRole('radio', { name: /^SOP/ }).check()
  await page.getByRole('button', { name: 'Decide', exact: true }).click()
  await page.getByRole('button', { name: 'Approve and update the SOP' }).click()
  await page.getByRole('link', { name: 'See it in the brain' }).click()
  await expect(page.getByText('No change to this section').first()).toBeVisible()
  await expect(page.locator('.diff ins')).toHaveCount(0)
})

test('every rule page shows its own rule and says a gap is not proof', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.rules a').first()).toBeVisible()
  const links = await page.locator('.rules a').evaluateAll((all) => all.map((a) => ({ href: a.getAttribute('href') ?? '', name: a.querySelector('.rule-name')?.textContent ?? '' })))
  expect(links.length).toBeGreaterThanOrEqual(5)
  for (const { href, name } of links) {
    await page.goto(`/${href}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
    await expect(page.getByText('A gap is not proof that anyone did wrong.')).toBeVisible()
  }
})

test('questions cover every role and say a person interviews', async ({ page }) => {
  await page.goto('/#/questions')
  await expect(page.getByText('A person does every interview')).toBeVisible()
  await expect(page.locator('main .card')).toHaveCount(5)
})

test('the overview shows both recorded scores, labeled separately', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.labels')).toContainText('Replay of a recorded run on')
  for (const title of ['Dev company (tuned on, shown here)', 'Holdout company (run once)']) {
    await expect(page.locator('.scores .card', { hasText: title })).toContainText(/\d+ of 15 found/)
  }
})

test('every cited source on every rule can be left again', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await expect(page.locator('.rules a').first()).toBeVisible()
  const rules = await page.locator('.rules a').evaluateAll((all) => all.map((a) => ({ href: a.getAttribute('href') ?? '', name: a.querySelector('.rule-name')?.textContent ?? '' })))
  let records = 0
  for (const rule of rules) {
    await page.goto(`/${rule.href}`)
    const title = page.getByRole('heading', { level: 1 })
    await expect(title).toHaveText(rule.name)
    const hrefs = await page.locator('.version figcaption a').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''))
    records += hrefs.filter((h) => h.includes('check:')).length
    for (const href of hrefs) {
      for (const leave of ['browser Back', 'Back link', 'menu']) {
        await page.locator(`.version a[href="${href}"]`).first().click()
        await expect(page.locator('[data-cited="true"]')).toBeVisible()
        await expect(page.getByText('Demo data, invented company')).toBeInViewport()
        if (leave === 'browser Back') await page.goBack()
        else if (leave === 'Back link') await page.getByRole('link', { name: 'Back', exact: true }).click()
        else {
          await page.getByRole('navigation').getByRole('link', { name: 'The brain' }).click()
          await expect(title).toHaveText('The brain')
          await page.goto(`/${rule.href}`)
        }
        await expect(title).toHaveText(rule.name)
      }
    }
  }
  expect(records).toBeGreaterThan(0)
})

test('the label bar never covers the focused link', async ({ page }) => {
  await openRule(page)
  await page.keyboard.press('End')
  await page.locator('main a').last().focus()
  await expect(page.locator('.labels')).toBeVisible()
  const covered: string[] = []
  let compared = 0
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Shift+Tab')
    const hidden = await page.evaluate(() => {
      const focused = document.activeElement
      const bar = document.querySelector('.labels')
      if (!focused || !bar || !focused.closest('main')) return null
      const box = focused.getBoundingClientRect()
      const top = bar.getBoundingClientRect()
      return { text: focused.textContent ?? '', covered: box.top < top.bottom && box.bottom > top.top }
    })
    if (!hidden) continue
    compared++
    if (hidden.covered) covered.push(hidden.text)
  }
  expect(compared).toBeGreaterThanOrEqual(5)
  expect(covered).toEqual([])
})
