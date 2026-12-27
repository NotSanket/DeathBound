# Supabase Integration

DEATHBOUND Phase 3B keeps public gameplay reads from Phase 3A and adds one authenticated, allowlisted, atomic match-submission RPC. It does not initialize, reseed, truncate, or overwrite existing completed records.

## Browser environment

The Vite client accepts exactly two public values:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Find both under **Supabase Dashboard → Project Settings → API**. Copy the Project URL and the public publishable key. A legacy public `anon` key has the same browser role if that is what the dashboard presents.

Never use a database password, service-role key, secret key, or PostgreSQL connection string in browser configuration.

At `C:\DeathBound-GGS`, copy `.env.example` to `.env.local`, replace its placeholders, and restart Vite:

```powershell
Copy-Item .env.example .env.local
pnpm run dev
```

`.env.local` is ignored by Git.

## Apply the migrations

Use the Supabase SQL Editor with the existing populated project. Do not rerun the all-in-one setup, scripts 01–08, or any seed script.

1. Confirm `database/sql/09_live_read_access.sql` was already applied for Phase 3A.
2. Create a new SQL Editor query.
3. Paste the complete contents of `database/sql/10_secure_match_submission.sql`.
4. Review it and run it once.

Migration 10 adds `public.demo_operators` and securely replaces the existing `public.submit_match` body without changing its signature. It preserves and reuses `public.finalize_match` and the completed-match immutability triggers.

The migration was intentionally not executed by the frontend or repository tooling.

## Create the faculty-demo operator

The application offers sign-in and sign-out only. It has no sign-up operation.

1. In Supabase Dashboard, open **Authentication → Users**.
2. Choose **Add user / Create new user**.
3. Enter the faculty-demo email and a strong password.
4. Create or confirm the user so password sign-in is available.
5. Under the project's Auth settings, keep public self-registration disabled if the project is dedicated to this demonstration.
6. Copy the new user's UUID, or authorize by email with the SQL below.

Run this separately in SQL Editor, replacing only the example email and display name:

```sql
INSERT INTO public.demo_operators (user_id, display_name, is_active)
SELECT id, 'Faculty Demo Operator', TRUE
FROM auth.users
WHERE lower(email) = lower('faculty@example.edu')
ON CONFLICT (user_id) DO UPDATE
SET display_name = EXCLUDED.display_name,
    is_active = TRUE;
```

Verify exactly one row was affected. The user can now sign in from **Matches → New submission**.

To revoke access without deleting the Auth account:

```sql
UPDATE public.demo_operators
SET is_active = FALSE
WHERE user_id = (
  SELECT id FROM auth.users WHERE lower(email) = lower('faculty@example.edu')
);
```

Browser users cannot insert, update, or delete allowlist rows. An authenticated user can read only their own allowlist status through RLS.

## Submission security model

- `anon` retains read-only access to the public fictional match data.
- `authenticated` has no direct write permission on gameplay tables.
- Only `authenticated` may execute `public.submit_match`.
- The `SECURITY DEFINER` function uses the fixed `pg_catalog, public` search path.
- The function obtains `auth.uid()` and requires a matching active `demo_operators` row.
- It validates the map, identifier, timestamp, duration, decisive scores, two three-player payloads, six distinct identities, and nonnegative integer K/D/A.
- A payload may identify an existing player by numeric `player_id` or resolve/create a player by `username`.
- It inserts one draft match, two teams, and six participants before calling the existing `public.finalize_match` integrity function.
- Any exception aborts the PostgreSQL statement, including newly created player rows. No partial match transaction is committed.
- `finalize_match` and integrity-trigger functions remain unavailable as direct browser RPCs.

The UI's authorized state is a convenience indicator, not the authorization boundary. PostgreSQL repeats the operator check for every submission.

## Local and live modes

- **Local demo mode:** remove or rename `.env.local`, or leave either public value absent, then restart Vite. Match submissions continue to use `deathbound.arena.v1` browser storage.
- **Live PostgreSQL mode:** configure both public values and restart Vite. All gameplay data comes from PostgreSQL; local seed or browser records are never merged into live mode.

Live public reads do not require an operator session. Live match submission requires an authenticated, active operator. Supabase Auth persists and refreshes the operator session across browser reloads.

## Verify the existing database before submission

```sql
SELECT
  (SELECT count(*) FROM public.players) AS players,
  (SELECT count(*) FROM public.maps) AS maps,
  (SELECT count(*) FROM public.matches WHERE status = 'completed') AS completed_matches,
  (SELECT count(*) FROM public.match_teams) AS match_teams,
  (SELECT count(*) FROM public.match_participants) AS participants;
```

The verified starting result is 30 players, 4 maps, 50 completed matches, 100 teams, and 300 participants.

Then:

1. Start the app and confirm **Live PostgreSQL** is visible.
2. Confirm Matches shows 50 completed records and Players shows 30 identities.
3. Open **New submission** while signed out and confirm the operator login is shown.
4. Confirm an authenticated user without an active allowlist row is denied.
5. Sign in as the authorized operator.
6. Submit a unique completed 3v3 report.
7. Confirm the success screen opens the new match.
8. Confirm Matches increased by one, the match has two teams and six participants, and the six player profiles changed.
9. Confirm Overview, Rankings, and Analytics reflect the refreshed PostgreSQL dataset.
10. Reload the browser and confirm the committed match remains.

If the submission creates no new players, the expected counts after one success are 30 players, 51 completed matches, 102 teams, and 306 participants. Add one to the player count for each genuinely new identity.

## Security verification queries

Confirm browser roles have no direct gameplay writes:

```sql
SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated')
ORDER BY table_name, grantee, privilege_type;
```

Confirm only authenticated receives RPC execution and the function is a definer function with a fixed search path:

```sql
SELECT p.proname,
       p.prosecdef AS security_definer,
       p.proconfig AS function_settings,
       pg_get_userbyid(p.proowner) AS owner,
       p.proacl
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'submit_match';
```

## Troubleshooting

### The app remains in local mode

- Confirm the filename is `.env.local`, not `.env.local.txt`.
- Confirm both variable names match exactly.
- Confirm the URL uses HTTPS.
- Restart Vite after editing the file.

### Public reads fail

- Confirm migration 09 completed successfully.
- Confirm the URL and publishable key belong to the same project.
- Check that the four analytical views still have `security_invoker=true`.
- The application intentionally shows the error rather than substituting local data.

### Operator verification fails or reports a missing table

- Confirm migration 10 completed successfully.
- Confirm the signed-in Auth UUID matches `demo_operators.user_id`.
- Confirm `is_active` is true.
- Sign out and back in after changing the allowlist.

### RPC permission denied

- Confirm the browser has an authenticated session.
- Recheck the function ACL using the query above.
- Do not grant direct table writes to work around the error.

### A valid-looking match is rejected

- Use a unique match identifier.
- Select six distinct identities across both teams.
- Enter integer, nonnegative K/D/A values and non-tied, nonnegative scores.
- Refresh live data if a selected player was removed externally.

## Phase boundary

Phase 3B includes public reads, operator authentication, allowlisting, and one secure atomic match RPC. Database Lab, deployment, unrestricted registration, admin browser access, and additional write operations remain out of scope.
