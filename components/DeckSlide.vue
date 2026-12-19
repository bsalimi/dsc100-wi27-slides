<script setup lang="ts">
// One master slide, rendered in its own shadow root so the deck's CSS applies exactly as in Claude Slides.
// Fragments follow Slidev's clicks; SQL blocks are editable and run on the in-browser Pagila database;
// results printed on the master slide are produced live by running the query.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useSlideContext } from '@slidev/client'
import live from '../data/live.json'
import { getDb, runSql, dbState } from './lib/db.js'
import { highlightSql } from './lib/highlight.js'
import { attachUndo } from './lib/undo.js'
import { renderTable, renderPsql, renderList, renderError, renderPanelResult } from './lib/render.js'
import { mountQuiz } from './lib/quiz.js'
import mainCss from '../decks/main.css?raw'
import sqlCss from '../decks/sql.css?raw'
import runtimeCss from './lib/runtime.css?raw'

const props = defineProps<{ deck: string, id: string }>()
const { $clicks, $renderContext, $nav, $page } = useSlideContext()
const active = computed(() => $page.value === $nav.value.currentSlideNo)
// Auto-run: once a query and the place for its result are both on screen, the query runs by itself after this delay
const AUTO_RUN_MS = 10000
const armers: Array<() => void> = []
const host = ref<HTMLElement>()
const pages = import.meta.glob('../slides/*/*.html', { query: '?raw', import: 'default' })
const CSS: Record<string, string> = { main: mainCss, sql: sqlCss }
let root: ShadowRoot | null = null
let alive = true
let unmountQuiz: (() => void) | null = null

function applyClicks() {
  if (!root) return
  const n = $clicks.value ?? 0
  root.querySelectorAll<HTMLElement>('[data-click]').forEach(el => el.classList.toggle('dk-hidden', +el.dataset.click! > n))
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') {
  const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e
}

function wire(section: HTMLElement, pre: HTMLElement, context: string) {
  const k = pre.dataset.q!
  const key = `${props.deck}/${props.id}/${k}`
  const entry: any = (live as any)[key]
  const prelude: string = entry?.prelude || ''          // earlier slides' table changes, run first (hidden)
  const hint: any = entry?.mode ? entry : null
  const out = pre.querySelector<HTMLElement>(':scope > .lv-out')
  const table = section.querySelector<HTMLElement>(`table[data-out="${k}"]`)
  const foot = section.querySelector<HTMLElement>(`[data-outfoot="${k}"]`)
  // a query whose EXPLAIN plan the slide prints: Run shows the live plan there
  const plan = hint?.mode === 'plan' ? section.querySelector<HTMLElement>(`pre[data-out="${k}"]`) : null

  // editable SQL = everything in the <pre> before the printed output
  const sql = el('span', 'lv-sql')
  while (pre.firstChild && pre.firstChild !== out) sql.appendChild(pre.firstChild)
  pre.insertBefore(sql, pre.firstChild)
  // the editable part is a block, so a click anywhere on its lines lands in it;
  // the line break before the printed output is then given by the block's end
  if (out && sql.lastChild?.nodeType === Node.TEXT_NODE && sql.lastChild.textContent!.endsWith('\n'))
    sql.lastChild.textContent = sql.lastChild.textContent!.slice(0, -1)
  const original = { html: sql.innerHTML, text: sql.textContent!.replace(/\n$/, '') }
  if (getComputedStyle(pre).position === 'static') pre.style.position = 'relative'

  const bar = el('div', 'lv-bar')
  const busyNote = el('span', 'lv-busy')
  const runBtn = el('button', 'lv-btn', plan ? '▶ EXPLAIN' : '▶ Run')
  runBtn.title = plan ? 'Show the plan the DBMS picks for this query (EXPLAIN; Ctrl or ⌘ + Enter)'
    : 'Run this query (Ctrl or ⌘ + Enter). Changes are never saved.'
  const resetBtn = el('button', 'lv-btn ghost', '↺')
  resetBtn.title = 'Put the original query back'
  resetBtn.style.display = 'none'
  bar.append(busyNote, resetBtn, runBtn)
  pre.appendChild(bar)

  try { sql.contentEditable = 'plaintext-only' } catch { /* older browsers */ }
  if (sql.contentEditable !== 'plaintext-only') sql.contentEditable = 'true'
  sql.spellcheck = false
  sql.setAttribute('autocorrect', 'off'); sql.setAttribute('autocapitalize', 'off')
  const textOf = () => sql.innerText.replace(/\u00a0/g, ' ').replace(/\n$/, '')
  // spacing and line breaks don't count as a change
  const norm = (t: string) => t.replace(/\s+/g, ' ').trim()
  const edited = () => norm(textOf()) !== norm(original.text)
  // leave the text alone on focus, so the caret stays where the click put it
  sql.addEventListener('focus', () => { bar.classList.add('on'); pre.classList.add('lv-editing') })
  sql.addEventListener('blur', () => {
    bar.classList.remove('on'); pre.classList.remove('lv-editing')
    if (edited()) sql.innerHTML = highlightSql(textOf())
    else sql.innerHTML = original.html
    resetBtn.style.display = edited() ? '' : 'none'
  })
  // a click on the box's padding, outside the text, puts the caret at the end
  pre.addEventListener('mousedown', (e) => {
    if (e.target !== pre) return
    e.preventDefault(); sql.focus()
    const r = document.createRange(); r.selectNodeContents(sql); r.collapse(false)
    const sel = (root as any)?.getSelection?.() ?? document.getSelection(); sel?.removeAllRanges(); sel?.addRange(r)
  })
  sql.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run() }
    if (e.key === 'Escape') sql.blur()
  })
  sql.addEventListener('paste', (e) => {
    if (sql.contentEditable === 'plaintext-only') return
    e.preventDefault(); document.execCommand('insertText', false, e.clipboardData?.getData('text/plain') ?? '')
  })
  runBtn.addEventListener('click', () => run())
  const undo = attachUndo(sql, textOf, (t: string) => {
    sql.innerHTML = highlightSql(t)
    resetBtn.style.display = edited() ? '' : 'none'
  })

  const slots = [out, table, foot, plan].filter(Boolean) as HTMLElement[]
  const slot = plan ?? (hint?.mode === 'table' ? table : out) ?? table ?? out
  let errBox: HTMLElement | null = null   // an error shown where a table result goes

  function panel(html: string, title: string) {
    section.querySelectorAll('.lv-panel').forEach(p => p.remove())
    const p = el('div', 'lv-panel'); p.dataset.for = k
    const head = el('div', 'lv-head'); head.append(el('span', '', title))
    const x = el('button', 'lv-btn ghost', '✕'); x.title = 'Close'; x.onclick = () => p.remove()
    head.append(x)
    const body = el('div', ''); body.innerHTML = html
    p.append(head, body)
    section.appendChild(p)
  }

  // before Run, the result area keeps its place on the slide but stays empty
  const IDLE = 'Run it to see the result'
  function waitForRun() {
    slots.forEach(s => s.classList.add('lv-pending'))
    errBox?.remove(); errBox = null
    if (table) table.style.display = ''
    busyNote.textContent = IDLE; busyNote.classList.add('idle')
  }
  resetBtn.addEventListener('click', () => {
    sql.innerHTML = original.html; resetBtn.style.display = 'none'
    undo.record()                                   // so Ctrl/⌘ + Z can bring the edited query back
    section.querySelector('.lv-panel')?.remove()
    if (slot && hint) waitForRun()
  })

  // how many result rows fit between the top of the result and the bottom of the slide
  function rowsThatFit(target: HTMLElement, rowsNow: number) {
    const sr = section.getBoundingClientRect()
    const scale = sr.height / (section.offsetHeight || sr.height) || 1
    const tr = target.getBoundingClientRect()
    const rowH = Math.max(18, tr.height / scale / Math.max(1, rowsNow))
    const room = (sr.bottom - tr.top) / scale - 70
    return Math.max(1, Math.floor(room / rowH) - 2)
  }

  function showResult(r: any) {
    const same = !edited()
    if (plan) {
      const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      plan.innerHTML = `<span class="sq-c">${esc(r.rows.map((x: any) => String(x[0])).join('\n'))}</span>`
      return
    }
    if (!r.cols.length) { showError(null, `${r.note || 'Done.'} Nothing returned.`); return }
    if (hint.mode === 'table' && table) {
      const fit = same ? hint.shown : Math.max(hint.shown ?? 1, rowsThatFit(table, (hint.shown ?? 1) + 1))
      renderTable(table, foot, r, same ? hint : { shown: fit, more: true })
    } else if (out) {
      if (same && hint.mode === 'psql') renderPsql(out, r, hint)
      else if (same && hint.mode === 'list' && r.cols.length === 1) renderList(out, r, hint)
      else {
        const lines = Math.max(1, (out.textContent || '').split('\n').length)
        const fit = Math.max(hint.shown ?? 1, rowsThatFit(out, lines))
        renderPsql(out, r, { shown: fit, footer: r.total > fit })
      }
    }
  }
  function showError(msg: string | null, note?: string) {
    const text = note ?? `ERROR:  ${msg}`
    if (plan) { msg ? renderError(plan, msg) : (plan.textContent = text); return }
    if (out) { msg ? renderError(out, msg) : (out.textContent = text) }
    else if (table) {
      table.style.display = 'none'
      errBox = errBox ?? el('p', 'lv-inerr')
      errBox.className = msg ? 'lv-inerr' : 'lv-inerr note'
      errBox.textContent = text
      if (!errBox.isConnected) table.insertAdjacentElement('afterend', errBox)
    }
  }

  let busy = false, again = false
  async function run() {
    // a click while the database is still loading (or a run is going) is queued, never dropped
    if (busy) { again = true; return }
    busy = true
    busyNote.classList.remove('idle')
    busyNote.textContent = dbState.status === 'ready' ? 'running…' : 'loading the database…'
    try {
      const r: any = await runSql(plan ? `EXPLAIN (COSTS OFF) ${textOf()}` : textOf(), { cached: true, prelude })
      if (!alive) return
      if (slot && hint) {
        // the result appears where the slide shows it, for the slide's query or a changed one
        errBox?.remove(); errBox = null; if (table) table.style.display = ''
        showResult(r)
        slots.forEach(s => s.classList.remove('lv-pending'))
      } else panel(renderPanelResult(r), edited() ? 'Result of your query' : 'Result')
    }
    catch (e: any) {
      if (!alive) return
      const msg = String(e?.message ?? e)
      if (dbState.status === 'error') panel(`<p class="lv-err">${msg}</p>`, 'The database could not load in this browser')
      else if (slot && hint) { showError(msg); slots.forEach(s => s.classList.remove('lv-pending')) }
      else panel(`<p class="lv-err">ERROR:  ${msg.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`, 'Error')
    }
    finally { busy = false; busyNote.textContent = ''; if (again && alive) { again = false; run() } }
  }

  // printed and overview pages keep the master's result; a live slide waits for Run
  if (hint && slot && context !== 'overview' && context !== 'print') waitForRun()

  // 10 s after the query and its result area are on screen, run it once by itself (if nobody ran or changed it)
  if (hint && slot && (context === 'slide' || context === 'presenter')) {
    let timer: ReturnType<typeof setTimeout> | null = null, done = false
    const shownNow = () => active.value && !pre.closest('.dk-hidden') && !slot.closest('.dk-hidden')
    armers.push(() => {
      if (done || !shownNow()) { if (timer) { clearTimeout(timer); timer = null } return }
      if (timer) return
      timer = setTimeout(() => {
        timer = null
        if (!alive || done || !shownNow() || busy) return
        if (!edited() && slots.some(s => s.classList.contains('lv-pending'))) { done = true; run() }
      }, AUTO_RUN_MS)
    })
    runBtn.addEventListener('click', () => { done = true })
  }
}

onMounted(async () => {
  const load = pages[`../slides/${props.deck}/${props.id}.html`]
  if (!load || !host.value) return
  const html = ((await load()) as string).replaceAll('%BASE%', import.meta.env.BASE_URL)
  if (!alive || !host.value) return
  const context = String($renderContext?.value ?? 'slide')
  root = host.value.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>${CSS[props.deck] ?? ''}\n${runtimeCss}</style><div class="dk${context === 'print' ? ' print' : ''}">${html}</div>`
  applyClicks()
  const section = root.querySelector('section') as HTMLElement
  const pres = [...root.querySelectorAll<HTMLElement>('pre[data-q]:not([data-norun])')]
  if (pres.length && context !== 'overview') getDb().catch(() => {})
  pres.forEach(p => wire(section, p, context))
  setTimeout(arm, 0)
  if (section.dataset.quiz) {
    try { unmountQuiz = mountQuiz(section, JSON.parse(section.dataset.quiz), context, () => alive) } catch (e) { console.error(e) }
    if (context !== 'print' && context !== 'overview') getDb().catch(() => {})
  }
})
watch($clicks, applyClicks)
const arm = () => armers.forEach(f => f())
watch([active, $clicks], () => setTimeout(arm, 0))
onBeforeUnmount(() => { alive = false; unmountQuiz?.() })
</script>

<template>
  <div ref="host" class="dk-host" />
</template>

<style>
.dk-host { position: absolute; inset: 0; background: #FFFFFF; }
</style>
