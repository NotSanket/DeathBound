export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

type Table<Row, Insert = Partial<Row>, Update = Partial<Insert>> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

type View<Row> = {
  Row: Row
  Relationships: []
}

export interface Database {
  public: {
    Tables: {
      players: Table<{
        player_id: number
        username: string
        joined_at: string
      }, {
        player_id?: number
        username: string
        joined_at?: string
      }>
      maps: Table<{
        map_id: number
        map_code: string
        map_name: string
        description: string | null
      }>
      matches: Table<{
        match_id: number
        match_code: string
        map_id: number
        played_at: string
        duration_seconds: number
        status: 'draft' | 'completed'
        created_at: string
      }>
      match_teams: Table<{
        team_id: number
        match_id: number
        side: 'A' | 'B'
        team_name: string
        score: number
      }>
      match_participants: Table<{
        participant_id: number
        match_id: number
        team_id: number
        player_id: number
        kills: number
        deaths: number
        assists: number
      }>
      skill_tiers: Table<{
        tier_id: number
        tier_name: string
        minimum_score: number
        maximum_score: number
      }>
      player_rating_history: Table<{
        rating_id: number
        player_id: number
        match_id: number
        skill_score: number
        rated_at: string
      }>
      weapons: Table<{
        weapon_id: number
        weapon_code: string
        weapon_name: string
      }>
      match_weapon_stats: Table<{
        participant_id: number
        weapon_id: number
        kills: number
      }>
      demo_operators: Table<{
        user_id: string
        email: string
        display_name: string | null
        active: boolean
        authorized_at: string
      }, {
        user_id: string
        email: string
        display_name?: string | null
        active?: boolean
        authorized_at?: string
      }>
    }
    Views: {
      player_career_stats: View<{
        player_id: number | null
        username: string | null
        matches_played: number | null
        wins: number | null
        losses: number | null
        kills: number | null
        deaths: number | null
        assists: number | null
        kd_ratio: number | null
        kda: number | null
        win_rate_pct: number | null
      }>
      match_results: View<{
        match_id: number | null
        match_code: string | null
        played_at: string | null
        duration_seconds: number | null
        map_name: string | null
        team_a: string | null
        score_a: number | null
        team_b: string | null
        score_b: number | null
        winning_team: string | null
      }>
      player_map_performance: View<{
        player_id: number | null
        username: string | null
        map_name: string | null
        matches_played: number | null
        wins: number | null
        kills: number | null
        deaths: number | null
        kd_ratio: number | null
      }>
      competitive_leaderboard: View<{
        position: number | null
        player_id: number | null
        username: string | null
        matches_played: number | null
        wins: number | null
        kills: number | null
        deaths: number | null
        assists: number | null
        kd_ratio: number | null
        kda: number | null
        win_rate_pct: number | null
        provisional_score: number | null
        tier: string | null
      }>
      player_match_details: View<{
        match_id: number | null
        match_code: string | null
        map_name: string | null
        played_at: string | null
        side: 'A' | 'B' | null
        team_name: string | null
        score: number | null
        player_id: number | null
        username: string | null
        kills: number | null
        deaths: number | null
        assists: number | null
      }>
    }
    Functions: {
      is_demo_operator: { Args: Record<PropertyKey, never>; Returns: boolean }
      submit_match_with_players: {
        Args: { p_submission: Json }
        Returns: { match_id: number; match_code: string }[]
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}

export type PlayerRow = Database['public']['Tables']['players']['Row']
export type MapRow = Database['public']['Tables']['maps']['Row']
export type MatchRow = Database['public']['Tables']['matches']['Row']
export type MatchTeamRow = Database['public']['Tables']['match_teams']['Row']
export type MatchParticipantRow = Database['public']['Tables']['match_participants']['Row']
export type TierRow = Database['public']['Tables']['skill_tiers']['Row']
export type LeaderboardRow = Database['public']['Views']['competitive_leaderboard']['Row']
export type MapPerformanceRow = Database['public']['Views']['player_map_performance']['Row']
