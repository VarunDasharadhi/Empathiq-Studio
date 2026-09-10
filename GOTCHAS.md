# GOTCHAS

One line each, added the moment something burns a session.

This file is an index, not an archive. It is read by every session at startup and is size-capped
(see `.githooks/pre-commit`), so anything needing more than a line or two lives in
`docs/gotchas/<slug>.md` with a pointer left here. Every gotcha is still listed, so nothing gets
rediscovered the hard way; you only pay for the detail when it is actually relevant.

## Gotchas

- EVI 3 voice language is set only via the system prompt; there is no direct language parameter
  in the Hume SDK (per `replit.md`).
- The "Indian languages coming soon" entry in the language dropdown is a `<div>`, not a `<button>`,
  so it is non-selectable by design, not a bug (per `replit.md`).
