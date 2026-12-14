import axios from 'axios'
import { supabase } from './supabaseClient'

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '')

export const api = axios.create({
  baseURL: API_BASE_URL || undefined,
  timeout: 15000,
})

// Send the signed-in user's Supabase access token with every request.
// The backend verifies it; the browser never decides which user it is.
api.interceptors.request.use(async (config) => {
  if (supabase) {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (token) config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

/** Turns an Axios error into a sentence that can be shown to the user. */
export function describeApiError(error) {
  if (error.response) {
    const detail = error.response.data?.detail
    return typeof detail === 'string' ? detail : `Request failed (HTTP ${error.response.status})`
  }
  if (error.code === 'ECONNABORTED') return 'The backend took too long to respond'
  return `Cannot reach the backend at ${API_BASE_URL}. Is it running?`
}
