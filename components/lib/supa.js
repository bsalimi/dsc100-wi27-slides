// Sign-in with a UCSD Google account (Google Identity Services, ID token, no client secret)
// and answer storage on the course's Supabase project.
// With data/supabase.json empty, every activity still works; answers stay on the student's device.
import { reactive } from 'vue'
import cfg from '../../data/supabase.json'

export const auth = reactive({ configured: !!(cfg.url && cfg.anonKey && cfg.googleClientId), user: null, email: '', error: '' })
export const course = cfg.course
let clientPromise = null
let gisPromise = null

export function isInstructor() { return !!auth.email && cfg.instructors.includes(auth.email) }

export function getClient() {
  if (!auth.configured) return Promise.resolve(null)
  if (clientPromise) return clientPromise
  clientPromise = (async () => {
    const { createClient } = await import('@supabase/supabase-js')
    const c = createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } })
    const set = (s) => { auth.user = s?.user ?? null; auth.email = s?.user?.email ?? '' }
    c.auth.onAuthStateChange((_e, s) => set(s))
    const { data } = await c.auth.getSession()
    set(data.session)
    return c
  })()
  return clientPromise
}

function loadGis() {
  if (gisPromise) return gisPromise
  gisPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve(window.google)
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true
    s.onload = () => resolve(window.google); s.onerror = () => reject(new Error('Google sign-in did not load'))
    document.head.appendChild(s)
  })
  return gisPromise
}

async function sha256hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
}

// Draws Google's "Sign in" button into el; on success the Supabase session is set.
export async function mountGoogleButton(el, size = 'medium') {
  if (!auth.configured) return
  const [google, c] = await Promise.all([loadGis(), getClient()])
  const raw = crypto.getRandomValues(new Uint8Array(16)).reduce((a, b) => a + b.toString(16).padStart(2, '0'), '')
  google.accounts.id.initialize({
    client_id: cfg.googleClientId,
    nonce: await sha256hex(raw),
    hd: 'ucsd.edu',
    auto_select: false,
    use_fedcm_for_prompt: true,
    callback: async (resp) => {
      auth.error = ''
      const { error } = await c.auth.signInWithIdToken({ provider: 'google', token: resp.credential, nonce: raw })
      if (error) auth.error = error.message
      else if (!auth.email.endsWith('@ucsd.edu')) { auth.error = 'Please use your ucsd.edu account.'; await c.auth.signOut() }
    },
  })
  el.innerHTML = ''
  google.accounts.id.renderButton(el, { theme: 'outline', size, shape: 'pill', text: 'signin_with' })
}

export async function signOut() { const c = await getClient(); await c?.auth.signOut() }

// Each answer is submitted once. The database refuses a second submission and any change to it,
// and sets the time itself (created_at). Returns { saved, at } or throws { final: true, mine } if already submitted.
export async function saveAnswer(quizId, kind, answer, correct = null, detail = null) {
  const c = await getClient()
  if (!c || !auth.user) return { saved: false }
  const { data, error } = await c.from('responses')
    .insert({ course, quiz_id: quizId, kind, answer, correct, detail })
    .select('answer, created_at').single()
  if (error) {
    if (error.code === '23505' || /duplicate key/i.test(error.message)) {
      const e = new Error('you already submitted this answer; it is final')
      e.final = true; e.mine = await myAnswer(quizId).catch(() => null)
      throw e
    }
    throw new Error(error.message)
  }
  return { saved: true, at: new Date(data.created_at) }
}

// This student's own submitted answers, keyed by quiz id: { answer, at, revealed }
export async function myAnswers(quizIds) {
  const c = await getClient()
  if (!c || !auth.user || !quizIds.length) return {}
  let { data, error } = await c.from('responses').select('quiz_id, answer, created_at, revealed_at')
    .eq('course', course).eq('user_id', auth.user.id).in('quiz_id', quizIds)
  if (error) {   // a project without revealed_at yet
    ({ data, error } = await c.from('responses').select('quiz_id, answer, created_at')
      .eq('course', course).eq('user_id', auth.user.id).in('quiz_id', quizIds))
    if (error) throw new Error(error.message)
  }
  const out = {}
  for (const r of data ?? []) out[r.quiz_id] = { answer: r.answer, at: new Date(r.created_at), revealed: !!r.revealed_at }
  return out
}
export async function myAnswer(quizId) { return (await myAnswers([quizId]))[quizId] ?? null }

// The student has now seen the answer or the class results. The database sets the time, once.
export async function markRevealed(quizId) {
  const c = await getClient()
  if (!c || !auth.user) return
  await c.from('responses').update({ revealed_at: new Date().toISOString() })
    .eq('course', course).eq('quiz_id', quizId).eq('user_id', auth.user.id).is('revealed_at', null)
}

export async function classCounts(quizId) {
  const c = await getClient()
  if (!c || !auth.user) return null
  const { data, error } = await c.rpc('poll_counts', { p_course: course, p_quiz: quizId })
  if (error) throw new Error(error.message)
  return data
}

// Instructors only (row-level security returns nothing to anyone else)
export async function listAnswers(quizId, limit = 200) {
  const c = await getClient()
  if (!c || !auth.user) return []
  const { data, error } = await c.from('responses').select('email, answer, correct, created_at, updated_at, revealed_at')
    .eq('course', course).eq('quiz_id', quizId).order('updated_at', { ascending: false }).limit(limit)
  if (error) throw new Error(error.message)
  return data
}
