import { hasReferenceNumber } from '../../lib/referenceNumber.js'
import { applyBidderLetterhead } from './bidderLetterhead'
import { documentBidderName } from '../../lib/bidderCompanies'
import { getBidderCompany, getBidderLogo } from '../../lib/bidderAssets'
import { getTemplatePath, fetchAsset } from '../../lib/bidderAssets'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { parseProjectDate } from '../../lib/projectFormatters'
import { wrapText } from './pdfHelpers'

export function formatTabbingDeadline(value) {
  const date = parseProjectDate(value)
  if (!date) throw new Error('Closing / Deadline is required for the TABBING cover.')
  const day = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', month: 'long', day: 'numeric', year: 'numeric' }).format(date).toUpperCase()
  return day
}

export async function generateTabbingPreview(data = {}) {
  const deadline = formatTabbingDeadline(data.closingDate ?? data.closing_date)
  const response = await fetchAsset(getTemplatePath("TABBING.pdf", data))
  if (!response.ok) throw new Error('Unable to load TABBING.pdf.')
  const template = await PDFDocument.load(await response.arrayBuffer())
  const document = await PDFDocument.create()
  const bold = await document.embedFont(StandardFonts.TimesRomanBold)
  const clean = value => String(value ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
  const coverTitleSize = 27.6
  const coverTitleLeading = 35.5
  const coverTitleLines = wrapText(clean(data.projectTitle), bold, coverTitleSize, 506)
  const extraTitleSpace = Math.max(0, coverTitleLines.length - 3) * coverTitleLeading
  // Page 3 has the consistent centered layout used by every envelope cover.
  for (let index = 0; index < template.getPageCount(); index++) {
    const sourceIndex = index < 8 ? 2 : index
    if (extraTitleSpace) {
      const source = template.getPage(sourceIndex)
      const { width, height } = source.getSize()
      const cut = height - 490
      const [upper, lower] = await document.embedPages([source, source], [
        { left: 0, bottom: cut, right: width, top: height },
        { left: 0, bottom: 0, right: width, top: cut },
      ])
      const page = document.addPage([width, height + extraTitleSpace])
      page.drawPage(upper, { x: 0, y: cut + extraTitleSpace })
      page.drawPage(lower, { x: 0, y: 0 })
    } else {
      const [page] = await document.copyPages(template, [sourceIndex])
      document.addPage(page)
    }
  }
  const regular = await document.embedFont(StandardFonts.TimesRoman)
  const office = await document.embedFont(StandardFonts.HelveticaBoldOblique)
  const white = rgb(1, 1, 1), red = rgb(1, 0, 0)
  const company = getBidderCompany(data)
  const logo = company.id === 'mikata' ? null : await getBidderLogo(data)
  const coverLabels = [
    ['TECHNICAL', 'ORIGINAL COPY'], ['TECHNICAL', 'COPY 1'], ['TECHNICAL', 'COPY 2'],
    ['FINANCIAL', 'COPY 1'], ['FINANCIAL', 'COPY 2'], ['FINANCIAL', 'ORIGINAL COPY'],
    ['TECHNICAL', 'ENVELOPE'], ['FINANCIAL', 'ENVELOPE'],
  ]
  for (const [index, page] of document.getPages().entries()) {
    const height = page.getHeight()
    const erase = (x, top, width, boxHeight) => page.drawRectangle({ x, y: height - top - boxHeight, width, height: boxHeight, color: white })
    const draw = (value, x, baseline, width, size, { centered = false, maxLines = 1, leading = 13.8, font = bold, color = rgb(0, 0, 0) } = {}) => {
      const text = clean(value)
      let lines = wrapText(text, font, size, width)
      while (size > 6 && (lines.length > maxLines || lines.some(line => font.widthOfTextAtSize(line, size) > width))) {
        size -= 0.25
        lines = wrapText(text, font, size, width)
      }
      lines.forEach((line, index) => page.drawText(line, { x: centered ? x + (width - font.widthOfTextAtSize(line, size)) / 2 : x,
        y: height - baseline - index * leading, size, font, color }))
    }
    await applyBidderLetterhead(document, page, data, {
      box: { x: 34, y: height - 108, width: 542, height: 86 },
      logo: { x: 43.45, y: height - 25.8 - 86.95, width: 104.19, height: 86.95 },
      text: { x: 152.47, y: height - 55.7, addressY: height - 75.62, width: 414, size: 25.92 },
    }, logo)
    if (!['builtech', 'manotech', 'MEGA_PLUTO'].includes(company.id)) {
      erase(151, 29, 420, 34)
      draw(documentBidderName(data), 152.47, 55.7, 414, 25.92)
      erase(154, 65, 417, 14)
      draw((company.id === 'mikata' ? 'CDO Office: ' : 'Office: ') + clean(data.businessAddress), 155.59, 75.62, 412, 9.12, { font: office })
    }
    const headerSize = 12
    const headerLeading = 13.8
    const headerRows = [
      ['NAME OF THE PROCURING ENTITY', data.procuringEntity, 191.09],
      ['PROJECT TITLE', data.projectTitle, 218.47],
      ...(hasReferenceNumber(data.referenceNumber) ? [['REFERENCE NUMBER', data.referenceNumber, 259.27]] : []),
    ]
    let nextBaseline = 191.09
    const header = headerRows.map(([label, value, originalBaseline]) => {
      const lines = wrapText(clean(value), bold, headerSize, 285)
      const baseline = Math.max(originalBaseline, nextBaseline)
      const lastBaseline = baseline + Math.max(0, lines.length - 1) * headerLeading
      nextBaseline = lastBaseline + 18
      return { label, lines, baseline, lastBaseline }
    })
    const headerShift = Math.max(0, header.at(-1).lastBaseline - 315)
    erase(34, 177 - headerShift, 543, 141 + headerShift)
    for (const { label, lines, baseline } of header) {
      const y = height - baseline + headerShift
      page.drawText(label, { x: 34.824, y, size: headerSize, font: regular })
      page.drawText(':', { x: 251.14, y, size: headerSize, font: regular })
      lines.forEach((line, index) => page.drawText(line, {
        x: 287.16, y: y - index * headerLeading, size: headerSize, font: bold, color: red,
      }))
    }
    erase(34, 349, 532, 110)
    coverTitleLines.forEach((line, lineIndex) => page.drawText(line, {
      x: 45 + (506 - bold.widthOfTextAtSize(line, coverTitleSize)) / 2,
      y: height - 375.72 - lineIndex * coverTitleLeading,
      size: coverTitleSize, font: bold,
    }))
    if (coverLabels[index]) {
      // Repaint the label box so every copy has identical borders and spacing.
      const box = { x: 92, top: 517 + extraTitleSpace, width: 408, height: 110 }
      erase(88, 513 + extraTitleSpace, 417, 119)
      for (let strip = 0; strip < box.height; strip++) {
        const shade = 0.94 - 0.19 * strip / (box.height - 1)
        page.drawRectangle({ x: box.x, y: height - box.top - strip - 1, width: box.width, height: 1,
          color: rgb(shade, shade, shade) })
      }
      page.drawRectangle({ x: box.x, y: height - box.top - box.height, width: box.width, height: box.height,
        borderColor: rgb(0, 0, 0), borderWidth: 0.6 })
      draw(coverLabels[index][0], box.x + 8, 565.13 + extraTitleSpace, box.width - 16, 36, { centered: true })
      draw(coverLabels[index][1], box.x + 8, 610.13 + extraTitleSpace, box.width - 16, 36, { centered: true })
    }
    erase(34, 721 + extraTitleSpace, 532, 54)
    draw(data.procuringEntity, 45, 737.98 + extraTitleSpace, 506, 19.92, { centered: true, maxLines: 2, leading: 23.27 })
    erase(34, 810 + extraTitleSpace, 532, 31)
    draw(deadline, 34, 828.24 + extraTitleSpace, 532, 19.92, { centered: true, color: red })
  }
  return URL.createObjectURL(new Blob([await document.save()], { type: 'application/pdf' }))
}
