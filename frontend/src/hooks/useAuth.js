import { useContext } from 'react'
import { AuthContext } from '../context/authContext'

/** The sign-in state and actions from AuthProvider. */
export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}
