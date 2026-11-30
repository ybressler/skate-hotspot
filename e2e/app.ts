import { expect, type Locator, type Page } from '@playwright/test'

/**
 * The one place that knows how to reach things in the UI. Tests describe what a
 * skater does ("mark the big-toe joint"); this file maps that to roles and labels.
 * When a refactor moves things around, fix it here, not in every test.
 *
 * Rule: locate by role + accessible name or visible text. Never by CSS class or DOM shape.
 */
export class App {
  readonly page: Page
  readonly phone: boolean

  constructor(page: Page, phone: boolean) {
    this.page = page
    this.phone = phone
  }

  async open(hash = '') {
    await this.page.goto(`/${hash}`)
  }

  /** Leave the example fitting and start with an empty one. */
  async startFresh() {
    await this.page.getByRole('button', { name: 'Start my own fitting' }).click()
  }

  /* ----- sections and steps ----- */

  async section(name: 'Fit bench' | 'Motion lab' | 'Contribute') {
    await this.page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name }).click()
  }

  /** On phones the bench is split into steps; on desktop all three are always visible. */
  async step(name: 'Mark' | 'Details' | 'Fix plan') {
    if (this.phone) await this.page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: new RegExp(name) }).click()
  }

  /* ----- the skate drawing ----- */

  drawing(): Locator {
    return this.page.getByRole('tabpanel')
  }

  async view(name: 'Top' | 'Inside' | 'Outside' | 'Rear') {
    await this.page.getByRole('tab', { name: new RegExp(`^${name}`) }).click()
  }

  /**
   * Turns the 3D skate about its vertical axis by `turn` of a full circle (0.06 is about 22°),
   * dragging across empty space near the top-left corner of the view (the bottom-left one holds
   * the pin toggle). A drag the height of the view is one full turn, whatever the screen size.
   */
  async turnSkate(turn: number) {
    const box = await this.drawing().boundingBox()
    if (!box) throw new Error('The skate view is not on screen')
    const x = box.x + box.width * 0.1
    const y = box.y + box.height * 0.12
    const dx = turn * box.height
    await this.page.mouse.move(x, y)
    await this.page.mouse.down()
    for (let i = 1; i <= 10; i++) await this.page.mouse.move(x + (dx * i) / 10, y)
    await this.page.mouse.up()
  }

  /** A tappable spot in the current view. Its name is the spot, plus ", marked …" once marked. */
  spot(name: string): Locator {
    return this.drawing().getByRole('button', { name: new RegExp(`^${escape(name)}(,|$)`) })
  }

  /* ----- pins (3D only) ----- */

  /** The toggle that turns pin mode on and off. */
  pinToggle(): Locator {
    return this.drawing().getByRole('button', { name: 'Drop a pin' })
  }

  /** The keyboard aim shown in pin mode. Its name says which spot it is near, or that it is off the boot. */
  pinAim(): Locator {
    return this.drawing().getByRole('button', { name: /^(Drop the pin here|Pin aim)/ })
  }

  /** A pin, named after the spot nearest to it: "Pin near <Spot>", plus ", marked N of 3". */
  pin(spot: string): Locator {
    return this.drawing().getByRole('button', { name: new RegExp(`^Pin near ${escape(spot)}(,|$)`) })
  }

  /**
   * Turns pin mode on and taps the boot where the aim starts (the middle of the view, on the boot).
   * Returns the spot the new pin is named after, read from its details panel.
   */
  async dropPin(): Promise<string> {
    await this.pinToggle().click()
    const aim = this.pinAim()
    await expect(aim).toHaveAccessibleName(/^Drop the pin here, near /, { timeout: 30_000 })
    const box = (await aim.boundingBox())!
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    if (this.phone) await this.page.touchscreen.tap(x, y)
    else await this.page.mouse.click(x, y)
    const details = this.page.getByRole('region', { name: /^Pin near .+ details$/ })
    await expect(details).toBeVisible()
    return (await details.getAttribute('aria-label'))!.replace(/^Pin near (.+) details$/, '$1')
  }

  /** The details panel for a selected spot (or "Pin near <Spot>" for a pin). */
  details(name: string): Locator {
    return this.page.getByRole('region', { name: `${name} details` })
  }

  skate(side: 'Left' | 'Right'): Locator {
    return this.page.getByRole('radio', { name: new RegExp(`^${side} skate`) })
  }

  /* ----- answers and plan ----- */

  /** Opens a collapsible group of questions on the Details step. */
  async openQuestions(title: string | RegExp) {
    const summary = this.detailsStep().locator('summary').filter({ hasText: title })
    const group = summary.locator('..')
    if ((await group.getAttribute('open')) === null) await summary.click()
  }

  /** The Details step (questions about the skate and feet). */
  detailsStep(): Locator {
    return this.page.getByRole('complementary', { name: 'Your skate and feet' })
  }

  /** A choice answer on the Details step. (The fix plan can repeat a question; this targets the Details copy.) */
  answer(question: string | RegExp, option: string): Locator {
    return this.detailsStep().getByRole('radiogroup', { name: question, exact: typeof question === 'string' }).getByRole('radio', { name: option, exact: true })
  }

  /** A choice inside the spot details panel. */
  detail(question: string, option: string): Locator {
    return this.page.getByRole('radiogroup', { name: question, exact: typeof question === 'string' }).getByRole('radio', { name: option, exact: true })
  }

  /** The whole fix plan, as text. On phones, open the Fix plan step first. */
  plan(): Locator {
    return this.page.getByRole('region', { name: 'Fix plan' })
  }

  nextChange(): Locator {
    return this.page.getByRole('article').filter({ hasText: 'Change this next' })
  }
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
