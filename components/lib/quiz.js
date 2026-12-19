// SQL exercises on a master slide: one button along the bottom edge opens a SQL box (other questions are QuizSlide slides).
// The other types below are kept for older data only:
//   poll / choice  - buttons
//   number         - one number
//   numbers        - several labelled answers
//   text           - one short answer
//   sql / sqlfix   - a SQL answer box (sqlfix starts from the AI's query), checked against the expected result
//   exit           - the end-of-lecture exit ticket (two short answers)
// Answers are kept on the device and, once the student signs in, saved to the course database.
import { watch } from 'vue'
import { auth, saveAnswer, classCounts, listAnswers, isInstructor } from './supa.js'
import { runSql } from './db.js'
import { resultHash } from './check.js'
import { renderPanelResult } from './render.js'
import { highlightSql } from './highlight.js'
import answers from '../../data/answers.json'
import { attachUndo } from './undo.js'

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function el(tag, cls, text = '') { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e }
const store = {
  get: k => { try { return localStorage.getItem('dsc100:' + k) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem('dsc100:' + k, v) } catch {} },
}
// typing in a box must not move the slides
const quiet = (input) => input.addEventListener('keydown', e => e.stopPropagation())
const KIND = { poll: 'poll', choice: 'poll', number: 'poll', numbers: 'poll', text: 'text', exit: 'exit', sql: 'sql', sqlfix: 'sql' }

export function mountQuiz(section, quiz, context, alive) {
  if (context === 'print' || context === 'overview') return () => {}
  // Votes, short answers and exit tickets are question slides of their own (components/QuizSlide.vue);
  // only the SQL exercises keep a box on their master slide.
  if (quiz.type !== 'sql' && quiz.type !== 'sqlfix') return () => {}
  const bar = el('div', 'qz-bar')
  const status = el('span', 'qz-status')
  const stops = []
  const key = 'ans:' + quiz.id
  const kind = KIND[quiz.type] || 'text'

  async function submit(answer, correct = null, detail = null) {
    store.set(key, answer)
    status.textContent = ''
    try {
      const r = await saveAnswer(quiz.id, kind, answer, correct, detail)
      status.textContent = r.saved ? '✓ Recorded' : (auth.configured ? 'Saved here; sign in (top right) to send it' : 'Saved on this device')
    } catch (e) { status.textContent = 'Not sent: ' + e.message }
    if (pop.style.display !== 'none') showResults()
  }

  // ---- the answer controls ----
  const label = el('span', 'qz-label', quiz.label || (quiz.type === 'poll' ? 'Your vote:' : 'Your answer:'))
  bar.append(label)
  if (quiz.type === 'poll' || quiz.type === 'choice') {
    const opts = quiz.type === 'poll' ? quiz.options.map(o => `(${o})`) : quiz.options
    const vals = quiz.type === 'poll' ? quiz.options : quiz.options
    const mine = store.get(key) ?? store.get('vote:' + quiz.id)
    const btns = opts.map((t, i) => {
      const b = el('button', 'qz-opt' + (mine === vals[i] ? ' on' : ''), t)
      b.onclick = () => { btns.forEach(x => x.classList.toggle('on', x === b)); submit(vals[i]) }
      return b
    })
    bar.append(...btns)
  } else if (quiz.type === 'number' || quiz.type === 'text') {
    const inp = el('input', 'qz-input' + (quiz.type === 'number' ? ' num' : ''))
    inp.type = 'text'; inp.maxLength = quiz.type === 'number' ? 20 : 400
    if (quiz.type === 'number') inp.inputMode = 'numeric'
    inp.placeholder = quiz.type === 'number' ? 'a number' : 'type a short answer'
    inp.value = store.get(key) ?? ''
    quiet(inp)
    const go = el('button', 'qz-btn', 'Send')
    const send = () => { const v = quiz.type === 'number' ? inp.value.replace(/[,\s]/g, '') : inp.value.trim(); if (v) submit(v) }
    go.onclick = send
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send() } })
    bar.append(inp, go)
  } else if (quiz.type === 'numbers') {
    const prev = (store.get(key) ?? '').split(' | ')
    const inps = quiz.fields.map((f, i) => {
      const w = el('label', 'qz-field'); w.append(el('span', '', f))
      const inp = el('input', 'qz-input small'); inp.type = 'text'; inp.maxLength = 30; inp.value = prev[i] ?? ''
      quiet(inp); w.append(inp); bar.append(w); return inp
    })
    const go = el('button', 'qz-btn', 'Send')
    go.onclick = () => { const v = inps.map(i => i.value.trim().replace(/,/g, '')); if (v.some(Boolean)) submit(v.join(' | ')) }
    bar.append(go)
  } else if (quiz.type === 'sql' || quiz.type === 'sqlfix') {
    label.remove()
    const open = el('button', 'qz-btn qz-main', quiz.type === 'sqlfix' ? '✎ Your turn: fix this query here' : '✎ Your turn: write your query here')
    open.onclick = () => openSqlPanel()
    bar.append(open)
  } else if (quiz.type === 'exit') {
    label.remove()
    const open = el('button', 'qz-btn', '✎ Exit ticket: before you go')
    open.onclick = () => openExitPanel()
    bar.append(open)
  }

  // ---- class results ----
  const resBtn = el('button', 'qz-btn ghost', 'Class results')
  const pop = el('div', 'qz-pop'); pop.style.display = 'none'
  let timer = null
  async function showResults() {
    try {
      const rows = await classCounts(quiz.id)
      if (!rows) { pop.innerHTML = '<p class="qz-note">Sign in (top right) to see the class results.</p>'; return }
      const total = rows.reduce((a, r) => a + Number(r.n), 0)
      let h = `<p class="qz-note">${total} answer${total === 1 ? '' : 's'}</p>`
      if (kind === 'poll' || kind === 'sql') {
        let keys = kind === 'sql' ? ['correct', 'not yet'] : (quiz.options && quiz.type !== 'number' && quiz.type !== 'numbers' ? quiz.options : rows.map(r => r.answer).slice(0, 8))
        h += keys.map((k) => {
          const n = Number(rows.find(r => r.answer === k)?.n ?? 0)
          const pct = total ? Math.round(100 * n / total) : 0
          const lab = quiz.type === 'poll' ? `(${k})` : k
          return `<div class="qz-row"><span class="qz-k">${esc(lab)}</span><span class="qz-track"><span class="qz-fill" style="width:${pct}%"></span></span><span class="qz-n">${n}</span></div>`
        }).join('')
      }
      if (isInstructor() && (kind === 'text' || kind === 'exit' || kind === 'sql')) {
        const list = await listAnswers(quiz.id, 60)
        h += '<div class="qz-list">' + list.map(r => {
          let a = r.answer
          if (kind === 'exit') { try { const j = JSON.parse(a); a = `Questions: ${j.questions || '—'}\nTakeaways: ${j.takeaways || '—'}` } catch {} }
          return `<p><b>${esc(r.email.replace('@ucsd.edu', ''))}</b>${r.correct === true ? ' ✓' : r.correct === false ? ' ✗' : ''}: ${esc(a)}</p>`
        }).join('') + '</div>'
      }
      pop.innerHTML = h
    } catch (e) { pop.innerHTML = `<p class="qz-note">${esc(e.message)}</p>` }
  }
  resBtn.onclick = () => {
    const open = pop.style.display === 'none'
    pop.style.display = open ? '' : 'none'
    clearInterval(timer)
    if (open) { showResults(); timer = setInterval(() => alive() ? showResults() : clearInterval(timer), 10000) }
  }

  bar.append(status)
  const paintRes = () => { if (auth.configured && auth.user) { if (!resBtn.isConnected) bar.insertBefore(resBtn, status) } else resBtn.remove() }
  stops.push(watch(() => auth.user, paintRes))
  paintRes()
  section.append(bar, pop)

  // ---- panels ----
  function panelShell(title) {
    section.querySelectorAll('.lv-panel').forEach(p => p.remove())
    const p = el('div', 'lv-panel qz-panel')
    const head = el('div', 'lv-head'); head.append(el('span', '', title))
    const x = el('button', 'lv-btn ghost', '✕'); x.title = 'Close'; x.onclick = () => p.remove(); head.append(x)
    p.append(head); section.append(p)
    return p
  }

  function openExitPanel() {
    const p = panelShell('Exit ticket · 1 minute · ungraded')
    let prev = {}; try { prev = JSON.parse(store.get(key) || '{}') } catch {}
    const mk = (q, k) => {
      const w = el('label', 'qz-area'); w.append(el('span', '', q))
      const t = el('textarea', ''); t.rows = 3; t.maxLength = 600; t.value = prev[k] ?? ''; quiet(t); w.append(t); p.append(w); return t
    }
    const q1 = mk('What questions remain for you from today?', 'questions')
    const q2 = mk('Your 1–2 key takeaways from today', 'takeaways')
    const row = el('div', 'qz-actions'); const go = el('button', 'lv-btn', 'Send')
    const note = el('span', 'qz-status')
    go.onclick = async () => { await submit(JSON.stringify({ questions: q1.value.trim(), takeaways: q2.value.trim() })); note.textContent = status.textContent }
    row.append(go, note); p.append(row); q1.focus()
  }

  function openSqlPanel() {
    const p = panelShell(quiz.type === 'sqlfix' ? 'Fix the query (ungraded) · runs in your browser' : 'Your answer (ungraded) · runs in your browser')
    const pre = el('pre', 'code s28 qz-code')
    const code = el('span', 'lv-sql')
    try { code.contentEditable = 'plaintext-only' } catch {}
    if (code.contentEditable !== 'plaintext-only') code.contentEditable = 'true'
    code.spellcheck = false
    const starter = quiz.type === 'sqlfix' ? (section.querySelector('pre[data-q] .lv-sql')?.innerText || '') : 'SELECT '
    const saved = store.get('sql:' + quiz.id)
    code.innerHTML = highlightSql(saved || starter)
    pre.append(code)
    const row = el('div', 'qz-actions')
    const run = el('button', 'lv-btn', '▶ Run'), check = el('button', 'lv-btn', '✓ Check and submit')
    const out = el('div', 'qz-out')
    row.append(run, check)
    p.append(pre, row, out)
    const textOf = () => code.innerText.replace(/ /g, ' ').replace(/\n$/, '')
    code.addEventListener('blur', () => { code.innerHTML = highlightSql(textOf()); store.set('sql:' + quiz.id, textOf()) })
    code.addEventListener('keydown', (e) => { e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); doRun(false) } })
    attachUndo(code, textOf, (txt) => { code.innerHTML = highlightSql(txt) })
    code.focus()
    run.onclick = () => doRun(false)
    check.onclick = () => doRun(true)
    async function doRun(sub) {
      const text = textOf(); store.set('sql:' + quiz.id, text)
      out.innerHTML = '<p class="lv-note">Running…</p>'
      let r
      try { r = await runSql(text, { cached: false }) } catch (e) { out.innerHTML = `<p class="lv-err">ERROR:  ${esc(e.message)}</p>`; return }
      let verdict = '', correct = null
      const ans = answers[quiz.id]
      if (sub && ans) {
        const h = await resultHash(r)
        correct = h === ans.hash || h === ans.alt
        const want = ans.altRows ?? ans.nrows
        verdict = correct
          ? '<p class="qz-ok">✓ Your result matches the expected answer.</p>'
          : `<p class="qz-no">Not yet: your result has ${r.total} row${r.total === 1 ? '' : 's'} and ${r.cols.length} column${r.cols.length === 1 ? '' : 's'}; the expected answer has ${want} row${want === 1 ? '' : 's'}${ans.altRows ? ` (${ans.nrows} with the slide's LIMIT)` : ''} and ${ans.ncols} column${ans.ncols === 1 ? '' : 's'}.</p>`
      } else if (sub) verdict = '<p class="qz-note">This one has no automatic check.</p>'
      out.innerHTML = verdict + renderPanelResult(r)
      if (sub) await submit(text, correct, { ncols: r.cols.length, nrows: r.total })
    }
  }

  return () => { clearInterval(timer); stops.forEach(s => s()) }
}
