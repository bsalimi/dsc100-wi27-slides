import { defineAppSetup } from '@slidev/types'
import { getClient } from '../components/lib/supa.js'

// Finish a Google sign-in as soon as the page loads (the return trip carries ?code=...)
export default defineAppSetup(() => { getClient().catch(() => {}) })
