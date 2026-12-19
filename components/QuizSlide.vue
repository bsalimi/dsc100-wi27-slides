<script setup lang="ts">
// A question on a slide of its own: an in-class multiple-choice question, or the end-of-lecture exit ticket
// (multiple-choice questions, one at a time, then a comment box), or several in-class questions on one slide
// (one at a time, no comment box). Data: data/questions.json.
// Answers stay on the device; once the student signs in they also reach the course database.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onSlideEnter, useSlideContext } from '@slidev/client'
import bank from '../data/questions.json'
import { auth, saveAnswer, myAnswers, classCounts, listAnswers, isInstructor, markRevealed } from './lib/supa.js'
import { highlightSql } from './lib/highlight.js'

const props = defineProps<{ id: string }>()
const { $renderContext } = useSlideContext()
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']
const item: any = (bank as any).questions.find((q: any) => q.id === props.id) ?? (bank as any).exits.find((q: any) => q.id === props.id)
const isMulti = !!item?.questions                     // several questions, answered one at a time
const isExit = isMulti && item.exit !== false         // an exit ticket (green), not an in-class activity
const hasEssay = isMulti && !!item.essay
const steps: any[] = item ? (isMulti ? item.questions : [item]) : []
const store = {
  get: (k: string) => { try { return localStorage.getItem('dsc100:' + k) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem('dsc100:' + k, v) } catch {} },
}
const qid = (i: number) => (isMulti ? `${item.id}/q${i + 1}` : item.id)
const essayId = hasEssay ? `${item.id}/essay` : ''
const kicker = item?.kicker ?? (isExit ? 'Exit ticket' : 'Question')

const step = ref(0)                                   // 0..n-1 questions, n = the comment box (if any)
const picked = ref<(number | null)[]>(steps.map((_, i) => { const v = store.get('ans:' + qid(i)); const k = v ? LETTERS.indexOf(v) : -1; return k >= 0 ? k : null }))
// recorded: the answer was submitted (to the course database; on this device only when the site has no database).
// Each answer is submitted once and is final from then on; the database refuses a second submission and keeps
// the time. The answer and the class results show only after submitting; seeing them is recorded too (revealed).
const recorded = ref<boolean[]>(steps.map((_, i) => store.get('rec:' + qid(i)) === '1'))
const at = ref<(string | null)[]>(steps.map((_, i) => store.get('at:' + qid(i))))
const locked = ref<boolean[]>(steps.map((_, i) => store.get('lock:' + qid(i)) === '1'))   // revealed: the answer or class results were seen
const shown = ref<boolean[]>(steps.map((_, i) => isMulti && recorded.value[i]))
const canSee = (i: number) => isInstructor() || recorded.value[i]
const hhmm = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const when = (i: number) => at.value[i] ? ' at ' + hhmm(new Date(at.value[i] as string)) : ''
function lock(i: number) {
  if (locked.value[i]) return
  locked.value[i] = true; store.set('lock:' + qid(i), '1')
  markRevealed(qid(i)).catch(() => {})
}
function reveal(i: number) { shown.value[i] = true; lock(i) }
const status = ref('')
const essay = ref(store.get('ans:' + essayId) ?? '')
const essaySent = ref(hasEssay && store.get('rec:' + essayId) === '1')
const counts = ref<Record<string, number> | null>(null)
const showCounts = ref(false)
const answers = ref<any[]>([])
let timer: any = null

const cur = computed(() => steps[Math.min(step.value, steps.length - 1)])
const onComment = computed(() => hasEssay && step.value >= steps.length)
const short = computed(() => cur.value && cur.value.options.every((o: string) => o.length <= 34))
const ctx = computed(() => (cur.value?.context ?? []).map((c: any) => c.table ? { table: c.table } : c.sql ? { html: highlightSql(c.sql), sql: true } : { html: esc(c.out ?? c.text ?? ''), sql: false }))
const print = computed(() => ['print', 'overview'].includes($renderContext.value))

function esc(s: string) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') }
const needSignIn = () => auth.configured && !auth.user

function setRecorded(i: number, d: Date) {
  recorded.value[i] = true; store.set('rec:' + qid(i), '1')
  at.value[i] = d.toISOString(); store.set('at:' + qid(i), at.value[i] as string)
}

// picking only selects; Submit sends it, once
function choose(k: number) {
  const i = Math.min(step.value, steps.length - 1)
  if (recorded.value[i]) { status.value = 'You submitted' + when(i) + '. Your answer is final.'; return }
  picked.value[i] = k
  store.set('ans:' + qid(i), LETTERS[k])
  status.value = needSignIn() ? 'Sign in (top right), then press Submit.' : 'Press Submit when you are sure: you can submit once.'
}

async function submit() {
  const i = Math.min(step.value, steps.length - 1)
  const k = picked.value[i]
  if (k === null || recorded.value[i]) return
  if (needSignIn()) { status.value = 'Sign in (top right) to submit. Your choice is kept on this device.'; return }
  try {
    const r: any = await saveAnswer(qid(i), 'poll', LETTERS[k], k === steps[i].answer)
    setRecorded(i, r.saved ? r.at : new Date())
    status.value = (r.saved ? '✓ Submitted' : '✓ Submitted on this device') + when(i) + '. Your answer is final.'
    if (isMulti) reveal(i)
  } catch (e: any) {
    if (e.final) {                               // submitted earlier, perhaps on another device
      const m = e.mine
      if (m) { const j = LETTERS.indexOf(m.answer); if (j >= 0) { picked.value[i] = j; store.set('ans:' + qid(i), m.answer) } }
      setRecorded(i, m?.at ?? new Date())
      status.value = 'You submitted earlier' + when(i) + '. Your answer is final.'
      if (isMulti) reveal(i)
    } else status.value = 'Not sent: ' + e.message
  }
  if (showCounts.value) loadCounts()
}

async function sendEssay() {
  const t = essay.value.trim()
  if (!t || essaySent.value) return
  store.set('ans:' + essayId, t)
  if (needSignIn()) { status.value = 'Sign in (top right) to send. Your text is kept on this device.'; return }
  try {
    const r: any = await saveAnswer(essayId, 'text', t)
    essaySent.value = true; store.set('rec:' + essayId, '1')
    status.value = (r.saved ? '✓ Sent at ' + hhmm(r.at) : '✓ Kept on this device') + '. Thank you.'
  } catch (e: any) {
    if (e.final) { essaySent.value = true; store.set('rec:' + essayId, '1'); if (e.mine) essay.value = e.mine.answer; status.value = 'You sent your comments earlier.' }
    else status.value = 'Not sent: ' + e.message
  }
}

// after sign-in (and on load), bring back what this student already submitted, from any device
async function restore() {
  if (!auth.user) return
  try {
    const mine: any = await myAnswers([...steps.map((_, i) => qid(i)), ...(hasEssay ? [essayId] : [])])
    steps.forEach((_, i) => {
      const m = mine[qid(i)]
      if (!m) return
      const j = LETTERS.indexOf(m.answer); if (j >= 0) { picked.value[i] = j; store.set('ans:' + qid(i), m.answer) }
      setRecorded(i, m.at)
      if (m.revealed) { locked.value[i] = true; store.set('lock:' + qid(i), '1') }
      if (isMulti) shown.value[i] = true
    })
    if (hasEssay && mine[essayId]) { essay.value = mine[essayId].answer; essaySent.value = true; store.set('rec:' + essayId, '1') }
  } catch { /* offline: keep what this device knows */ }
}
watch(() => auth.user?.id, () => restore(), { immediate: true })

async function loadCounts() {
  try {
    const id = onComment.value ? essayId : qid(Math.min(step.value, steps.length - 1))
    const rows = await classCounts(id)
    if (!rows) { counts.value = null; return }
    const c: Record<string, number> = {}
    rows.forEach((r: any) => { c[r.answer] = Number(r.n) })
    counts.value = c
    answers.value = onComment.value && isInstructor() ? await listAnswers(essayId, 200) : []
  } catch { counts.value = null }
}
function toggleCounts() {
  showCounts.value = !showCounts.value
  if (showCounts.value && !onComment.value) lock(Math.min(step.value, steps.length - 1))   // seeing the class's answers makes yours final
  clearInterval(timer)
  if (showCounts.value) { loadCounts(); timer = setInterval(loadCounts, 10000) }
}
watch(step, () => {
  status.value = ''
  if (onComment.value && showCounts.value) { showCounts.value = false; clearInterval(timer) }   // no class view of comments
  else if (showCounts.value) loadCounts()
  fit()
})

// size the text so the slide is filled but nothing spills (again when the answer is shown)
const root = ref<HTMLElement>()
const k = ref(1)
async function fit() {
  await nextTick()
  const el = root.value
  if (!el || !el.clientHeight) return
  let v = 1.36
  for (; v > 0.62; v -= 0.03) { k.value = v; await nextTick(); if (el.scrollHeight <= el.clientHeight + 1) break }
}
onMounted(() => { fit(); setTimeout(fit, 400) })
onSlideEnter(() => fit())
watch(shown, () => fit(), { deep: true })
onBeforeUnmount(() => clearInterval(timer))

const total = computed(() => counts.value ? Object.values(counts.value).reduce((a, b) => a + b, 0) : 0)
const pct = (k: number) => counts.value && total.value ? Math.round(100 * (counts.value[LETTERS[k]] ?? 0) / total.value) : 0
const quiet = (e: KeyboardEvent) => e.stopPropagation()
const i = computed(() => Math.min(step.value, steps.length - 1))
</script>

<template>
  <div v-if="item" ref="root" class="qs" :class="{ exit: isExit }" :style="{ '--k': k }">
    <p class="qs-kicker">{{ kicker }}</p>
    <h2 class="qs-title">{{ item.title }}</h2>

    <div v-if="isMulti" class="qs-steps">
      <button v-for="(s, k) in steps" :key="k" class="qs-dot" :class="{ on: step === k, done: recorded[k] }" @click="step = k">Question {{ k + 1 }}</button>
      <button v-if="hasEssay" class="qs-dot" :class="{ on: onComment, done: essaySent }" @click="step = steps.length">Your comments</button>
    </div>

    <template v-if="!onComment">
      <p class="qs-stem">{{ cur.stem }}</p>
      <template v-for="(c, k) in ctx" :key="k">
        <table v-if="c.table" class="qs-table">
          <thead><tr><th v-for="(h, j) in c.table.cols" :key="j" :class="{ n: c.table.num?.includes(j) }">{{ h }}</th></tr></thead>
          <tbody><tr v-for="(r, i2) in c.table.rows" :key="i2"><td v-for="(v, j) in r" :key="j" :class="{ n: c.table.num?.includes(j) }">{{ v }}</td></tr></tbody>
        </table>
        <pre v-else class="qs-code" :class="{ out: !c.sql }" v-html="c.html" />
      </template>
      <div class="qs-opts" :class="{ two: short }">
        <button v-for="(o, k) in cur.options" :key="k" class="qs-opt"
                :class="{ picked: picked[i] === k, right: shown[i] && k === cur.answer, wrong: shown[i] && picked[i] === k && k !== cur.answer }"
                :disabled="print || recorded[i]" @click="choose(k)">
          <span v-if="showCounts && counts" class="qs-bar" :style="{ width: pct(k) + '%' }" />
          <span class="qs-letter">{{ LETTERS[k] }}</span>
          <span class="qs-text">{{ o }}</span>
          <span v-if="showCounts && counts" class="qs-pct">{{ pct(k) }}%</span>
        </button>
      </div>
      <div class="qs-explain" :class="{ off: !shown[i] }">
        <p class="qs-explain-t">{{ picked[i] === null ? 'The answer is ' : (picked[i] === cur.answer ? 'Right: the answer is ' : 'Not quite: the answer is ') }}{{ LETTERS[cur.answer] }}.</p>
        <p>{{ cur.explain }}</p>
      </div>
    </template>

    <template v-else>
      <p class="qs-stem">{{ item.essay }}</p>
      <textarea v-model="essay" class="qs-essay" rows="6" maxlength="1500" placeholder="A sentence or two is plenty." :disabled="essaySent" @keydown="quiet" />
      <!-- comments are private: they are never shown as class results (the instructor reads them on the dashboard) -->
    </template>

    <div class="qs-foot" v-if="!print">
      <span class="qs-status">{{ status }}</span>
      <span v-if="showCounts && counts" class="qs-n">{{ total }} answer{{ total === 1 ? '' : 's' }}</span>
      <template v-if="!isMulti">
        <button v-if="!recorded[0]" class="qs-btn" :disabled="picked[0] === null" :title="picked[0] === null ? 'Pick an answer first' : ''" @click="submit">Submit</button>
        <button class="qs-btn" :class="{ ghost: !recorded[0] }" :disabled="!canSee(0)" :title="canSee(0) ? '' : 'Submit your answer first (sign in, top right)'" @click="shown[0] ? (shown[0] = false) : reveal(0)">{{ shown[0] ? 'Hide the answer' : 'Show the answer' }}</button>
      </template>
      <template v-else>
        <button v-if="step > 0" class="qs-btn ghost" @click="step--">← Back</button>
        <button v-if="!onComment && !recorded[i]" class="qs-btn" :disabled="picked[i] === null" @click="submit">Submit</button>
        <button v-if="!onComment && (hasEssay || step < steps.length - 1)" class="qs-btn" :class="{ ghost: !recorded[i] }" @click="step++">{{ recorded[i] ? 'Next' : 'Skip' }} →</button>
        <button v-if="onComment" class="qs-btn" :disabled="!essay.trim() || essaySent" @click="sendEssay">{{ essaySent ? 'Sent' : 'Send' }}</button>
      </template>
      <button v-if="auth.configured && auth.user && !onComment && (isInstructor() || recorded[i])" class="qs-btn ghost" @click="toggleCounts">{{ showCounts ? 'Hide class results' : 'Class results' }}</button>
    </div>
  </div>
  <div v-else class="qs"><p class="qs-stem">Question {{ id }} is missing from data/questions.json.</p></div>
</template>

<style>
.qs { position: absolute; inset: 0; padding: 48px 64px 44px; box-sizing: border-box; display: flex; flex-direction: column; gap: calc(28px * var(--k, 1));
  font-family: Inter, Arial, sans-serif; color: #172033; background: #FFFFFF; text-align: left; }
.qs * { box-sizing: border-box; }
.qs > * { flex-shrink: 0; }
.qs-explain.off { display: none; }
.qs-kicker { margin: 0; align-self: flex-start; font: 600 calc(24px * min(var(--k, 1), 1.05))/1 Inter, Arial, sans-serif; color: #1D4ED8; background: #EFF4FF; border: 2px solid #BFD0FA; border-radius: 999px; padding: calc(10px * var(--k, 1)) calc(18px * var(--k, 1)); }
.qs.exit .qs-kicker { color: #166534; background: #EEF8F1; border-color: #B7E0C4; }
.qs-title { margin: 0; font: 600 calc(52px * min(var(--k, 1), 1.08))/1.15 Inter, Arial, sans-serif; color: #172033; }
.qs-stem { margin: 0; font: 500 calc(38px * var(--k, 1))/1.35 Inter, Arial, sans-serif; color: #172033; }
.qs-code { margin: 0; font: 400 calc(28px * var(--k, 1))/1.35 'Roboto Mono', 'Courier New', monospace; color: #172033; background: #F6F8FA; border: 1px solid #E1E3E5; border-radius: 10px; padding: calc(12px * var(--k, 1)) calc(18px * var(--k, 1)); white-space: pre; overflow: hidden; }
.qs-code.out { background: #FFFFFF; }
.qs-code .sq-k { color: #6D28D9; font-weight: 600; } .qs-code .sq-f { color: #1D4ED8; } .qs-code .sq-s { color: #166534; }
.qs-code .sq-n { color: #854D0E; } .qs-code .sq-c { color: #676D7A; font-style: italic; }
.qs-opts { display: grid; grid-template-columns: 1fr; gap: calc(18px * var(--k, 1)); }
.qs-opts.two { grid-template-columns: 1fr 1fr; }
.qs-opt { position: relative; overflow: hidden; display: flex; align-items: center; gap: calc(18px * var(--k, 1)); width: 100%; text-align: left; cursor: pointer;
  font: 500 calc(34px * var(--k, 1))/1.25 Inter, Arial, sans-serif; color: #172033; background: #FFFFFF; border: 2px solid #C9D2DE; border-radius: 18px; padding: calc(22px * var(--k, 1)) calc(24px * var(--k, 1)); }
.qs-opt:hover:not(:disabled) { border-color: #1D4ED8; background: #F7F9FF; }
.qs-opt:disabled { cursor: default; }
.qs-letter { position: relative; flex: 0 0 auto; width: calc(54px * var(--k, 1)); height: calc(54px * var(--k, 1)); border-radius: 50%; display: grid; place-items: center;
  font: 700 calc(28px * var(--k, 1))/1 Inter, Arial, sans-serif; color: #1D4ED8; background: #EFF4FF; border: 2px solid #BFD0FA; }
.qs-text { position: relative; flex: 1; }
.qs-opt.picked { border-color: #1D4ED8; background: #EFF4FF; }
.qs-opt.picked .qs-letter { background: #1D4ED8; color: #FFFFFF; border-color: #1D4ED8; }
.qs-opt.right { border-color: #166534; background: #EEF8F1; }
.qs-opt.right .qs-letter { background: #166534; color: #FFFFFF; border-color: #166534; }
.qs-opt.wrong { border-color: #854D0E; background: #FEF7E6; }
.qs-opt.wrong .qs-letter { background: #854D0E; color: #FFFFFF; border-color: #854D0E; }
.qs-bar { position: absolute; left: 0; top: 0; bottom: 0; background: rgba(109, 40, 217, 0.14); }
.qs-pct { position: relative; font: 700 calc(26px * var(--k, 1))/1 Inter, Arial, sans-serif; color: #6D28D9; font-variant-numeric: tabular-nums; }
.qs-explain { background: #EEF8F1; border: 2px solid #B7E0C4; border-radius: 14px; padding: calc(14px * var(--k, 1)) calc(20px * var(--k, 1)); }
.qs-explain p { margin: 0; font: 400 calc(30px * var(--k, 1))/1.35 Inter, Arial, sans-serif; color: #172033; }
.qs-explain .qs-explain-t { font-weight: 700; color: #166534; margin-bottom: 4px; }
.qs-foot { margin-top: auto; display: flex; align-items: center; justify-content: flex-end; gap: calc(14px * var(--k, 1)); flex-wrap: wrap; padding-left: 120px; }
.qs-status { margin-right: auto; }
.qs-btn { font: 600 calc(28px * var(--k, 1))/1 Inter, Arial, sans-serif; color: #FFFFFF; background: #1D4ED8; border: 2px solid #1D4ED8; border-radius: 14px; padding: calc(18px * var(--k, 1)) calc(28px * var(--k, 1)); cursor: pointer; }
.qs-btn:disabled { opacity: 0.45; cursor: default; }
.qs-btn.ghost { color: #1D4ED8; background: #FFFFFF; border-color: #BFD0FA; }
.qs-status { font: 600 calc(22px * var(--k, 1))/1.2 Inter, Arial, sans-serif; color: #166534; }
.qs-n { font: 500 calc(22px * var(--k, 1))/1 Inter, Arial, sans-serif; color: #4B5363; }
.qs-steps { display: flex; gap: calc(10px * var(--k, 1)); flex-wrap: wrap; }
.qs-dot { font: 600 calc(24px * var(--k, 1))/1 Inter, Arial, sans-serif; color: #4B5363; background: #F3F4F6; border: 2px solid #D3D7DE; border-radius: 999px; padding: calc(12px * var(--k, 1)) calc(20px * var(--k, 1)); cursor: pointer; }
.qs-dot.done { color: #166534; border-color: #B7E0C4; background: #EEF8F1; }
.qs-dot.on { color: #FFFFFF; background: #1D4ED8; border-color: #1D4ED8; }
.qs-table { align-self: flex-start; border-collapse: collapse; font: 400 calc(30px * var(--k, 1))/1.3 Inter, Arial, sans-serif; color: #172033; border: 1px solid #E1E3E5; border-radius: 8px; overflow: hidden; }
.qs-table th { font-weight: 600; background: #F3F4F6; text-align: left; padding: calc(8px * var(--k, 1)) calc(18px * var(--k, 1)); border-bottom: 2px solid #D3D7DE; }
.qs-table td { padding: calc(6px * var(--k, 1)) calc(18px * var(--k, 1)); border-top: 1px solid #ECEEF1; }
.qs-table .n { text-align: right; font-variant-numeric: tabular-nums; }
.qs-essay { width: 100%; font: 400 calc(32px * var(--k, 1))/1.4 Inter, Arial, sans-serif; color: #172033; border: 2px solid #C9D2DE; border-radius: 14px; padding: calc(14px * var(--k, 1)) calc(18px * var(--k, 1)); resize: none; }
.qs-essay:focus { outline: none; border-color: #1D4ED8; }
.qs-list { max-height: 300px; overflow: auto; border-top: 1px solid #E8EBEF; padding-top: 8px; }
.qs-list p { margin: 0 0 6px; font: 400 calc(20px * var(--k, 1))/1.35 Inter, Arial, sans-serif; white-space: pre-wrap; }
.qs.exit .qs-title { font-size: calc(48px * min(var(--k, 1), 1.08)); }
.qs.exit .qs-stem { font-size: calc(36px * var(--k, 1)); }
.qs.exit .qs-opt { font-size: calc(32px * var(--k, 1)); padding: calc(20px * var(--k, 1)) calc(22px * var(--k, 1)); }
</style>
