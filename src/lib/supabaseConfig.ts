export interface SupabaseEnvironment {
  configured: boolean
  url: string
  publishableKey: string
  projectHost: string | null
  issue: string | null
}

export function resolveSupabaseEnvironment(environment: Record<string, string | boolean | undefined>): SupabaseEnvironment {
  const url = typeof environment.VITE_SUPABASE_URL === 'string' ? environment.VITE_SUPABASE_URL.trim() : ''
  const publishableKey = typeof environment.VITE_SUPABASE_PUBLISHABLE_KEY === 'string' ? environment.VITE_SUPABASE_PUBLISHABLE_KEY.trim() : ''
  if (!url || !publishableKey) return { configured: false, url, publishableKey, projectHost: null, issue: 'Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env.local to enable live database mode.' }
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') throw new Error('Supabase URL must use HTTPS.')
    return { configured: true, url: parsed.origin, publishableKey, projectHost: parsed.host, issue: null }
  } catch {
    return { configured: false, url, publishableKey, projectHost: null, issue: 'VITE_SUPABASE_URL must be a valid HTTPS Supabase project URL.' }
  }
}
