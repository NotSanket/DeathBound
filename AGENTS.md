# DEATHBOUND project guidance

## Product context

DEATHBOUND is a premium competitive client and analytics ecosystem for a fictional 3v3 FPS. It is not the playable game. The current release is Phase 2: **ARENA EXPANSION**, extending the Phase 1.7 VANTA ROSE system across Matches, Players, Rankings, and Analytics.

## Stack

- React, Vite, and strict TypeScript
- React Router for client navigation
- Tailwind CSS plus custom VANTA ROSE CSS layers
- Motion for short, purposeful transitions
- Recharts for derived performance visualization
- Lucide React for functional icons
- Original inline SVG only for proprietary brand, map, and rank graphics

## Architecture

- Domain types live in `src/data/models.ts`.
- Deterministic demo records and map/tier metadata live in `src/data/seedData.ts`.
- Pure validation, filtering, aggregation, and persistence boundaries live in `src/data/repository.ts`.
- `ArenaDataContext` composes seed and versioned local records into the single shared dataset used by every route.
- Shared structural and route primitives belong in `src/components`; pages own route-level controls and presentation state.
- Never hardcode duplicate performance statistics in presentation components. Derive career metrics, trends, standings, and analytics from normalized match participant records.

## VANTA ROSE design conventions

- Art direction: combat HUD precision, dark editorial luxury, and premium esports broadcast graphics.
- Vanta `#100F12`, smoked plum surfaces, pearl type, and one-pixel structural rules dominate the interface.
- Vanta Rose marks identity/action, Sea Glass marks victory/performance, Champagne marks prestige, and Muted Orchid marks advanced analytics.
- Space Grotesk is interface text, Saira Condensed is display/score typography, and IBM Plex Mono is technical metadata.
- Preserve the compact command rail, asymmetric hierarchy, chamfered geometry, dense telemetry, and distinct route compositions.
- Avoid generic rounded cards, glassmorphism, blue SaaS styling, excessive glow, stock art, fake telemetry, and controls without behavior.
- Motion must communicate selection, hierarchy, or state and respect reduced-motion preferences.

## Interaction contracts

- Selected match state synchronizes the command strip, Arena, map intelligence, and activity records.
- Match, player, ranking, and analytics routes consume the same repository-backed dataset.
- Scoreboard competitors open the global dossier; directory and ranking entries open full player profiles.
- `Ctrl+K` / `Cmd+K` opens the global command palette; Escape closes palettes and drawers.
- Local match submission previews and validates the full six-player transaction before atomically committing it.
- Ratings are deterministic provisional values until Phase 5 and are always labeled accordingly.

## Data and scope constraints

- Every performance record originates from a completed match.
- Every match has exactly two teams, three distinct players per team, and six unique participants.
- Kills, deaths, and assists are nonnegative integers and all references remain valid.
- Player lifetime metrics, trends, activity, leaderboard standings, and analytics derive from the shared dataset.
- Local records use the `deathbound.arena.v1` storage contract and must recover safely from malformed data.
- Do not add Supabase, authentication, an Express server, SQL migrations, gameplay, or deployment during Phase 2.
- Preserve accessible focus states, semantic controls, typed data, and responsive behavior without document overflow.
