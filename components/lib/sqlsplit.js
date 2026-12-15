// Split SQL text into statements, respecting quotes, dollar quotes and comments.
export function splitSql(text) {
  const out = []; let cur = ''; let i = 0
  while (i < text.length) {
    const c = text[i], n = text[i + 1]
    if (c === '-' && n === '-') { const e = text.indexOf('\n', i); const j = e < 0 ? text.length : e; cur += text.slice(i, j); i = j; continue }
    if (c === '/' && n === '*') { const e = text.indexOf('*/', i + 2); const j = e < 0 ? text.length : e + 2; cur += text.slice(i, j); i = j; continue }
    if (c === "'" || c === '"') { let j = i + 1; while (j < text.length) { if (text[j] === c) { if (text[j + 1] === c) { j += 2; continue } break } j++ } cur += text.slice(i, j + 1); i = j + 1; continue }
    if (c === '$') { const m = /^\$[A-Za-z_]*\$/.exec(text.slice(i)); if (m) { const e = text.indexOf(m[0], i + m[0].length); const j = e < 0 ? text.length : e + m[0].length; cur += text.slice(i, j); i = j; continue } }
    if (c === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; i++; continue }
    cur += c; i++
  }
  if (cur.replace(/--[^\n]*/g, '').trim()) out.push(cur.trim())
  return out
}
// A statement that returns rows and can be read through a cursor
export function isQuery(stmt) {
  const s = stmt.replace(/^(\s*--[^\n]*\n)*/,'').replace(/^\s*\/\*[\s\S]*?\*\//,'').trimStart()
  return /^(SELECT|WITH|TABLE|VALUES|\()/i.test(s) && !/^WITH[\s\S]*\b(INSERT|UPDATE|DELETE)\b/i.test(s)
}
