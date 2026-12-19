import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { EXAMPLE_ID, EXAMPLE_SOURCE } from '../src/data/example'

const selected = page => page.locator('.requirement-card.selected')
const section = (page, name) => page.getByRole('navigation', { name: 'Brief sections' }).getByRole('button', { name })
async function openMainNav(page) {
  const toggle = page.getByRole('button', { name: 'Open navigation' })
  if (await toggle.isVisible().catch(() => false)) await toggle.click()
}

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
})

test('shared typography and controls stay consistent across page families', async ({ page }, info) => {
  const checkFont = async () => {
    const family = await page.locator('body').evaluate(element => getComputedStyle(element).fontFamily)
    expect(family).toContain('Inter')
    expect(await page.evaluate(() => document.fonts.check('16px "Space Grotesk Variable"'))).toBe(true)
  }
  const checkButton = async locator => {
    const style = await locator.evaluate(element => {
      const computed = getComputedStyle(element)
      return { height: element.getBoundingClientRect().height, radius: computed.borderRadius, background: computed.backgroundColor }
    })
    expect(style.height).toBeGreaterThanOrEqual(44)
    expect(style.radius).toBe('8px')
    expect(style.background).toBe('rgb(223, 242, 255)')
  }

  await page.goto('/')
  await expect(page.locator('.mpt-h1')).toBeVisible()
  await checkFont()
  await checkButton(page.locator('.mpt-send'))
  await page.screenshot({ path: info.outputPath('design-system-landing.png'), fullPage: true })

  await page.goto('/login')
  await checkFont()
  await checkButton(page.locator('.account-submit'))
  await expect(page.locator('.account-form input').first()).toHaveCSS('min-height', '44px')
  await page.screenshot({ path: info.outputPath('design-system-auth.png'), fullPage: true })

  await page.goto('/')
  await page.getByRole('button', { name: 'Load example' }).click()
  await page.getByLabel('Project name').fill('Design system review')
  await page.getByRole('button', { name: 'Analyse request' }).click()
  await expect(page.getByRole('heading', { name: 'Design system review' })).toBeVisible()
  await checkFont()
  await checkButton(page.locator('.workspace-project-actions .button.primary'))
  await page.screenshot({ path: info.outputPath('design-system-workspace.png'), fullPage: true })

  await page.goto('/workspace')
  await expect(page.getByRole('link', { name: 'Design system review' })).toBeVisible()
  await checkFont()
  await checkButton(page.locator('.dashboard-page .button.primary').first())
  await page.screenshot({ path: info.outputPath('design-system-dashboard.png'), fullPage: true })
})

test('intake controls stay aligned, selectable, honest about limits and responsive', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText(/Text PDFs, DOCX and TXT files are supported up to 1 MB/)).toBeVisible()

  const projectTypes = page.getByRole('radiogroup', { name: 'Project type' })
  await expect(projectTypes.getByRole('radio', { name: 'Website' })).toHaveAttribute('aria-checked', 'true')
  await projectTypes.getByRole('radio', { name: 'Dashboard' }).click()
  await expect(projectTypes.getByRole('radio', { name: 'Dashboard' })).toHaveAttribute('aria-checked', 'true')

  const loadExample = page.getByRole('button', { name: 'Load example', exact: true })
  await loadExample.click()
  await expect(page.getByLabel('Project name')).toHaveValue('Forma Studio website')
  await expect(page.getByRole('textbox', { name: 'Client request', exact: true })).toBeFocused()

  await expect(page.locator('.mpt-model')).toHaveText('Quick scan')
  await page.getByRole('button', { name: 'Attach files' }).click()
  await expect(page.getByRole('alert')).toContainText('Attachment extraction requires a connected workspace.')
  await expect(page.getByRole('list', { name: 'Attached files' })).toHaveCount(0)

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.getByRole('radiogroup', { name: 'Project type' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    const actions = await page.locator('.mpt-toolbar-submit').boundingBox()
    const analysis = await page.getByRole('button', { name: 'Analyse request' }).boundingBox()
    expect(actions).not.toBeNull()
    expect(analysis).not.toBeNull()
    expect(analysis.x).toBeGreaterThanOrEqual(actions.x)
    expect(analysis.x + analysis.width).toBeLessThanOrEqual(actions.x + actions.width)
  }

  const launcher = page.getByRole('button', { name: 'Open Abira AI assistant' })
  await launcher.click()
  await expect(page.getByRole('dialog', { name: 'Abira AI assistant' })).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss guide' }).click()
  await expect(page.getByRole('dialog', { name: 'Abira AI assistant' })).toBeHidden()
})

test('one sticky global header stays consistent across all routes and viewport classes', async ({ page }, info) => {
  const widths = info.project.name === 'desktop' ? [1440, 1024, 768] : [390, 320]
  const routes = [
    '/',
    '/login',
    '/register',
    '/forgot-password',
    '/reset-password',
    '/new',
    '/workspace',
    '/account',
    '/example',
    `/analyses/${EXAMPLE_ID}`,
    '/analyses/unknown',
    '/library',
    '/not-a-route',
  ]
  const screenshotRoutes = new Set(['/', '/login', '/workspace'])

  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/login', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.global-header')).toBeVisible()
    for (const route of routes) {
      await page.evaluate(path => {
        window.history.pushState({}, '', path)
        window.dispatchEvent(new PopStateEvent('popstate'))
      }, route)
      const header = page.locator('.global-header')
      await expect(header).toBeVisible()
      await expect(header).toHaveCSS('position', 'sticky')
      await expect(header).toHaveCSS('height', '60px')
      await expect(header.getByRole('link', { name: 'BriefReady home' })).toBeVisible()
      if (width > 900) await expect(header.getByRole('link', { name: 'Sign in' })).toBeVisible()
      else await expect(header.locator('.global-header-sign-in')).toBeAttached()
      await expect(header.locator('.global-header-nav')).toBeAttached()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

      if (route === '/library') {
        await expect(header.locator('.global-header-nav a').filter({ hasText: 'Brief Library' })).toHaveClass(/active/)
      }
      if (route === '/workspace' || route === '/analyses/unknown') {
        await expect(header.locator('.global-header-nav a').filter({ hasText: 'Workspace' })).toHaveClass(/active/)
      }
      if (route === '/example' || route === `/analyses/${EXAMPLE_ID}`) {
        await expect(header.locator('.global-header-nav a').filter({ hasText: 'Example brief' })).toHaveClass(/active/)
      }
      await expect(header.locator('details.global-header-explore')).toHaveCount(0)
      await expect(header.locator('.global-header-nav a[href="/workspace"]')).toHaveCount(1)

      if (screenshotRoutes.has(route)) {
        const slug = route === '/' ? 'landing' : route.slice(1)
        await page.screenshot({ path: info.outputPath(`global-header-${slug}-${width}.png`) })
      }
    }

    if (width <= 900) {
      await page.evaluate(() => {
        window.history.pushState({}, '', '/')
        window.dispatchEvent(new PopStateEvent('popstate'))
      })
      const header = page.locator('.global-header')
      const toggle = page.getByRole('button', { name: 'Open navigation' })
      await toggle.click()
      await expect(header.getByRole('link', { name: 'Brief Library' })).toBeVisible()
      await expect(header.getByRole('link', { name: 'Sign in' })).toBeVisible()
      await expect(header.getByRole('link', { name: 'Sign up' })).toBeVisible()
      await expect(header).toHaveCSS('height', '60px')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('button', { name: 'Open navigation' })).toBeFocused()
    }
  }

  await page.evaluate(() => {
    window.history.pushState({}, '', '/')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await page.evaluate(() => window.scrollTo(0, 500))
  await expect.poll(() => page.locator('.global-header').evaluate(element => element.getBoundingClientRect().top)).toBe(0)
})

test('Phase 3 composer and authentication fit supported widths', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    const composer = page.getByRole('form', { name: 'Analyse a client message' })
    const website = composer.getByRole('radio', { name: 'Website' })
    await website.focus()
    await website.press('ArrowRight')
    const mobileApp = composer.getByRole('radio', { name: 'Mobile app' })
    await expect(mobileApp).toBeFocused()
    await expect(mobileApp).toHaveAttribute('aria-checked', 'true')
    await composer.getByRole('button', { name: 'Load example' }).click()
    await expect(composer.getByRole('textbox', { name: 'Client request' })).toHaveValue(EXAMPLE_SOURCE)
    await expect(composer.getByRole('button', { name: 'Analyse request' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    const composerBox = await composer.boundingBox()
    expect(composerBox.x).toBeGreaterThanOrEqual(0)
    expect(composerBox.x + composerBox.width).toBeLessThanOrEqual(width)
    if (width === 390 || width === 1440) {
      await composer.screenshot({ path: info.outputPath(`phase-3-composer-${width}.png`) })
    }

    await page.goto('/login')
    const password = page.getByLabel('Password', { exact: true })
    await expect(password).toHaveAttribute('type', 'password')
    await page.getByRole('button', { name: 'Show password' }).press('Enter')
    await expect(password).toHaveAttribute('type', 'text')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    if (width === 390 || width === 1440) {
      await page.screenshot({ path: info.outputPath(`phase-3-auth-${width}.png`), mask: [page.locator('.account-demo dd')] })
    }
    await page.getByRole('link', { name: 'Forgot password?' }).click()
    await expect(page.getByText('Password reset is unavailable')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Forgot password?' })).toBeFocused()
    for (const route of ['/register', '/reset-password', '/workspace', '/library', `/analyses/${EXAMPLE_ID}`]) {
      await page.goto(route)
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth), route).toBeLessThanOrEqual(width)
    }
  }
})

test('review evidence, edit decisions and export a persistent brief', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await page.getByRole('button', { name: 'Load example' }).click()
  await expect(page.getByRole('textbox', { name: 'Client request', exact: true })).toHaveValue(EXAMPLE_SOURCE)
  await page.getByLabel('Project name').fill('Forma launch')
  await page.getByRole('button', { name: 'Analyse request' }).click()
  await expect(page.getByRole('heading', { name: 'Forma launch' })).toBeVisible()
  await expect(page.getByText('Example data', { exact: true })).toBeVisible()
  const mark = page.locator('.source-body mark')
  await expect(mark).toHaveText('a project gallery')
  if (info.project.name === 'mobile') {
    await expect(page.locator('.source-preview mark')).toBeVisible()
    await expect(mark).toBeHidden()
    await page.getByRole('button', { name: 'Read full text' }).click()
    await expect(mark).toBeVisible()
    await page.getByRole('button', { name: 'Collapse', exact: true }).click()
  }
  await selected(page).getByRole('button', { name: 'View evidence' }).click()
  await expect(page.locator('#source-panel')).toBeFocused()
  await expect(mark).toBeVisible()
  const firstRequirement = page.getByRole('button', { name: /Pending review.*Build a gallery/ })
  await selected(page).getByRole('button', { name: 'Accept', exact: true }).click()
  await expect(mark).toHaveText('a contact form for new enquiries')
  await page.getByRole('button', { name: /Accepted.*Build a gallery/ }).click()
  await selected(page).getByRole('button', { name: 'Accept', exact: true }).click()
  await expect(firstRequirement).toHaveAttribute('aria-expanded', 'true')
  await expect(selected(page).getByText('Pending review')).toBeVisible()
  await selected(page).getByRole('button', { name: 'Accept', exact: true }).click()
  await expect(mark).toHaveText('a contact form for new enquiries')
  await selected(page).getByRole('button', { name: 'Reject', exact: true }).click()
  await expect(selected(page).getByText('Rejected', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Previous requirement' }).click()
  await selected(page).getByRole('button', { name: 'Edit description' }).click()
  await page.getByLabel('Requirement description').fill('Publish the studio project gallery.')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(selected(page).getByText('Original description')).toBeVisible()
  await expect(mark).toHaveText('a project gallery')
  await page.getByLabel('AI classification').selectOption('unclear')
  await expect(mark).toHaveText('The design should feel modern and simple.')
  await page.getByLabel('AI classification').selectOption('missing')
  await expect(mark).toHaveCount(0)
  await expect(page.getByText('No source quote accompanies this requirement.')).toBeVisible()
  await page.getByLabel('AI classification').selectOption('suggested')
  await expect(selected(page).getByText('Pending review')).toBeVisible()
  await expect(page.getByText('Suggested by the analysis. No client quote was supplied.')).toBeVisible()

  await section(page, /^Vague terms/).click()
  await expect(mark).toHaveText('modern')
  await page.getByRole('button', { name: 'ASAP', exact: true }).click()
  await expect(mark).toHaveText('ASAP')
  await expect(page.getByText('Urgency alone gives the team no date to plan or estimate against.')).toBeVisible()
  await expect(page.getByText('What calendar date do we need to launch by?')).toBeVisible()
  await page.getByRole('button', { name: 'View in source' }).click()
  await expect(page.locator('#source-panel')).toBeFocused()
  await section(page, /^Questions/).click()
  const p1 = page.locator('.question-card').filter({ hasText: 'What budget range' })
  const p2 = page.locator('.question-card').filter({ hasText: 'When does the exhibition' })
  await expect(p1.locator('.priority')).toHaveText('P1 · Critical blockers')
  await p1.getByRole('textbox').fill('soon')
  await p1.getByRole('button', { name: 'Save & Resolve' }).click()
  await expect(p1.locator('.resolution-pill')).toHaveText('open')
  await p1.getByRole('textbox').fill('The approved budget is 5000 dollars')
  await p1.getByRole('button', { name: 'Save & Resolve' }).click()
  await expect(p1.locator('.resolution-pill')).toHaveText('resolved')
  await p1.getByRole('textbox').fill('The approved budget is 6500 dollars')
  await p1.getByRole('button', { name: 'Save & Resolve' }).click()
  await expect(p1.locator('.resolution-pill')).toHaveText('resolved')
  await p2.getByRole('button', { name: 'Skip for Now' }).click()
  await expect(p2.locator('.resolution-pill')).toHaveText('skipped')
  await p1.getByRole('button', { name: 'View linked requirement' }).click()
  await expect(selected(page).getByText(/Confirm the budget/).first()).toBeVisible()
  await section(page, /^Deliverables/).click()
  await expect(page.locator('.deliverable-status.approved')).toBeVisible()
  await page.getByRole('button', { name: 'Generate from approvals' }).click()
  await page.getByRole('checkbox', { name: /Publish the studio project gallery/ }).check()
  await page.getByRole('button', { name: /Edit Publish the studio project gallery/ }).click()
  await page.getByLabel('Deliverable description').fill('Publish the approved project gallery.')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('button', { name: 'Add item', exact: true }).click()
  await page.getByLabel('New deliverable').fill('Hand over the source files.')
  await page.getByRole('button', { name: 'Add deliverable' }).click()
  await page.getByRole('button', { name: 'Edit Hand over the source files.' }).click()
  await page.getByLabel('Deliverable description').fill('Hand over the finished source files.')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('checkbox', { name: /Hand over the finished/ }).check()
  await page.reload()
  await expect(page.getByRole('checkbox', { name: /Publish the approved/ })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: /Hand over the finished/ })).toBeChecked()

  const exportButton = page.getByRole('button', { name: 'Export brief' })
  await exportButton.click()
  const modal = page.getByRole('dialog', { name: 'Export brief' })
  await expect(modal.getByLabel('Markdown preview')).toContainText('Example brief based on authored mock data')
  const markdown = await modal.getByLabel('Markdown preview').inputValue()
  expect(markdown).toContain('- [x] Publish the approved project gallery.')
  expect(markdown).toContain('- [x] Hand over the finished source files.')
  expect(markdown).toContain('> a project gallery')
  expect(markdown).toContain('approved budget')

  expect(markdown).not.toContain('Create a contact form')
  expect(markdown).not.toContain('Consider a content editor')
  await modal.getByRole('button', { name: 'Copy Markdown' }).click()
  await expect(modal.getByRole('status')).toHaveText('Markdown copied.')
  expect((await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n')).toBe(markdown)
  const downloaded = page.waitForEvent('download')
  await modal.getByRole('button', { name: 'Download .md' }).click()
  const file = await downloaded
  expect(file.suggestedFilename()).toBe('forma-launch.md')
  expect(await readFile(await file.path(), 'utf8')).toBe(markdown)
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await expect(exportButton).toBeFocused()
  await openMainNav(page)
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Brief library' }).click()
  await page.getByRole('link', { name: /Forma launch/ }).click()
  await page.getByRole('button', { name: /Accepted.*Publish the studio project gallery/ }).click()
  await expect(selected(page).getByText('Accepted', { exact: true })).toBeVisible()
  await expect(selected(page).getByText('Build a gallery of the studio’s projects.')).toBeVisible()
  await expect(selected(page).getByText('Publish the studio project gallery.')).toBeVisible()
})

test('Phase 7 guides consecutive approvals across classifications and persists completion', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: info.project.name === 'mobile' ? 'reduce' : 'no-preference' })
  await page.goto(`/analyses/${EXAMPLE_ID}`)
  const progress = page.getByRole('progressbar', { name: 'Requirements reviewed' })
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  const total = Number(await progress.getAttribute('aria-valuemax'))
  const filter = page.getByLabel('AI classification')
  await filter.selectOption('confirmed')
  const confirmedCount = await page.locator('.requirement-card').count()
  const url = page.url()

  for (let reviewed = 0; reviewed < total; reviewed++) {
    await expect(page.getByText(`Reviewing ${reviewed + 1} of ${total}`, { exact: true })).toBeVisible()
    const previousId = await selected(page).getAttribute('id')
    const accept = selected(page).getByRole('button', { name: 'Accept', exact: true })
    await expect(accept).toBeEnabled()
    await accept.press('Enter')
    await expect(progress).toHaveAttribute('aria-valuenow', String(reviewed + 1))
    await expect(page.locator(`#${previousId}`).getByText('Accepted', { exact: true })).toBeVisible()
    if (reviewed + 1 < total) {
      await expect(selected(page)).not.toHaveAttribute('id', previousId)
      const nextHeading = selected(page).locator('.requirement-toggle')
      await expect(nextHeading).toBeFocused()
      await expect.poll(() => nextHeading.evaluate(node => {
        const header = document.querySelector('.global-header').getBoundingClientRect()
        return node.getBoundingClientRect().top >= header.bottom
      })).toBe(true)
    } else {
      await expect(selected(page)).toHaveAttribute('id', previousId)
    }
    if (reviewed + 1 === confirmedCount) await expect(filter).toHaveValue('all')
  }

  await expect(page).toHaveURL(url)
  await expect(page.getByText('All requirements reviewed!')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Review outstanding questions' })).toBeVisible()
  await page.reload()
  await expect(progress).toHaveAttribute('aria-valuenow', String(total))
  await expect(page.getByText('All requirements reviewed!')).toBeVisible()
  await expect(page.locator('.requirement-card .review-status.accepted')).toHaveCount(total)
})

test('custom requests stay unanalysed and allow manual checklist work', async ({ page }) => {
  await page.goto('/library')
  await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible()
  await page.getByRole('link', { name: 'New brief', exact: true }).last().click()
  await page.getByRole('button', { name: 'Analyse request' }).click()
  await expect(page.getByLabel('Project name')).toBeFocused()
  const source = '  A different client wants a project gallery.\n\nKeep their wording intact.  '
  await page.getByLabel('Project name').fill('Independent request')
  await page.getByRole('textbox', { name: 'Client request', exact: true }).fill(source)
  await page.getByRole('button', { name: 'Open draft' }).click()
  await expect(page.getByRole('heading', { name: 'Your request is saved as a draft' })).toBeVisible()
  expect(await page.locator('.source-body').textContent()).toBe(source)
  await expect(page.locator('.source-body mark')).toHaveCount(0)
  await section(page, /^Vague terms/).click()
  await expect(page.getByRole('heading', { name: 'No vague terms to review' })).toBeVisible()
  await section(page, /^Questions/).click()
  await expect(page.getByRole('heading', { name: 'No outstanding questions' })).toBeVisible()
  await section(page, /^Deliverables/).click()
  await expect(page.getByRole('heading', { name: 'Build your checklist' })).toBeVisible()
  await page.getByRole('button', { name: 'Add item' }).click()
  await page.getByLabel('New deliverable').fill('A manual deliverable')
  await page.getByRole('button', { name: 'Add deliverable' }).click()
  await page.getByRole('button', { name: 'Edit A manual deliverable' }).click()
  await page.getByLabel('Deliverable description').fill('Discard this edit')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('checkbox', { name: /A manual deliverable/ })).toBeVisible()
  await page.getByRole('button', { name: 'Delete A manual deliverable' }).click()
  await expect(page.getByRole('heading', { name: 'Build your checklist' })).toBeVisible()
  await section(page, /^Requirements/).click()
  await page.getByRole('link', { name: 'Explore example', exact: true }).click()
  await expect(page.getByText('Example data', { exact: true })).toBeVisible()
  await expect(page.locator('.source-body')).toHaveText(EXAMPLE_SOURCE)
  await page.goto('/analyses/unknown')
  await expect(page.getByRole('alert')).toContainText('could not be found')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
})

test('intake, review and export fit the viewport', async ({ page }, info) => {
  const widths = info.project.name === 'mobile' ? [320, 390, 575] : [760, 820, 1024, 1440]
  async function fits() {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'New analysis' })).toBeVisible()
    await fits()
    await page.getByRole('link', { name: 'Explore an example brief' }).click()
    await expect(page.getByLabel('AI classification')).toBeVisible()
    await fits()
    await page.getByRole('button', { name: 'Export brief' }).click()
    await expect(page.getByLabel('Markdown preview')).toBeVisible()
    await fits()
    await page.getByRole('button', { name: 'Close export' }).click()
  }
})


test('workflow destinations, library management and visual snapshots', async ({ page }, info) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Load example', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Client request', exact: true })).toBeFocused()
  await expect(page.getByLabel('Project name')).toHaveValue('Forma Studio website')

  // Distinct workflow destinations on the preserved Mosaic landing page
  const plans = page.locator('.mpt-plans')
  await plans.getByRole('button', { name: 'Start with a message' }).click()
  await expect(page).toHaveURL(/\/new$/)
  await expect(page.getByLabel('Project name')).toBeFocused()
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)

  await plans.getByRole('button', { name: 'See an example brief' }).click()
  await expect(page).toHaveURL(/\/analyses\/8011cd70-64e1-4300-8000-000000000001/)
  await expect(page.getByText('Example data', { exact: true })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)

  // Confirmed items in example immediately yield Draft deliverables
  await plans.getByRole('button', { name: 'See an example brief' }).click()
  await section(page, /^Deliverables/).click()
  await expect(page.locator('.deliverable-status.draft').first()).toBeVisible()
  await page.goto('/')

  await plans.getByRole('button', { name: 'Open the workspace' }).click()
  await expect(page).toHaveURL(/\/workspace$/)
  await expect(page.getByRole('heading', { name: 'No saved briefs in your workspace yet' })).toBeVisible()

  await page.goto('/library')
  await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible()
  await page.getByRole('main').getByRole('link', { name: 'New brief', exact: true }).click()
  await expect(page).toHaveURL(/\/new$/)
  await page.goto('/library')
  await expect(page).toHaveURL(/\/library$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/new$/)
  await expect(page.getByLabel('Project name')).toBeVisible()
  await page.getByRole('button', { name: 'Load example' }).click()
  await page.getByLabel('Project name').fill('Library workflow')
  await page.getByRole('button', { name: 'Analyse request' }).click()
  await expect(page.getByRole('heading', { name: 'Library workflow' })).toBeVisible()
  await page.screenshot({ path: `.taste-skill/workspace-${info.project.name}.png`, fullPage: true })
  await page.goto('/workspace')
  await expect(page.getByRole('link', { name: 'Library workflow' })).toBeVisible()
  const search = page.getByRole('searchbox', { name: 'Search projects' })
  const filters = page.getByRole('group', { name: 'Filter projects by status' })
  const searchWidth = (await search.boundingBox()).width
  const filtersBefore = await filters.boundingBox()
  await search.focus()
  if (info.project.name === 'desktop') {
    await expect.poll(async () => (await search.boundingBox()).width).toBeGreaterThan(searchWidth)
  }
  expect(await filters.boundingBox()).toEqual(filtersBefore)
  await search.fill('absent')
  await expect(page.getByRole('heading', { name: 'No matching projects' })).toBeVisible()
  await page.getByRole('button', { name: 'Clear project search' }).click()
  await expect(search).toBeFocused()
  await expect(page.getByRole('link', { name: 'Library workflow' })).toBeVisible()
  await page.screenshot({ path: `.taste-skill/hub-${info.project.name}.png`, fullPage: true })
  await page.goto('/library')
  await page.screenshot({ path: `.taste-skill/library-${info.project.name}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Rename', exact: true }).click()
  await page.getByRole('textbox', { name: 'Project name', exact: true }).fill('Renamed project')
  await page.getByRole('button', { name: 'Save name' }).click()
  await expect(page.getByRole('link', { name: 'Renamed project', exact: true })).toBeVisible()
  await page.getByLabel('Search briefs').fill('absent')
  await expect(page.getByRole('heading', { name: 'No matching briefs' })).toBeVisible()
  await page.getByLabel('Search briefs').fill('')
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Renamed project', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: 'Delete permanently' }).click()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible()
  await page.goto('/')
  await page.screenshot({ path: `.taste-skill/landing-${info.project.name}.png`, fullPage: true })
})

test('deleted deliverables stay dismissed and structured clarifications preserve wording', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Load example' }).click()
  await page.getByLabel('Project name').fill('Dismissal persistence')
  await page.getByRole('button', { name: 'Analyse request' }).click()
  await expect(page.getByRole('heading', { name: 'Dismissal persistence' })).toBeVisible()

  await section(page, /^Questions/).click()
  const p1 = page.locator('.question-card').filter({ hasText: 'What budget range' })
  await p1.getByRole('textbox').fill('Approved budget is 5000 dollars')
  await p1.getByRole('button', { name: 'Save & Resolve' }).click()
  await expect(p1.locator('.resolution-pill')).toHaveText('resolved')
  await p1.getByRole('button', { name: 'Reopen' }).click()
  await expect(p1.locator('.resolution-pill')).toHaveText('open')
  await p1.getByRole('textbox').fill('Approved budget is 6500 dollars')
  await p1.getByRole('button', { name: 'Save & Resolve' }).click()
  await expect(p1.locator('.resolution-pill')).toHaveText('resolved')

  await p1.getByRole('button', { name: 'View linked requirement' }).click()
  await expect(selected(page).getByText('Confirm the budget available for the website.')).toBeVisible()
  await expect(selected(page).getByText('Resolved clarifications')).toBeVisible()
  await expect(selected(page).getByText(/Approved budget is 6500 dollars/)).toBeVisible()
  await expect(selected(page).getByText('Original description')).toHaveCount(0)

  await section(page, /^Deliverables/).click()
  await expect(page.getByRole('checkbox', { name: /Gallery of the studio/i })).toBeVisible()
  await page.getByRole('button', { name: /Delete .*gallery/i }).click()
  await expect(page.getByRole('checkbox', { name: /Gallery of the studio/i })).toHaveCount(0)

  await page.reload()
  await expect(page.getByRole('checkbox', { name: /Gallery of the studio/i })).toHaveCount(0)

  await page.getByRole('button', { name: 'Generate from approvals' }).click()
  await expect(page.getByRole('checkbox', { name: /Gallery of the studio/i })).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: /Contact form for new enquiries/i })).toBeVisible()
})

test('Abira uses the shared artwork and guides through all six tour steps', async ({ page }, info) => {
  await page.goto('/')
  const launcher = page.getByRole('button', { name: 'Open Abira AI assistant' })
  const launcherAvatar = launcher.locator('.briefly-avatar')
  await expect(launcherAvatar.locator('img')).toBeAttached()
  await expect(launcherAvatar.locator('img')).toHaveAttribute('src', /briefly\/welcome\.png/)
  await expect(launcherAvatar.locator('canvas')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('briefly-mascot-launcher.png') })

  await launcher.click()
  const chat = page.getByRole('dialog', { name: 'Abira AI assistant' })
  const chatAvatar = chat.locator('.briefly-header-avatar .briefly-avatar')
  await expect(chat).toBeVisible()
  await expect(chatAvatar).toHaveAttribute('data-greeting', 'true')
  await expect(chatAvatar).toHaveAttribute('data-mood', 'welcome')

  await chat.getByRole('button', { name: 'Take the quick tour' }).click()
  await expect(chat.getByRole('heading', { name: 'Start with the client message' })).toBeVisible()
  await expect(chat.getByRole('progressbar', { name: 'Tour progress' })).toHaveAttribute('aria-valuenow', '1')
  await expect(page.locator('[data-tour="client-message"]')).toHaveClass(/briefly-tour-focus/)
  await expect(chat.getByRole('button', { name: 'Previous' })).toBeDisabled()

  await chat.getByRole('button', { name: 'Next step' }).click()
  await expect(page).toHaveURL(/\/example\?view=requirements$/)
  await expect(page.locator('[data-tour="requirements"]')).toHaveClass(/briefly-tour-focus/)
  await chat.getByRole('button', { name: 'Previous' }).click()
  await expect(page).toHaveURL('/')
  await expect(chat.getByRole('heading', { name: 'Start with the client message' })).toBeVisible()
  await chat.getByRole('button', { name: 'Next step' }).click()
  await expect(page.locator('[data-tour="requirements"]')).toHaveClass(/briefly-tour-focus/)
  await chat.getByRole('button', { name: 'Next step' }).click()
  await expect(page.locator('[data-tour="simulator"]')).toHaveClass(/briefly-tour-focus/)
  await expect(chatAvatar).toHaveAttribute('data-mood', 'thinking')
  await page.screenshot({ path: `test-results/briefly-tour-simulator-${info.project.name}.png` })

  await chat.getByRole('button', { name: 'Next step' }).click()
  await expect(page).toHaveURL(/\/example\?view=questions$/)
  await expect(page.locator('[data-tour="questions"]')).toHaveClass(/briefly-tour-focus/)
  await chat.getByRole('button', { name: 'Next step' }).click()
  await expect(page.locator('[data-tour="scope"]')).toHaveClass(/briefly-tour-focus/)
  await chat.getByRole('button', { name: 'Next step' }).click()
  await expect(page).toHaveURL(/\/example\?view=deliverables$/)
  await expect(page.locator('[data-tour="definition-of-done"]')).toHaveClass(/briefly-tour-focus/)
  await expect(chat.getByRole('heading', { name: 'Definition of Done' })).toBeVisible()
  await expect(chat.getByRole('button', { name: 'Previous' })).toBeInViewport({ ratio: 1 })
  await expect(chat.getByRole('button', { name: 'Done!' })).toBeInViewport({ ratio: 1 })
  const chatBounds = await chat.boundingBox()
  const actionBounds = await chat.locator('.briefly-tour-actions').boundingBox()
  expect(actionBounds.y + actionBounds.height).toBeLessThanOrEqual(chatBounds.y + chatBounds.height)
  await page.screenshot({ path: `test-results/briefly-tour-${info.project.name}.png` })

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(chatAvatar).toHaveCSS('animation-name', 'none')
  await expect(chatAvatar.locator('img')).toHaveCSS('animation-name', 'none')
  const transitionDuration = await page.locator('[data-tour="definition-of-done"]').evaluate(
    element => getComputedStyle(element).transitionDuration,
  )
  expect(Number.parseFloat(transitionDuration)).toBeLessThan(0.001)
  await chat.getByRole('button', { name: 'Done!' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.locator('[data-tour="definition-of-done"]')).not.toHaveClass(/briefly-tour-focus/)
})

test('Abira chat sizes to its welcome content and replaces the launcher', async ({ page }, info) => {
  await page.goto('/')
  const launcher = page.locator('.briefly-launcher')
  await launcher.click()

  const chat = page.getByRole('dialog', { name: 'Abira AI assistant' })
  await expect(chat).toBeVisible()
  await expect(launcher).toHaveCSS('visibility', 'hidden')
  await expect(chat.locator('.briefly-header-avatar .briefly-avatar')).toBeVisible()
  await expect(chat.locator('.briefly-welcome-card .briefly-avatar, .briefly-tour-stage')).toHaveCount(0)

  const bounds = await chat.boundingBox()
  const viewport = page.viewportSize()
  expect(bounds.height).toBeLessThan(info.project.name === 'mobile' ? viewport.height * .62 + 2 : 430)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('briefly-chat-compact.png') })

  await chat.getByRole('button', { name: 'Dismiss guide' }).click()
  await expect(chat).toBeHidden()
  await expect(launcher).toBeVisible()
  await launcher.click()
  await expect(chat).toBeVisible()
})

test('Phase 1 Abira fits supported widths and responds to keyboard and reduced motion', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const launcher = page.getByRole('button', { name: 'Open Abira AI assistant' })
    await launcher.focus()
    await launcher.press('Enter')
    const chat = page.getByRole('dialog', { name: 'Abira AI assistant' })
    await expect(chat).toBeVisible()
    await expect(chat).toContainText("Hi, I'm Abira. Let's turn messy client requests into clear, actionable briefs.")
    const bounds = await chat.boundingBox()
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width)
    if (width === 390 || width === 1440) {
      await page.screenshot({ path: info.outputPath(`phase-1-abira-${width}.png`) })
    }
    await page.keyboard.press('Escape')
    await expect(chat).toBeHidden()
    await expect(launcher).toBeFocused()
  }
})

test('motion polish keeps menus, tabs and disclosures usable', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const trigger = page.locator('button.mpt-model')
  await trigger.click()
  const menu = page.getByRole('menu', { name: 'Analysis depth' })
  await expect(menu).toHaveCSS('opacity', '1')
  const menuBox = await menu.boundingBox()
  const viewport = page.viewportSize()
  expect(menuBox.x).toBeGreaterThanOrEqual(0)
  expect(menuBox.y).toBeGreaterThanOrEqual(0)
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(viewport.width + 1)
  expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(viewport.height + 1)
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(trigger).toBeFocused()

  const cta = page.getByRole('button', { name: 'Analyse request', exact: true })
  await cta.scrollIntoViewIfNeeded()
  if (info.project.name === 'desktop') {
    const { x, y, width, height } = await cta.boundingBox()
    await page.mouse.move(x + width - 8, y + height / 2)
    await expect.poll(() => cta.evaluate(node => node.style.getPropertyValue('--magnet-x'))).not.toBe('')
  } else {
    await cta.dispatchEvent('pointermove', { pointerType: 'touch' })
    expect(await cta.evaluate(node => node.style.getPropertyValue('--magnet-x'))).toBe('')
  }

  await page.goto('/example')
  const tabs = page.getByRole('navigation', { name: 'Brief sections' })
  const indicator = () => tabs.evaluate(node => getComputedStyle(node, '::before').transform)
  const initial = await indicator()
  const terms = section(page, /^Vague terms/)
  await terms.click()
  await expect(terms).toHaveAttribute('aria-current', 'page')
  await expect.poll(indicator).not.toBe(initial)
  const term = page.locator('.term-toggle').first()
  const details = page.locator('.disclosure-panel').first()
  await expect(term).toHaveAttribute('aria-expanded', 'true')
  await term.click()
  await expect(details).toHaveCSS('visibility', 'hidden')
  await expect(details).toHaveAttribute('inert', '')
  await term.press('Enter')
  await expect(details).toHaveCSS('visibility', 'visible')
  await page.screenshot({ path: info.outputPath('motion-workspace.png') })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(() => tabs.evaluate(node => getComputedStyle(node, '::before').transitionProperty)).toBe('none')
  await term.click()
  await expect(details).toHaveCSS('visibility', 'hidden')
})

test('landing page presents From confusion to clarity visual mini-stories cleanly', async ({ page }, info) => {
  await page.goto('/')
  const clarity = page.getByRole('region', { name: 'From confusion to clarity' })
  await clarity.scrollIntoViewIfNeeded()
  await expect(clarity).toBeVisible()
  await expect(clarity.locator('.mpt-story-stage svg')).toHaveCount(3)
  await expect(clarity.getByRole('heading', { name: 'Scope Time Machine' })).toBeVisible()
  await expect(clarity.getByRole('heading', { name: 'Misunderstanding Simulator' })).toBeVisible()
  await expect(clarity.getByRole('heading', { name: 'Definition of Done' })).toBeVisible()
  await expect(clarity.getByText('Original agreement').first()).toBeVisible()
  await expect(clarity.getByText('Approved new version').first()).toBeVisible()
  await expect(clarity.getByText('We need advanced search.', { exact: false }).first()).toBeVisible()
  await expect(clarity.getByText('Plausible meanings').first()).toBeVisible()
  await expect(clarity.getByText('Confirmed meaning').first()).toBeVisible()
  await expect(clarity.getByText('Measurable test').first()).toBeVisible()
  await expect(clarity.getByText('Verified completion').first()).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(overflow).toBeTruthy()
  const logo = page.locator('.mpt-end-brand').getByRole('img', { name: 'BriefReady' })
  await logo.scrollIntoViewIfNeeded()
  const logoBox = await logo.boundingBox()
  const footerBox = await page.getByRole('contentinfo').boundingBox()
  const width = page.viewportSize().width
  expect(Math.abs(logoBox.x + logoBox.width / 2 - width / 2)).toBeLessThan(10)
  expect(logoBox.y + logoBox.height).toBeLessThan(footerBox.y)
  await page.screenshot({ path: info.outputPath('phase-2-footer.png') })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('.mpt-root')).toHaveAttribute('data-motion', 'reduced')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
})
