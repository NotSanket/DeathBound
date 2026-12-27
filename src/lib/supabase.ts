import { createClient } from '@supabase/supabase-js'
import type { Database } from '../data/database.types'
import { resolveSupabaseEnvironment } from './supabaseConfig'

export const supabaseEnvironment = resolveSupabaseEnvironment(import.meta.env)

export const supabase = supabaseEnvironment.configured
  ? createClient<Database>(supabaseEnvironment.url, supabaseEnvironment.publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  : null
