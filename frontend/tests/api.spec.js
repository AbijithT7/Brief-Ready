import { expect, test } from '@playwright/test'
import { evidenceRange, vagueRange } from '../src/utils/review'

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
  await page.route('**/contract-test/api/**', async route => {
    const req = route.request()
    const path = new URL(req.url()).pathname.replace('/contract-test', '')
    requests.push([req.method(), path])
    if (path === '/api/analyse') {
      expect(req.method()).toBe('POST')
      expect(req.postDataJSON()).toEqual({ project_name: 'Client portal', source_text: source })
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
    throw new Error('Unexpected request ' + path)
  })
  await page.goto('/')
  await expect(page.getByText('API mode')).toHaveCount(0)
  await page.getByLabel('Project name').fill('Client portal')
  await page.getByRole('textbox', { name: 'Client request', exact: true }).fill(source)
  await page.getByRole('button', { name: 'Analyse request' }).click()
  await expect(page.getByRole('button', { name: 'Opening brief…' })).toBeDisabled()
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
  await expect(page.getByRole('status')).toHaveText('Loading brief…')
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
  await page.route('**/contract-test/api/**', async route => {
    const url = route.request().url().replace(/http:\/\/127\.0\.0\.1:5186\/contract-test/, 'http://127.0.0.1:8018')
    const response = await route.fetch({ url })
    await route.fulfill({ response })
  })
  const before = await (await request.get('http://127.0.0.1:8018/api/analyses')).json()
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
  const after = await (await request.get('http://127.0.0.1:8018/api/analyses')).json()
  expect(after.length).toBe(before.length)
})


test('complete workflow persists through the real database', async ({page}) => {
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

test('stage 1 persistence: deleted deliverables stay dismissed and clarifications remain structured in real DB', async ({ page }) => {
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
