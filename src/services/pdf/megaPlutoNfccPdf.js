import { StandardFonts, rgb } from 'pdf-lib'
import { documentBidderName, MEGA_PLUTO_ADDRESS } from '../../lib/bidderCompanies'
import { formatLongDate } from '../../lib/documentSetup'
import { megaPlutoNfccDefaults } from '../../lib/nfccDefaults'
import { clean, wrapText } from './pdfHelpers'

export async function fillMegaPlutoNfcc(pdf, project) {
  const page = pdf.getPage(0)
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const titleFont = await pdf.embedFont(StandardFonts.TimesRomanBold)
  const red = rgb(0.85, 0, 0)
  const black = rgb(0, 0, 0)
  const erase = (x, y, width, height) => page.drawRectangle({ x, y, width, height, color: rgb(1, 1, 1) })
  const draw = (text, x, y, size, font, color = black) => page.drawText(text, { x, y, size, font, color })
  const center = page.getWidth() / 2
  const centered = (text, y, size, font, color = black) =>
    draw(text, center - font.widthOfTextAtSize(text, size) / 2, y, size, font, color)

  function fitHeaderValue(value, maxLines) {
    let size = 10.1
    let lines = wrapText(value, bold, size, 279)
    while (lines.length > maxLines) {
      size *= 0.95
      lines = wrapText(value, bold, size, 279)
    }
    return { size, lines }
  }

  const reference = clean(project.referenceNumber)
  const projectTitle = clean(project.projectTitle)
  const title = fitHeaderValue(projectTitle, 3)
  const titleBaseline = 721.2
  const contractorBaseline = 659.7
  const bodyShift = reference ? 0
    : titleBaseline - Math.max(0, title.lines.length - 1) * 13.2 - 20.4 - contractorBaseline

  erase(58, 610, 484, 200)
  centered('NET FINANCIAL CONTRACTING CAPACITY (NFCC)', 792 - bodyShift, 13.9, titleFont, red)
  const address = clean(project.businessAddress ?? project.companyAddress) || MEGA_PLUTO_ADDRESS
  const rows = [
    ['DATE', formatLongDate(project.date), 762.2 - bodyShift, 1],
    ['NAME OF THE PROCURING ENTITY', clean(project.procuringEntity).toUpperCase(), 741.6 - bodyShift, 1],
    ['PROJECT TITLE', projectTitle, titleBaseline - bodyShift, 3],
    ['REFERENCE NUMBER', reference, 680.1, 1],
    ['CONTRACTOR', documentBidderName(project).toUpperCase(), contractorBaseline, 2],
    ['ADDRESS', address, 626.1, 1],
  ]
  for (const [label, value, y, maxLines] of rows) {
    if (label === 'REFERENCE NUMBER' && !value) continue
    draw(label, 60, y, 10.1, regular)
    draw(':', 244.2, y, 10.1, regular)
    const { size, lines } = label === 'PROJECT TITLE' ? title : fitHeaderValue(value, maxLines)
    for (const [index, line] of lines.entries()) {
      draw(line, 256.2, y - index * 13.2, Math.min(size, 279 * size / bold.widthOfTextAtSize(line, size)), bold, red)
    }
  }

  function amount(key) {
    const input = clean(project.financials?.[key] ?? project.nfcc?.[key])
    const number = input ? Number(input.replace(/,/g, '')) : megaPlutoNfccDefaults[key]
    if (!Number.isFinite(number) || number < 0) throw new Error('Enter a valid non-negative NFCC amount.')
    return Math.round(number * 100)
  }
  const totalAssets = amount('totalAssets')
  const assets = amount('currentAssets')
  const totalLiabilities = amount('totalLiabilities')
  const liabilities = amount('currentLiabilities')
  const deduction = amount('outstandingContracts')
  const multiplier = Number(project.financials?.multiplier ?? project.nfcc?.multiplier ?? project.multiplier ?? 15)
  if (!Number.isFinite(multiplier) || multiplier <= 0) throw new Error('NFCC multiplier must be a positive number.')
  const workingCapital = assets - liabilities
  const capacity = Math.round(workingCapital * multiplier)
  const format = cents => (cents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const values = [totalAssets, assets, totalLiabilities, liabilities, totalAssets - totalLiabilities, workingCapital]
  for (const [index, y] of [520.5, 495, 469.8, 444.4, 418.9, 393.7].entries()) {
    erase(335, y - 4, 166, 17)
    const value = format(values[index])
    draw(value, 495.1 - bold.widthOfTextAtSize(value, 11), y, 11, bold)
  }

  erase(78, 297, 460, 52)
  draw(`NFCC = [(Current assets – Current liabilities) × ${multiplier}] – Outstanding contract value`, 79.9, 337.1, 11, bold)
  if (deduction === 0) {
    draw('No ongoing contracts or awarded contracts awaiting commencement overlap with this', 79.9, 315.7, 11, regular)
  }
  const note = `${deduction === 0 ? 'project. ' : ''}The outstanding contract value is ₱${format(deduction)}.`
  const computation = `(₱${format(assets)} – ₱${format(liabilities)}) × ${multiplier} = ₱${format(workingCapital)} × ${multiplier} = ₱${format(capacity)}`
  const result = `NFCC = ₱${format(capacity)} – ₱${format(deduction)} = ₱${format(capacity - deduction)}`
  erase(60, 222, 475, 45)

  // The standard Helvetica fonts do not encode ₱. Draw its crossbars over P.
  function moneyLine(text, y, size, font, left) {
    const printable = text.replaceAll('₱', 'P')
    size = Math.min(size, 475 * size / font.widthOfTextAtSize(printable, size))
    const x = left ?? center - font.widthOfTextAtSize(printable, size) / 2
    draw(printable, x, y, size, font)
    for (const match of text.matchAll(/₱/g)) {
      const start = x + font.widthOfTextAtSize(printable.slice(0, match.index), size)
      for (const offset of [0.38, 0.48]) {
        const lineY = y + size * offset
        page.drawLine({ start: { x: start, y: lineY }, end: { x: start + size * 0.55, y: lineY }, thickness: 0.35, color: black })
      }
    }
  }
  moneyLine(note, deduction === 0 ? 302.5 : 315.7, 11, regular, 79.9)
  moneyLine(computation, 253.5, 11.5, regular)
  moneyLine(result, 230.7, 13.9, bold)
  erase(265, 76, 65, 15)
  centered('Sole Proprietor', 80.2, 10.6, regular)
  if (bodyShift) page.translateContent(0, bodyShift)
}
