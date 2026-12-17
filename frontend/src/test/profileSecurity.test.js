// Static checks of the app sources (tests excluded): profile data only ever
// goes through the FastAPI backend, and nothing is rendered as raw HTML.
import { describe, expect, it } from 'vitest'

const sources = import.meta.glob(['../**/*.{js,jsx}', '!../**/*.test.{js,jsx}', '!../test/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

function filesMatching(pattern) {
  return Object.entries(sources)
    .filter(([, text]) => pattern.test(text))
    .map(([file]) => file)
}

describe('profile data access', () => {
  it('scans the app sources', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50)
    expect(Object.keys(sources)).toContain('../services/profileService.js')
  })

  it('never reads or writes database tables or storage from the browser (SEC-1)', () => {
    expect(filesMatching(/supabase\s*\.\s*(from|rpc|storage|schema)\b/)).toEqual([])
    expect(filesMatching(/\.from\(\s*['"`]/)).toEqual([])
    expect(filesMatching(/\/(rest|storage)\/v1\//)).toEqual([])
  })

  it('renders no raw HTML and evaluates no strings (SEC-2)', () => {
    expect(filesMatching(/dangerouslySetInnerHTML|\.innerHTML\s*=|\beval\(|new Function\(/)).toEqual([])
  })

  it('never changes the sign-in email from the profile pages (D6)', () => {
    const profileFiles = Object.keys(sources).filter((file) => /profile/i.test(file))
    expect(profileFiles.length).toBeGreaterThan(10)
    for (const file of profileFiles) expect(sources[file].includes('updateUser'), file).toBe(false)
  })

  it('keeps profile values out of the console and browser storage (SEC-5, SEC-8)', () => {
    const profileFiles = Object.keys(sources).filter((file) => /profile|RecordList|TagList|apiErrors/i.test(file))
    for (const file of profileFiles) {
      expect(/console\.|localStorage|sessionStorage/.test(sources[file]), file).toBe(false)
    }
  })
})
