import { useCallback, useEffect, useMemo, useState } from 'react'
import { onSessionRejected } from '../services/api'
import * as authService from '../services/authService'
import { clearPasswordRecovery, markPasswordRecovery } from '../services/passwordRecovery'
import { supabase } from '../services/supabaseClient'
import { AuthContext } from './authContext'

/**
 * The single source of the sign-in state for the whole app.
 *
 * status: 'loading' until supabase-js has read the saved session, then
 * 'signedIn' or 'signedOut'; 'unconfigured' when frontend/.env has no
 * Supabase settings. signOutReason: 'signed_out' (the user chose to) or
 * 'expired' (the backend refused the session), shown on the login page.
 */
export default function AuthProvider({ children }) {
  const [auth, setAuth] = useState(() => ({
    status: supabase ? 'loading' : 'unconfigured',
    session: null,
  }))
  const [signOutReason, setSignOutReason] = useState(null)

  useEffect(() => {
    if (!supabase) return undefined
    // supabase-js calls this first with INITIAL_SESSION, then on every change,
    // including sign-outs in other tabs. Never await Supabase calls in here:
    // supabase-js holds a lock while it runs these callbacks.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') markPasswordRecovery()
      if (event === 'SIGNED_OUT') clearPasswordRecovery()
      if (session) setSignOutReason(null)
      setAuth({ status: session ? 'signedIn' : 'signedOut', session: session ?? null })
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const endSession = useCallback(async (reason) => {
    setSignOutReason(reason)
    clearPasswordRecovery()
    return authService.signOut()
  }, [])

  // The API client calls this when the backend keeps refusing the session.
  useEffect(() => onSessionRejected(() => endSession('expired')), [endSession])

  const signOut = useCallback(() => endSession('signed_out'), [endSession])

  const value = useMemo(
    () => ({
      status: auth.status,
      session: auth.session,
      user: auth.session?.user ?? null,
      signOutReason,
      signOut,
    }),
    [auth, signOutReason, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
