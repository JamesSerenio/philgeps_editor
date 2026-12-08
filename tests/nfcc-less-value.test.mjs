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
      [undefined, '0.00', '9,110,805.00'],
      ['1,000.50', '1,000.50', '9,109,804.50'],
    ]) {
      const url = await generateNfccPreview({
        bidderId: 'mega-pluto', projectTitle: 'TEST PROJECT', referenceNumber: 'TEST',
        financials: { outstandingContracts: less },
      })
      try {
        const fragments = (await readPdfLayout(url, 'NFCC')).flatMap(page => page.fragments.map(part => part.str))
        for (const amount of ['1,107,562.00', '500,175.00', '607,387.00', '9,110,805.00', displayed]) {
          assert.ok(fragments.includes(amount), amount)
        }
        const finalRow = fragments.lastIndexOf('Computed NFCC')
        assert.equal(fragments[finalRow + 1], computed)
      } finally { URL.revokeObjectURL(url) }
    }
  } finally { globalThis.fetch = originalFetch; await server.close() }
})
