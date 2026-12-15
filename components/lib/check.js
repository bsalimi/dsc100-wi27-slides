// Fingerprint of a query result for checking an answer: column count, row count and the rows,
// ignoring column names and row order. Works in the browser and in Node (Web Crypto).
import { cellText } from './format.js'
export async function resultHash(r) {
  const rows = r.rows.map(row => row.map(cellText).join('\u0001')).sort()
  const text = `${r.cols.length}\u0002${rows.length}\u0002${rows.join('\u0003')}`
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
}
