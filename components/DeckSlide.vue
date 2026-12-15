<script setup lang="ts">
// One master slide, rendered in its own shadow root so the deck's CSS applies exactly as in Claude Slides.
// Fragments follow Slidev's clicks; SQL blocks are editable and run on the in-browser Pagila database;
// results printed on the master slide are produced live by running the query.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useSlideContext } from '@slidev/client'
import live from '../data/live.json'
import { getDb, runSql, dbState } from './lib/db.js'
import { highlightSql } from './lib/highlight.js'
import { renderTable, renderPsql, renderList, renderError, renderPanelResult } from './lib/render.js'
import { mountQuiz } from './lib/quiz.js'
import mainCss from '../decks/main.css?raw'
import sqlCss from '../decks/sql.css?raw'
import runtimeCss from './lib/runtime.css?raw'

const props = defineProps<{ deck: string, id: string }>()
const { $clicks, $renderContext } = useSlideContext()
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
  const hint: any = (live as any)[key]
  const out = pre.querySelector<HTMLElement>(':scope > .lv-out')
  const table = section.querySelector<HTMLElement>(`table[data-out="${k}"]`)
  const foot = section.querySelector<HTMLElement>(`[data-outfoot="${k}"]`)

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
  const runBtn = el('button', 'lv-btn', '▶ Run')
  runBtn.title = 'Run this query (Ctrl or ⌘ + Enter). Changes are never saved.'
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
  const edited = () => textOf() !== original.text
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
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(false) }
    if (e.key === 'Escape') sql.blur()
  })
  sql.addEventListener('paste', (e) => {
    if (sql.contentEditable === 'plaintext-only') return
    e.preventDefault(); document.execCommand('insertText', false, e.clipboardData?.getData('text/plain') ?? '')
  })
  resetBtn.addEventListener('click', () => {
    sql.innerHTML = original.html; resetBtn.style.display = 'none'
    if (hint) run(true); else section.querySelector('.lv-panel')?.remove()
  })
  runBtn.addEventListener('click', () => run(false))

  const slots = [out, table, foot].filter(Boolean) as HTMLElement[]

  function panel(html: string, title: string) {
    section.querySelector(`.lv-panel[data-for="${k}"]`)?.remove()
    section.querySelectorAll('.lv-panel').forEach(p => p.remove())
    const p = el('div', 'lv-panel'); p.dataset.for = k
    const head = el('div', 'lv-head'); head.append(el('span', '', title))
    const x = el('button', 'lv-btn ghost', '✕'); x.title = 'Close'; x.onclick = () => p.remove()
    head.append(x)
    const body = el('div', ''); body.innerHTML = html
    p.append(head, body)
    section.appendChild(p)
  }

  let busy = false, again = false
  async function run(auto: boolean) {
    // a click while the database is still loading (or a run is going) is queued, never dropped
    if (busy) { if (!auto) again = true; return }
    busy = true
    const text = textOf()
    busyNote.textContent = dbState.status === 'ready' ? 'running…' : 'loading the database…'
    try {
      const r: any = await runSql(text, { cached: true })
      if (!alive) return
      // the slide's own query fills the slide's result; a changed query shows its full result in a panel
      const inPlace = hint && hint.mode !== 'error' && (auto || !edited())
      if (inPlace && hint.mode === 'table' && table) renderTable(table, foot, r, hint)
      else if (inPlace && hint.mode === 'psql' && out) renderPsql(out, r, hint)
      else if (inPlace && hint.mode === 'list' && out && r.cols.length === 1) renderList(out, r, hint)
      else if (!auto) panel(renderPanelResult(r), edited() ? 'Result of your query' : 'Result')
      slots.forEach(s => s.classList.remove('lv-pending'))
      if (!auto && hint && hint.mode === 'error') panel('<p class="lv-note">This query ran without an error.</p>' + renderPanelResult(r), 'Result')
    }
    catch (e: any) {
      if (!alive) return
      const msg = String(e?.message ?? e)
      if (dbState.status === 'error') { slots.forEach(s => s.classList.remove('lv-pending')); if (!auto) panel(`<p class="lv-err">${msg}</p>`, 'The database could not load in this browser') }
      else if (hint?.mode === 'error' && out && (auto || !edited())) { renderError(out, msg); out.classList.remove('lv-pending') }
      else if (!auto) panel(`<p class="lv-err">ERROR:  ${msg.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`, 'Error')
      else slots.forEach(s => s.classList.remove('lv-pending'))
    }
    finally { busy = false; busyNote.textContent = ''; if (again && alive) { again = false; run(false) } }
  }

  if (hint && context !== 'overview') {
    slots.forEach(s => s.classList.add('lv-pending'))
    run(true)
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
  if (section.dataset.quiz) {
    try { unmountQuiz = mountQuiz(section, JSON.parse(section.dataset.quiz), context, () => alive) } catch (e) { console.error(e) }
    if (context !== 'print' && context !== 'overview') getDb().catch(() => {})
  }
})
watch($clicks, applyClicks)
onBeforeUnmount(() => { alive = false; unmountQuiz?.() })
</script>

<template>
  <div ref="host" class="dk-host" />
</template>

<style>
.dk-host { position: absolute; inset: 0; background: #FFFFFF; }
</style>
