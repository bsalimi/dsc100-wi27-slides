// Render a live result into a slide, in the same form as the master slide printed it.
import { psqlText, cellText, NUMERIC, NULL_TEXT } from './format.js'
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const rowsWord = n => `(${n} row${n === 1 ? '' : 's'})`
const hlCell = (t, hl) => hl && hl.includes(t.trim()) ? `<span class="mk-hl">${esc(t)}</span>` : esc(t)

export function renderTable(table, foot, r, hint) {
  const shown = r.rows.slice(0, hint?.shown ?? 8)
  const num = r.cols.map((_, j) => hint?.numCols?.[j] ?? NUMERIC.has(r.types[j]))
  let h = '<tr>' + r.cols.map((c, j) => `<th${num[j] ? ' class="n"' : ''}>${esc(c)}</th>`).join('') + '</tr>'
  for (const row of shown) {
    const cells = row.map(cellText)
    const cls = hint?.rowCls?.[cells.join('|')]
    h += `<tr${cls ? ` class="${cls}"` : ''}>` + cells.map((c, j) => `<td${num[j] ? ' class="n"' : ''}>${hlCell(c, hint?.hl)}</td>`).join('') + '</tr>'
  }
  // a changed query can return more rows than the slide holds: say how many there are in all
  if (hint?.more && r.total > shown.length)
    h += `<tr class="lv-more"><td colspan="${r.cols.length}">… ${r.more ? 'more than ' : ''}${r.total.toLocaleString()} rows in all</td></tr>`
  table.innerHTML = h
  if (foot) foot.textContent = rowsWord(r.total)
}

export function renderPsql(span, r, hint) {
  const shown = r.rows.slice(0, hint?.shown ?? 12)
  const t = psqlText(r.cols, r.types, shown)
  const lines = [esc(t.head), t.sep]
  t.lines.forEach((ln, i) => {
    const cells = shown[i].map(cellText)
    let s = ln.split('|').map((part, j) => {
      const v = cellText(shown[i][j])
      return hint?.hl?.includes(v) ? part.replace(v, `\u0000${j}\u0001`) : esc(part)
    }).join('|')
    s = s.replace(/\u0000(\d+)\u0001/g, (_, j) => `<span class="mk-hl">${esc(cells[+j])}</span>`)
    const key = cells.join(' ').replace(/\s+/g, ' ').trim()
    const cls = hint?.lineCls?.[key]
    if (cls === 'mk-hl-row') { const m = /^(\s*)([\s\S]*)$/.exec(s); lines.push(`${m[1]}<span class="mk-hl">${m[2]}</span>`) }
    else lines.push(cls ? `<span class="${cls}">${s}</span>` : s)
  })
  if (r.total > shown.length && !hint?.footer) lines.push(esc('…'))
  if (hint?.footer) lines.push(rowsWord(r.total))
  span.innerHTML = lines.join('\n')
}

export function renderList(span, r, hint) {
  const items = r.rows.map(x => cellText(x[0]))
  const per = hint?.perLine ?? [items.length]
  const out = []; let i = 0
  per.forEach((n, li) => {
    const part = items.slice(i, li === per.length - 1 ? items.length : i + n); i += n
    out.push(part.map(v => hint?.hl?.includes(v) ? `<span class="mk-hl">${esc(v)}</span>` : esc(v)).join(', ') + (li < per.length - 1 ? ',' : ''))
  })
  span.innerHTML = out.join('\n')
}

export function renderError(span, message) {
  span.innerHTML = `<span class="sq-e">ERROR:  ${esc(message)}</span>`
}

// The panel used when a query has no printed result on the slide (or the student changed it)
export function renderPanelResult(r) {
  if (!r.cols.length) return `<p class="lv-note">${esc(r.note || 'Done.')} Nothing returned.</p>`
  const shown = r.rows.slice(0, 50)
  const num = r.cols.map((_, j) => NUMERIC.has(r.types[j]))
  let h = '<table class="lv-res"><tr>' + r.cols.map((c, j) => `<th${num[j] ? ' class="n"' : ''}>${esc(c)}</th>`).join('') + '</tr>'
  for (const row of shown) h += '<tr>' + row.map((v, j) => `<td${num[j] ? ' class="n"' : ''}>${esc(cellText(v))}</td>`).join('') + '</tr>'
  h += '</table>'
  const more = r.more ? `more than ${r.total.toLocaleString()} rows` : `${r.total.toLocaleString()} row${r.total === 1 ? '' : 's'}`
  return h + `<p class="lv-note">${more}${r.total > shown.length ? `, first ${shown.length} shown` : ''} · ${Math.max(1, Math.round(r.ms))} ms</p>`
}
