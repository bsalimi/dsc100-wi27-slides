// Build every lecture into dist/lecNN and write dist/index.html (relative paths: works on any static host).
import { execSync } from 'node:child_process'
import fs from 'node:fs'
const lecs = fs.readdirSync('.').filter(f => /^lec\d\d\.md$/.test(f)).sort()
const only = process.argv.slice(2)
fs.mkdirSync('dist', { recursive: true })

// One shared copy of the large files for every lecture (Postgres in the browser and the Pagila data), so a
// student's browser downloads them once and reuses them. Folder names carry a hash of the contents, so a new
// version gets a new address and nobody gets a stale copy. components/lib/db.js reads data/shared.json.
import crypto from 'node:crypto'
const hashOf = (files) => { const h = crypto.createHash('sha256'); for (const f of files) h.update(fs.readFileSync(f)); return h.digest('hex').slice(0, 10) }
const PG = 'node_modules/@electric-sql/pglite/dist/', PGV = JSON.parse(fs.readFileSync('node_modules/@electric-sql/pglite/package.json', 'utf8')).version
const pgFiles = ['pglite.wasm', 'initdb.wasm', 'pglite.data'], pagilaFiles = ['schema.sql', 'pagila-data.json.gz', 'post.sql']
const shared = {
  pglite: `pglite-${PGV}-${hashOf(pgFiles.map(f => PG + f))}`,
  pagila: `pagila-${hashOf(pagilaFiles.map(f => 'public/pagila/' + f))}`,
}
const sharedJson = JSON.stringify(shared, null, 2) + '\n'
if (!fs.existsSync('data/shared.json') || fs.readFileSync('data/shared.json', 'utf8') !== sharedJson) fs.writeFileSync('data/shared.json', sharedJson)
for (const [dir, src, files] of [[shared.pglite, PG, pgFiles], [shared.pagila, 'public/pagila/', pagilaFiles]]) {
  fs.mkdirSync(`dist/shared/${dir}`, { recursive: true })
  for (const f of files) fs.copyFileSync(src + f, `dist/shared/${dir}/${f}`)
}
console.log('shared files:', shared)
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
<p style="font-size:15px;margin-top:28px"><a href="./privacy/" style="display:inline;padding:0;border:0;font-size:15px;font-weight:400">Privacy: what class activities store</a></p>
</body></html>`)
// privacy page (linked from the Google sign-in screen)
fs.mkdirSync('dist/privacy', { recursive: true })
fs.writeFileSync('dist/privacy/index.html', `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DSC 100 · Live slides · Privacy</title>
<style>body{font-family:Inter,Arial,sans-serif;color:#172033;max-width:760px;margin:48px auto;padding:0 24px;line-height:1.55;font-size:17px}
h1{font-size:30px;margin:0 0 18px}h2{font-size:20px;margin:28px 0 8px}li{margin:0 0 6px}a{color:#1D4ED8}</style></head><body>
<h1>DSC 100 live slides · Privacy</h1>
<p>These slides are for DSC 100 (Introduction to Data Management) at UC San Diego, taught by Babak Salimi.</p>
<h2>Without signing in</h2>
<ul><li>The SQL boxes run on a copy of the Pagila database inside your own browser. Queries you type or run are not sent anywhere.</li>
<li>The pages are hosted on GitHub Pages and load fonts from Google Fonts; those services receive the usual web request data, such as your IP address.</li></ul>
<h2>When you sign in to answer class activities</h2>
<ul><li>Sign-in uses Google and accepts only UC San Diego (ucsd.edu) accounts. The slides receive your name, profile picture link, ucsd.edu email address and Google account ID; nothing else from your Google account is requested.</li>
<li>When you press Submit on an activity, we store your email address, the activity, your answer (a vote, a number, a short written answer, an exit ticket, or the SQL you submitted), for a submitted query whether its result matched the expected result and how many rows and columns it returned, and the time the database received it. Each activity takes one submission, and it cannot be changed afterwards. We also record when you first open the answer or the class results for an activity.</li>
<li>The answers are stored in a Supabase database (United States).</li></ul>
<h2>Who can see your answers</h2>
<ul><li>You can see your own answers. The instructor can see every student's answers.</li>
<li>Classmates see only totals across the class (for example, how many people chose each option), never names or individual answers.</li></ul>
<h2>Questions</h2>
<p>Email the instructor at <a href="mailto:bsalimi@ucsd.edu">bsalimi@ucsd.edu</a>.</p>
</body></html>`)
// the instructor's live answers page
const cfg = JSON.parse(fs.readFileSync('data/supabase.json', 'utf8'))
const acts = JSON.parse(fs.readFileSync('data/dashboard.json', 'utf8'))
fs.mkdirSync('dist/answers', { recursive: true })
fs.writeFileSync('dist/answers/index.html', fs.readFileSync('tools/dashboard.html', 'utf8').replace('/*CFG*/{}', JSON.stringify(cfg)).replace('/*ACTS*/[]', JSON.stringify(acts)))
console.log('done')
