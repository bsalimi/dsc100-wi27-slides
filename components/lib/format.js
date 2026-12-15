// Shared by the site and the Node checker: turn a raw (text) result into what a slide shows.
export const NUMERIC = new Set([20, 21, 23, 26, 700, 701, 790, 1700])
export const NULL_TEXT = '[NULL]'

export function cellText(v) { return v === null || v === undefined ? NULL_TEXT : String(v) }

// psql "aligned" output, as the SQL deck prints it
export function psqlText(cols, types, rows, opts = {}) {
  const shown = opts.maxRows != null ? rows.slice(0, opts.maxRows) : rows
  const w = cols.map((c, j) => Math.max(c.length, ...shown.map(r => cellText(r[j]).length)))
  const last = cols.length - 1
  const pad = (s, n, right) => right ? s.padStart(n) : s.padEnd(n)
  const head = cols.map((c, j) => {
    const l = Math.floor((w[j] - c.length) / 2)
    const s = ' '.repeat(l) + c + ' '.repeat(w[j] - c.length - l)
    return ' ' + (j === last ? s.trimEnd() : s) + (j === last ? '' : ' ')
  }).join('|')
  const sep = w.map((n, j) => '-'.repeat(n + (j === last ? 1 : 2) + (j === 0 ? 0 : 0))).join('+')
  const lines = shown.map(r => cols.map((_, j) => {
    const s = pad(cellText(r[j]), w[j], NUMERIC.has(types[j]))
    return ' ' + (j === last ? s.trimEnd() : s) + (j === last ? '' : ' ')
  }).join('|'))
  return { head, sep: w.map(n => '-'.repeat(n + 2)).join('+'), lines }
}

export function normCell(s) {
  s = String(s).trim()
  if (s === 'NULL' || s === '') return NULL_TEXT
  return s
}

// Compare a static result (from the master slide) with a live one. Returns '' when they agree.
export function hasOrderBy(sql) {
  let s = sql.replace(/--[^\n]*/g, '').replace(/'(?:[^']|'')*'/g, "''")
  let prev
  do { prev = s; s = s.replace(/\([^()]*\)/g, '') } while (s !== prev)
  return /\bORDER\s+BY\b/i.test(s)
}

export function compareStatic(stat, cols, rows, ordered = true) {
  const sc = stat.cols.map(c => c.trim())
  if (sc.length !== cols.length || sc.some((c, j) => c !== cols[j])) return `columns differ: slide [${sc}] vs live [${cols}]`
  const srows = stat.rows.filter(r => !r.every(c => /^(…|\.\.\.|⋮)?$/.test(c.trim())))
  const truncated = srows.length !== stat.rows.length
  const m = stat.footer && /\((\d+) rows?\)/.exec(stat.footer)
  if (m && +m[1] !== rows.length) return `row count differs: slide says ${m[1]}, live ${rows.length}`
  if (!m && !truncated && srows.length !== rows.length) return `row count differs: slide shows ${srows.length}, live ${rows.length}`
  if (!ordered && !truncated && srows.length === rows.length) {
    const key = r => r.map(c => normCell(cellText(c))).join('\u0001')
    const a = srows.map(key).sort(), b = rows.map(key).sort()
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return `rows differ (unordered): slide "${a[i]}" vs live "${b[i]}"`
    return ''
  }
  for (let i = 0; i < srows.length; i++) {
    if (!rows[i]) return `slide row ${i + 1} missing in live result`
    for (let j = 0; j < cols.length; j++) {
      const a = normCell(srows[i][j]), b = normCell(cellText(rows[i][j]))
      if (a !== b) return `row ${i + 1}, ${cols[j]}: slide "${a}" vs live "${b}"`
    }
  }
  return ''
}
