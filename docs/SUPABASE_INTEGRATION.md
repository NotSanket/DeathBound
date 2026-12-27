# Supabase Integration

This procedure connects the client to the existing populated DEATHBOUND Supabase project. It does not initialize, reseed, truncate, or replace the database.

## 1. Apply the additive migration

In Supabase Dashboard, open **SQL Editor**, create a new query, paste the complete contents of `database/sql/09_secure_frontend_integration.sql`, and run it once.

Do **not** run `DeathBound_All_In_One_Setup.sql` or scripts 01–08 again. Migration 09 is the only Phase 3 schema/security change. It adds the operator allowlist, public read policies, security-invoker views, a faculty JOIN view, and the restricted atomic submission RPC.

The migration is wrapped in `BEGIN` / `COMMIT`; an error leaves the prior database intact.

## 2. Configure public browser values

Copy `.env.example` to `.env.local` and fill in the values from **Project Settings → API**:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Use the publishable key (or the project’s legacy anon key if that is the public key Supabase exposes). Never use a service-role/secret key, database password, or PostgreSQL connection string. `.env.local` is Git-ignored. Restart Vite after changing it.

## 3. Create the first operator

1. In Supabase Dashboard, open **Authentication → Users**.
2. Choose **Add user → Create new user**.
3. Enter the faculty/demo operator email and a strong temporary password.
4. Enable automatic email confirmation for this manually created demo account, then create it.
5. Open **SQL Editor** and run the following after replacing the email:

```sql
INSERT INTO public.demo_operators (user_id, email, display_name)
SELECT id, email, 'Faculty demo operator'
FROM auth.users
WHERE lower(email) = lower('operator@example.com')
ON CONFLICT (user_id) DO UPDATE
SET active = TRUE,
    email = EXCLUDED.email,
    display_name = EXCLUDED.display_name;
```

The authentication user and allowlist row are both required. A signed-in user absent from the allowlist remains read-only.

## 4. Verify database security

Open `/database`. Before sign-in, table and view demonstrations should read completed fictional records, while match submission remains unavailable. Sign in using the operator panel; the status must change to **Authorized** before live submission is enabled.

Useful privileged SQL Editor checks:

```sql
SELECT count(*) FROM public.players;
SELECT count(*) FROM public.matches WHERE status = 'completed';
SELECT count(*) FROM public.match_teams;
SELECT count(*) FROM public.match_participants;

SELECT user_id, email, active
FROM public.demo_operators;

SELECT grantee, routine_name, privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public'
  AND routine_name IN ('submit_match', 'finalize_match', 'submit_match_with_players')
ORDER BY routine_name, grantee;
```

Expected populated baseline: 30 players, 50 completed matches, 100 teams, and 300 participant rows. Counts may increase after a valid website submission.

## Failure states

- Missing either environment value: the app deliberately stays in **Local demo mode**, and Database Lab shows setup instructions.
- Configured but invalid/unreachable project: the app blocks live data and offers retry; it does not display seeded data as remote.
- Migration not applied: public reads or the RPC return permission/relation errors.
- Authenticated but not allowlisted: reads work, but the server rejects submission with `Authorized demo operator required`.
- Invalid match payload: the RPC raises an exception and PostgreSQL rolls back the full statement.

## Rotation / removal

Disable an operator without deleting their Auth identity:

```sql
UPDATE public.demo_operators
SET active = FALSE
WHERE lower(email) = lower('operator@example.com');
```

The next submission fails database-side even if that user still has a valid Supabase session.
