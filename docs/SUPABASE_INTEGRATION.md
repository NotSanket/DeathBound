# Supabase Read Integration

This procedure connects DEATHBOUND Phase 3A to the existing populated Supabase PostgreSQL project. It does not initialize, reseed, truncate, or modify gameplay records.

## Required environment variables

The Vite client accepts exactly two public values:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Never use a database password, service-role key, secret key, or PostgreSQL connection string in browser configuration.

## Find the public project values

1. Open the existing project in Supabase Dashboard.
2. Open **Project Settings → API**.
3. Copy the **Project URL** for `VITE_SUPABASE_URL`.
4. Copy the public **Publishable key** for `VITE_SUPABASE_PUBLISHABLE_KEY`. If the project UI presents a legacy public `anon` key instead, it serves the same browser-public role for this integration.

Do not copy any value labelled `service_role`, secret, or database password.

## Create `.env.local`

At `C:\DeathBound-GGS`, copy `.env.example` to `.env.local` and replace the placeholders with the real public values. `.env.local` is ignored by Git.

Restart `pnpm run dev` after creating or changing the file because Vite reads environment values at startup.

## Apply the read-access migration

1. In Supabase Dashboard, open **SQL Editor**.
2. Create a new query.
3. Paste the complete contents of:

   `database/sql/09_live_read_access.sql`

4. Review it, then run it once against the existing populated project.

Do not run `DeathBound_All_In_One_Setup.sql` or scripts 01–08 again. Migration 09 only adds/replaces read policies and analytical view security; it contains no seed, delete, truncate, or gameplay insert statements.

## Switch modes

- **Local demo mode:** remove or rename `.env.local`, or leave either required value absent, then restart Vite.
- **Live Supabase mode:** provide both valid public values and restart Vite.

The command strip and rail identify the active mode. Mode selection is centralized at startup; there is no control that mixes local and remote records.

## Verify the seeded database

After the migration and environment configuration:

1. Start the app and confirm the interface reports **Live PostgreSQL**.
2. Open Matches and confirm 50 completed records appear.
3. Open a match and confirm two teams and six participants render.
4. Open Players and confirm 30 competitors appear.
5. Compare a player profile with `player_career_stats` in SQL Editor.
6. Confirm Rankings and Analytics populate from the same live dataset.
7. Reload the browser and confirm the same remote records return.
8. Open New Submission and confirm it displays **Database match submission is being configured.** No database write is attempted.

Privileged SQL Editor baseline check:

```sql
SELECT
  (SELECT count(*) FROM public.players) AS players,
  (SELECT count(*) FROM public.maps) AS maps,
  (SELECT count(*) FROM public.matches WHERE status = 'completed') AS completed_matches,
  (SELECT count(*) FROM public.match_teams) AS match_teams,
  (SELECT count(*) FROM public.match_participants) AS participants;
```

Expected initial result: 30 players, 4 maps, 50 completed matches, 100 teams, and 300 participants.

## Troubleshooting

### The app remains in local mode

- Confirm the file is named `.env.local`, not `.env` or `.env.local.txt`.
- Confirm both variable names match exactly.
- Restart Vite after editing the file.
- The URL must be a valid HTTPS URL.

### `Invalid API key` or authentication-related read errors

- Copy the project’s publishable/anon key again from Project Settings → API.
- Confirm the key and URL belong to the same project.
- Do not substitute a service-role or database credential.

### `permission denied`, empty views, or missing rows

- Confirm `09_live_read_access.sql` completed successfully.
- Confirm RLS remains enabled on the original tables.
- Confirm the four views have `security_invoker=true`:

```sql
SELECT c.relname, c.reloptions
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'player_career_stats',
    'player_map_performance',
    'match_results',
    'competitive_leaderboard'
  );
```

- Confirm the public browser roles have only the intended table privileges:

```sql
SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated')
ORDER BY table_name, grantee, privilege_type;
```

### The live connection fails

The application intentionally blocks product data and displays the Supabase error. It never substitutes local seed data while claiming the connection is live. Correct the URL, key, migration, or RLS permissions, then use **Retry secure connection**.

## Phase boundary

Phase 3A is read-only. Supabase Auth, operator allowlisting, atomic match submission, Database Lab, and deployment are deliberately not included.
