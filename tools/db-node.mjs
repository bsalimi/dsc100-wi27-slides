// Node copy of the browser loader: same files, same steps, so results match the site.
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import zlib from 'node:zlib'
const P = new URL('../public/pagila/', import.meta.url)
export async function loadDb() {
  const db = await PGlite.create()
  await db.exec(fs.readFileSync(new URL('schema.sql', P), 'utf8'))
  await db.exec('SET session_replication_role = replica')
  const tables = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('pagila-data.json.gz', P))).toString())
  for (const t of tables) await db.query(`COPY ${t.table} (${t.cols}) FROM '/dev/blob'`, [], { blob: new Blob([t.data]) })
  await db.exec(fs.readFileSync(new URL('post.sql', P), 'utf8'))
  await db.exec('SET session_replication_role = DEFAULT; SET search_path TO public; ANALYZE;')
  return db
}
