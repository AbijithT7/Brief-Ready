import { expect, test } from '@playwright/test'
import { evidenceRange, vagueRange } from '../src/utils/review'

async function signIn(page, request) {
  const id = crypto.randomUUID()
  const response = await request.post('http://127.0.0.1:8018/api/auth/register', {
    data: {email: id + '@example.test', password: crypto.randomUUID()},
  })
  expect(response.ok()).toBeTruthy()
  const {token} = await response.json()
  await page.addInitScript(value => sessionStorage.setItem('briefready.session', value), token)
  return {headers: {Authorization: 'Bearer ' + token}}
}

async function proxyBackend(page) {
  await page.route('**/contract-test/api/**', async route => {
    const url = route.request().url().replace('http://127.0.0.1:5186/contract-test', 'http://127.0.0.1:8018')
    await route.fulfill({ response: await route.fetch({ url }) })
  })
}

async function registerApi(request) {
  const email = crypto.randomUUID() + '@example.test'
  const password = crypto.randomUUID()
  const response = await request.post('http://127.0.0.1:8018/api/auth/register', { data: { email, password } })
  expect(response.ok()).toBeTruthy()
  const auth = await response.json()
  return { ...auth, email, password }
}

async function loginWithForm(page, account) {
  await page.getByLabel('Email', { exact: true }).fill(account.email)
  await page.getByLabel('Password', { exact: true }).fill(account.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

test('the API adapter follows the contract and recovers from failed requests', async ({ page }) => {
  const id = '891fa7d1-b311-44e3-a563-bcb8c6b99c64'
  const itemId = '10d27c77-ac34-411b-8edc-3d598b867dd8'
  const questionId = 'cad65389-d153-4d13-9e88-302da8095512'
  const source = '📐 A form here. A form here. A date is missing.'
  const quote = 'A form here.'
  const offset = Array.from(source.slice(0, source.lastIndexOf(quote))).length
  const item = {
    id: itemId, category: 'deliverable', description: 'Build a form.', status: 'confirmed', user_status: 'pending',
    evidence_quote: quote, start_offset: offset, end_offset: offset + quote.length,
  }
  const question = { id: questionId, question: 'When is the launch?', priority: 'P2', related_item_id: itemId, user_status: 'pending' }
  const analysis = { analysis_id: id, project_name: 'Client portal', items: [item], vague_terms: [], questions: [question] }
  let failPatch = true
  let failLibrary = true
  let failExport = true
  let gateDetail = false
  let releasePost
  const postGate = new Promise(resolve => { releasePost = resolve })
  let releaseDetail
  const detailGate = new Promise(resolve => { releaseDetail = resolve })
  const requests = []
  await page.addInitScript(() => {
    localStorage.setItem('briefready.session', 'contract-token')
    localStorage.setItem('briefready.owner', 'contract-owner')
    localStorage.setItem('briefready.auth', JSON.stringify({ owner: 'contract-owner', email: 'contract@example.test', demo: false }))
  })
  await page.route('**/contract-test/api/**', async route => {
    const req = route.request()
    const path = new URL(req.url()).pathname.replace('/contract-test', '')
    requests.push([req.method(), path])
    if (path === '/api/auth/me') {
      return route.fulfill({ json: { owner: 'contract-owner', email: 'contract@example.test', demo: false } })
    }
    if (path === '/api/analyse') {
      expect(req.method()).toBe('POST')
      expect(req.postDataJSON()).toEqual({ project_name: 'Client portal', source_text: source, project_type: 'Mobile app' })
      await postGate
      return route.fulfill({ status: 201, json: analysis })
    }
    if (path === `/api/analyses/${id}`) {
      if (gateDetail) await detailGate
      return route.fulfill({ json: { ...analysis, source_text: source } })
    }
    if (path === `/api/items/${itemId}`) {
      expect(req.method()).toBe('PATCH')
      if (failPatch) {
        failPatch = false
        return route.fulfill({ status: 422, json: { detail: [{ msg: 'Please review this change and try again.' }] } })
      }
      Object.assign(item, req.postDataJSON())
      return route.fulfill({ status: 204, body: '' })
    }
    if (path === `/api/questions/${questionId}`) {
      expect(req.method()).toBe('PATCH')
      expect(req.postDataJSON()).toEqual({ answer: 'Launch on 15 January 2027', resolution: 'resolved' })
      Object.assign(question, req.postDataJSON())
      return route.fulfill({ json: question })
    }
    if (path === `/api/analyses/${id}/export`) {
      if (failExport) {
        failExport = false
        return route.fulfill({ status: 500, json: { detail: 'Markdown temporarily unavailable.' } })
      }
      return route.fulfill({ contentType: 'text/markdown', body: '# Client portal\n\nServer-rendered brief.\n\n## Deliverables checklist\n\n- [ ] Old copy\n\n## Appendix\n\nKeep this section.\n' })
    }
    if (path === '/api/analyses') {
      if (failLibrary) {
        failLibrary = false
        return route.abort('failed')
      }
      return route.fulfill({ json: [analysis] })
    }
    if (path === `/api/analyses/${id}/scope/versions/latest`) {
      return route.fulfill({ status: 404, json: { detail: 'Approved scope not found.' } })
    }
    throw new Error('Unexpected request ' + path)
  })
  await page.goto('/')
  await expect(page.getByText('API mode')).toHaveCount(0)
  await page.getByLabel('Project name').fill('Client portal')
  await page.getByRole('radio', { name: 'Mobile app', exact: true }).click()
  await page.getByRole('textbox', { name: 'Client request', exact: true }).fill(source)
  await page.getByRole('button', { name: 'Analyse request' }).click()
  await expect(page.getByRole('progressbar', { name: 'Analysing client message' })).toBeVisible()
  releasePost()
  const card = page.locator('.requirement-card.selected')
  const mark = page.locator('.source-body mark')
  await expect(mark).toHaveText(quote)
  expect(requests).not.toContainEqual(['GET', `/api/analyses/${id}`])
  expect(await mark.evaluate(node => node.previousSibling.textContent)).toBe('📐 A form here. ')
  await card.getByRole('button', { name: 'Accept', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Please review this change')
  await expect(card.getByText('Pending review')).toBeVisible()
  await card.getByRole('button', { name: 'Accept', exact: true }).click()
  await expect(card.getByText('Accepted', { exact: true })).toBeVisible()
  await card.getByRole('button', { name: 'Edit description' }).click()
  await page.getByLabel('Requirement description').fill('Ship the client form.')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(card.getByText('Ship the client form.')).toBeVisible()
  gateDetail = true
  await page.reload()
  await expect(page.getByText('Loading original request…')).toBeVisible()
  await expect(page.getByText('Loading brief review…')).toBeVisible()
  releaseDetail()
  await expect(card.getByText('Build a form.')).toBeVisible()
  await page.getByRole('button', { name: /^Questions/ }).click()
  await page.getByRole('textbox', { name: 'Answer: When is the launch?' }).fill('Launch on 15 January 2027')
  await page.getByRole('button', { name: 'Save & Resolve' }).click()
  await expect(page.locator('.question-card .resolution-pill')).toHaveText('resolved')
  await page.getByRole('button', { name: /^Deliverables/ }).click()
  await page.getByRole('button', { name: 'Export brief' }).click()
  await expect(page.getByRole('alert')).toContainText('Markdown temporarily unavailable.')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByLabel('Markdown preview')).toContainText('Server-rendered brief.')
  const markdown = await page.getByLabel('Markdown preview').inputValue()

  expect(markdown).toContain('Keep this section.')

  expect(markdown).toContain('- [ ] Old copy')
  await page.getByRole('button', { name: 'Close export' }).click()
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Brief library' }).click()
  await expect(page.getByRole('alert')).toContainText('Could not reach the analysis service')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('link', { name: /Client portal/ })).toBeVisible()
  const count = requests.length
  await page.locator('#main-content').getByRole('link', { name: /See an example brief/ }).click()
  await expect(page.getByText('Example data', { exact: true })).toBeVisible()
  expect(requests.length).toBe(count)
  expect(await page.pageErrors()).toEqual([])
})

test('evidence lookup verifies offsets and refuses ambiguous passages', () => {
  expect(evidenceRange('alpha beta', 'beta', 0, 4)).toEqual([6, 10])
  expect(evidenceRange('alpha alpha', 'alpha', -1, 4)).toBeNull()
  expect(evidenceRange('alpha alpha', 'alpha', 6, 45)).toBeNull()
  expect(evidenceRange('alpha alpha', 'alpha', 6, 11)).toEqual([6, 11])
  expect(evidenceRange('a 📐 b', 'inferred')).toBeNull()
  expect(evidenceRange('📐 Quote.', 'Quote.', 2, 8)).toEqual([3, 9])
  expect(evidenceRange('📐 Quote.', 'Quote.', 3, 9)).toEqual([3, 9])
  expect(vagueRange('Modern look. A modern site.', { term: 'modern', context: 'A modern site.' })).toEqual([15, 21])
  expect(vagueRange('İ Modern site.', { term: 'modern', context: 'İ Modern site.' })).toEqual([0, 14])
})


test('example PDF download uses the real backend without saving a project', async ({ page, request }) => {
  const auth = await signIn(page, request)
  await page.route('**/contract-test/api/**', async route => {
    const url = route.request().url().replace(/http:\/\/127\.0\.0\.1:5186\/contract-test/, 'http://127.0.0.1:8018')
    const response = await route.fetch({ url })
    await route.fulfill({ response })
  })
  const before = await (await request.get('http://127.0.0.1:8018/api/analyses', auth)).json()
  const id = '8011cd70-64e1-4300-8000-000000000001'
  await page.goto(`/analyses/${id}`)
  await page.getByRole('button', { name: 'Export brief' }).click()
  await page.evaluate(async id => {
    const { updateProject } = await import('/src/services/api.js')
    await updateProject(id, { project_name: 'Latest example brief' })
  }, id)
  const exportRequest = page.waitForRequest('**/api/example/export.pdf')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download PDF', exact: true }).click()
  expect((await exportRequest).postDataJSON().project_name).toBe('Latest example brief')
  const file = await download
  expect(file.suggestedFilename()).toBe('latest-example-brief.pdf')
  const { readFile } = await import('node:fs/promises')
  const bytes = await readFile(await file.path())
  expect(bytes.subarray(0,8).toString()).toBe('%PDF-1.4')
  expect(bytes.includes(Buffer.from('/ToUnicode'))).toBe(true)
  const after = await (await request.get('http://127.0.0.1:8018/api/analyses', auth)).json()
  expect(after.length).toBe(before.length)
})


test('complete workflow persists through the real database', async ({page, request}) => {
  await signIn(page, request)
  await page.route('**/contract-test/api/**', async route => {
    const url=route.request().url().replace(/http:\/\/127\.0\.0\.1:5186\/contract-test/, 'http://127.0.0.1:8018')
    await route.fulfill({response:await route.fetch({url})})
  })
  await page.goto('/')
  await page.getByLabel('Project name').fill('Database workflow')
  await page.getByRole('textbox', {name:'Client request',exact:true}).fill('Build a project gallery and create a contact form.')
  await page.getByRole('button',{name:'Analyse request',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Database workflow'})).toBeVisible()
  const url=page.url()
  await page.getByRole('button',{name:/^Questions/}).click()
  const question = page.locator('.question-card').filter({ hasText: 'How many projects should the gallery display?' })
  await question.getByRole('textbox').fill('Display twelve approved projects')
  await question.getByRole('button',{name:'Save & Resolve'}).click()
  await expect(question.locator('.resolution-pill')).toHaveText('resolved')
  await page.getByRole('button',{name:/^Requirements/}).click()
  await page.locator('.requirement-card.selected').getByRole('button',{name:'Accept',exact:true}).click()
  await page.getByRole('button',{name:/^Deliverables/}).click()
  await page.getByRole('button',{name:'Generate from approvals'}).click()
  await expect(page.getByRole('checkbox')).toHaveCount(2)
  await page.getByRole('checkbox').first().click()
  await expect(page.getByRole('checkbox').first()).toBeChecked()
  await page.reload()
  await expect(page.getByRole('checkbox').first()).toBeChecked()
  await page.getByRole('button',{name:'Export brief'}).click()
  const download=page.waitForEvent('download')
  await page.getByRole('button',{name:'Download PDF',exact:true}).click()
  expect((await download).suggestedFilename()).toBe('database-workflow.pdf')
  await page.getByRole('button',{name:'Close export'}).click()
  await page.goto('/library')
  await page.locator('.library-row').filter({hasText:'Database workflow'}).getByRole('button',{name:'Delete',exact:true}).click()
  await page.getByRole('button',{name:'Delete permanently'}).click()
  await expect(page.getByRole('link',{name:'Database workflow',exact:true})).toHaveCount(0)
  await page.goto(url)
  await expect(page.getByRole('alert')).toContainText('Analysis not found')
})

test('a connected user can create a brief from an attached text request', async ({ page, request }) => {
  await signIn(page, request)
  await proxyBackend(page)
  await page.goto('/')
  await page.getByLabel('Project name').fill('Northline Studio attachment UAT')
  const attachedText = 'Northline Studio needs a premium portfolio site with about and contact pages.'
  await page.locator('input[aria-label="Choose reference files"]').setInputFiles({
    name: 'northline-request.txt', mimeType: 'text/plain', buffer: Buffer.from(attachedText),
  })
  await expect(page.getByRole('list', { name: 'Attached files' })).toContainText('northline-request.txt')
  await page.getByRole('button', { name: 'Analyse request', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Northline Studio attachment UAT' })).toBeVisible()
  await expect(page.locator('.source-body')).toContainText(attachedText)
  await expect(page.locator('.source-body')).toContainText('[Attachment 1: northline-request.txt]')
})

test('stage 1 persistence: deleted deliverables stay dismissed and clarifications remain structured in real DB', async ({ page, request }) => {
  await signIn(page, request)
  await page.route('**/contract-test/api/**', async route => {
    const url = route.request().url().replace(/http:\/\/127\.0\.0\.1:5186\/contract-test/, 'http://127.0.0.1:8018')
    await route.fulfill({ response: await route.fetch({ url }) })
  })
  await page.goto('/')
  await page.getByLabel('Project name').fill('Stage 1 DB regression')
  await page.getByRole('textbox', { name: 'Client request', exact: true }).fill('Build a project gallery and create a contact form.')
  await page.getByRole('button', { name: 'Analyse request', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Stage 1 DB regression' })).toBeVisible()

  await page.getByRole('button', { name: /^Questions/ }).click()
  const qCard = page.locator('.question-card').filter({ hasText: 'How many projects should the gallery display?' })
  await qCard.getByRole('textbox').fill('Display twelve projects')
  await qCard.getByRole('button', { name: 'Save & Resolve' }).click()
  await expect(qCard.locator('.resolution-pill')).toHaveText('resolved')
  await qCard.getByRole('button', { name: 'Reopen' }).click()
  await expect(qCard.locator('.resolution-pill')).toHaveText('open')
  await qCard.getByRole('textbox').fill('Display fifteen projects')
  await qCard.getByRole('button', { name: 'Save & Resolve' }).click()
  await expect(qCard.locator('.resolution-pill')).toHaveText('resolved')

  await qCard.getByRole('button', { name: 'View linked requirement' }).click()
  const card = page.locator('.requirement-card.selected')
  await expect(card.locator('.item-description')).toHaveText('Build a project gallery')
  await expect(card.getByText('Resolved clarifications')).toBeVisible()
  await expect(card.getByText(/Display fifteen projects/)).toBeVisible()

  await page.getByRole('button', { name: /^Deliverables/ }).click()
  await expect(page.getByRole('checkbox')).toHaveCount(2)
  await page.getByRole('button', { name: /Delete .*gallery/i }).click()
  await expect(page.getByRole('checkbox')).toHaveCount(1)

  await page.reload()
  await expect(page.getByRole('checkbox')).toHaveCount(1)
  await expect(page.getByRole('checkbox', { name: /Contact form/i })).toBeVisible()

  await page.getByRole('button', { name: 'Generate from approvals' }).click()
  await expect(page.getByRole('checkbox')).toHaveCount(1)

  await page.getByRole('button', { name: /^Requirements/ }).click()
  await page.locator('.requirement-card.selected').getByRole('button', { name: 'Accept', exact: true }).click()
  await page.getByRole('button', { name: /^Deliverables/ }).click()
  await expect(page.getByRole('checkbox')).toHaveCount(1)

  await page.getByRole('button', { name: 'Export brief' }).click()
  const md = await page.getByLabel('Markdown preview').inputValue()
  expect(md).toContain('Contact form')
  expect(md).not.toContain('Project gallery — Display fifteen projects')
  await page.getByRole('button', { name: 'Close export' }).click()
})

test('judge signs in from the landing page, asks the mascot and exports NOIR', async ({page}) => {
  await page.route('**/contract-test/api/**', async route => {
    const url = route.request().url().replace('http://127.0.0.1:5186/contract-test', 'http://127.0.0.1:8018')
    await route.fulfill({response: await route.fetch({url})})
  })
  await page.goto('/')
  const demoResponse = page.waitForResponse(response => response.url().endsWith('/api/auth/demo')
    && response.request().method() === 'GET')
  await page.getByRole('link', {name:'Sign in', exact:true}).filter({visible:true}).first().click()
  const {email, password} = await (await demoResponse).json()
  const demo = page.getByRole('region', {name:'Demo Credentials'})
  await expect(demo).toContainText(email)
  await expect(demo).toContainText(password)
  const authPosts = []
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().includes('/api/auth/')) authPosts.push(request.url())
  })
  await demo.getByRole('button', {name:'Fill Demo Credentials'}).click()
  await expect(page.getByLabel('Email', {exact:true})).toHaveValue(email)
  await expect(page.getByLabel('Password', {exact:true})).toHaveValue(password)
  await expect(page).toHaveURL(/\/login$/)
  expect(authPosts).toEqual([])
  await page.getByRole('button', {name:'Sign in', exact:true}).click()
  await expect(page).toHaveURL(/\/workspace$/)
  await expect(page.getByRole('heading', {name:'Workspace', exact:true})).toBeVisible()
  await expect(page.getByText('Demo account', {exact:true}).first()).toBeVisible()
  await page.getByRole('link', {name:'NOIR e-commerce'}).click()
  await expect(page.getByRole('heading', {name:'NOIR e-commerce'})).toBeVisible()
  await page.getByRole('button', {name:'Ask about this brief'}).click()
  await page.getByPlaceholder('What is still missing?').fill('What is the budget?')
  await page.getByRole('button', {name:'Ask', exact:true}).click()
  await expect(page.locator('.guide-widget [aria-live]')).toContainText('budget')
  await page.getByRole('button', {name:'Dismiss guide'}).click()
  await page.getByRole('button', {name:'Export brief'}).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', {name:'Download PDF', exact:true}).click()
  expect((await download).suggestedFilename()).toBe('noir-e-commerce.pdf')
  await page.getByRole('button',{name:'Close export'}).click()
  await page.getByRole('button', {name:/Account menu/}).click()
  await page.getByRole('menuitem', {name:'Sign out'}).click()
  await expect(page.getByRole('heading',{name:'Sign in to BriefReady'})).toBeVisible()
})

test('Abira shows the tour and keeps mobile workspace actions reachable', async ({ page, browser, baseURL }, info) => {
  await page.goto('/')
  const launcher = page.getByRole('button', { name: 'Open Abira AI assistant' })
  await expect(launcher.locator('img')).toHaveCSS('animation-name', 'briefly-launcher-idle')
  await launcher.click()
  const chat = page.getByRole('dialog', { name: 'Abira AI assistant' })
  await expect(chat).toContainText("Hi, I'm Abira. Let's turn messy client requests into clear, actionable briefs.")
  expect((await chat.boundingBox()).width).toBeLessThan(400)
  const takeTour = chat.getByRole('button', { name: 'Take tour' })
  await expect(takeTour).toHaveCSS('text-decoration-line', 'none')
  await page.screenshot({ path: info.outputPath('briefly-desktop.png') })
  await takeTour.click()
  for (const title of [
    'Start with the client message',
    'Review confirmed, unclear & missing',
    'Misunderstanding Simulator',
    'Ask intelligent follow-up questions',
    'Scope Time Machine',
    'Definition of Done',
  ]) {
    await expect(chat.getByRole('heading', { name: title })).toBeVisible()
    if (title !== 'Definition of Done') await chat.getByRole('button', { name: 'Next step' }).click()
  }
  await chat.getByRole('button', { name: 'Done!' }).click()
  await page.keyboard.press('Escape')
  await expect(chat).toBeHidden()
  await expect(launcher).toBeFocused()

  const context = await browser.newContext({
    baseURL, isMobile: true, hasTouch: true, viewport: { width: 390, height: 740 }, reducedMotion: 'reduce',
  })
  try {
    const mobile = await context.newPage()
    await proxyBackend(mobile)
    await mobile.goto('/example')
    const mobileLauncher = mobile.getByRole('button', { name: 'Open Abira AI assistant' })
    await expect(mobileLauncher.locator('img')).toHaveCSS('animation-name', 'none')
    await mobileLauncher.tap()
    const mobileChat = mobile.getByRole('dialog', { name: 'Abira AI assistant' })
    await expect(mobileChat).toBeVisible()
    const box = await mobileChat.boundingBox()
    expect(box.x).toBeGreaterThan(0)
    expect(box.x + box.width).toBeLessThan(390)
    expect(box.height).toBeLessThan(740 * .6)
    expect(await mobile.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    await mobile.screenshot({ path: info.outputPath('briefly-mobile.png') })
    await mobile.getByRole('button', { name: 'Export brief', exact: true }).tap()
    await expect(mobileChat).toBeHidden()
    await expect(mobile.getByRole('button', { name: 'Close export' })).toBeVisible()
  } finally {
    await context.close()
  }
})

test('Abira shows a typing indicator while a saved brief reply is pending', async ({ page, request }, info) => {
  const auth = await registerApi(request)
  const created = await request.post('http://127.0.0.1:8018/api/analyse', {
    headers: { Authorization: `Bearer ${auth.token}` },
    data: { project_name: 'Abira test project', source_text: 'Build a gallery and a contact form.' },
  })
  expect(created.ok()).toBeTruthy()
  const { analysis_id: id } = await created.json()
  await proxyBackend(page)
  await page.goto(`/login?next=${encodeURIComponent(`/analyses/${id}`)}`)
  await loginWithForm(page, auth)
  await expect(page.getByRole('heading', { name: 'Abira test project' })).toBeVisible()

  let release
  const responseGate = new Promise(resolve => { release = resolve })
  await page.route(`**/api/analyses/${id}/assistant`, async route => {
    await responseGate
    await route.fulfill({ json: { answer: 'Ask the client how many images they want in the gallery.', mood: 'speaking' } })
  })

  const launcher = page.getByRole('button', { name: 'Open Abira AI assistant' })
  await launcher.click()
  const chat = page.getByRole('dialog', { name: 'Abira AI assistant' })
  const avatar = chat.locator('.briefly-header-avatar .briefly-avatar')
  const input = chat.getByRole('textbox', { name: 'Ask Abira a question' })
  await input.fill('What is unclear?')
  await input.press('Enter')
  const indicator = chat.getByText('Abira is reviewing your brief')
  await expect(indicator).toBeVisible()
  await expect(avatar).toHaveAttribute('data-mood', 'analysing')
  await expect(chat.getByRole('button', { name: 'Ask', exact: true })).toBeDisabled()
  await page.screenshot({ path: info.outputPath('briefly-typing.png') })
  await chat.getByRole('button', { name: 'Dismiss guide' }).click()
  await expect(chat).toBeHidden()
  await launcher.click()
  await expect(indicator).toBeVisible()
  release()
  await expect(chat.getByText('Ask the client how many images they want in the gallery.')).toBeVisible()
  await expect(indicator).toBeHidden()
  await expect(avatar).toHaveAttribute('data-mood', 'speaking')
  await expect(input).toBeEditable()

  await page.unroute(`**/api/analyses/${id}/assistant`)
  await page.route(`**/api/analyses/${id}/assistant`, route =>
    route.fulfill({ status: 503, json: { detail: 'Assistant unavailable' } }))
  await input.fill('What risks remain?')
  await input.press('Enter')
  await expect(avatar).toHaveAttribute('data-mood', 'confused')
})

test('auth forms fit desktop and mobile, and only show friendly auth errors', async ({page}) => {
  await page.route('**/contract-test/api/auth/demo', route =>
    route.fulfill({status: 503, json: {detail: 'Internal demo error'}}))
  await page.route('**/contract-test/api/auth/login', route =>
    route.fulfill({status: 500, json: {detail: 'Internal authentication error'}}))

  for (const viewport of [{width: 1440, height: 900}, {width: 390, height: 844}, {width: 320, height: 568}]) {
    await page.setViewportSize(viewport)
    await page.goto('/login')
    await expect(page.getByRole('status')).toHaveText('Demo credentials are currently unavailable.')
    await expect(page.getByRole('alert')).toHaveCount(0)
    const card = await page.getByRole('main').boundingBox()
    expect(card.x).toBeGreaterThan(0)
    expect(card.x * 2 + card.width).toBeCloseTo(viewport.width, 0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
    for (const label of ['Email', 'Password']) {
      const field = page.getByLabel(label, {exact:true})
      await expect(field).toBeVisible()
      expect((await field.boundingBox()).height).toBeGreaterThanOrEqual(44)
    }
    await page.getByRole('button', {name:'Register with your email'}).click()
    await expect(page.getByRole('heading', {name:'Create your account'})).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
  }

  await page.getByRole('button', {name:'Use an existing account'}).click()
  const passwordField = page.getByLabel('Password', {exact:true})
  await expect(passwordField).toHaveAttribute('type', 'password')
  await page.getByLabel('Email', {exact:true}).fill('person@example.test')
  await passwordField.fill('example-password')
  await page.getByRole('button', {name:'Show password', exact:true}).click()
  await expect(passwordField).toHaveAttribute('type', 'text')
  await page.getByRole('button', {name:'Hide password', exact:true}).click()
  await expect(passwordField).toHaveAttribute('type', 'password')
  await page.getByRole('button', {name:'Sign in', exact:true}).click()
  await expect(page.getByRole('alert')).toHaveText('We couldn’t sign you in. Please try again.')
  await page.getByRole('button', {name:'Register with your email'}).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByText('At least 12 characters')).toBeVisible()
  await page.getByLabel('Email', {exact:true}).fill('newperson@example.test')
  await passwordField.fill('  StrongPass1234!  ')
  await page.getByRole('button', {name:'Show password', exact:true}).click()
  await expect(passwordField).toHaveAttribute('type', 'text')
  await page.getByRole('button', {name:'Create account', exact:true}).click()
  await expect(page.getByRole('alert')).toHaveText('Remove spaces from the start or end of your password.')
  await passwordField.fill('newperson@example.test')
  await page.getByRole('button', {name:'Create account', exact:true}).click()
  await expect(page.getByRole('alert')).toHaveText('Choose a password different from your email address.')
  await page.getByRole('button', {name:'Use an existing account'}).click()
  await expect(passwordField).toHaveAttribute('type', 'password')
})

test('authentication recovery screens explain availability and preserve the sign-in destination', async ({ page }, info) => {
  const authPosts = []
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().includes('/api/auth/')) authPosts.push(request.url())
  })
  await page.route('**/contract-test/api/auth/demo', route => route.fulfill({ json: { email: 'demo@example.test', password: null } }))

  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/login?next=%2Faccount&expired=1')
    await expect(page.getByText('Your session expired. Sign in to continue.')).toBeVisible()
    await page.getByRole('link', { name: 'Forgot password?' }).click()
    await expect(page).toHaveURL(/\/forgot-password\?next=%2Faccount&expired=1$/)
    await expect(page.getByRole('heading', { name: 'Forgot password?' })).toBeFocused()
    await expect(page.getByText('Password reset is unavailable')).toBeVisible()
    await expect(page.getByRole('textbox')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: info.outputPath(`forgot-password-${width}.png`), fullPage: true })
    await page.getByRole('link', { name: 'Back to sign in' }).click()
    await expect(page).toHaveURL(/\/login\?next=%2Faccount&expired=1$/)
  }

  await page.goto('/reset-password?token=sample-placeholder&next=https://example.test/')
  await expect(page.getByRole('heading', { name: 'Reset password' })).toBeFocused()
  await page.getByRole('link', { name: 'Back to sign in' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.getByRole('link', { name: 'Back to home' }).click()
  await expect(page).toHaveURL(/\/$/)
  expect(authPosts).toEqual([])
})

test('account redesign shows inline validation, progress and sign-out feedback', async ({ page }, info) => {
  await proxyBackend(page)
  await page.goto('/register?next=%2Faccount')
  const email = page.getByLabel('Email', { exact: true })
  const password = page.getByLabel('Password', { exact: true })
  const create = page.getByRole('button', { name: 'Create account', exact: true })
  await expect(create).toBeEnabled()
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.screenshot({ path: info.outputPath(`register-${width}.png`), fullPage: true })
  }
  await create.click()
  await expect(email).toBeFocused()
  await expect(email).toHaveAccessibleDescription('Enter your email address.')
  await email.fill(`review-${crypto.randomUUID()}@example.test`)
  await password.fill('short')
  await create.click()
  await expect(password).toBeFocused()
  await expect(password).toHaveAttribute('aria-invalid', 'true')
  await expect(password).toHaveAccessibleDescription(/Choose a password with at least 12 characters/)
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.screenshot({ path: info.outputPath(`register-validation-${width}.png`), fullPage: true })
  }
  await password.fill(crypto.randomUUID())
  await expect(password).toHaveAttribute('aria-invalid', 'false')
  let release
  let submissions = 0
  const gate = new Promise(resolve => { release = resolve })
  const holdRegister = async route => {
    submissions += 1
    await gate
    await route.fallback()
  }
  await page.route('**/api/auth/register', holdRegister)
  await create.click()
  try {
    await expect(page.getByRole('button', { name: 'Creating account…' })).toBeDisabled()
    await page.locator('.account-form').evaluate(form => form.requestSubmit())
  } finally {
    release()
  }
  await expect(page).toHaveURL(/\/account$/)
  expect(submissions).toBe(1)
  await expect(page.getByRole('heading', { name: 'Account settings' })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Signed in on this browser')).toBeVisible()
  const unavailable = route => route.abort('failed')
  await page.route('**/api/auth/logout', unavailable, { times: 1 })
  const signOut = page.getByRole('button', { name: 'Sign out', exact: true })
  await signOut.click()
  await expect(page.getByRole('alert')).toContainText('Could not sign out')
  await expect(signOut).toBeEnabled()
  await signOut.click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByText('You’re signed out.')).toBeVisible()
})

test('account redesign keeps profile and dropdown usable at desktop, tablet and mobile widths', async ({ page, request }, info) => {
  const auth = await registerApi(request)
  await proxyBackend(page)
  await page.goto('/login')
  await expect(page.getByRole('button', { name: 'Fill Demo Credentials' })).toBeEnabled()
  for (const width of [1440, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.screenshot({ path: info.outputPath(`login-${width}.png`), fullPage: true, mask: [page.locator('.account-demo dd')] })
  }
  await page.goto('/login?next=%2Faccount')
  await loginWithForm(page, auth)
  await expect(page).toHaveURL(/\/account$/)
  const account = page.getByRole('button', { name: /Account menu/ })
  const dropdown = page.locator('.account-dropdown')
  for (const width of [1440, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    const profile = page.getByRole('region', { name: 'Profile' })
    await expect(profile.getByText(auth.email, { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: info.outputPath(`account-${width}.png`), fullPage: true })
    await account.click()
    await expect(account).toHaveAttribute('aria-expanded', 'true')
    const box = await dropdown.boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    expect(box.y + box.height).toBeLessThanOrEqual(900)
    await expect(page.getByRole('menuitem', { name: 'Account Settings' })).toHaveAttribute('aria-current', 'page')
    await page.screenshot({ path: info.outputPath(`account-menu-${width}.png`) })
    await page.keyboard.press('Escape')
    await expect(account).toBeFocused()
    await expect(dropdown).toBeHidden()
  }
  await account.press('ArrowUp')
  await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeFocused()
  await page.keyboard.press('Home')
  await expect(page.getByRole('menuitem', { name: 'Account Settings' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dropdown).toBeHidden()
  const navigation = page.getByRole('button', { name: 'Open navigation' })
  await expect(page.getByRole('banner').getByRole('button', { name: 'Open Abira AI assistant' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(navigation).toBeFocused()
  await account.click()
  await navigation.click()
  await expect(dropdown).toBeHidden()
  await expect(page.getByRole('button', { name: 'Close navigation' })).toBeVisible()
})

test('personal account registers, logs out and signs back into its workspace', async ({page}) => {
  await page.route('**/contract-test/api/**', async route => {
    const url = route.request().url().replace('http://127.0.0.1:5186/contract-test', 'http://127.0.0.1:8018')
    await route.fulfill({response: await route.fetch({url})})
  })
  const email = crypto.randomUUID() + '@example.test'
  const password = crypto.randomUUID()
  await page.goto('/login')
  await page.getByRole('button', {name:'Register with your email'}).click()
  await page.getByLabel('Email', {exact:true}).fill(email)
  await page.getByLabel('Password', {exact:true}).fill(password)
  await page.getByRole('button', {name:'Create account', exact:true}).click()
  await expect(page.getByRole('heading', {name:'Workspace', exact:true})).toBeVisible()
  await page.getByRole('button', {name:/Account menu/}).click()
  await page.getByRole('menuitem', {name:'Sign out'}).click()
  await page.getByLabel('Email', {exact:true}).fill(email)
  await page.getByLabel('Password', {exact:true}).fill(crypto.randomUUID())
  await page.getByRole('button', {name:'Sign in', exact:true}).click()
  await expect(page.getByRole('alert')).toHaveText('Email or password is incorrect.')
  await page.getByLabel('Password', {exact:true}).fill(password)
  await page.getByRole('button', {name:'Sign in', exact:true}).click()
  await expect(page.getByRole('heading', {name:'Workspace', exact:true})).toBeVisible()
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
  await page.goto('/workspace')
  await expect(page.getByRole('heading', {name:'Sign in to BriefReady'})).toBeVisible()
})

test('TEST A: new personal user registers, creates a brief, and keeps session after refresh', async ({ page }) => {
  await proxyBackend(page)
  const email = crypto.randomUUID() + '@example.test'
  const password = crypto.randomUUID()
  await page.goto('/')
  await page.getByRole('link', { name: 'Sign in', exact: true }).filter({ visible: true }).first().click()
  await page.getByRole('button', { name: 'Register with your email' }).click()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(page).toHaveURL(/\/workspace$/)
  await expect(page.getByRole('heading', { name: 'Workspace', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'No saved briefs in your workspace yet' })).toBeVisible()
  await page.getByRole('button', { name: /Account menu/ }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await loginWithForm(page, { email, password })
  await expect(page).toHaveURL(/\/workspace$/)
  await page.getByRole('link', { name: 'Start a New Brief', exact: true }).first().click()
  await expect(page).toHaveURL(/\/new$/)
  await page.getByLabel('Project name').pressSequentially('Personal journey brief')
  await expect(page.getByLabel('Project name')).toHaveValue('Personal journey brief')
  await expect(page.getByRole('radio', { name: 'Website' })).toBeChecked()
  await page.getByRole('radio', { name: 'Mobile app' }).click()
  await expect(page.getByRole('radio', { name: 'Mobile app' })).toBeChecked()
  await expect(page.getByRole('radio', { name: 'Website' })).not.toBeChecked()
  await expect(page.getByRole('radio', { name: 'Dashboard' })).not.toBeChecked()
  await expect(page.getByRole('radio', { name: 'Internal tool' })).not.toBeChecked()
  await page.getByRole('textbox', { name: 'Client request', exact: true }).fill('Build a project gallery and create a contact form.')
  const analysisRequest = page.waitForRequest('**/api/analyse')
  await page.getByRole('button', { name: 'Analyse request' }).click()
  expect((await analysisRequest).postDataJSON().project_type).toBe('Mobile app')
  await expect(page.getByRole('heading', { name: 'Personal journey brief' })).toBeVisible()
  await expect(page.getByText('Project type: Mobile app')).toBeVisible()
  await expect(page).toHaveURL(/\/analyses\//)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Personal journey brief' })).toBeVisible()
  await expect(page.getByText('Project type: Mobile app')).toBeVisible()
  await expect(page.getByRole('button', { name: /Account menu/ })).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('button', { name: /Account menu/ })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toHaveCount(0)
})

test('TEST B: returning user restores session, opens My Projects, resumes a brief and signs out', async ({ page, request }) => {
  const auth = await registerApi(request)
  const created = await request.post('http://127.0.0.1:8018/api/analyse', {
    headers: { Authorization: 'Bearer ' + auth.token },
    data: { project_name: 'Returning user brief', source_text: 'Build a project gallery and create a contact form.' },
  })
  expect(created.status()).toBe(201)
  const { analysis_id: returningId } = await created.json()
  await proxyBackend(page)
  await page.goto('/login')
  await loginWithForm(page, auth)
  await expect(page).toHaveURL(/\/workspace$/)
  await page.goto('/workspace')
  await expect(page.getByRole('heading', { name: 'Workspace', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Returning user brief' })).toBeVisible()
  const account = page.getByRole('button', { name: /Account menu/ })
  await account.focus()
  await account.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Account Settings' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeFocused()
  await page.keyboard.press('Escape')
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Brief Library' }).click()
  await expect(page).toHaveURL(/\/library$/)
  await page.getByRole('link', { name: 'Returning user brief' }).click()
  await expect(page.getByRole('heading', { name: 'Returning user brief' })).toBeVisible()
  for (const tab of [/^Requirements/, /^Vague terms/, /^Questions/, /^Deliverables/]) {
    await page.getByRole('navigation', { name: 'Brief sections' }).getByRole('button', { name: tab }).click()
  }
  await page.goBack()
  await expect(page).toHaveURL(/view=questions$/)
  await page.getByRole('link', { name: 'Brief library', exact: true }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/library$/)
  await page.getByRole('searchbox', { name: 'Search briefs' }).fill('Returning')
  const row = page.locator('article').filter({
    has: page.locator(`a[href="/analyses/${returningId}"]`),
  })
  await row.getByRole('button', { name: 'Rename' }).click()
  await row.getByLabel('Project name').fill('Returning project renamed')
  await row.getByRole('button', { name: 'Save name' }).click()
  const renamed = page.locator('article').filter({ hasText: 'Returning project renamed' })
  await expect(renamed).toBeVisible()
  await renamed.getByRole('button', { name: 'Delete', exact: true }).click()
  await renamed.getByRole('button', { name: 'Cancel' }).click()
  await expect(renamed).toBeVisible()
  await renamed.getByRole('button', { name: 'Delete', exact: true }).click()
  await renamed.getByRole('button', { name: 'Delete permanently' }).click()
  await expect(renamed).toHaveCount(0)
  await page.getByRole('button', { name: /Account menu/ }).click()
  await page.getByRole('menuitem', { name: 'Account Settings' }).click()
  await expect(page).toHaveURL(/\/account$/)
  await expect(page.getByRole('heading', { name: 'Account settings' })).toBeVisible()
  await page.getByRole('button', { name: /Account menu/ }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in to BriefReady' })).toBeVisible()
})

test('Phase 1 direct demo sign-in persists across refresh', async ({ page }) => {
  await proxyBackend(page)
  await page.goto('/login')
  const demo = page.getByRole('region', { name: 'Demo Credentials' })
  await demo.getByRole('button', { name: 'Explore demo' }).click()
  await expect(page).toHaveURL(/\/workspace$/)
  await page.reload()
  await expect(page.getByText('Demo account', { exact: true }).first()).toBeVisible()
})

test('TEST C: demo credentials fill, demo dashboard, refresh persistence and data isolation', async ({ page, request }) => {
  await proxyBackend(page)
  await page.goto('/login')
  const demo = page.getByRole('region', { name: 'Demo Credentials' })
  await expect(demo).toContainText('judge@briefready.example')
  const authPosts = []
  page.on('request', req => {
    if (req.method() === 'POST' && req.url().includes('/api/auth/')) authPosts.push(req.url())
  })
  await demo.getByRole('button', { name: 'Fill Demo Credentials' }).click()
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue('judge@briefready.example')
  await expect(page.getByLabel('Password', { exact: true })).not.toHaveValue('')
  expect(authPosts).toEqual([])
  const issued = page.waitForResponse('**/api/auth/login')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  const demoSession = await (await issued).json()
  await expect(page).toHaveURL(/\/workspace$/)
  await expect(page.getByText('Demo account', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'NOIR e-commerce' })).toBeVisible()
  await page.getByRole('link', { name: 'NOIR e-commerce' }).click()
  await expect(page.getByRole('heading', { name: 'NOIR e-commerce' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'NOIR e-commerce' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Account menu/ })).toBeVisible()
  await page.getByRole('button', { name: /Account menu/ }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Register with your email' })).toBeVisible()
  expect((await request.get('http://127.0.0.1:8018/api/auth/me', {
    headers: { Authorization: 'Bearer ' + demoSession.token },
  })).status()).toBe(401)
  await page.goto('/login')
  await page.getByRole('button', { name: 'Register with your email' }).click()
  const email = crypto.randomUUID() + '@example.test'
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(crypto.randomUUID())
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Workspace', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'No saved briefs in your workspace yet' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'NOIR e-commerce' })).toHaveCount(0)
})

test('TEST D: unauthenticated visitor browses public sections and returns to intended destination', async ({ page, request }) => {
  const auth = await registerApi(request)
  await proxyBackend(page)
  await page.goto('/')
  const header = page.getByRole('banner')
  const nav = header.getByRole('navigation', { name: 'Main navigation' })
  await expect(nav.getByRole('link', { name: 'Workspace', exact: true })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'How it works', exact: true })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Brief Library', exact: true })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Example brief', exact: true })).toBeVisible()
  await expect(header.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible()
  await expect(header.getByRole('link', { name: 'Sign up', exact: true })).toHaveAttribute('href', '/register')
  await expect(header.locator('.global-header-nav')).toBeVisible()
  await expect(header.locator('details.global-header-explore')).toHaveCount(0)
  await expect(header.getByRole('link', { name: 'How it works', exact: true })).toBeVisible()
  await expect(header.getByRole('link', { name: 'How it works', exact: true })).toHaveAttribute('href', '/#how-it-works')
  await expect(page.getByRole('button', { name: 'Start a brief' })).toBeVisible()
  await nav.getByRole('link', { name: 'Brief Library', exact: true }).click()
  await expect(page).toHaveURL(/\/library$/)
  await header.getByRole('link', { name: 'How it works', exact: true }).click()
  await expect(page).toHaveURL(/\/#how-it-works$/)
  await expect(header.getByRole('link', { name: 'How it works', exact: true })).toHaveAttribute('href', '/#how-it-works')
  await expect(page.locator('#how-it-works')).toBeFocused()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Public examples' })).toBeVisible()
  await page.getByRole('link', { name: 'View example brief' }).click()
  await page.getByRole('button', { name: 'Export brief' }).click()
  await expect(page.getByRole('link', { name: 'Sign in to download PDF' })).toBeVisible()
  await page.getByRole('button', { name: 'Close export' }).click()
  await page.getByRole('link', { name: 'BriefReady home' }).click()
  await page.getByRole('button', { name: 'Start a brief' }).click()
  await expect(page).toHaveURL(/\/login\?next=%2Fnew$/)
  await page.getByLabel('Email', { exact: true }).fill(auth.email)
  await page.getByLabel('Password', { exact: true }).fill(auth.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/new$/)
  await expect(page.getByLabel('Project name')).toBeVisible()
})

test('TEST E: responsive navigation, login, homepage and workspace work on desktop, tablet and mobile', async ({ page, request }, info) => {
  test.setTimeout(240000)
  const widths = [1440, 768, 430, 390, 375, 360, 320]
  const sectionNames = ['Requirements', 'Vague terms', 'Questions', 'Deliverables']
  const capture = async (screen, width) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`${screen}-${width}.png`) })
  }
  const auth = await registerApi(request)
  const created = await request.post('http://127.0.0.1:8018/api/analyse', {
    headers: { Authorization: 'Bearer ' + auth.token },
    data: { project_name: 'Responsive workspace', source_text: 'Build a project gallery.' },
  })
  expect(created.ok()).toBeTruthy()
  const brief = await created.json()
  await proxyBackend(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => localStorage.setItem('briefready-guide-dismissed', '1'))
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await expect(page.getByRole('heading', { name: 'New analysis' })).toBeVisible()
    const banner = page.getByRole('banner')
    const signInLink = banner.getByRole('link', { name: 'Sign in', exact: true })
    await expect(signInLink).toBeVisible()
    if (width <= 900) {
      expect(await signInLink.evaluate(link => !link.closest('#primary-nav'))).toBe(true)
      const toggle = page.getByRole('button', { name: 'Open navigation' })
      await toggle.click()
      await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Brief Library', exact: true })).toBeVisible()
      await expect(page.getByRole('banner').getByRole('link', { name: 'Sign up', exact: true })).toBeVisible()
      await capture('home-menu', width)
      await page.keyboard.press('Escape')
      await expect(toggle).toBeFocused()
      const launcher = banner.getByRole('button', { name: 'Open Abira AI assistant' })
      await launcher.click()
      await expect(page.getByRole('dialog', { name: 'Abira AI assistant' })).toBeVisible()
      await capture('abira', width)
      await page.keyboard.press('Escape')
      await expect(launcher).toBeFocused()
    }
    if (width > 900) await expect(page.getByRole('banner').getByRole('link', { name: 'Sign up', exact: true })).toBeVisible()
    const controls = await page.locator('.mpt-tools button, .mpt-hint').evaluateAll(elements =>
      elements.map(element => {
        const { left, right, top, bottom } = element.getBoundingClientRect()
        return { left, right, top, bottom }
      }))
    expect(controls).toHaveLength(9)
    for (const [index, box] of controls.entries()) {
      expect(box.left).toBeGreaterThanOrEqual(0)
      expect(box.right).toBeLessThanOrEqual(width + 1)
      for (const other of controls.slice(index + 1)) {
        expect(Math.min(box.right, other.right) > Math.max(box.left, other.left) &&
          Math.min(box.bottom, other.bottom) > Math.max(box.top, other.top)).toBe(false)
      }
    }
    await page.screenshot({ path: info.outputPath(`home-${width}.png`) })
    await page.getByRole('button', { name: 'Load example', exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'Client request' })).not.toBeEmpty()
    await page.getByRole('radio', { name: 'Dashboard' }).click()
    await expect(page.getByRole('radio', { name: 'Dashboard' })).toHaveAttribute('aria-checked', 'true')
    await page.getByRole('button', { name: 'Quick scan' }).click()
    await page.getByRole('menuitemradio', { name: /Standard/ }).click()
    await expect(page.getByRole('button', { name: 'Standard' })).toBeVisible()
    await signInLink.click()
    await expect(page).toHaveURL(/\/login$/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Fill Demo Credentials' })).toBeEnabled()
    await page.screenshot({ path: info.outputPath(`login-${width}.png`), mask: [page.locator('.account-demo dd')] })
    for (const [screen, path] of [
      ['register', '/register'],
      ['recovery', '/forgot-password'],
      ['reset', '/reset-password'],
      ['example', '/example'],
    ]) {
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await capture(screen, width)
    }
  }
  await page.goto('/login')
  await loginWithForm(page, auth)
  await expect(page).toHaveURL(/\/workspace$/)
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/workspace', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: 'Workspace', exact: true })).toBeVisible()
    await capture('workspace-hub', width)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await expect(page.getByRole('button', { name: /Account menu/ })).toBeVisible()
    const mainNav = page.getByRole('navigation', { name: 'Main navigation' })
    if (width <= 900) {
      const toggle = page.getByRole('button', { name: 'Open navigation' })
      await expect(toggle).toBeVisible()
      await expect(mainNav.getByRole('link', { name: 'Brief library' })).toBeHidden()
      await toggle.click()
      await expect(mainNav.getByRole('link', { name: 'Brief library' })).toBeVisible()
    } else {
      await expect(mainNav.getByRole('link', { name: 'Brief library' })).toBeVisible()
    }
    await expect(mainNav.getByRole('link', { name: 'Example brief', exact: true })).toBeVisible()
    await expect(mainNav.getByRole('link', { name: 'Workspace', exact: true })).toHaveAttribute('aria-current', 'page')
    const appHeader = page.getByRole('banner')
    await expect(appHeader.getByRole('link', { name: 'Start a Brief', exact: true })).toHaveAttribute('href', '/new')
    await expect(appHeader.getByRole('link', { name: 'Sign up', exact: true })).toHaveCount(0)
    if (width === 390) await page.screenshot({ path: info.outputPath('workspace-menu-390.png') })
    await page.getByRole('button', { name: /Account menu/ }).click()
    const box = await page.locator('.account-dropdown').boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu', { name: 'Account menu' })).toBeHidden()
    await page.getByRole('link', { name: 'Responsive workspace' }).click()
    await expect(page).toHaveURL(new RegExp(brief.analysis_id + '$'))
    await expect(page.getByRole('heading', { name: 'Responsive workspace' })).toBeVisible()
    for (const name of sectionNames) {
      const tab = page.getByRole('navigation', { name: 'Brief sections' }).getByRole('button', { name: new RegExp('^' + name) })
      await tab.click()
      await expect(tab).toHaveAttribute('aria-current', 'page')
      await capture(name.toLowerCase().replace(' ', '-'), width)
    }
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    const attachmentButton = page.getByRole('button', { name: 'Attach files' })
    const chooser = page.waitForEvent('filechooser')
    await attachmentButton.click()
    await (await chooser).setFiles({ name: 'criteria.txt', mimeType: 'text/plain', buffer: Buffer.from('Export a CSV report.') })
    const removeAttachment = page.getByRole('button', { name: 'Remove criteria.txt' })
    await expect(removeAttachment).toBeVisible()
    await removeAttachment.scrollIntoViewIfNeeded()
    await capture('attachment', width)
    await removeAttachment.click()
    await expect(removeAttachment).toHaveCount(0)
    if (width === 320) {
      await page.getByRole('textbox', { name: 'Project name' }).fill('Mobile landing analysis')
      await page.getByRole('textbox', { name: 'Client request' }).fill('Build a project gallery.')
      await page.getByRole('button', { name: 'Analyse request' }).click()
      await expect(page.getByRole('heading', { name: 'Mobile landing analysis' })).toBeVisible()
    }
  }
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    const header = page.getByRole('banner')
    if (width <= 900) await header.getByRole('button', { name: 'Open navigation' }).click()
    await expect(header.getByRole('link', { name: 'Start a Brief', exact: true })).toBeVisible()
    await expect(header.getByRole('button', { name: /Account menu/ })).toBeVisible()
    await expect(header.getByRole('link', { name: 'Sign up', exact: true })).toHaveCount(0)
    await page.screenshot({ path: info.outputPath(`signed-in-home-${width}.png`) })
  }
})

async function checkReviewWidths(page, region, info, name) {
  const originalSize = page.viewportSize()
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const bounds = await region.boundingBox()
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width)
    expect(await region.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    if (width === 390 || width === 1440) {
      await page.screenshot({ path: info.outputPath(`phase-4-${name}-${width}.png`) })
    }
  }
  if (originalSize) await page.setViewportSize(originalSize)
}

test('Scope Time Machine is accessible from an authenticated saved brief', async ({ page, request }, info) => {
  const auth = await registerApi(request)
  const created = await request.post('http://127.0.0.1:8018/api/analyse', {
    headers: { Authorization: 'Bearer ' + auth.token },
    data: { project_name: 'Scope history brief', source_text: 'Build a project gallery.' },
  })
  const brief = await created.json()
  const accepted = await request.patch(`http://127.0.0.1:8018/api/items/${brief.items[0].id}`, {
    headers: { Authorization: 'Bearer ' + auth.token }, data: { user_status: 'accepted' },
  })
  expect(accepted.ok()).toBeTruthy()
  await proxyBackend(page)
  await page.addInitScript(({ token, owner, email }) => {
    localStorage.setItem('briefready.session', token)
    localStorage.setItem('briefready.owner', owner)
    localStorage.setItem('briefready.auth', JSON.stringify({ owner, email, demo: false }))
  }, { token: auth.token, owner: auth.owner, email: auth.email })
  await page.goto(`/analyses/${brief.analysis_id}`)
  await page.getByRole('button', { name: 'Scope Time Machine' }).click()
  const dialog = page.getByRole('dialog', { name: 'Scope Time Machine' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: /Publish approved scope baseline/ }).click()
  await expect(dialog.getByText('Approved scope · version 1')).toBeVisible()
  const updateField = dialog.getByRole('textbox', { name: 'New client message to compare with approved scope' })
  await expect(updateField).toBeFocused()
  await updateField.fill('Add a search widget.')
  let release
  const gate = new Promise(resolve => { release = resolve })
  await page.route('**/scope/submissions', async route => {
    if (route.request().method() === 'POST') await gate
    await route.fallback()
  })
  await dialog.getByRole('button', { name: 'Analyse scope update' }).click()
  try {
    await expect(dialog.getByRole('button', { name: 'Analysing update…' })).toHaveAttribute('aria-busy', 'true')
  } finally {
    release()
  }
  await expect(dialog.getByRole('button', { name: 'Review 1 pending change' })).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'Review proposed changes' })).toBeFocused()
  await dialog.getByRole('button', { name: 'Review 1 pending change' }).click()
  await expect(dialog.getByRole('heading', { name: 'Review proposed changes' })).toBeFocused()
  await checkReviewWidths(page, dialog, info, 'scope')
  await dialog.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(dialog.getByText('Approved scope · version 2')).toBeVisible()
  await dialog.getByText('Approved version timeline (2)').click()
  await expect(dialog.locator('.review-timeline').getByRole('button', { name: 'View v1' })).toBeVisible()
  await dialog.getByLabel('Scope version').selectOption('1')
  await expect(dialog.getByText('Approved scope · version 1')).toBeVisible()
  await expect(dialog.locator('.scope-requirements')).not.toContainText('search widget')
  const response = page.waitForResponse(r => r.url().endsWith('/export.pdf?scope_version=1'))
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download version 1 PDF' }).click()
  expect((await response).status()).toBe(200)
  expect((await download).suggestedFilename()).toBe('scope-history-brief-scope-v1.pdf')
  await dialog.getByRole('button', { name: 'Close Scope Time Machine' }).click()
  await expect(dialog).toHaveCount(0)
})

test('a guest composer carries project name, source and type through sign-in without analysing', async ({ page, request }) => {
  const auth = await registerApi(request)
  await proxyBackend(page)
  const posts = []
  page.on('request', req => { if (req.url().endsWith('/api/analyse')) posts.push(req.method()) })
  await page.goto('/')
  await page.getByLabel('Project name').fill('Guest intake')
  await page.getByRole('textbox', { name: 'Client request', exact: true }).fill('Build a dashboard for weekly reports.')
  await page.getByRole('radio', { name: 'Dashboard' }).click()
  await page.getByRole('button', { name: 'Analyse request' }).click()
  await expect(page).toHaveURL(/\/login\?next=%2Fnew$/)
  expect(posts).toEqual([])
  await loginWithForm(page, auth)
  await expect(page.getByLabel('Project name')).toHaveValue('Guest intake')
  await expect(page.getByRole('textbox', { name: 'Client request', exact: true })).toHaveValue('Build a dashboard for weekly reports.')
  await expect(page.getByRole('radio', { name: 'Dashboard' })).toBeChecked()
})

test('protected navigation waits for restoration and distinguishes offline from expired sessions', async ({ page, request }) => {
  const auth = await registerApi(request)
  await proxyBackend(page)
  await page.goto('/login')
  await loginWithForm(page, auth)
  await expect(page).toHaveURL(/\/workspace$/)
  let complete
  const gate = new Promise(resolve => { complete = resolve })
  const me = '**/api/auth/me'
  const finishMe = async route => {
    await gate
    await route.fulfill({ status: 503, json: { detail: 'Temporarily unavailable' } })
  }
  await page.route(me, finishMe)
  await page.goto('/account?return=1')
  await expect(page.getByText('Restoring your session…')).toBeVisible()
  await expect(page.getByRole('button', { name: /Account menu/ })).toHaveCount(0)
  complete()
  await expect(page.getByRole('alert')).toContainText('couldn’t verify your session')
  await expect(page).toHaveURL(/\/account\?return=1$/)
  await page.unroute(me, finishMe)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('heading', { name: 'Account settings' })).toBeVisible()
  const cors = await page.evaluate(async () => {
    const token = localStorage.getItem('briefready.session')
    const response = await fetch('http://127.0.0.1:8018/api/auth/me', { headers: { Authorization: 'Bearer ' + token } })
    return { status: response.status, cookie: document.cookie, account: await response.json() }
  })
  expect(cors.status).toBe(200)
  expect(cors.cookie).toBe('')
  expect(cors.account.email).toBe(auth.email)

  const token = await page.evaluate(() => localStorage.getItem('briefready.session'))
  expect((await request.post('http://127.0.0.1:8018/api/auth/logout', {
    headers: { Authorization: 'Bearer ' + token },
  })).status()).toBe(204)
  await page.reload()
  await expect(page).toHaveURL(/\/login\?next=%2Faccount%3Freturn%3D1&expired=1$/)
  await loginWithForm(page, auth)
  await expect(page).toHaveURL(/\/account\?return=1$/)
})

test('sign-out synchronizes tabs and a delayed 401 cannot clear another account session', async ({ page, request, context }) => {
  const first = await registerApi(request)
  const second = await registerApi(request)
  await proxyBackend(page)
  await page.goto('/login')
  await loginWithForm(page, first)
  await expect(page).toHaveURL(/\/workspace$/)
  const other = await context.newPage()
  await proxyBackend(other)
  await other.goto('/workspace')
  await expect(other.getByRole('heading', { name: 'Workspace', exact: true })).toBeVisible()
  let release
  const gate = new Promise(resolve => { release = resolve })
  await page.route('**/api/analyses?late=1', async route => {
    await gate
    await route.fulfill({ status: 401, json: { detail: 'Old session' } })
  })
  await page.goto('/')
  await expect(page.getByRole('button', { name: /Account menu/ })).toBeVisible()
  const sent = page.waitForRequest('**/api/analyses?late=1')
  const delayed = page.evaluate(async () => {
    const { request } = await import('/src/services/api.js')
    try { await request('/api/analyses?late=1') } catch (error) { return error.status }
  })
  await sent
  await other.getByRole('button', { name: /Account menu/ }).click()
  const unavailable = route => route.abort('failed')
  await other.route('**/api/auth/logout', unavailable)
  await other.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(other.getByRole('alert')).toHaveText(/Could not sign out/)
  await other.unroute('**/api/auth/logout', unavailable)
  await other.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(other.getByRole('heading', { name: 'Sign in to BriefReady' })).toBeVisible()
  await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in', exact: true })).toBeVisible()
  await loginWithForm(other, second)
  await expect(other).toHaveURL(/\/workspace$/)
  await page.getByRole('button', { name: /Account menu/ }).click()
  await expect(page.getByText(second.email, { exact: true })).toBeVisible()
  release()
  expect(await delayed).toBe(401)
  await expect(page.getByText(second.email, { exact: true })).toBeVisible()
})

test('Misunderstanding Simulator compares options and sends confirmed answers to scope review', async ({ page, request }, info) => {
  const auth = await registerApi(request)
  const headers = { Authorization: 'Bearer ' + auth.token }
  const source = 'Build a modern homepage.'
  const created = await request.post('http://127.0.0.1:8018/api/analyse', {
    headers, data: { project_name: 'Simulator review brief', source_text: source },
  })
  expect(created.ok()).toBeTruthy()
  const brief = await created.json()
  const accepted = await request.patch(`http://127.0.0.1:8018/api/items/${brief.items[0].id}`, {
    headers, data: { user_status: 'accepted' },
  })
  expect(accepted.ok()).toBeTruthy()
  const baseline = await request.post(`http://127.0.0.1:8018/api/analyses/${brief.analysis_id}/scope/versions`, { headers })
  expect(baseline.status()).toBe(201)

  await proxyBackend(page)
  await page.goto(`/analyses/${brief.analysis_id}?view=questions`)
  await loginWithForm(page, auth)
  await page.getByRole('button', { name: 'Compare interpretations' }).click()
  const dialog = page.getByRole('dialog', { name: 'Misunderstanding Simulator' })
  const editorial = dialog.getByRole('article').filter({ hasText: 'Editorial homepage' })
  const interactive = dialog.getByRole('article').filter({ hasText: 'Interactive homepage' })
  await expect(editorial.locator('blockquote')).toHaveText(source)
  await expect(interactive.getByText('Material scope impact')).toBeVisible()
  const [left, right] = await Promise.all([editorial.boundingBox(), interactive.boundingBox()])
  expect(left.x + left.width).toBeLessThan(right.x)
  await checkReviewWidths(page, dialog, info, 'simulator')
  await dialog.getByRole('button', { name: 'Reject all interpretations' }).click()
  await expect(dialog.getByText('All interpretations rejected')).toBeVisible()
  await editorial.getByRole('button', { name: 'Select interpretation', exact: true }).click()
  await expect(editorial.getByRole('button', { name: 'Selected interpretation' })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('button', { name: 'Request clarification' }).click()
  await expect(dialog.getByText('Awaiting client clarification')).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  const [top, bottom] = await Promise.all([editorial.boundingBox(), interactive.boundingBox()])
  expect(top.y + top.height).toBeLessThan(bottom.y)
  await dialog.getByRole('button', { name: 'Go to client answer' }).click()
  await expect(dialog.getByRole('textbox', { name: 'Actual client answer' })).toBeFocused()
  await page.screenshot({ path: info.outputPath('simulator-mobile.png') })
  await dialog.getByRole('textbox', { name: 'Actual client answer' }).fill('Use the existing typography and keep the hero static.')
  await dialog.getByRole('button', { name: 'Record client answer' }).click()
  await expect(dialog.getByText('Client answer recorded')).toBeVisible()
  await dialog.getByRole('button', { name: 'Mark resolved' }).click()
  await expect(dialog.getByText('Ambiguity resolved')).toBeVisible()
  await dialog.getByRole('button', { name: 'Review scope change' }).click()
  const scope = page.getByRole('dialog', { name: 'Scope Time Machine' })
  await expect(scope.getByText('Approved scope · version 1')).toBeVisible()
  await expect(scope.getByText(/recorded client answer clarifies/)).toBeVisible()
  await scope.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(scope.getByText('Approved scope · version 2')).toBeVisible()
  await expect(scope.locator('.scope-requirements')).toContainText('Use the existing typography and keep the hero static.')
})

test('Misunderstanding Simulator card opens ambiguity analysis view and export avoids duplicate deliverables', async ({ page, request }) => {
  const auth = await registerApi(request)
  const headers = { Authorization: 'Bearer ' + auth.token }
  const created = await request.post('http://127.0.0.1:8018/api/analyse', {
    headers,
    data: { project_name: 'Northline ambiguity check', source_text: 'Build a modern homepage.', project_type: 'Website' },
  })
  expect(created.ok()).toBeTruthy()
  const brief = await created.json()

  await proxyBackend(page)
  await page.goto(`/analyses/${brief.analysis_id}`)
  await loginWithForm(page, auth)

  await page.locator('[data-tour="simulator"]').click()
  await expect(page.getByRole('navigation', { name: 'Brief sections' }).getByRole('button', { name: /^Vague terms/ })).toHaveAttribute('aria-current', 'page')
  const dialog = page.getByRole('dialog', { name: 'Misunderstanding Simulator' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('article').filter({ hasText: 'Editorial homepage' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close simulator' }).click()
  await expect(page.getByRole('heading', { name: /Vague terms & ambiguity/ })).toBeVisible()

  await page.getByRole('button', { name: 'Export brief' }).click()
  const preview = page.getByLabel('Markdown preview')
  await expect(preview).toBeVisible()
  const md = await preview.inputValue()
  expect(md).toContain('Project type: Website')
  const deliverableHeadings = md.match(/^## Deliverables \/ .+$/gm) || []
  expect(new Set(deliverableHeadings).size).toBe(deliverableHeadings.length)
})

test('Definition of Done verifies a deliverable and flags it when approved scope changes', async ({ page, request }, info) => {
  const auth = await registerApi(request)
  await proxyBackend(page)
  await page.goto('/login')
  await loginWithForm(page, auth)
  await page.getByRole('banner').getByRole('link', { name: 'Start a Brief', exact: true }).click()
  await page.getByLabel('Project name').fill('Verification brief')
  await page.getByRole('textbox', { name: 'Client request', exact: true }).fill('Display 6 projects on the homepage.')
  await page.getByRole('button', { name: 'Analyse request' }).click()
  await expect(page.getByRole('heading', { name: 'Verification brief' })).toBeVisible()
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await expect(page.getByText('Accepted', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Scope Time Machine', exact: true }).click()
  const scope = page.getByRole('dialog', { name: 'Scope Time Machine' })
  await scope.getByRole('button', { name: 'Publish approved scope baseline' }).click()
  await expect(scope.getByText('Approved scope · version 1')).toBeVisible()
  await scope.getByRole('button', { name: 'Done', exact: true }).click()

  await page.getByRole('navigation', { name: 'Brief sections' }).getByRole('button', { name: /^Deliverables/ }).click()
  const checks = page.getByRole('region', { name: 'Acceptance criteria', exact: true })
  await checks.getByRole('button', { name: 'Generate acceptance criteria' }).click()
  const criterion = checks.getByRole('article').filter({ hasText: 'Homepage project count' })
  await criterion.getByText('Requirement and source evidence').click()
  await expect(criterion.locator('blockquote')).toHaveText('Display 6 projects on the homepage.')
  await criterion.getByRole('button', { name: 'Edit criterion' }).click()
  await criterion.getByLabel('Criterion title').fill('Verify visible project cards')
  await criterion.getByLabel('Verification steps').fill('Open the homepage and count the cards in the project gallery.')
  await criterion.getByRole('button', { name: 'Save criterion' }).click()
  const edited = checks.getByRole('article').filter({ hasText: 'Verify visible project cards' })
  await edited.getByRole('button', { name: 'Approve criterion' }).click()
  await edited.getByRole('button', { name: 'Start verification' }).click()
  await expect(edited.getByRole('button', { name: 'Submit for review' })).toBeDisabled()
  await edited.getByLabel('Evidence label').fill('First browser run')
  await edited.getByLabel('Verification notes').fill('Only five cards were visible.')
  await edited.getByRole('button', { name: 'Attach evidence' }).click()
  await edited.getByRole('button', { name: 'Submit for review' }).click()
  await expect(edited.getByText('Needs Review', { exact: true })).toBeVisible()
  await edited.getByLabel('Review note (required for failure)').scrollIntoViewIfNeeded()
  await checkReviewWidths(page, checks, info, 'definition-of-done')
  await edited.getByLabel('Review note (required for failure)').fill('One project card is missing.')
  await edited.getByRole('button', { name: 'Mark failed' }).click()
  await expect(edited.getByText('Failed', { exact: true })).toBeVisible()
  await edited.getByRole('button', { name: 'Restart verification' }).click()
  await expect(edited.getByRole('button', { name: 'Submit for review' })).toBeDisabled()
  await edited.getByLabel('Evidence label').fill('Second browser run')
  await edited.getByLabel('Verification notes').fill('All six cards were visible.')
  await edited.getByLabel('Evidence link').fill('https://example.test/test-run')
  await edited.getByRole('button', { name: 'Attach evidence' }).click()
  await edited.getByRole('button', { name: 'Submit for review' }).click()
  await edited.getByRole('button', { name: 'Mark passed' }).click()
  await expect(checks.getByText('1 of 1 current criteria passed')).toBeVisible()
  await page.reload()
  await expect(checks.getByText('1 of 1 current criteria passed')).toBeVisible()
  await edited.getByText(/^Review history/).click()
  await expect(edited.getByText('One project card is missing.')).toBeVisible()
  await expect(edited.getByText('Evidence · Second browser run').last()).toBeVisible()

  await page.getByRole('button', { name: 'Scope Time Machine', exact: true }).click()
  await scope.getByLabel('New client message to compare with approved scope').fill('Replace 6 projects with 8 projects.')
  await scope.getByRole('button', { name: 'Analyse scope update' }).click()
  await scope.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(scope.getByText('Approved scope · version 2')).toBeVisible()
  await scope.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(edited.getByText('Re-verification needed')).toBeVisible()
  await expect(edited.getByText('Passed', { exact: true })).toBeVisible()
  await checks.getByRole('button', { name: 'Generate acceptance criteria' }).click()
  const replacement = checks.getByRole('region', { name: 'Current criteria' })
  await expect(replacement.getByText('Exactly 8 project cards appear.')).toBeVisible()
  await expect(replacement.getByText('Not Started', { exact: true })).toBeVisible()
  await expect(checks.getByRole('progressbar', { name: 'Acceptance verification progress' })).toBeVisible()
  for (const width of [320, 360, 375, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `viewport ${width}px`).toBeLessThanOrEqual(width)
    expect(await page.evaluate(() => window.scrollX), `horizontal scroll at ${width}px`).toBe(0)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await replacement.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('acceptance-mobile.png') })
})

test('extraction, Scope Time Machine, Misunderstanding Simulator, and Definition of Done show distinct provider errors and preserve user data', async ({ page, request }) => {
  const auth = await registerApi(request)
  const headers = { Authorization: 'Bearer ' + auth.token }
  const created = await request.post('http://127.0.0.1:8018/api/analyse', {
    headers, data: { project_name: 'Recovery brief', source_text: 'Build a modern homepage.' },
  })
  expect(created.ok()).toBeTruthy()
  const brief = await created.json()
  expect((await request.patch(`http://127.0.0.1:8018/api/items/${brief.items[0].id}`, {
    headers, data: { user_status: 'accepted' },
  })).ok()).toBeTruthy()
  expect((await request.post(`http://127.0.0.1:8018/api/analyses/${brief.analysis_id}/scope/versions`, {
    headers,
  })).status()).toBe(201)

  await proxyBackend(page)
  await page.goto('/login')
  await loginWithForm(page, auth)

  // 1. Extraction failure preserves typed draft and shows rate-limit detail.
  await page.getByRole('banner').getByRole('link', { name: 'Start a Brief', exact: true }).click()
  await page.route('**/contract-test/api/analyse', route => route.fulfill({
    status: 429,
    json: { detail: "Gemini's rate limit or quota was reached. Please try again later." },
  }))
  await page.getByLabel('Project name').fill('Unsaved intake')
  await page.getByRole('textbox', { name: 'Client request', exact: true }).fill('Keep this typed brief intact.')
  await page.getByRole('button', { name: 'Analyse request' }).click()
  await expect(page.getByRole('alert')).toContainText("Gemini's rate limit or quota was reached. Please try again later.")
  await expect(page.getByLabel('Project name')).toHaveValue('Unsaved intake')
  await expect(page.getByRole('textbox', { name: 'Client request', exact: true })).toHaveValue('Keep this typed brief intact.')

  // 2. Scope Time Machine outage preserves typed update and approved scope.
  await page.goto(`/analyses/${brief.analysis_id}`)
  await page.route(`**/contract-test/api/analyses/${brief.analysis_id}/scope/submissions`, async route => {
    if (route.request().method() === 'POST') {
      await route.fulfill({ status: 503, json: { detail: 'Gemini is temporarily unavailable. Please try again later.' } })
    } else {
      await route.fallback()
    }
  })
  await page.getByRole('button', { name: 'Scope Time Machine', exact: true }).click()
  const scope = page.getByRole('dialog', { name: 'Scope Time Machine' })
  await expect(scope.getByText('Approved scope · version 1')).toBeVisible()
  const scopeInput = scope.getByLabel('New client message to compare with approved scope')
  await scopeInput.fill('Preserve this scope update message.')
  await scope.getByRole('button', { name: 'Analyse scope update' }).click()
  await expect(scope.getByRole('alert')).toContainText('Gemini is temporarily unavailable. Please try again later.')
  await expect(scopeInput).toHaveValue('Preserve this scope update message.')
  await expect(scope.getByText('Approved scope · version 1')).toBeVisible()
  await scope.getByRole('button', { name: 'Done', exact: true }).click()

  // 3. Misunderstanding Simulator network error surfaces message without losing brief questions.
  await page.route(`**/contract-test/api/analyses/${brief.analysis_id}/simulations/*/generate`, route => route.fulfill({
    status: 503,
    json: { detail: 'A network error prevented reaching Gemini. Please try again.' },
  }))
  await page.getByRole('navigation', { name: 'Brief sections' }).getByRole('button', { name: /^Questions/ }).click()
  await page.getByRole('button', { name: 'Compare interpretations' }).click()
  const simulator = page.getByRole('dialog', { name: 'Misunderstanding Simulator' })
  await expect(simulator.getByRole('alert')).toContainText('A network error prevented reaching Gemini. Please try again.')
  await simulator.getByRole('button', { name: 'Close simulator' }).click()

  // 4. Definition of Done rate-limit error preserves approved scope state.
  await page.route(`**/contract-test/api/analyses/${brief.analysis_id}/definition-of-done/criteria/generate`, route => route.fulfill({
    status: 429,
    json: { detail: "Gemini's rate limit or quota was reached. Please try again later." },
  }))
  await page.getByRole('navigation', { name: 'Brief sections' }).getByRole('button', { name: /^Deliverables/ }).click()
  const checks = page.getByRole('region', { name: 'Acceptance criteria', exact: true })
  await checks.getByRole('button', { name: 'Generate acceptance criteria' }).click()
  await expect(checks.getByRole('alert')).toContainText("Gemini's rate limit or quota was reached. Please try again later.")
  await expect(checks.getByText('0 of 0 current criteria passed')).toBeVisible()
})

test('intake reports failed attachments and persists combined source and project type', async ({ page, request }, info) => {
  await signIn(page, request)
  await proxyBackend(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/new')
  await page.getByRole('textbox', { name: 'Project name' }).fill('Depot dispatch analytics')
  await page.getByRole('radio', { name: 'Dashboard' }).check()
  await page.getByRole('combobox', { name: 'Analysis depth' }).selectOption('thorough')
  await page.getByRole('textbox', { name: 'Client request' }).fill('Show weekly shipment counts.')
  const picker = page.getByLabel('Choose reference files')
  await picker.setInputFiles({ name: 'diagram.png', mimeType: 'image/png', buffer: Buffer.from('image') })
  await expect(page.getByRole('alert')).toContainText('choose a text PDF, DOCX or TXT file')
  await picker.setInputFiles({ name: 'large.txt', mimeType: 'text/plain', buffer: Buffer.alloc(1000001, 'a') })
  await expect(page.getByRole('alert')).toContainText('up to 1 MB')
  await picker.setInputFiles([
    { name: 'criteria.txt', mimeType: 'text/plain', buffer: Buffer.from('Export late shipments to CSV.') },
    { name: 'handoff.txt', mimeType: 'text/plain', buffer: Buffer.from('Include depot names in the export.') },
    { name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('invalid') },
  ])
  await expect(page.getByRole('list', { name: 'Attached files' }).getByRole('listitem')).toHaveCount(3)
  await page.screenshot({ path: info.outputPath('new-brief-attachments-mobile.png') })
  await page.getByRole('button', { name: 'Analyse request' }).click()
  await expect(page.getByRole('alert')).toContainText('broken.pdf')
  await expect(page).toHaveURL(/\/new$/)
  await page.getByRole('button', { name: 'Remove broken.pdf' }).click()
  let releaseExtraction
  const gate = new Promise(resolve => { releaseExtraction = resolve })
  await page.route('**/contract-test/api/attachments/extract?filename=criteria.txt', async route => {
    await gate
    await route.fallback()
  })
  await page.getByRole('button', { name: 'Analyse request' }).click()
  await expect(page.getByText('Reading attachment 1 of 2…')).toBeVisible()
  releaseExtraction()
  await expect(page.getByRole('heading', { name: 'Depot dispatch analytics' })).toBeVisible()
  const path = new URL(page.url()).pathname
  const response = await page.evaluate(async path => {
    const token = localStorage.getItem('briefready.session')
    return (await fetch('/contract-test/api' + path, { headers: { Authorization: 'Bearer ' + token } })).json()
  }, path)
  expect(response.project_type).toBe('Dashboard')
  expect(response.source_text).toBe('Show weekly shipment counts.\n\n[Attachment 1: criteria.txt]\nExport late shipments to CSV.\n\n[Attachment 2: handoff.txt]\nInclude depot names in the export.')
  expect(response.items.some(item => item.evidence_quote.includes('Export late shipments to CSV.'))).toBe(true)
  await page.reload()
  await expect(page.getByText('Project type: Dashboard')).toBeVisible()
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const launcher = page.getByRole('button', { name: 'Open Abira AI assistant' })
    await launcher.click()
    const chat = page.getByRole('dialog', { name: 'Abira AI assistant' })
    const input = chat.getByRole('textbox', { name: 'Ask Abira a question' })
    await input.fill('Explain my requirements')
    await input.press('Enter')
    await expect(chat.getByText(/Here is what Depot dispatch analytics records/)).toHaveCount(width === 390 ? 1 : 2)
    await expect(chat.getByText(/Here is what Depot dispatch analytics records/).last()).toBeVisible()
    await expect(chat.getByText(/Export late shipments to CSV/).first()).toBeVisible()
    await page.screenshot({ path: info.outputPath(`abira-project-${width}.png`) })
    await page.keyboard.press('Escape')
    await expect(chat).toBeHidden()
  }
})
