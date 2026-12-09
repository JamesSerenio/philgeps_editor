import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { PDFDocument } from 'pdf-lib'
import { Document, Packer } from 'docx'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { selectBidder } from '../src/lib/bidderAddresses.js'
import { documentBidderName, normalizeBidderSetup, MEGA_PLUTO_DISPLAY_NAME } from '../src/lib/bidderCompanies.js'
import { restoreBidderVariants } from '../src/lib/bidderProfiles.js'
const server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
after(() => server.close())
const assets = await server.ssrLoadModule('/src/lib/bidderAssets.js')
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex')

test('Mega Pluto manpower uses its default roster and honors saved entries', async () => {
  const { fillBuiltechTable } = await server.ssrLoadModule('/src/services/pdf/builtechDataPdf.js')
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const roster = [
    'Jane Lyza R. Cleopas', 'Sole Proprietor',
    'Engr. Patrick June Y. Dedel', 'Project Manager',
    'Patrick Marco P. Dedel', 'Assistant Project Manager',
    'Carlos Rafael A. Jamilo', 'Liaison',
    'Jho Ann Q. Cleopas', 'Liaison',
    'James M. Serenio', 'Information Technologist',
    'Janmark Cleopas', 'Technician',
    'Aldwin Dipasupil', 'Technician',
    'Jose Ramos', 'Technician',
  ]
  for (const manpower of [undefined, 'Custom Person|Custom Position']) {
    const document = await PDFDocument.create()
    document.addPage([612, 792])
    await fillBuiltechTable(document, { bidderId: 'mega-pluto', manpower }, 'manpower')
    const loading = getDocument({ data: await document.save(), useSystemFonts: true })
    try {
      const pdf = await loading.promise
      const { items } = await (await pdf.getPage(1)).getTextContent()
      const staff = items.filter(item => item.str.trim() && [142, 365].includes(item.transform[4]))
      assert.deepEqual(staff.map(item => item.str), manpower ? ['Custom Person', 'Custom Position'] : roster)
    } finally {
      await loading.destroy()
    }
  }
})

test('all 20 converted Mega Pluto templates preserve source geometry and hashes', () => {
  const audit = JSON.parse(fs.readFileSync('docs/mega-pluto-template-conversion.json', 'utf8'))
  assert.equal(audit.length, 20)
  for (const entry of audit) {
    assert.equal(hash(entry.source), entry.sourceSha256)
    assert.equal(hash(entry.output), entry.sha256)
    const filename = entry.source.replace('public/pdf/templates/MIKATA_CORPORATION/', '').replace('MIKATA CORPORATION - ', '')
    assert.ok(assets.getTemplatePath(filename, 'mega-pluto').startsWith('/pdf/templates/MEGA_PLUTO/'))
  }
  assert.ok(assets.getLogoPath('mega-pluto').endsWith('/MEGA_PLUTO-logo-transparent.png'))
  assert.throws(() => assets.getTemplatePath('missing.pdf', 'mega-pluto'), /Missing Megapluto Electrical Supply & Hardware Materials Trading template/)
  assert.deepEqual(assets.getMissingBidderAssets('mega-pluto'), [])
})

test('Mega Pluto Generate resolves all seven static documents in A4', async () => {
  const { getBidPackageDocuments } = await server.ssrLoadModule('/src/services/pdf/fullBidPackagePdf.js')
  const documents = getBidPackageDocuments({ setup: { bidderId: 'mega-pluto' } })
  const staticDocuments = documents.filter(entry => entry.path?.startsWith('/pdf/static/MEGA_PLUTO/'))
  assert.equal(staticDocuments.length, 7)
  const permit = documents.find(entry => entry.wordSection === 3)
  assert.ok(staticDocuments.includes(permit))
  assert.match(permit.name, /Permit/)
  for (const entry of staticDocuments) {
    entry.validate()
    const pdf = await PDFDocument.load(fs.readFileSync('public' + decodeURIComponent(entry.path)))
    if (entry === permit) assert.equal(pdf.getPageCount(), 2)
    for (const page of pdf.getPages()) {
      assert.ok(Math.abs(page.getWidth() - 595.28) < 0.01, entry.name)
      assert.ok(Math.abs(page.getHeight() - 841.89) < 0.01, entry.name)
    }
  }
})

test('legacy company identifiers, profiles, addresses, variants and certificate ownership migrate without data loss', () => {
  for (const id of ['mega-pluto', 'MEGA_PLUTO', 'MEGA PLUTO', 'MEGAPLUTO', MEGA_PLUTO_DISPLAY_NAME]) {
    const saved = { bidderId: id, bidderName: id, businessAddress: 'Saved address',
      bidderProfiles: { [id]: { submittedBy: 'Saved representative' } },
      bidderBusinessAddresses: { [id]: 'Saved address' },
      bidderTemplateVariants: { [id]: { omnibus: 'initao_lgu' } },
      certificateUploads: { 'SEC Registration Certificate.pdf': { bidderId: id, dataUrl: 'data:application/pdf;base64,JVBERg==' } } }
    const setup = normalizeBidderSetup(saved)
    assert.equal(setup.bidderId, 'MEGA_PLUTO')
    assert.equal(setup.bidderName, MEGA_PLUTO_DISPLAY_NAME)
    assert.equal(setup.bidderProfiles.MEGA_PLUTO.submittedBy, 'Saved representative')
    assert.equal(setup.bidderBusinessAddresses.MEGA_PLUTO, 'Saved address')
    assert.equal(setup.bidderTemplateVariants.MEGA_PLUTO.omnibus, 'initao_lgu')
    assert.equal(setup.certificateUploads['SEC Registration Certificate.pdf'].bidderId, 'MEGA_PLUTO')
    assert.equal(saved.bidderId, id)
    assert.equal(assets.getTemplatePath('TABLE OF CONTENTS.pdf', saved), assets.getTemplatePath('TABLE OF CONTENTS.pdf', setup))
    assert.equal(assets.getStaticDocumentPath(saved, 'SEC Registration Certificate.pdf'), 'data:application/pdf;base64,JVBERg==')
    assert.equal(documentBidderName(saved), MEGA_PLUTO_DISPLAY_NAME)
  }
  const other = { bidderId: 'manotech', bidderName: 'MANOTECH', bidderProfiles: { 'mega-pluto': { submittedBy: 'Saved representative' } },
    bidderBusinessAddresses: { 'mega-pluto': 'Saved office' }, bidderTemplateVariants: { 'mega-pluto': { omnibus: 'initao_lgu', bidSecurity: 'with_table' } } }
  const selected = selectBidder(other, 'MEGA_PLUTO')
  assert.equal(selected.submittedBy, 'Saved representative')
  assert.equal(selected.businessAddress, 'Saved office')
  const restored = restoreBidderVariants(other, selected, {}, {})
  assert.equal(restored.omnibus.templateVariant, 'initao_lgu')
  assert.equal(restored.bidSecurity.templateVariant, 'with_table')
})

test('Mega Pluto profile, legal name, custom address and variants survive company switching and serialization', async () => {
  let setup = { bidderId: 'mikata', bidderName: 'MIKATA CORPORATION', businessAddress: 'OTHER ADDRESS',
    submittedBy: 'OTHER PERSON', corporateSecretaryName: 'OTHER OFFICER', financials: { currentAssets: 100 } }
  let restored = restoreBidderVariants(setup, selectBidder(setup, 'MEGA PLUTO'), { templateVariant: 'initao_lgu' }, { templateVariant: 'initao_lgu' })
  setup = restored.setup
  assert.equal(setup.submittedBy, '')
  assert.equal(setup.corporateSecretaryName, '')
  assert.deepEqual(setup.financials, {})
  assert.equal(setup.businessAddress, 'Kihare, Tankulan, Manolo Fortich, Bukidnon, 8703')
  assert.equal(restored.omnibus.templateVariant, 'initao_lgu')
  setup = { ...setup, registeredBusinessName: 'TEST REGISTERED MEGA PLUTO', submittedBy: 'TEST OWN PERSON',
    businessAddress: 'TEST CUSTOM ADDRESS', phone: 'TEST PHONE', financials: { currentAssets: 500, multiplier: 10 } }
  assert.equal(documentBidderName(setup), 'TEST REGISTERED MEGA PLUTO')
  restored = restoreBidderVariants(setup, selectBidder(setup, 'MANOTECH'), restored.bidSecurity, restored.omnibus)
  const { copyEditorItems } = await server.ssrLoadModule('/src/services/editorStateService.js')
  const stored = JSON.parse(JSON.stringify(copyEditorItems({ documentSetup: restored.setup }, 'bid_security')))
  const own = selectBidder(stored.documentSetup, 'MEGA PLUTO')
  assert.equal(own.registeredBusinessName, 'TEST REGISTERED MEGA PLUTO')
  assert.equal(own.phone, 'TEST PHONE')
  assert.equal(own.businessAddress, 'TEST CUSTOM ADDRESS')
  assert.equal(own.financials.multiplier, 10)
  assert.equal(selectBidder(own, 'MIKATA CORPORATION').submittedBy, 'OTHER PERSON')
})

test('Mega Pluto has no sample contracts and uses its supplied SPA in section 20', async () => {
  const { getSlccEntry } = await server.ssrLoadModule('/src/services/pdf/slccPdf.js')
  assert.deepEqual(getSlccEntry({ bidderId: 'mega-pluto' }), {})
  const { getBidPackageDocuments } = await server.ssrLoadModule('/src/services/pdf/fullBidPackagePdf.js')
  for (const omnibusVariant of ['old_default', 'initao_lgu']) {
    const entries = bidderId => getBidPackageDocuments({ setup: { bidderId, referenceNumber: 'TEST' }, omnibusVariant }).filter(d => d.wordSection !== 'slccSupporting')
    const mikata = entries('mikata')
    const megaPluto = entries('mega-pluto')
    assert.equal(megaPluto.find(d => d.wordSection === 20).name, 'Special Power of Attorney.pdf')
    assert.equal(mikata.find(d => d.wordSection === 20).name, "SECRETARY'S CERTIFICATE.pdf")
    assert.equal(megaPluto.find(d => d.wordSection === 2).name, 'DTI Business Name Registration.pdf')
    assert.equal(mikata.find(d => d.wordSection === 2).name, 'SEC Registration Certificate.pdf')
    const names = documents => documents.filter(d => ![2, 20].includes(d.wordSection)).map(d => [d.name, d.wordSection])
    assert.deepEqual(names(megaPluto), names(mikata))
  }
  const { applyMegaplutoLetterhead } = await server.ssrLoadModule('/src/services/pdf/bidderLetterhead.js')
  const setup = { bidderId: 'mega-pluto' }
  const entry = getBidPackageDocuments({ setup }).find(d => d.wordSection === 20)
  const originalFetch = globalThis.fetch
  const originalImage = globalThis.Image
  globalThis.fetch = async (url, options) => typeof url === 'string' && /^\/(pdf|images)\//.test(url)
    ? new Response(fs.readFileSync('public' + decodeURIComponent(url.split('?')[0])))
    : originalFetch(url, options)
  let url
  try {
    url = await entry.generate()
    const bytes = Buffer.from(await (await fetch(url)).arrayBuffer())
    const pdf = await PDFDocument.load(bytes)
    const originalHeight = pdf.getPage(0).getHeight()
    await applyMegaplutoLetterhead(pdf, setup)
    assert.equal(pdf.getPageCount(), 2)
    assert.ok(pdf.getPage(0).getHeight() > originalHeight)
    assert.equal(pdf.getPage(1).getHeight(), originalHeight)

    const packagePdf = await PDFDocument.create()
    const pages = Array.from({ length: 10 }, () => packagePdf.addPage([595.28, 841.89]))
    pages.forEach(page => page.drawText('Page content'))
    await applyMegaplutoLetterhead(packagePdf, setup, [
      { pages: pages.slice(0, 2), template: 'TABBING.pdf' },
      { pages: pages.slice(2), staticPages: true },
    ], 9)
    const { getDocument, OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const { GlobalWorkerOptions } = await import('pdfjs-dist')
    GlobalWorkerOptions.workerSrc = pathToFileURL(path.resolve('node_modules/pdfjs-dist/build/pdf.worker.min.mjs')).href
    const { readPdfLayout } = await server.ssrLoadModule('/src/services/word/pdfLayout.js')
    const { generateBidSecurityPreview } = await server.ssrLoadModule('/src/services/pdf/bidSecurityPdf.js')
    const { generateOmnibusPreview } = await server.ssrLoadModule('/src/services/pdf/omnibusPdf.js')
    for (const [generate, variant] of [
      [generateBidSecurityPreview, 'without_table'],
      [generateBidSecurityPreview, 'with_table'],
      [generateOmnibusPreview, 'old_default'],
      [generateOmnibusPreview, 'initao_lgu'],
    ]) {
      const declaration = await generate({
        ...setup, templateVariant: variant, date: '2026-12-06', bidderName: MEGA_PLUTO_DISPLAY_NAME,
        submittedBy: 'Test Representative', projectTitle: 'Test Project',
        identityDocumentType: 'Passport',
      })
      try {
        const layout = await readPdfLayout(declaration, 'Declaration')
        const text = layout.flatMap(page => page.fragments.map(part => part.str)).join(' ')
        assert.match(text, /IN WITNESS WHEREOF.{0,100}____ day of ______ 2026/)
        assert.match(text, /December 06, 2026/)
        if (generate === generateOmnibusPreview) {
          assert.match(text, /SUBSCRIBED AND SWORN to before me this _____ day of ______ 2026/)
          assert.match(text, /WITNESS MY HAND AND SEAL this ___ day of ______ 2026/)
          assert.match(text, /As the authorized representative of/)
          for (const phrase of ['I am the authorized representative of', 'As the authorized representative of']) {
            const fragments = layout.flatMap(page => page.fragments)
            const lead = fragments.find(part => part.str.includes(phrase))
            assert.ok(lead, phrase)
            assert.ok(fragments.some(part => part.bold && part.str.startsWith('Megapluto') &&
              Math.abs(part.y - lead.y) < 0.01 && part.x > lead.x), phrase)
          }
          assert.match(text, /proprietor’s spouse|proprietor's spouse/)
          assert.match(text, /duly notarized Special Power of Attorney/)
          assert.doesNotMatch(text, /controlling stockholders|General Information Sheet|Secretary's Certificate/)
        }
        if (variant !== 'with_table') {
          assert.match(text, /\bPassport\b/)
          assert.doesNotMatch(text, /National ID/)
        }
      } finally { URL.revokeObjectURL(declaration) }
    }
    const title = '27KL0006 Construction of Multi-Purpose Building at Brgy. Linangkayan (Covered Court), Naawan, Misamis Oriental'
    const titledEntry = getBidPackageDocuments({ setup: { ...setup, projectTitle: title } }).find(d => d.wordSection === 20)
    const titledUrl = await titledEntry.generate()
    try {
      for (const spaUrl of [url, titledUrl]) {
        const [first, signature] = await readPdfLayout(spaUrl, 'Special Power of Attorney')
        assert.ok(first.fragments.some(part => part.str.includes('the sole proprietor of')))
        assert.ok(signature.fragments.some(part => part.str === 'Sole Proprietor'))
        assert.ok(signature.fragments.every(part => part.str !== 'Proprietor'))
        const authorization = first.fragments.filter(part => part.y >= 279 && part.y <= 345)
        assert.ok(authorization.some(part => part.str.includes('attorneys-in-fact')))
        assert.ok(authorization.every(part => !/_{3,}/.test(part.str)))
        if (spaUrl === titledUrl) {
          const titleLines = authorization.filter(part => part.bold && (part.x > 350 || part.y > 280))
          assert.equal(titleLines.map(part => part.str).join(' '), title)
          const lead = authorization.find(part => part.str.includes('for the project entitled'))
          assert.ok(Math.abs(titleLines[0].y - lead.y) < 0.01)
          assert.ok(titleLines[0].x > lead.x + lead.width)
          assert.ok(titleLines.every(part => part.size === 12))
          assert.ok(Math.abs(titleLines[1].y - titleLines[0].y - 20.28) < 0.01)
          const lastTitleLine = titleLines.at(-1)
          const clauseStart = authorization.find(part => part.str.startsWith('and authorize'))
          assert.ok(Math.abs(clauseStart.y - lastTitleLine.y) < 0.01)
          assert.ok(clauseStart.x > lastTitleLine.x + lastTitleLine.width)
          assert.equal(first.fragments.filter(part => part.str.startsWith('To participate')).length, 1)
        }
      }
    } finally { URL.revokeObjectURL(titledUrl) }
    const loading = getDocument({ data: await packagePdf.save(), useSystemFonts: true })
    try {
      const result = await loading.promise
      for (let index = 1; index <= 10; index++) {
        const page = await result.getPage(index)
        assert.equal((await page.getTextContent()).items.some(item => item.str === 'MEGAPLUTO'), index <= 9)
        assert.equal((await page.getOperatorList()).fnArray.includes(OPS.paintImageXObject), index <= 9)
        assert.ok(Math.abs(page.getViewport({ scale: 1 }).height - 841.89) < 0.01)
      }
    } finally { await loading.destroy() }

    const logo = fs.readFileSync('public' + decodeURIComponent(assets.getLogoPath(setup)))
    globalThis.Image = class {
      set src(_) {
        this.naturalWidth = logo.readUInt32BE(16)
        this.naturalHeight = logo.readUInt32BE(20)
        this.onload()
      }
    }
    await import('pdfjs-dist/legacy/build/pdf.mjs')
    const { secretarysCertificateWord } = await server.ssrLoadModule('/src/services/word/secretarysCertificateWord.js')
    const sections = await secretarysCertificateWord({ setup: { ...setup, projectTitle: title }, document: titledEntry })
    assert.equal(sections.length, 2)
    assert.ok((await Packer.toBuffer(new Document({ sections }))).length > 1000)
  } finally {
    globalThis.fetch = originalFetch
    globalThis.Image = originalImage
    if (url) URL.revokeObjectURL(url)
  }
})
