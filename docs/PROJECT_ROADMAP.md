# DEATHBOUND Project Roadmap

## Central architecture rule

Every gameplay performance record comes from a completed 3v3 match. Data is normalized into player, match, team, and participant records. A valid match always contains exactly two teams, exactly three distinct players per team, six unique participants, nonnegative K/D/A values, and one deterministic MVP.

## Phase 1 — Visual Foundation

Status: complete through Phase 1.7 VANTA ROSE. Established the identity, compact application shell, responsive system, typed deterministic demo data, synchronized Arena and map intelligence, player dossiers, rank ascension, command palette, focus mode, and derived telemetry.

## Phase 2 — Arena Expansion

Status: complete. Added the production-grade Matches, Players, Rankings, and Analytics routes; deterministic expanded seed data; one shared data-access layer; validated atomic local match submission; versioned browser persistence and recovery; derived profiles, comparison, standings, and analytics; responsive route layouts; and repository-level tests.

## Phase 3 — Supabase Relational Database

Introduce PostgreSQL tables, constraints, indexes, migrations, row-level security, and generated types. Implement the existing repository interface against Supabase so UI and domain contracts remain stable. Local storage remains a development adapter, not a production source of truth.

## Phase 4 — Match Submission Integration

Move the existing validated submission transaction to server-side RPC or database functions. Add authorization, audit states, idempotency, conflict handling, and operator workflows without changing the six-participant domain contract.

## Phase 5 — Skill Ranking and Analytics

Replace provisional ratings with a documented skill model, durable rating history, season boundaries, explainable progression, calibrated leaderboards, and expanded analytics.

## Phase 6 — QA and DBMS Documentation

Expand unit, integration, and end-to-end coverage; complete accessibility and performance audits; and publish data dictionaries, entity diagrams, recovery notes, and operational playbooks.

## Phase 7 — Deployment

Configure production Supabase services and Vercel hosting, environment separation, telemetry, domain policy, rollback procedures, and launch checks.
