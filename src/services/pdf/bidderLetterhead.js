import { concatTransformationMatrix, popGraphicsState, pushGraphicsState, rgb, StandardFonts } from 'pdf-lib'
import { fetchAsset, getBidderCompany, getBidderLogo, getLogoPath, letterheadLogoLayout } from '../../lib/bidderAssets'
import { getDefaultBidderAddress } from '../../lib/bidderAddresses'
import { normalizeBidderSetup } from '../../lib/bidderCompanies'

// Include the faint bottom edge of the old logo artwork.
const legacyHeaderDepth = new Map([
  ['Manpower Requirements.pdf', 150],
  ['After Sales.pdf', 111],
  ['Warranty.pdf', 107],
  ['TABBING.pdf', 114],
])

function openHeaderArea(page, depth, replace) {
  const rotation = ((page.getRotation().angle % 360) + 360) % 360
  if (!replace) {
    // Extend the visual top without moving the original content or annotations.
    for (const [box, setBox] of [[page.getMediaBox(), page.setMediaBox], [page.getCropBox(), page.setCropBox]]) {
      const { x, y, width, height } = box
      if (rotation === 90) setBox.call(page, x - depth, y, width + depth, height)
      else if (rotation === 180) setBox.call(page, x, y - depth, width, height + depth)
      else if (rotation === 270) setBox.call(page, x, y, width + depth, height)
      else setBox.call(page, x, y, width, height + depth)
    }
  }

  const { x, y, width, height } = page.getCropBox()
  const matrix = {
    0: [1, 0, 0, 1, x, y],
    90: [0, 1, -1, 0, x + width, y],
    180: [-1, 0, 0, -1, x + width, y + height],
    270: [0, -1, 1, 0, x, y + height],
  }[rotation]
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...matrix))
  return rotation % 180 === 0 ? { width, height } : { width: height, height: width }
}

export async function applyMegaplutoLetterhead(
  document,
  setup,
  sections = [{ pages: document.getPages() }],
  leadingPageCount = 0,
) {
  const company = getBidderCompany(setup)
  if (company.id !== 'MEGA_PLUTO') return document

  const response = await fetchAsset(getLogoPath(company.id))
  const image = await document.embedPng(await response.arrayBuffer())
  const bold = await document.embedFont(StandardFonts.HelveticaBold)
  const regular = await document.embedFont(StandardFonts.Helvetica)
  const lines = [
    { text: 'MEGAPLUTO', font: bold, size: 21, baseline: 55.5, color: rgb(0x14 / 255, 0x5b / 255, 0x45 / 255) },
    { text: 'ELECTRICAL SUPPLY & HARDWARE MATERIALS TRADING', font: bold, size: 16.4, baseline: 73.5, color: rgb(0xb4 / 255, 0x9a / 255, 0x53 / 255) },
    { text: 'Business Address: ' + company.address, font: regular, size: 10.5, baseline: 87.5, color: rgb(.12, .12, .12) },
    { text: 'Email Address: ' + company.email + '   |   Mobile Number: ' + company.phone, font: regular, size: 10.5, baseline: 100, color: rgb(.12, .12, .12) },
  ]
  const logoHeight = 94
  const logoWidth = logoHeight * image.width / image.height
  const logoCenter = 66
  const gap = 11
  const textWidth = Math.max(...lines.map(({ text, font, size }) => font.widthOfTextAtSize(text, size)))
  const groupWidth = logoWidth + gap + textWidth
  const leadingPages = new Set(document.getPages().slice(0, leadingPageCount))

  for (const { pages, template, staticPages = false } of sections) {
    const legacyDepth = legacyHeaderDepth.get(template)
    for (const [index, page] of pages.entries()) {
      const required = leadingPages.has(page)
      if (staticPages && !required) continue
      if (index > 0 && !required) {
        if (legacyDepth === undefined) continue
        const { width, height } = openHeaderArea(page, legacyDepth, true)
        page.drawRectangle({ x: 0, y: height - legacyDepth, width, height: legacyDepth, color: rgb(1, 1, 1) })
        page.pushOperators(popGraphicsState())
        continue
      }

      const crop = page.getCropBox()
      const visualWidth = page.getRotation().angle % 180 === 0 ? crop.width : crop.height
      const scale = Math.min(staticPages ? 0.6 : legacyDepth ? 1 : 1.15, visualWidth / 612)
      const depth = legacyDepth ?? 114 * scale
      const keepPageSize = staticPages && page.getRotation().angle === 0 && crop.x === 0 && crop.y === 0
      if (keepPageSize) {
        const contentScale = (crop.height - depth) / crop.height
        page.scaleContent(contentScale, contentScale)
        page.scaleAnnotations(contentScale, contentScale)
        if (!page.node.Annots()?.size()) page.translateContent(crop.width * (1 - contentScale) / 2, 0)
      }
      const replace = keepPageSize || legacyDepth !== undefined
      const { width, height } = openHeaderArea(page, depth, replace)
      const groupX = (width - groupWidth * scale) / 2
      const textX = groupX + (logoWidth + gap) * scale

      if (replace) {
        page.drawRectangle({ x: 0, y: height - depth, width, height: depth, color: rgb(1, 1, 1) })
      }
      page.drawImage(image, {
        x: groupX, y: height - (logoCenter + logoHeight / 2) * scale,
        width: logoWidth * scale, height: logoHeight * scale,
      })
      for (const { text, font, size, baseline, color } of lines) {
        page.drawText(text, { x: textX, y: height - baseline * scale, size: size * scale, font, color })
      }
      page.pushOperators(popGraphicsState())
    }
  }
  return document
}

export async function applyBidderLetterhead(document, page, setup, geometry, suppliedLogo) {
  setup = normalizeBidderSetup(setup)
  const company = getBidderCompany(setup)
  // Replace the old company title while retaining the existing logo/contact lines.
  if (company.id === 'mikata') {
    const text = geometry.text
    const font = await document.embedFont(StandardFonts.TimesRomanBold)
    let size = text.size ?? 22
    while (size > 6 && font.widthOfTextAtSize(company.name, size) > text.width) size -= .25
    page.drawRectangle({ x: text.x, y: text.y - 4,
      width: text.width, height: (text.size ?? 22) + 8, color: rgb(1, 1, 1) })
    page.drawText(company.name, { x: text.x, y: text.y, size, font, color: rgb(0, 0, 0) })
    return
  }
  if (company.id === 'MEGA_PLUTO') return

  const logo = suppliedLogo ?? await getBidderLogo(setup)
  const image = logo.type === 'jpg' ? await document.embedJpg(logo.data) : await document.embedPng(logo.data)
  const bold = await document.embedFont(StandardFonts.TimesRomanBold)
  const italic = await document.embedFont(StandardFonts.HelveticaBoldOblique)
  page.drawRectangle({ ...geometry.box, color: rgb(1, 1, 1) })
  if (company.id === 'manotech') {
    const slot = geometry.logo
    const layout = letterheadLogoLayout(logo, { ...slot, top: page.getHeight() - slot.y - slot.height })
    page.drawImage(image, { x: layout.x, y: page.getHeight() - layout.top - layout.height,
      width: layout.width, height: layout.height })
    page.drawLine({ start: { x: layout.separatorX, y: page.getHeight() - layout.separatorTop },
      end: { x: layout.separatorX, y: page.getHeight() - layout.separatorTop - layout.separatorHeight },
      thickness: .7, color: rgb(.4, .4, .4) })
    const font = await document.embedFont(StandardFonts.HelveticaBold)
    const address = String(setup.businessAddress ?? setup.companyAddress ?? company.address ?? '').trim().toUpperCase()
    const x = layout.separatorX + 12, available = page.getWidth() - x - 24
    let size = 11
    while (size > 6 && font.widthOfTextAtSize(address, size) > available) size -= .1
    if (address) page.drawText(address, { x, y: page.getHeight() - layout.separatorTop - layout.separatorHeight / 2 - size * .35,
      size, font, color: rgb(0, 0, 0) })
    return
  }
  const slot = geometry.logo, ratio = Math.min(slot.width / image.width, slot.height / image.height)
  const width = image.width * ratio, height = image.height * ratio
  page.drawImage(image, { x: slot.x + (slot.width - width) / 2, y: slot.y + (slot.height - height) / 2, width, height })
  const draw = (value, font, x, y, start, maxWidth) => {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim()
    if (!text) return
    let size = start
    while (size > 5 && font.widthOfTextAtSize(text, size) > maxWidth) size -= 0.25
    page.drawText(text, { x, y, font, size, color: rgb(0, 0, 0) })
  }
  const text = geometry.text
  if (company.id === 'builtech') {
    const top = page.getHeight() - slot.y - slot.height
    const layout = letterheadLogoLayout(logo, { x: slot.x, top, width: slot.width, height: slot.height })
    // Clear the full previous letterhead, including its original logo area.
    page.drawRectangle({ x: geometry.box.x, y: page.getHeight() - top - 84,
      width: page.getWidth() - geometry.box.x - 12, height: 90, color: rgb(1,1,1) })
    page.drawImage(image, { x: layout.x, y: page.getHeight() - layout.top - layout.height,
      width: layout.width, height: layout.height })
    const registration = 'PCAB Registered No. ' + company.pcabRegistration
    const registrationWidth = italic.widthOfTextAtSize(registration, 8.5)
    draw(registration, italic, slot.x + (170 - registrationWidth) / 2, page.getHeight() - top - 82, 8.5, 170)
    const x = slot.x + 180, width = page.getWidth() - x - 24
    const address = String(setup.businessAddress ?? setup.companyAddress ?? '').trim()
    const office = address && address.toUpperCase() !== getDefaultBidderAddress('builtech').toUpperCase()
      ? address : company.headerAddress
    draw('CDO Office: ' + office, italic, x, page.getHeight() - top - 42, 9, width)
    draw('Iligan Office: ' + (setup.additionalOffice || company.additionalOffice), italic, x, page.getHeight() - top - 57, 9, width)
    draw('Mobile No.: ' + (setup.phone || company.phone) + '  Email: ' + (setup.email || company.email), italic, x, page.getHeight() - top - 72, 9, width)
    return
  }
  draw(setup.bidderName || company.name, bold, text.x, text.y, text.size ?? 22, text.width)
  draw(setup.businessAddress || setup.companyAddress, italic, text.x, text.addressY, 10, text.width)
  draw(setup.phone ?? company.phone, italic, text.x, text.phoneY ?? text.addressY - 12, 9, text.width)
  draw(setup.email ?? company.email, italic, text.x, text.emailY ?? text.addressY - 23, 9, text.width)
}
