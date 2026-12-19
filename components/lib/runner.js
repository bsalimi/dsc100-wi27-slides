// Runs SQL on a PGlite database with guards: every run is rolled back; a single query is read
// through a cursor so a huge result (say, a cross join) cannot exhaust memory.
import { splitSql, isQuery } from './sqlsplit.js'
export const MAX_ROWS = 2000
const MAX_COUNT = 2000000
const raw = new Proxy({}, { get: () => (x) => x, has: () => true })

export async function runGuarded(db, text, prelude = '') {
  const stmts = splitSql(text)
  if (!stmts.length) return { cols: [], types: [], rows: [], total: 0, note: 'nothing to run' }
  const t0 = (typeof performance !== 'undefined' ? performance : Date).now()
  let out
  await db.transaction(async (tx) => {
    // statements from earlier slides that this one builds on (a practice table made and filled there)
    if (prelude) await tx.exec(prelude)
    // a slide that creates a helper table the session already has: drop it inside this
    // (rolled-back) run so the CREATE works, and the session's copy comes back afterwards
    for (const m of text.matchAll(/CREATE\s+TEMP(?:ORARY)?\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)/gi))
      await tx.exec(`DROP TABLE IF EXISTS ${m[1]}`)
    if (stmts.length === 1 && isQuery(stmts[0])) {
      await tx.exec(`DECLARE dsc100_c NO SCROLL CURSOR FOR ${stmts[0]}`)
      const r = await tx.query(`FETCH ${MAX_ROWS} FROM dsc100_c`, [], { rowMode: 'array', parsers: raw })
      let total = r.rows.length, more = false
      if (r.rows.length === MAX_ROWS) {
        const mv = await tx.exec(`MOVE FORWARD ${MAX_COUNT} IN dsc100_c`)
        const n = mv[mv.length - 1]?.affectedRows ?? 0
        total += n; more = n >= MAX_COUNT
      }
      out = { cols: r.fields.map(f => f.name), types: r.fields.map(f => f.dataTypeID), rows: r.rows, total, more }
    } else {
      const res = await tx.exec(text, { rowMode: 'array', parsers: raw })
      const last = [...res].reverse().find(x => x.fields && x.fields.length)
      out = last
        ? { cols: last.fields.map(f => f.name), types: last.fields.map(f => f.dataTypeID), rows: last.rows.slice(0, MAX_ROWS), total: last.rows.length, more: false }
        : { cols: [], types: [], rows: [], total: 0, more: false, note: `${stmts.length} statement${stmts.length > 1 ? 's' : ''} ran` }
    }
    await tx.rollback()
  }).catch((e) => { if (!/rollback/i.test(String(e?.message ?? e))) throw e })
  out.ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0
  return out
}
