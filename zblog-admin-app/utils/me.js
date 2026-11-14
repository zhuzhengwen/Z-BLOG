import Vue from 'vue'
import api from './request.js'
import { getToken } from './auth.js'

const CACHE_TTL = 5 * 60 * 1000

export const meState = Vue.observable({ at: 0, profile: {} })

export function clearMe() {
  meState.at = 0
  meState.profile = {}
}

export async function loadMe(force = false) {
  if (!force && meState.at && Date.now() - meState.at < CACHE_TTL) return meState
  const token = getToken()
  if (!token) return meState
  try {
    const profile = await api.getMyProfile()
    if (profile && token === getToken()) {
      meState.profile = profile
      meState.at = Date.now()
    }
  } catch (_) { /* 已显示的资料保留，稍后再刷新 */ }
  return meState
}
