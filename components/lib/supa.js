// Sign-in (UCSD Google) and answer storage on the course's Supabase project.
// With data/supabase.json empty, everything still works on the student's device; nothing is sent.
import { reactive } from 'vue'
import cfg from '../../data/supabase.json'

export const auth = reactive({ configured: !!(cfg.url && cfg.anonKey), user: null, email: '' })
export const course = cfg.course
let clientPromise = null
const RETURN = 'dsc100-return-hash'

export function isInstructor() { return !!auth.email && cfg.instructors.includes(auth.email) }

export function getClient() {
  if (!auth.configured) return Promise.resolve(null)
  if (clientPromise) return clientPromise
  clientPromise = (async () => {
    const { createClient } = await import('@supabase/supabase-js')
    const c = createClient(cfg.url, cfg.anonKey, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } })
    const set = (s) => { auth.user = s?.user ?? null; auth.email = s?.user?.email ?? '' }
    c.auth.onAuthStateChange((_e, s) => set(s))
    const { data } = await c.auth.getSession()
    set(data.session)
    const back = sessionStorage.getItem(RETURN)
    if (back) { sessionStorage.removeItem(RETURN); if (!location.hash || location.hash === '#/' || location.hash === '#/1') location.hash = back }
    return c
  })()
  return clientPromise
}

export async function signIn() {
  const c = await getClient(); if (!c) return
  sessionStorage.setItem(RETURN, location.hash)
  await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { hd: 'ucsd.edu', prompt: 'select_account' } } })
}
export async function signOut() { const c = await getClient(); await c?.auth.signOut() }

export async function saveAnswer(quizId, kind, answer, correct = null, detail = null) {
  const c = await getClient()
  if (!c || !auth.user) return { saved: false }
  const { error } = await c.from('responses').upsert(
    { course, quiz_id: quizId, kind, answer, correct, detail, user_id: auth.user.id, email: auth.email },
    { onConflict: 'course,quiz_id,user_id' })
  if (error) throw new Error(error.message)
  return { saved: true }
}

export async function classCounts(quizId) {
  const c = await getClient()
  if (!c || !auth.user) return null
  const { data, error } = await c.rpc('poll_counts', { p_course: course, p_quiz: quizId })
  if (error) throw new Error(error.message)
  return data
}
