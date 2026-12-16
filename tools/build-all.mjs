// Build every lecture into dist/lecNN and write dist/index.html (relative paths: works on any static host).
import { execSync } from 'node:child_process'
import fs from 'node:fs'
const lecs = fs.readdirSync('.').filter(f => /^lec\d\d\.md$/.test(f)).sort()
const only = process.argv.slice(2)
fs.mkdirSync('dist', { recursive: true })
const items = []
for (const f of lecs) {
  const name = f.replace('.md', '')
  const title = (fs.readFileSync(f, 'utf8').match(/^title: "(.*)"$/m) || [])[1] || name
  items.push({ name, title })
  if (only.length && !only.includes(name)) continue
  console.log('building', name)
  execSync(`npx slidev build ${f} --out dist/${name} --base ./`, { stdio: ['ignore', 'ignore', 'inherit'] })
}
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
fs.writeFileSync('dist/index.html', `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DSC 100 · Winter 2027 · Live slides</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">
<style>body{font-family:Inter,Arial,sans-serif;color:#172033;max-width:860px;margin:48px auto;padding:0 24px;line-height:1.5}
h1{font-size:34px;margin:0 0 6px}p{color:#4B5363;margin:0 0 24px}ol{padding:0;list-style:none}li{margin:0 0 10px}
a{display:block;padding:14px 18px;border:1px solid #D3D7DE;border-radius:12px;text-decoration:none;color:#1D4ED8;font-weight:600;font-size:19px}
a:hover{background:#EFF4FF;border-color:#BFD0FA}</style></head><body>
<h1>DSC 100 · Winter 2027 · Live slides</h1>
<p>Every SQL box on these slides runs on the Pagila database inside your browser: click into a query, change it, and press Run (or Ctrl/⌘ + Enter). Nothing to install; nothing you run changes anything. The first query takes a few seconds while the database loads.</p>
<ol>${items.map(i => `<li><a href="./${i.name}/">${esc(i.title.replace('DSC 100 · ', ''))}</a></li>`).join('')}</ol>
</body></html>`)
// the instructor's live answers page
const cfg = JSON.parse(fs.readFileSync('data/supabase.json', 'utf8'))
const acts = JSON.parse(fs.readFileSync('data/dashboard.json', 'utf8'))
fs.mkdirSync('dist/answers', { recursive: true })
fs.writeFileSync('dist/answers/index.html', fs.readFileSync('tools/dashboard.html', 'utf8').replace('/*CFG*/{}', JSON.stringify(cfg)).replace('/*ACTS*/[]', JSON.stringify(acts)))
console.log('done')
