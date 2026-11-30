import type { Locator, Page } from '@playwright/test'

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
   * dragging across empty space near the bottom-left corner of the view. A drag the height of
   * the view is one full turn, whatever the screen size.
   */
  async turnSkate(turn: number) {
    const box = await this.drawing().boundingBox()
    if (!box) throw new Error('The skate view is not on screen')
    const x = box.x + box.width * 0.1
    const y = box.y + box.height * 0.9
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

  /** The details panel for a selected spot. */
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

  nextChange(): Locator {
    return this.page.getByRole('article').filter({ hasText: 'Change this next' })
  }
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
