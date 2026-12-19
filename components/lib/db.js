// One in-browser PostgreSQL (PGlite) per page, loaded with Pagila. Every run is rolled back.
import { reactive } from 'vue'
import { runGuarded } from './runner.js'
import setupSql from '../../data/setup.sql?raw'
import shared from '../../data/shared.json'

export const dbState = reactive({ status: 'idle', message: '' })
let dbPromise = null
const cache = new Map()
let queue = Promise.resolve()

async function fetchGzipJson(path) {
  const res = await fetch(path)
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes[0] === 0x1F && bytes[1] === 0x8B) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    return JSON.parse(await new Response(stream).text())
  }
  return JSON.parse(new TextDecoder().decode(bytes))
}

async function compileWasm(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`)
  if ((res.headers.get('content-type') || '').includes('application/wasm')) return WebAssembly.compileStreaming(res)
  return WebAssembly.compile(await res.arrayBuffer())
}

// On the published site the large files (Postgres itself, about 5 MB, and the Pagila data, about 4.5 MB) live in
// one shared folder for every lecture (tools/build-all.mjs puts them there; their folder names carry a content hash).
// A student downloads them once and the browser reuses them in later lectures, so 200 students opening a
// lecture at once do not all pull 11 MB through the room's Wi-Fi again. If the shared copy cannot be
// reached, the lecture's own copy is used.
async function sharedFiles() {
  if (!import.meta.env.PROD) return null
  const up = '../../', here = import.meta.url   // kept out of a literal so the bundler leaves it alone
  const root = new URL(up + 'shared/', here)
  const pg = new URL(`${shared.pglite}/`, root), pagila = new URL(`${shared.pagila}/`, root)
  const [pgliteWasmModule, initdbWasmModule, fsBundle] = await Promise.all([
    compileWasm(new URL('pglite.wasm', pg)),
    compileWasm(new URL('initdb.wasm', pg)),
    fetch(new URL('pglite.data', pg)).then(r => { if (!r.ok) throw new Error(`pglite.data ${r.status}`); return r.blob() }),
  ])
  return { options: { pgliteWasmModule, initdbWasmModule, fsBundle }, pagila: pagila.href }
}

export function getDb() {
  if (dbPromise) return dbPromise
  dbState.status = 'loading'; dbState.message = 'Loading the Pagila database…'
  const base = import.meta.env.BASE_URL || '/'
  dbPromise = (async () => {
    const t0 = performance.now()
    const { PGlite } = await import('@electric-sql/pglite')
    const sh = await sharedFiles().catch((e) => { console.warn('Shared files not reachable; using this lecture\'s copy.', e); return null })
    const db = await PGlite.create(sh ? sh.options : {})
    const load = (dir) => Promise.all([
      fetch(`${dir}schema.sql`).then(r => { if (!r.ok) throw new Error(`schema.sql ${r.status}`); return r.text() }),
      fetchGzipJson(`${dir}pagila-data.json.gz`),
      fetch(`${dir}post.sql`).then(r => { if (!r.ok) throw new Error(`post.sql ${r.status}`); return r.text() }),
    ])
    const local = `${base}pagila/`
    const [schema, tables, post] = sh ? await load(sh.pagila).catch(() => load(local)) : await load(local)
    await db.exec(schema)
    await db.exec('SET session_replication_role = replica')
    for (const t of tables) await db.query(`COPY ${t.table} (${t.cols}) FROM '/dev/blob'`, [], { blob: new Blob([t.data]) })
    await db.exec(post)
    await db.exec('SET session_replication_role = DEFAULT; SET search_path TO public; ANALYZE;')
    await db.exec(setupSql)
    dbState.status = 'ready'
    dbState.message = `Pagila ready (${((performance.now() - t0) / 1000).toFixed(1)} s)`
    return db
  })().catch((e) => {
    dbState.status = 'error'; dbState.message = `The database did not load: ${e?.message ?? e}`
    dbPromise = null
    throw e
  })
  return dbPromise
}

// Runs one at a time (PGlite is single-connection). Same text, same result: cached.
export function runSql(text, { cached = true, prelude = '' } = {}) {
  const key = prelude + '\u0000' + text
  if (cached && cache.has(key)) return cache.get(key)
  const p = queue.then(async () => runGuarded(await getDb(), text, prelude))
  queue = p.catch(() => {})
  if (cached) { cache.set(key, p); p.catch(() => cache.delete(key)) }
  return p
}
