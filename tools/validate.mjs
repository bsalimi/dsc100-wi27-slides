// Run every SQL block of the master decks on the in-browser database (PGlite + Pagila)
// and compare with the result printed on the master slide.
// Writes data/live.json (results the site may generate live) and data/check-report.md.
import fs from 'node:fs'
import { loadDb } from './db-node.mjs'
import { compareStatic, hasOrderBy } from '../components/lib/format.js'
import { runGuarded } from '../components/lib/runner.js'
import { resultHash } from '../components/lib/check.js'
const qs = JSON.parse(fs.readFileSync(new URL('../data/queries.json', import.meta.url)))
const db = await loadDb()
await db.exec(fs.readFileSync(new URL('../data/setup.sql', import.meta.url), 'utf8'))
async function run(sql, prelude = '') { return runGuarded(db, sql, prelude) }
const verified = {}, report = []
let ok = 0, bad = 0, err = 0, plain = 0
for (const q of qs) {
  const key = `${q.deck}/${q.slide}/${q.k}`
  let r, e = ''
  if (process.env.TRACE) console.error(key)
  try { r = await run(q.mode === 'plan' ? `EXPLAIN (COSTS OFF) ${q.sql}` : q.sql, q.prelude || '') } catch (x) { e = x.message }
  if (q.mode === 'plan') {
    // the slide prints EXPLAIN's plan: the live plan must use the same first node (Index Scan, Seq Scan, ...)
    if (e) { err++; report.push(`- **${key}** EXPLAIN error: ${e}`); continue }
    const norm = t => String(t).replace(/::\w+/g, '').replace(/\s+/g, ' ').trim()
    const got = r.rows.map(x => norm(x[0])), want = q.static.lines.map(norm).filter(Boolean)
    if (got[0] === want[0]) {
      ok++; verified[key] = { mode: 'plan' }
      if (got.join(' | ') !== want.join(' | ')) report.push(`- ${key} plan node matches (${got[0]}); other lines differ: slide "${want.join(' | ')}" vs live "${got.join(' | ')}"`)
    } else { bad++; report.push(`- **${key}** plan differs: slide "${want[0]}" vs live "${got[0]}"`) }
    continue
  }
  if (q.mode === 'none') { plain++; if (e) report.push(`- ${key} (no result on slide) errors: ${e}`); continue }
  if (q.mode === 'error') {
    const want = q.static.error.replace(/^ERROR:\s*/, '').trim()
    if (e && e.trim() === want) { ok++; verified[key] = { mode: 'error' } } else { bad++; report.push(`- **${key}** expected error "${want}", got ${e ? `"${e}"` : 'no error'}`) }
    continue
  }
  if (e) { err++; report.push(`- **${key}** error: ${e}`); continue }
  if (q.mode === 'list') {
    const live = r.rows.map(x => String(x[0])), want = q.static.items
    const same = hasOrderBy(q.sql) ? live.join(',') === want.join(',') : [...live].sort().join(',') === [...want].sort().join(',')
    if (same && r.cols.length === 1) { ok++; verified[key] = { mode: 'list', perLine: q.static.perLine, hl: q.hlTexts || [] } } else { bad++; report.push(`- **${key}** list differs: slide ${want.join(', ')} vs live ${live.join(', ')}`) }
    continue
  }
  if (r.more || r.total > r.rows.length) { bad++; report.push(`- **${key}** result too large to compare (${r.total} rows)`); continue }
  const why = compareStatic(q.static, r.cols, r.rows, hasOrderBy(q.sql))
  if (why) { bad++; report.push(`- **${key}** ${why}`); continue }
  ok++
  verified[key] = q.mode === 'table'
    ? { mode: 'table', shown: q.static.rows.length, footer: !!q.static.footer, numCols: q.static.numCols, rowCls: Object.fromEntries(q.static.rows.map((row, i) => [row.join('|'), q.static.rowCls[i]]).filter(x => x[1])), hl: q.hlTexts || [] }
    : { mode: 'psql', shown: q.static.rows.length, footer: !!q.static.footer, hl: q.hlTexts || [], lineCls: q.lineCls || {} }
}
const quizzes = JSON.parse(fs.readFileSync(new URL('../data/quizzes.json', import.meta.url)))
const answers = {}
for (const qz of quizzes) {
  if (!['sql', 'sqlfix'].includes(qz.type) || !qz.answerSql) continue
  try {
    const r = await run(qz.answerSql)
    if (r.more || r.total > r.rows.length) { report.push(`- **${qz.id}** answer result too large to fingerprint`); continue }
    answers[qz.id] = { hash: await resultHash(r), ncols: r.cols.length, nrows: r.rows.length }
    const noLimit = qz.answerSql.replace(/\s+LIMIT\s+\d+\s*;?\s*$/i, ';')
    if (noLimit !== qz.answerSql) {
      const r2 = await run(noLimit)
      if (!r2.more) Object.assign(answers[qz.id], { alt: await resultHash(r2), altRows: r2.rows.length })
    }
  } catch (x) { report.push(`- **${qz.id}** answer query fails: ${x.message}`) }
}
fs.writeFileSync(new URL('../data/answers.json', import.meta.url), JSON.stringify(answers))
console.log('answers', Object.keys(answers).length)
// a query that builds on earlier slides' table changes carries them along, whether or not its result is checked
for (const q of qs) if (q.prelude) { const key = `${q.deck}/${q.slide}/${q.k}`; verified[key] = { ...(verified[key] || {}), prelude: q.prelude } }
fs.writeFileSync(new URL('../data/live.json', import.meta.url), JSON.stringify(verified))
fs.writeFileSync(new URL('../data/check-report.md', import.meta.url), `# SQL check\n\n${ok} results match the master slides and are generated live; ${bad} differ; ${err} fail to run; ${plain} blocks have no printed result.\n\n${report.join('\n')}\n`)
console.log({ ok, bad, err, plain })
