import { ImageRun, LineRuleType, Paragraph, TextWrappingType } from 'docx'
import { PDFDocument } from 'pdf-lib'
import { getBidderCompany, getBidderLogo } from '../../lib/bidderAssets'
import { specialPowerOfAttorneyFilename } from '../../lib/projectDocuments'
import { applyMegaplutoLetterhead } from '../pdf/bidderLetterhead'
import { generateSecretaryCertificatePreview } from '../pdf/secretarysCertificatePdf'
import { templateWord } from './templateWord'

export async function secretarysCertificateWord(options = {}) {
  let document = options.document ?? {
    name: 'SECRETARYS_CERTIFICATE.pdf',
    generate: () => generateSecretaryCertificatePreview(options.setup),
  }
  if (getBidderCompany(options.setup).id === 'MEGA_PLUTO') {
    const logo = await getBidderLogo(options.setup)
    const source = document.generate
    document = {
      name: specialPowerOfAttorneyFilename,
      async generate() {
        const url = await source()
        try {
          const pdf = await PDFDocument.load(await (await fetch(url)).arrayBuffer())
          await applyMegaplutoLetterhead(pdf, options.setup)
          return URL.createObjectURL(new Blob([await pdf.save()], { type: 'application/pdf' }))
        } finally {
          URL.revokeObjectURL(url)
        }
      },
    }
    return templateWord({ ...options, document }, 20, {
      tables: false,
      exactLineSpacing: true,
      positionedGaps: true,
      rightAllowance: 20,
      pageChildren(page, index) {
        if (index !== 0) return []
        const scale = Math.min(1.15, page.width / 612)
        const height = 94 * scale
        const width = height * logo.width / logo.height
        const title = page.fragments.find(part => part.str.trim() === 'MEGAPLUTO')
        return [new Paragraph({
          spacing: { before: 0, after: 0, line: 1, lineRule: LineRuleType.EXACT },
          children: [new ImageRun({
            type: logo.type,
            data: logo.data,
            transformation: { width: width * 96 / 72, height: height * 96 / 72 },
            floating: {
              horizontalPosition: { relative: 'page', offset: Math.round((title ? title.x - width - 11 * scale : 24) * 12700) },
              verticalPosition: { relative: 'page', offset: Math.round(19 * scale * 12700) },
              wrap: { type: TextWrappingType.NONE },
            },
          })],
        })]
      },
    })
  }
  return templateWord({ ...options, document }, 20, {
    tables: false,
    paragraphStyle: 'SecretarysCertificate',
    exactLineSpacing: true,
    positionedGaps: true,
    preserveBlankLines: true,
    rightAllowance: 20,
    preparePage(page) {
      // The PDF signature rule has no adjacent text on its baseline.
      // Keep it as editable underscores; blank-space underlines disappear in the preview.
      for (const rule of page.lines) {
        const width = rule.x2 - rule.x1
        if (Math.abs(rule.y1 - rule.y2) > 0.1 || width < 80) continue
        if (page.fragments.some(part => Math.abs(part.y - rule.y1) < 5)) continue
        const size = 10
        page.fragments.push({
          str: '_'.repeat(Math.round(width / (size * 0.5))),
          x: rule.x1, y: rule.y1 - 1,
          top: rule.y1 - 8, bottom: rule.y1 + 2,
          width, size, font: 'Times New Roman',
          bold: false, italics: false, underline: false, color: '000000',
        })
      }
    },
  })
}
