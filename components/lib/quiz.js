// In-class questions on a slide: a vote bar for "(a)/(b)/(c)" questions, and an answer box for "Write it" SQL exercises.
import { watch } from 'vue'
import { auth, signIn, signOut, saveAnswer, classCounts, isInstructor } from './supa.js'
import { runSql } from './db.js'
import { resultHash } from './check.js'
import { renderPanelResult } from './render.js'
import { highlightSql } from './highlight.js'
import answers from '../../data/answers.json'

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function el(tag, cls, text = '') { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e }
const store = {
  get: k => { try { return localStorage.getItem('dsc100:' + k) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem('dsc100:' + k, v) } catch {} },
}

export function mountQuiz(section, quiz, context, alive) {
  if (context === 'print' || context === 'overview') return () => {}
  const bar = el('div', 'qz-bar')
  const status = el('span', 'qz-status')
  const authBox = el('span', 'qz-auth')
  const stops = []

  function paintAuth() {
    authBox.innerHTML = ''
    if (!auth.configured) { authBox.textContent = 'Not recorded: answers stay in this browser'; return }
    if (auth.user) {
      authBox.append(el('span', '', auth.email))
      const o = el('button', 'qz-link', 'sign out'); o.onclick = () => signOut(); authBox.append(o)
    } else {
      const i = el('button', 'qz-btn', 'Sign in with UCSD to record'); i.onclick = () => signIn(); authBox.append(i)
    }
  }
  stops.push(watch(() => [auth.user, auth.email], paintAuth))

  // class results (bars), for anyone signed in; refreshes in the presenter view
  const resBtn = el('button', 'qz-btn ghost', 'Class results')
  const pop = el('div', 'qz-pop'); pop.style.display = 'none'
  let timer = null
  async function showResults() {
    try {
      const rows = await classCounts(quiz.id)
      if (!rows) { pop.innerHTML = '<p class="qz-note">Sign in to see the class results.</p>'; return }
      const total = rows.reduce((a, r) => a + Number(r.n), 0)
      const keys = quiz.type === 'poll' ? quiz.options : ['correct', 'not yet']
      pop.innerHTML = `<p class="qz-note">${total} answer${total === 1 ? '' : 's'}</p>` + keys.map((k) => {
        const n = Number(rows.find(r => r.answer === k)?.n ?? 0)
        const pct = total ? Math.round(100 * n / total) : 0
        return `<div class="qz-row"><span class="qz-k">${quiz.type === 'poll' ? `(${k})` : esc(k)}</span><span class="qz-track"><span class="qz-fill" style="width:${pct}%"></span></span><span class="qz-n">${n}</span></div>`
      }).join('')
    } catch (e) { pop.innerHTML = `<p class="qz-note">${esc(e.message)}</p>` }
  }
  resBtn.onclick = () => {
    const open = pop.style.display === 'none'
    pop.style.display = open ? '' : 'none'
    clearInterval(timer)
    if (open) { showResults(); if (context === 'presenter' || isInstructor()) timer = setInterval(() => alive() ? showResults() : clearInterval(timer), 3000) }
  }

  if (quiz.type === 'poll') {
    bar.append(el('span', 'qz-label', 'Your vote:'))
    const mine = store.get('vote:' + quiz.id)
    const btns = quiz.options.map((o) => {
      const b = el('button', 'qz-opt' + (mine === o ? ' on' : ''), `(${o})`)
      b.onclick = async () => {
        btns.forEach(x => x.classList.toggle('on', x === b)); store.set('vote:' + quiz.id, o)
        status.textContent = ''
        try { const r = await saveAnswer(quiz.id, 'poll', o); status.textContent = r.saved ? 'Recorded' : '' } catch (e) { status.textContent = 'Not recorded: ' + e.message }
      }
      return b
    })
    bar.append(...btns)
  } else {
    const open = el('button', 'qz-btn', '✎ Write your answer here')
    open.onclick = () => openSqlPanel()
    bar.append(open)
  }
  bar.append(status); if (auth.configured) bar.append(resBtn); bar.append(authBox)
  section.append(bar, pop)
  paintAuth()

  function openSqlPanel() {
    section.querySelectorAll('.lv-panel').forEach(p => p.remove())
    const p = el('div', 'lv-panel qz-panel')
    const head = el('div', 'lv-head'); head.append(el('span', '', 'Your answer (ungraded) · runs in your browser'))
    const x = el('button', 'lv-btn ghost', '✕'); x.title = 'Close'; x.onclick = () => p.remove(); head.append(x)
    const pre = el('pre', 'code s28 qz-code')
    const code = el('span', 'lv-sql')
    code.contentEditable = 'plaintext-only'; if (code.contentEditable !== 'plaintext-only') code.contentEditable = 'true'
    code.spellcheck = false
    const saved = store.get('sql:' + quiz.id)
    code.textContent = saved || 'SELECT '
    if (saved) code.innerHTML = highlightSql(saved)
    pre.append(code)
    const row = el('div', 'qz-actions')
    const run = el('button', 'lv-btn', '▶ Run'), check = el('button', 'lv-btn', '✓ Check and submit')
    const out = el('div', 'qz-out')
    row.append(run, check)
    p.append(head, pre, row, out)
    section.append(p)
    code.addEventListener('focus', () => { code.textContent = code.textContent })
    code.addEventListener('blur', () => { code.innerHTML = highlightSql(code.textContent); store.set('sql:' + quiz.id, code.textContent) })
    code.addEventListener('keydown', (e) => { e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); doRun(false) } })
    code.focus()
    run.onclick = () => doRun(false)
    check.onclick = () => doRun(true)
    async function doRun(submit) {
      const text = code.textContent; store.set('sql:' + quiz.id, text)
      out.innerHTML = '<p class="lv-note">Running…</p>'
      let r
      try { r = await runSql(text, { cached: false }) } catch (e) { out.innerHTML = `<p class="lv-err">ERROR:  ${esc(e.message)}</p>`; return }
      let verdict = '', correct = null
      const key = answers[quiz.id]
      if (submit && key) {
        const h = await resultHash(r)
        correct = h === key.hash || h === key.alt
        verdict = correct
          ? '<p class="qz-ok">✓ Your result matches the expected answer.</p>'
          : `<p class="qz-no">Not yet: your result has ${r.total} row${r.total === 1 ? '' : 's'} and ${r.cols.length} column${r.cols.length === 1 ? '' : 's'}; the expected answer has ${key.altRows ?? key.nrows} row${(key.altRows ?? key.nrows) === 1 ? '' : 's'}${key.altRows ? ` (${key.nrows} with the slide's LIMIT)` : ''} and ${key.ncols} column${key.ncols === 1 ? '' : 's'}.</p>`
      } else if (submit) verdict = '<p class="qz-note">This exercise has no automatic check.</p>'
      out.innerHTML = verdict + renderPanelResult(r)
      if (submit) {
        try { const s = await saveAnswer(quiz.id, 'sql', text, correct, { ncols: r.cols.length, nrows: r.total }); status.textContent = s.saved ? 'Submitted' : '' }
        catch (e) { status.textContent = 'Not recorded: ' + e.message }
      }
    }
  }

  return () => { clearInterval(timer); stops.forEach(s => s()) }
}
