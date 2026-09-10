# Empathiq-Studio STATE

Git and any live dashboards outrank this file; check them before trusting a claim here.

This file holds only what is true right now. History and session narrative live in
`docs/journal/`, settled calls live in `DECISIONS.md`, gotcha detail lives in `docs/gotchas/`. It
is size-capped by `.githooks/pre-commit` (see `PROTOCOL.md`); move content out rather than
deleting it. Never describe uncommitted work here, `git status` covers that live and accurately.

## What this is

EmpathIQ, a real-time emotional-intelligence app (face + voice, AI persona modes), pnpm workspace
monorepo (see `AGENTS.md` for the package breakdown). Built for the Replit 10 Buildathon, May
2026. No sibling repo (`..\<repo>`) depends on this or is depended on by it, as far as tracked
files show.

## Where the code stands

- The branch of record for this work is `fix/vercel-fullstack-deploy`. Its tip (`05157d0`,
  persona-prompt refinement) is 1 commit ahead of `origin/fix/vercel-fullstack-deploy`, unpushed.
  Whatever branch happens to be checked out at any moment is not a STATE.md fact, check
  `git branch --show-current` directly.
- Verified today via `git fetch origin`: `origin/main` is already at `bd2a2c8`, the second commit
  from the tip of this branch, i.e. `origin/main` already carries 8 of this branch's 9 commits
  (the entire Vercel full-stack deploy work). The local `main` branch ref is stale at `bc2f203`,
  8 commits behind its own `origin/main` tracking ref. **This is the opposite of how this task
  was briefed** ("main on origin is behind"): the real, verified state is that origin/main is
  ahead of local main and almost fully caught up with this branch. Only the single commit
  `05157d0` remains unpushed anywhere. Reconciling the stale local `main` ref and deciding whether
  to push `05157d0` is Varun's call.
- Live on Vercel (project `empathiq-studio` per `replit.md`) as a single full-stack project:
  static Vite frontend plus the Express API bundled as a serverless function (`vercel.json`).
  Also deployed to Replit for the May 2026 Buildathon: `artifacts/empathiq/index.html:706` names
  the deploy URL `empathiq-studio--varundasharadhi.replit.app` in a mockup browser bar. Whether
  that Replit deploy is still live is unverified; `README.md`'s own Live Demo link now points only
  at the Vercel URL.
- Session history is stored in memory (`artifacts/api-server/src/routes/sessions.ts` per
  `replit.md`), so it resets on serverless cold starts; the Neon `DATABASE_URL` mentioned in
  `replit.md` is currently unused by any code.
- `pnpm run typecheck` / `pnpm run build`: not run for this docs-only task; no record of when they
  last passed clean.

## Open and reserved for Varun

- The stale local `main` ref and the one unpushed commit on `fix/vercel-fullstack-deploy`, see
  above.
- No other open items found in `README.md`, `replit.md`, or `git log`.

## Environment facts

- Deploy target: Vercel, full-stack (static frontend + Express serverless function via
  `vercel.json`), project `empathiq-studio` (per `replit.md`). Also deployed to Replit for the
  original Buildathon (URL named in `artifacts/empathiq/index.html:706`); whether that deploy is
  still live is unverified, and `README.md`'s own Live Demo link now points only at Vercel.
- Live URL: https://empathiq-studio-api-server.vercel.app/app (per `README.md`).
- Env var names in use (no values): `ANTHROPIC_API_KEY`, `HUME_API_KEY` (`README.md`,
  `replit.md`); `DATABASE_URL` (Neon, per `replit.md`, currently unused).

Last verified: 2026-09-10
