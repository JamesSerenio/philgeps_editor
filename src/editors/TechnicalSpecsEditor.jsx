
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { quantityUnitLayout, quantityUnitLayouts } from '../lib/quantityUnitLayout'
import { mergeTechnicalItems, specificationAlignment, specificationAlignments } from '../lib/technicalSpecs'
import { editSpecificationText, toggleSpecificationBold } from '../lib/specificationBold'

// ==========================================
// AVAILABLE SYMBOLS
// ==========================================

const MARKERS = [
  { value: '', label: 'None' },
  { value: '•', label: '•' },
  { value: '○', label: '○' },
  { value: '■', label: '■' },
  { value: '➢', label: '➢' },
  { value: '✓', label: '✓' },
]

// ==========================================
// SEARCHABLE / EDITABLE UNITS
// ==========================================

const UNITS = [
  'unit', 'units', 'set', 'sets',
  'pc', 'pcs', 'piece', 'pieces',
  'lot', 'pair', 'roll', 'sheet',
  'box', 'boxes', 'pack', 'box/pack',
  'bag', 'bags', 'bd.ft',
  'm', 'mm', 'cm', 'km',
  'sq.m', 'm²', 'cu.m', 'm³',
  'lm', 'l', 'ml', 'gal',
  'kg', 'g', 'mg', 'lb', 'ton',
  'hour', 'hours', 'day', 'days',
  'month', 'months',
]

// ==========================================
// STYLES
// ==========================================

const inputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: 8,
  fontSize: 12,
  border: '1px solid #ccd8d1',
  borderRadius: 6,
  background: '#fff',
  color: '#111827',
}

const buttonStyle = {
  padding: '6px 9px',
  fontSize: 11,
  border: '1px solid #c5d9cf',
  borderRadius: 6,
  background: '#f7fbf8',
  color: '#11593b',
  cursor: 'pointer',
}

const labelStyle = {
  display: 'block',
  fontSize: 11,
  color: '#31554a',
  margin: '8px 0 4px',
}

// ==========================================
// UNIQUE ID
// ==========================================

function makeId() {
  return (
    globalThis.crypto?.randomUUID?.() ||
    `id_${Date.now()}_${Math.random().toString(36).slice(2)}`
  )
}

// ==========================================
// NORMALIZE SPECIFICATION LINE
// ==========================================

function normalizeLine(
  line,
  lineIndex,
  itemIndex
) {
  const source =
    typeof line === 'string'
      ? { text: line }
      : (line || {})

  const rawText = String(
    source.text ??
    source.specification ??
    ''
  )

  const match = rawText.match(
    /^\s*([•○■➢✓])\s*/u
  )

  return {
    ...source,

    id: String(
      source.id ||
      `line_${itemIndex}_${lineIndex}`
    ),

    marker: String(
      source.marker ??
      match?.[1] ??
      ''
    ),

    text:
      source.marker == null && match
        ? rawText.slice(match[0].length)
        : rawText,

    compliance: String(
      source.compliance ?? 'COMPLY'
    ),

    // BOLD STATE
    bold: source.bold === true,
    alignment: specificationAlignment(source.alignment),
  }
}

function SpecificationBoldOverlay({ line, inputs }) {
  const overlayRef = useRef(null)
  useLayoutEffect(() => {
    const input = inputs.current[line.id]
    const overlay = overlayRef.current
    if (!input || !overlay) return

    function syncScroll() {
      overlay.scrollTop = input.scrollTop
      overlay.scrollLeft = input.scrollLeft
    }
    function syncLayout() {
      const style = getComputedStyle(input)
      Object.assign(overlay.style, {
        top: `${input.offsetTop + input.clientTop}px`,
        left: `${input.offsetLeft + input.clientLeft}px`,
        width: `${input.clientWidth}px`,
        height: `${input.clientHeight}px`,
        padding: style.padding,
        font: style.font,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
        textAlign: style.textAlign,
      })
      syncScroll()
    }
    syncLayout()
    const observer = new ResizeObserver(syncLayout)
    observer.observe(input)
    input.addEventListener('scroll', syncScroll)
    return () => {
      observer.disconnect()
      input.removeEventListener('scroll', syncScroll)
    }
  }, [inputs, line.id, line.text, line.alignment])

  let cursor = 0
  return (
    <div ref={overlayRef} aria-hidden="true" className="spec-bold-overlay">
      {line.boldRanges.map(([start, end]) => {
        const plain = line.text.slice(cursor, start)
        cursor = end
        return <span key={start}>{plain}<strong>{line.text.slice(start, end)}</strong></span>
      })}
      {line.text.slice(cursor)}
      {line.text.endsWith('\n') && '\u200b'}
    </div>
  )
}

// ==========================================
// NORMALIZE SPECIFICATION ITEM
// ==========================================

function normalizeItem(item, itemIndex) {
  const source = item || {}

  const sourceLines =
    Array.isArray(source.specificationLines)
      ? source.specificationLines
      : Array.isArray(source.lines)
        ? source.lines
        : Array.isArray(source.specifications)
          ? source.specifications
          : typeof source.specification === 'string'
            ? source.specification.split('\n')
            : []

  const specificationLines = (
    sourceLines.length
      ? sourceLines
      : ['']
  ).map(
    (line, index) =>
      normalizeLine(
        line,
        index,
        itemIndex
      )
  )

  return {
    ...source,

    id: String(
      source.id ||
      `item_${itemIndex + 1}`
    ),

    itemNo: String(itemIndex + 1),

    qty: String(source.qty ?? ''),

    unit: String(source.unit ?? ''),

    selectedMarker: String(
      source.selectedMarker ??
      specificationLines.at(-1)?.marker ??
      ''
    ),

    specificationLines,
  }
}

// ==========================================
// MAIN TECHNICAL SPECS EDITOR
// ==========================================

export default function TechnicalSpecsEditor({
  value = [],
  onChange,
  onSave,
  compact = false,
  project = {},
  onLayoutChange,
  onDefaultAlignmentChange,
}) {
  const layout = quantityUnitLayout(project.qtyUnitLayout)
  const defaultAlignment = specificationAlignment(project.technicalDefaultAlignment)
  const [mergeFrom, setMergeFrom] = useState('1')
  const [mergeThrough, setMergeThrough] = useState('2')
  const [undoMerge, setUndoMerge] = useState(null)
  const listId = useId().replace(/:/g, '_')

  const inputs = useRef({})

  const pendingFocus = useRef(null)

  // ========================================
  // CURRENT ITEMS
  // ========================================

  const items = useMemo(() => {
    const source =
      Array.isArray(value) && value.length
        ? value
        : [{}]

    return source.map(normalizeItem)
  }, [value])

  // ========================================
  // AUTOMATIC FOCUS ON NEXT LINE
  // ========================================

  useLayoutEffect(() => {
    const id = pendingFocus.current

    if (!id) return

    const target = inputs.current[id]

    if (!target) return

    target.focus()

    target.setSelectionRange(0, 0)

    target.scrollIntoView({
      block: 'nearest',
      behavior: 'auto',
    })

    pendingFocus.current = null
  }, [items])

  // ========================================
  // APPLY ALL CHANGES
  // ========================================

  function apply(nextItems) {
    setUndoMerge(null)
    onChange?.(
      nextItems.map((item, index) => ({
        ...item,

        itemNo: String(index + 1),

        qty: String(item.qty ?? ''),

        unit: String(item.unit ?? ''),

        specificationLines:
          item.specificationLines.map(
            (line) => ({
              ...line,

              text: String(line.text ?? ''),

              marker: String(
                line.marker ?? ''
              ),

              compliance: String(
                line.compliance ?? 'COMPLY'
              ),

              // SEND BOLD TO SAVING SYSTEM
              bold: line.bold === true,
            })
          ),
      }))
    )
  }

  function alignAllItems(alignment) {
    apply(items.map(item => ({
      ...item,
      specificationLines: item.specificationLines.map(line => ({ ...line, alignment })),
    })))
    onDefaultAlignmentChange?.(alignment)
  }

  // ========================================
  // UPDATE ITEM
  // ========================================

  function updateItem(
    itemIndex,
    changes
  ) {
    apply(
      items.map((item, index) =>
        index === itemIndex
          ? {
              ...item,
              ...changes,
            }
          : item
      )
    )
  }

  // ========================================
  // UPDATE SPECIFICATION LINE
  // ========================================

  function updateLine(
    itemIndex,
    lineIndex,
    changes
  ) {
    const item = items[itemIndex]

    if (!item) return

    updateItem(itemIndex, {
      specificationLines:
        item.specificationLines.map(
          (line, index) =>
            index === lineIndex
              ? {
                  ...line,
                  ...changes,
                }
              : line
        ),
    })
  }

  // ========================================
  // ADD LINE UNDER SAME ITEM
  // ========================================

  function addLine(
    itemIndex,
    afterIndex,
    marker
  ) {
    const item = items[itemIndex]

    if (!item) return

    const id = makeId()

    const specificationLines = [
      ...item.specificationLines,
    ]

    specificationLines.splice(
      afterIndex + 1,
      0,
      {
        id,
        text: '',

        marker: String(
          marker ??
          item.selectedMarker ??
          ''
        ),

        compliance: 'COMPLY',
        alignment: defaultAlignment,

        // NEW LINE STARTS NORMAL
        bold: false,
      }
    )

    pendingFocus.current = id

    updateItem(itemIndex, {
      specificationLines,
    })
  }

  // ========================================
  // REMOVE LINE
  // ========================================

  function removeLine(
    itemIndex,
    lineIndex
  ) {
    const item = items[itemIndex]

    if (!item) return

    let specificationLines =
      item.specificationLines.filter(
        (_, index) =>
          index !== lineIndex
      )

    if (!specificationLines.length) {
      specificationLines = [
        {
          id: makeId(),
          text: '',
          marker: '',
          compliance: 'COMPLY',
          alignment: defaultAlignment,
          bold: false,
        },
      ]
    }

    updateItem(itemIndex, {
      specificationLines,
    })
  }

  // ========================================
  // SELECT SYMBOL
  // ========================================

  function chooseMarker(
    itemIndex,
    marker
  ) {
    const item = items[itemIndex]

    if (!item) return

    const specificationLines = [
      ...item.specificationLines,
    ]

    const lastIndex =
      specificationLines.length - 1

    const lastLine =
      specificationLines[lastIndex]

    // If the last line contains text,
    // automatically create a new line.

    if (lastLine.text.trim()) {
      const id = makeId()

      specificationLines.push({
        id,
        text: '',
        marker,
        compliance: 'COMPLY',
        alignment: defaultAlignment,
        bold: false,
      })

      pendingFocus.current = id
    } else {
      specificationLines[lastIndex] = {
        ...lastLine,
        marker,
      }

      pendingFocus.current =
        lastLine.id
    }

    updateItem(itemIndex, {
      selectedMarker: marker,
      specificationLines,
    })
  }

  // ========================================
  // ADD NEW SPECIFICATION ITEM
  // ========================================

  function addItem() {
    const id = makeId()
    const lineId = makeId()

    pendingFocus.current = lineId

    apply([
      ...items,
      {
        id,

        itemNo: String(
          items.length + 1
        ),

        qty: '',
        unit: '',
        selectedMarker: '',

        specificationLines: [
          {
            id: lineId,
            text: '',
            marker: '',
            compliance: 'COMPLY',
            alignment: defaultAlignment,
            bold: false,
          },
        ],
      },
    ])
  }

  // ========================================
  // REMOVE ITEM
  // ========================================

  function removeItem(itemIndex) {
    const remaining = items.filter(
      (_, index) =>
        index !== itemIndex
    )

    apply(
      remaining.length
        ? remaining
        : [
            {
              id: makeId(),

              itemNo: '1',

              qty: '',
              unit: '',
              selectedMarker: '',

              specificationLines: [
                {
                  id: makeId(),
                  text: '',
                  marker: '',
                  compliance: 'COMPLY',
                  alignment: defaultAlignment,
                  bold: false,
                },
              ],
            },
          ]
    )
  }

  // ========================================
  // ENTER = ADD LINE
  // SHIFT + ENTER = NORMAL NEWLINE
  // ========================================

  function handleSpecificationKeyDown(
    event,
    itemIndex,
    lineIndex
  ) {
    if (
      event.key !== 'Enter' ||
      event.shiftKey
    ) {
      return
    }

    if (
      event.nativeEvent?.isComposing ||
      event.keyCode === 229
    ) {
      return
    }

    event.preventDefault()

    addLine(
      itemIndex,
      lineIndex
    )
  }

  // ========================================
  // USER INTERFACE
  // ========================================

  return (
    <section
      className={`premium-technical${compact ? ' is-compact' : ''}`}
    >
      <div
        style={{
          fontSize: 13,
          fontWeight: 700,
          marginBottom: 8,
        }}
      >
        Technical Specifications
      </div>

      <p
        style={{
          fontSize: 11,
          color: '#5d7369',
          lineHeight: 1.5,
        }}
      >
        Enter = add and focus the next line.
        Shift+Enter = newline in the current
        line. Click B to bold only that
        specification line. Each new line
        starts with COMPLY.
      </p>

      {/* ================================== */}
      {/* SPECIFICATION ITEMS */}
      {/* ================================== */}

      {onLayoutChange && <label style={labelStyle}>Qty / Unit columns
        <select aria-label="Qty / Unit columns" style={inputStyle} value={layout}
          onChange={event => onLayoutChange(event.target.value)}>
          {quantityUnitLayouts.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>}
      <label style={labelStyle}>
        Alignment for all items
        <select style={inputStyle} value="" onChange={event => alignAllItems(event.target.value)}>
          <option value="" disabled>New lines: {defaultAlignment[0].toUpperCase() + defaultAlignment.slice(1)}</option>
          {specificationAlignments.map(value => (
            <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)} all lines</option>
          ))}
        </select>
      </label>
      {items.length > 1 && <div style={{ margin: '12px 0', padding: 10, border: '1px solid #c5d9cf', borderRadius: 6 }}>
        <strong>Merge items</strong>
        <label style={labelStyle}>From item
          <input aria-label="Merge from item" type="number" min="1" max={items.length - 1} value={mergeFrom}
            onChange={event => setMergeFrom(event.target.value)} style={inputStyle} />
        </label>
        <label style={labelStyle}>Through item
          <input aria-label="Merge through item" type="number" min={Number(mergeFrom) + 1} max={items.length} value={mergeThrough}
            onChange={event => setMergeThrough(event.target.value)} style={inputStyle} />
        </label>
        <p style={{ fontSize: 11 }}>Keeps each item number and its specifications. Shares the first item's quantity, unit, compliance, and price.</p>
        <button type="button" style={buttonStyle}
          disabled={!Number.isInteger(Number(mergeFrom)) || !Number.isInteger(Number(mergeThrough)) || Number(mergeFrom) < 1 || Number(mergeThrough) <= Number(mergeFrom) || Number(mergeThrough) > items.length}
          onClick={() => { const previous = items; apply(mergeTechnicalItems(items, Number(mergeFrom), Number(mergeThrough))); setUndoMerge(previous) }}>
          Merge selected items
        </button>
      </div>}
      {undoMerge && <button type="button" style={buttonStyle} onClick={() => apply(undoMerge)}>Undo merge</button>}
      {items.map((item, itemIndex) => (
        <div
          key={item.id}
          className="premium-item"
        >
          {/* ITEM HEADER */}

          <div
            style={{
              display: 'flex',

              alignItems: 'center',

              justifyContent:
                'space-between',

              gap: 5,
            }}
          >
            <strong
              style={{
                fontSize: 12,
              }}
            >
              Item {itemIndex + 1}
            </strong>

            <button
              type="button"

              style={{
                ...buttonStyle,
                color: '#b33939',
              }}

              onClick={() =>
                removeItem(itemIndex)
              }
            >
              Remove item
            </button>
          </div>

          {item.mergeGroup && items[itemIndex - 1]?.mergeGroup === item.mergeGroup && <p style={{ fontSize: 11 }}>Qty, unit, compliance, and price are shared with Item {items.findIndex(source => source.mergeGroup === item.mergeGroup) + 1}.</p>}
          {!item.mergeGroup && (
            <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                style={{ width: 'auto', margin: 0 }}
                checked={item.mergedCompliance === true}
                onChange={event => updateItem(itemIndex, {
                  mergedCompliance: event.target.checked,
                  sharedCompliance: item.sharedCompliance ?? item.specificationLines[0]?.compliance ?? 'COMPLY',
                })}
              />
              Use one compliance for all lines
            </label>
          )}
          {(item.mergeGroup ? items[itemIndex - 1]?.mergeGroup !== item.mergeGroup : item.mergedCompliance) && <label style={labelStyle}>Statement of Compliance {item.mergeGroup ? '(shared items)' : '(all lines)'}
            <input aria-label={`Item ${itemIndex + 1} shared compliance`} style={inputStyle}
              value={item.sharedCompliance ?? 'COMPLY'} onChange={event => updateItem(itemIndex, { sharedCompliance: event.target.value })} />
          </label>}
          {item.mergeGroup && items[itemIndex - 1]?.mergeGroup !== item.mergeGroup && <button type="button" style={buttonStyle}
            onClick={() => apply(items.map(source => source.mergeGroup === item.mergeGroup ? { ...source, mergeGroup: null } : source))}>Unmerge shared values</button>}
          <label style={labelStyle}>
            Specification lines
          </label>

          {/* ================================= */}
          {/* INDIVIDUAL SPECIFICATION LINES */}
          {/* ================================= */}

          {item.specificationLines.map(
            (line, lineIndex) => (
              <div
                key={line.id}
                className="premium-spec-line"
              >
                {/* SYMBOL SELECT */}

                <select
                  aria-label={
                    `Marker for line ${lineIndex + 1}`
                  }

                  value={line.marker}

                  onChange={(event) =>
                    updateLine(
                      itemIndex,
                      lineIndex,
                      {
                        marker:
                          event.target.value,
                      }
                    )
                  }

                  style={{
                    ...inputStyle,

                    padding: 0,

                    width: 24,

                    height: 29,

                    marginTop: 8,
                  }}
                >
                  {MARKERS.map((marker) => (
                    <option
                      key={marker.label}
                      value={marker.value}
                    >
                      {marker.value || '–'}
                    </option>
                  ))}
                </select>

                {/* =========================== */}
                {/* TEXTAREA + BOLD BUTTON */}
                {/* =========================== */}

                <div
                  style={{
                    position: 'relative',
                    minWidth: 0,
                  }}
                >
                  <textarea
                    className={line.boldRanges?.length ? 'spec-mixed-bold' : undefined}
                    writingsuggestions="false"
                    ref={(node) => {
                      if (node) {
                        inputs.current[
                          line.id
                        ] = node
                      } else {
                        delete inputs.current[
                          line.id
                        ]
                      }
                    }}

                    rows={2}

                    value={line.text}

                    placeholder={
                      'Enter specification'
                    }

                    aria-label={
                      `Specification line ${lineIndex + 1}`
                    }

                    onChange={(event) =>
                      updateLine(
                        itemIndex,
                        lineIndex,
                        editSpecificationText(line, event.target.value)
                      )
                    }

                    onKeyDown={(event) =>
                      handleSpecificationKeyDown(
                        event,
                        itemIndex,
                        lineIndex
                      )
                    }

                    style={{
                      ...inputStyle,

                      minHeight: 50,

                      paddingTop: 32,

                      resize: 'vertical',
                      textAlign: line.alignment,
                      color: line.boldRanges?.length ? 'transparent' : inputStyle.color,

                      // BOLD IN EDITOR
                      fontWeight:
                        line.bold ? 700 : 400,
                    }}
                  />
                  {Boolean(line.boldRanges?.length) && <SpecificationBoldOverlay line={line} inputs={inputs} />}

                  {/* ========================= */}
                  {/* BOLD ON / OFF BUTTON */}
                  {/* ========================= */}

                  <button
                    type="button"

                    aria-label={
                      `${
                        line.bold
                          ? 'Disable'
                          : 'Enable'
                      } bold for line ${lineIndex + 1}`
                    }

                    aria-pressed={line.boldRanges?.length ? 'mixed' : line.bold}

                    title="Bold selected text, or the whole line if nothing is selected"
                    onMouseDown={event => event.preventDefault()}
                    onClick={() => {
                      const input = inputs.current[line.id]
                      updateLine(
                        itemIndex,
                        lineIndex,
                        toggleSpecificationBold(line, input?.selectionStart, input?.selectionEnd)
                      )
                    }}

                    style={{
                      position: 'absolute',

                      top: 5,

                      left: 5,

                      padding: '2px 8px',

                      borderRadius: 4,

                      border:
                        `1px solid ${
                          line.bold || line.boldRanges?.length
                            ? '#116547'
                            : '#c5d9cf'
                        }`,

                      background:
                        line.bold || line.boldRanges?.length
                          ? '#116547'
                          : '#fff',

                      color:
                        line.bold || line.boldRanges?.length
                          ? '#fff'
                          : '#11593b',

                      fontWeight: 800,

                      fontSize: 12,

                      cursor: 'pointer',
                    }}
                  >
                    B
                  </button>
                </div>

                {/* =========================== */}
                {/* COMPLIANCE PER LINE */}
                {/* =========================== */}

                <input
                  hidden={item.mergedCompliance === true || Boolean(item.mergeGroup)}
                  type="text"

                  aria-label={
                    `Compliance for line ${lineIndex + 1}`
                  }

                  value={line.compliance}

                  onChange={(event) =>
                    updateLine(
                      itemIndex,
                      lineIndex,
                      {
                        compliance:
                          event.target.value,
                      }
                    )
                  }

                  style={{
                    ...inputStyle,

                    display: item.mergedCompliance || item.mergeGroup ? 'none' : undefined,

                    padding: '8px 2px',

                    fontSize: 10,

                    textAlign: 'center',
                  }}
                />

                {/* REMOVE LINE */}

                <button
                  type="button"

                  aria-label={
                    `Remove line ${lineIndex + 1}`
                  }

                  onClick={() =>
                    removeLine(
                      itemIndex,
                      lineIndex
                    )
                  }

                  style={{
                    ...buttonStyle,

                    padding: '7px 2px',

                    color: '#c22',
                  }}
                >
                  ×
                </button>
                <label className="spec-alignment">
                  <span aria-hidden="true" className={`spec-alignment-icon align-${line.alignment}`}><i /><i /><i /><i /></span>
                  <select aria-label={`Text alignment for line ${lineIndex + 1}`} value={line.alignment}
                    onChange={event => updateLine(itemIndex, lineIndex, { alignment: event.target.value })}>
                    {specificationAlignments.map(value => (
                      <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>
                    ))}
                  </select>
                </label>
              </div>
            )
          )}

          {/* ================================= */}
          {/* SYMBOL BUTTONS */}
          {/* ================================= */}

          <div
            style={{
              display: 'flex',

              flexWrap: 'wrap',

              gap: 4,

              marginBottom: 8,
            }}
          >
            {MARKERS.map((marker) => (
              <button
                type="button"

                key={marker.label}

                title={
                  `Use ${marker.label} on the next line`
                }

                onClick={() =>
                  chooseMarker(
                    itemIndex,
                    marker.value
                  )
                }

                style={{
                  ...buttonStyle,

                  padding: '4px 8px',

                  background:
                    item.selectedMarker ===
                    marker.value
                      ? '#d9f3e6'
                      : '#ffffff',
                }}
              >
                {marker.label}
              </button>
            ))}
          </div>

          {/* ================================= */}
          {/* ADD LINE */}
          {/* ================================= */}

          <button
            type="button"

            style={buttonStyle}

            onClick={() =>
              addLine(
                itemIndex,
                item.specificationLines.length - 1
              )
            }
          >
            + Add line
          </button>

          {/* ================================= */}
          {/* QUANTITY AND UNIT */}
          {/* ================================= */}

          <div
            style={{
              display: 'grid',

              gridTemplateColumns:
                layout === 'quantity_only' ? '1fr' : '1fr 1fr',

              gap: 7,

              marginTop: 10,
            }}
          >
            <div>
              <label style={labelStyle}>
                Qty
              </label>

              <input
                type="text"

                aria-label={`Item ${itemIndex + 1} quantity`}
                disabled={Boolean(item.mergeGroup) && items[itemIndex - 1]?.mergeGroup === item.mergeGroup}
                inputMode="decimal"

                value={item.mergeGroup ? items.find(source => source.mergeGroup === item.mergeGroup)?.qty ?? '' : item.qty}

                onChange={(event) =>
                  updateItem(
                    itemIndex,
                    {
                      qty:
                        event.target.value,
                    }
                  )
                }

                style={inputStyle}
              />
            </div>

            {layout !== 'quantity_only' && <div>
              <label
                htmlFor={
                  `${listId}_unit_${itemIndex}`
                }

                style={labelStyle}
              >
                Unit (optional)
              </label>

              <input
                id={
                  `${listId}_unit_${itemIndex}`
                }

                type="text"

                list={
                  `${listId}_units_${itemIndex}`
                }

                autoComplete="off"

                placeholder={
                  'Leave blank or select unit'
                }

                disabled={Boolean(item.mergeGroup) && items[itemIndex - 1]?.mergeGroup === item.mergeGroup}
                value={item.mergeGroup ? items.find(source => source.mergeGroup === item.mergeGroup)?.unit ?? '' : item.unit}

                onChange={(event) =>
                  updateItem(
                    itemIndex,
                    {
                      unit:
                        event.target.value,
                    }
                  )
                }

                style={inputStyle}
              />

              <datalist
                id={
                  `${listId}_units_${itemIndex}`
                }
              >
                {UNITS.map((unit) => (
                  <option
                    key={unit}
                    value={unit}
                  />
                ))}
              </datalist>

              <small
                style={{
                  display: 'block',

                  marginTop: 4,

                  fontSize: 10,

                  color: '#63756d',
                }}
              >
                Optional. Leave blank when no unit is provided.
              </small>
            </div>}
          </div>
        </div>
      ))}

      {/* ================================== */}
      {/* ADD NEW ITEM */}
      {/* ================================== */}

      <button
        type="button"

        onClick={addItem}

        style={{
          ...buttonStyle,

          width: '100%',

          padding: 10,

          fontWeight: 700,
        }}
      >
        + Add Specification
        (Item {items.length + 1})
      </button>

      {/* ================================== */}
      {/* MANUAL SAVE */}
      {/* ================================== */}

      {onSave && (
        <button
          type="button"

          onClick={() =>
            onSave(items)
          }

          style={{
            ...buttonStyle,

            background: '#116547',

            color: '#fff',

            marginTop: 10,
          }}
        >
          Save
        </button>
      )}
    </section>
  )
}
