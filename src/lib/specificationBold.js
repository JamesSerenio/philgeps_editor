function boldFlags(line) {
  return Array.from({ length: line.text.length }, (_, index) =>
    line.bold === true || Boolean(line.boldRanges?.some(([start, end]) => start <= index && index < end)))
}

function boldRanges(flags) {
  const ranges = []
  flags.forEach((bold, index) => {
    if (!bold) return
    if (flags[index - 1]) ranges.at(-1)[1] = index + 1
    else ranges.push([index, index + 1])
  })
  return ranges
}

export function toggleSpecificationBold(line, start, end) {
  if (start == null || end == null || start === end) return { bold: !line.bold, boldRanges: [] }
  const flags = boldFlags(line)
  flags.fill(!flags.slice(start, end).every(Boolean), start, end)
  return { bold: false, boldRanges: boldRanges(flags) }
}

export function editSpecificationText(line, text) {
  if (!line.boldRanges?.length || line.text === text) return { text }
  let start = 0
  let oldEnd = line.text.length
  let newEnd = text.length
  while (start < oldEnd && start < newEnd && line.text[start] === text[start]) start++
  while (oldEnd > start && newEnd > start && line.text[oldEnd - 1] === text[newEnd - 1]) {
    oldEnd--
    newEnd--
  }
  const flags = boldFlags(line)
  flags.splice(start, oldEnd - start, ...Array(newEnd - start).fill(Boolean(flags[start - 1] && flags[start])))
  return { text, boldRanges: boldRanges(flags) }
}

export function wrapBoldSpecification(line, maxWidth, measure, sanitize = value => value) {
  const flags = boldFlags(line)
  const rows = []
  let offset = 0
  for (const paragraph of line.text.split('\n')) {
    let runs = []
    let width = 0
    const pushRow = last => {
      rows.push({ text: runs.map(run => run.text).join(''), runs, last })
      runs = []
      width = 0
    }
    const append = parts => {
      for (const part of parts) {
        if (runs.at(-1)?.bold === part.bold) runs.at(-1).text += part.text
        else runs.push({ ...part })
        width += measure(part.text, part.bold)
      }
    }
    const makeRuns = (text, start) => {
      const parts = []
      for (let index = 0; index < text.length; index++) {
        const bold = flags[offset + start + index] ?? false
        const char = sanitize(text[index])
        if (parts.at(-1)?.bold === bold) parts.at(-1).text += char
        else parts.push({ text: char, bold })
      }
      return parts
    }
    for (const word of paragraph.matchAll(/\S+/g)) {
      const parts = makeRuns(word[0], word.index)
      const space = { text: ' ', bold: flags[offset + word.index - 1] ?? false }
      const wordWidth = parts.reduce((total, part) => total + measure(part.text, part.bold), 0)
      if (runs.length && width + measure(space.text, space.bold) + wordWidth > maxWidth) pushRow(false)
      if (runs.length) append([space])
      if (wordWidth <= maxWidth) append(parts)
      else {
        for (const part of parts) {
          for (const char of part.text) {
            if (runs.length && width + measure(char, part.bold) > maxWidth) pushRow(false)
            append([{ text: char, bold: part.bold }])
          }
        }
      }
    }
    pushRow(true)
    offset += paragraph.length + 1
  }
  return rows
}
