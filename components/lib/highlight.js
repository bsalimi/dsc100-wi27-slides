// Minimal SQL highlighter using the deck's classes (sq-k keyword, sq-f function, sq-s string, sq-n number, sq-c comment)
const KW = new Set(('SELECT FROM WHERE AND OR NOT IN IS NULL AS ON JOIN INNER LEFT RIGHT FULL OUTER CROSS NATURAL USING GROUP BY ORDER ' +
  'HAVING LIMIT OFFSET DISTINCT ALL ANY SOME EXISTS UNION INTERSECT EXCEPT CASE WHEN THEN ELSE END ASC DESC WITH INSERT INTO ' +
  'VALUES UPDATE SET DELETE CREATE TABLE TEMP TEMPORARY VIEW INDEX DROP ALTER ADD COLUMN PRIMARY KEY FOREIGN REFERENCES ' +
  'BEGIN COMMIT ROLLBACK BETWEEN LIKE ILIKE TRUE FALSE EXPLAIN ANALYZE CAST INTERVAL FILTER OVER PARTITION LATERAL RECURSIVE ' +
  'DEFAULT CHECK UNIQUE CONSTRAINT NULLS FIRST LAST FETCH ROWS ONLY RETURNING TRUNCATE IF REPLACE SIMILAR TO').split(' '))
const FN = new Set('COUNT SUM AVG MIN MAX COALESCE NULLIF ROUND LOWER UPPER LENGTH SUBSTRING EXTRACT DATE_TRUNC NOW CONCAT ABS STRING_AGG ARRAY_AGG ROW_NUMBER RANK DENSE_RANK LAG LEAD TRIM GREATEST LEAST AGE TO_CHAR DATE_PART CEIL FLOOR'.split(' '))
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export function highlightSql(text) {
  const re = /(--[^\n]*)|('(?:[^']|'')*'?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)|([\s\S])/g
  let out = '', m
  while ((m = re.exec(text))) {
    if (m[1]) out += `<span class="sq-c">${esc(m[1])}</span>`
    else if (m[2]) out += `<span class="sq-s">${esc(m[2])}</span>`
    else if (m[3]) out += `<span class="sq-n">${m[3]}</span>`
    else if (m[4]) {
      const u = m[4].toUpperCase()
      const next = text.slice(re.lastIndex).match(/^\s*\(/)
      if (FN.has(u) && next) out += `<span class="sq-f">${esc(m[4])}</span>`
      else if (KW.has(u)) out += `<span class="sq-k">${esc(m[4])}</span>`
      else out += esc(m[4])
    } else out += esc(m[5])
  }
  return out
}
