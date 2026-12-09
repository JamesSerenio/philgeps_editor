import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import 'pdfjs-dist/legacy/build/pdf.mjs'
import { createServer } from 'vite'

test('NFCC Less Value updates the visible deduction and subtracts from computed NFCC', async () => {
  const server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, options) => typeof url === 'string' && url.startsWith('/pdf/')
    ? new Response(await fs.readFile(path.join('public', decodeURIComponent(url)))) : originalFetch(url, options)
  try {
    const { generateNfccPreview } = await server.ssrLoadModule('/src/services/pdf/nfccPdf.js')
    const { readPdfLayout } = await server.ssrLoadModule('/src/services/word/pdfLayout.js')
    const { GlobalWorkerOptions } = await import('pdfjs-dist')
    GlobalWorkerOptions.workerSrc = pathToFileURL(path.resolve('node_modules/pdfjs-dist/build/pdf.worker.min.mjs')).href
    for (const [less, expected] of [['1,000,000.50', '27,123,019.50'], ['0', '28,123,020.00'], ['30,000,000', '-1,876,980.00']]) {
      const url = await generateNfccPreview({ bidderId: 'mikata', projectTitle: 'TEST PROJECT', referenceNumber: 'TEST',
        financials: { outstandingContracts: less }, submittedBy: 'TEST PERSON', date: '2026-11-30' })
      try {
        const text = (await readPdfLayout(url, 'NFCC')).flatMap(page => page.fragments.map(part => part.str)).join(' ')
        assert.ok(text.includes(expected), 'Computed NFCC: ' + expected)
        assert.ok(text.includes(Number(less.replaceAll(',', '')).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })))
      } finally { URL.revokeObjectURL(url) }
    }
    for (const [less, displayed, computed] of [
      [undefined, '0.00', '13,614,975.00'],
      ['1,000.50', '1,000.50', '13,613,974.50'],
    ]) {
      const url = await generateNfccPreview({
        bidderId: 'mega-pluto', projectTitle: 'TEST PROJECT', referenceNumber: 'TEST',
        procuringEntity: 'TEST ENTITY', date: '2026-12-09',
        financials: { outstandingContracts: less },
      })
      try {
        const [page] = await readPdfLayout(url, 'NFCC')
        assert.ok(page.fragments.some(part => part.str === 'Sole Proprietor'))
        assert.ok(page.fragments.every(part => part.str !== 'Proprietor'))
        const text = page.fragments.map(part => part.str).join(' ')
        for (const amount of ['1,107,562.00', '907,840.00', '500,175.00', '175.00', '607,387.00', '907,665.00']) {
          assert.ok(text.includes(amount), amount)
        }
        assert.ok(text.includes(`NFCC = P13,614,975.00 – P${displayed} = P${computed}`))
        assert.equal(text.includes('No ongoing contracts'), !less)
        const header = page.fragments.filter(part => part.y < 225)
        for (const label of ['DATE', 'NAME OF THE PROCURING ENTITY', 'PROJECT TITLE', 'REFERENCE NUMBER', 'CONTRACTOR', 'ADDRESS', ':']) {
          assert.ok(header.some(part => part.str === label && part.color === '000000'), label)
        }
        for (const value of ['NET FINANCIAL CONTRACTING CAPACITY (NFCC)', 'TEST PROJECT', 'TEST ENTITY', 'TEST', 'December 09, 2026', 'Kihare, Tankulan, Manolo Fortich, Bukidnon, 8703']) {
          assert.ok(header.some(part => part.str === value && /^d[89]0000$/i.test(part.color)), value)
        }
        if (!less) {
          const withoutRef = await generateNfccPreview({
            bidderId: 'mega-pluto', projectTitle: 'TEST PROJECT', referenceNumber: ' ',
            businessAddress: 'Updated Business Address',
          })
          try {
            const [compact] = await readPdfLayout(withoutRef, 'NFCC')
            const y = (layout, label) => layout.fragments.find(part => part.str === label)?.y
            assert.equal(y(compact, 'REFERENCE NUMBER'), undefined)
            assert.ok(compact.fragments.some(part => part.str === 'Updated Business Address'))
            assert.ok(Math.abs(y(compact, 'PROJECT TITLE') - y(page, 'PROJECT TITLE')) < 0.01)
            for (const label of ['CONTRACTOR', 'ADDRESS', '1. Total Assets']) {
              assert.ok(Math.abs(y(page, label) - y(compact, label) - 41.1) < 0.01, label)
            }
          } finally { URL.revokeObjectURL(withoutRef) }
        }
      } finally { URL.revokeObjectURL(url) }
    }
  } finally { globalThis.fetch = originalFetch; await server.close() }
})
