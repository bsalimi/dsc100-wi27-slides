<script setup lang="ts">
// Sign-in chip shown on every page, so a student signs in once per session.
import { onMounted, ref, watch } from 'vue'
import { useNav } from '@slidev/client'
import { auth, getClient, mountGoogleButton, signOut } from './components/lib/supa.js'
const btn = ref<HTMLElement>()
const { isPresenter, isPrintMode } = useNav()
async function draw() { if (btn.value && auth.configured && !auth.user) await mountGoogleButton(btn.value, 'small').catch(() => {}) }
onMounted(async () => { await getClient().catch(() => {}); draw() })
watch(() => auth.user, () => setTimeout(draw, 0))
</script>

<template>
  <div v-if="auth.configured && !isPrintMode" class="dsc-auth" :class="{ presenter: isPresenter }">
    <template v-if="auth.user">
      <span class="who">{{ auth.email }}</span>
      <button class="out" @click="signOut()">sign out</button>
    </template>
    <template v-else>
      <span class="hint">Sign in to record your answers</span>
      <div ref="btn" />
    </template>
    <span v-if="auth.error" class="err">{{ auth.error }}</span>
  </div>
</template>

<style>
.dsc-auth { position: fixed; top: 8px; right: 10px; z-index: 100; display: flex; align-items: center; gap: 8px; font: 500 13px/1.2 Inter, Arial, sans-serif; color: #4B5363; background: rgba(255, 255, 255, 0.92); border: 1px solid #D3D7DE; border-radius: 999px; padding: 4px 6px 4px 12px; }
.dsc-auth .out { font: inherit; color: #1D4ED8; background: none; border: 0; cursor: pointer; text-decoration: underline; }
.dsc-auth .err { color: #B91C1C; }
.dsc-auth.presenter { top: auto; bottom: 8px; }
</style>
