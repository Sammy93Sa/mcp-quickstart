# Work log

Append-only. Newest entries at the bottom.

---

## [2026-12-07] setup | docs/ wiki scaffolded

- Categories: concepts - architecture - subsystems - decisions - reference - operations - history
- Baseline commit: `1d32f42`
- Created: `docs/{CLAUDE,index,log}.md`, `raw/`, 4 `.claude/commands/docs-*`,
  and `.claude/scripts/docs-lint.py`

## [2026-12-07] setup | started in grow mode

- Wrote from the code, not from existing docs: `subsystems/mcp-server.md` covers all of `server.mjs`
- `verified_at` is `1d32f42`. No other areas documented yet; pages are added as work touches them
- `release-commands:` left empty: the project has no deploy or release command yet

## [2026-12-07] update | completion and resource template

- `server.mjs` gained `completion/complete` for the `roll-for-game` prompt and the `dice://odds/{sides}/{count}` resource template
- `subsystems/mcp-server.md` rewritten for it: two new traps (resource errors are JSON-RPC errors, completion is not validation) and a note that replies use the older result shape
- `verified_at` moved to `6daeca6`
