# Agent instructions

This file is the shared contract for every harness that reads `AGENTS.md` directly, rather than
`CLAUDE.md`. Claude Code reads it too, via `CLAUDE.md`'s `@AGENTS.md` import. Keep this file
authoritative and self-contained; don't assume the reader has also seen `CLAUDE.md`.

## What this is

EmpathIQ, a real-time emotional-intelligence app that reads face and voice and responds through
an AI persona (9 modes: Therapist, Dating Coach, Sales Coach, and others). Built solo for the
Replit 10 Buildathon, May 2026. pnpm workspace monorepo: `artifacts/empathiq` (React + Vite
frontend, face-api.js for facial emotion detection, Recharts for session analytics),
`artifacts/api-server` (Express 5 API, Hume EVI voice routes), `lib/db` (Drizzle + Postgres,
currently unused per `replit.md`), plus generated API client/Zod/spec packages. Deployed as a
single full-stack Vercel project (static frontend + the Express API bundled as a serverless
function). It was also deployed to Replit for the Buildathon: `artifacts/empathiq/index.html`
(around line 706) shows a mockup browser bar naming the deploy URL
`empathiq-studio--varundasharadhi.replit.app`; whether that Replit deploy is still live is
unverified, and `README.md`'s own Live Demo link now points only at the Vercel URL. No sibling
repo dependency found in any tracked file.

## Session start

Read `STATE.md` and `GOTCHAS.md` first, both short. Git and any live dashboards outrank any prose
claim about current state; check them before trusting a claim here. `DECISIONS.md` is the
append-only dated decision log: read it before reopening a settled call, add a line when you make
a new one, never rewrite an existing dated line.

Full protocol for what to read on entry, what to write on exit, and what to do when something
unexpected happens: `~\.agents\PROTOCOL.md`.

## Stack and run commands

Node 24, pnpm workspace, TypeScript 5.9. Claude (Anthropic) handles chat responses; Hume EVI 3
handles voice, with the target language injected into the system prompt (EVI 3 has no direct
language parameter).

- `pnpm install`.
- API: `pnpm --filter @workspace/api-server run dev` (Express on `:8080`).
- Web: `pnpm --filter @workspace/empathiq run dev` (Vite on `:3000`, proxies `/api` to `:8080`).
- Local dev needs `ANTHROPIC_API_KEY` and `HUME_API_KEY` in `artifacts/api-server/.env`.

## Verification gate

`pnpm run typecheck` then `pnpm run build` (root `build` script runs typecheck first, then builds
every package with an `--if-present run build`). No test script exists in `package.json`; these
are the only codified gates. Not re-run for this docs-only task.

This gate is non-negotiable for any harness or agent making code changes here, not just Claude
Code. A change that has not run the gate clean is not done. Do not commit with `--no-verify`. If a
cap or a gate step is genuinely wrong for the content, say so and get it changed rather than
routing around it.

## Repo boundaries

No sibling repo in `..\<repo>` is referenced anywhere in `README.md` or `replit.md`; this repo
appears to stand alone. Production deploy is Vercel, project `empathiq-studio` (per `replit.md`),
build/route config in `vercel.json`; that dashboard and GitHub outrank any prose claim here about
deploy state.

## Writing style

No em dashes anywhere (user-facing copy, comments, docs). Natural, human phrasing; errors say what
happened and what to do next. Match the surrounding code's conventions.
