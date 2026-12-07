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

## [2026-12-07] update | CI workflows

- Added `.github/workflows/mcp-check.yml` (Starling conformance `check`) and `.github/workflows/mcp-zap-scan.yml` (ZAP active scan). Both start `server.mjs` on the runner and target `http://127.0.0.1:3000/mcp`; commits `3e22cf3` and `580ccca`
- Third-party actions are pinned to the commit of their tag (`monk-eee/starling` v0.6.0, `zaproxy/action-mcp-scan` v0.1.0), and both workflows have `permissions: contents: read`
- ZAP runs with `fail_action: false` and `allow_issue_writing: false`: it reports to the `zap_mcp_scan` artifact and does not fail the build or open issues
- Neither workflow had run on GitHub when this was written, so whether the checks pass is not yet known
- No page covers CI yet. `release-commands:` stays empty: the workflows check the server, they do not deploy it

## [2026-12-07] update | smoke test

- Added `test/smoke.test.mjs` (10 tests, `node --test`, no new dependencies) and pointed `npm test` at it. It starts `server.mjs` on a free port and exercises the tool, both resources, the prompt, completion, the two error shapes, and the 405 and 406 responses
- Added `.github/workflows/test.yml`, which runs `npm test` on every push and pull request
- Checked that the test can fail: loosening the `sides` limit in `server.mjs` made the bad-argument test fail, and the change was reverted
- The test runs against the stateless HTTP transport only. It does not cover the Inspector or a real Claude Code client

## [2026-12-07] update | first CI runs on GitHub

- Read through the public GitHub API (no sign-in needed for a public repo): `Test` passed on the first run
- Starling failed with `transport_error` (0 of 5 checks). Cause: its default `auto` mode sends `server/discover` with `mcp-protocol-version: 2026-07-28`, SDK 1.32.2 answers HTTP 400, and `auto` only falls back to `initialize` on "method not found". Fixed by `protocol: '2025-11-25'` in `mcp-check.yml` (`1884fcf`); the check now passes 5 of 5
- ZAP imported 11 requests, started the active scan and was cancelled by the 30-minute limit on three runs, with no report. Not diagnosed further: the plan's active scan has no time bound and the logs show nothing between start and cancellation
- `mcp-zap-scan.yml` changed: runs weekly, on demand and when its own file changes (not on every push), `concurrency` keeps one scan at a time, timeout raised to 90 minutes. The 90 is a guess, to be replaced by a measured run

## [2026-12-07] update | ZAP scan removed

- Removed `.github/workflows/mcp-zap-scan.yml` at the owner's request after the active scan failed to finish in 30 minutes on three runs. The earlier entries about it stay as they were
- The server has had no security scan. `monk-eee/starling` (`mcp-check.yml`) and the smoke test (`test.yml`) remain
- A ZAP run already started on GitHub keeps running until its time limit; deleting the file does not stop it

## [2026-12-07] update | ask_model tool for OpenRouter

- Added the `ask_model` tool to `server.mjs` (`94`) and `askOpenRouter()` (`113`). The key is read from `OPENROUTER_API_KEY` at call time; nothing is stored, logged or written to a file. Missing key, HTTP error and timeout all return `isError` results
- `test/smoke.test.mjs` now starts a fake OpenRouter and runs 14 tests (4 new). Never run against the real service: the test environment drops every `OPENROUTER_*` variable first
- Not verified: a real call to openrouter.ai. The sandbox has no key, and the first real use is on the owner's machine
- Line citations in `subsystems/mcp-server.md` after `server.mjs:94` moved (`96`->`137`, `104`->`145`, `105`->`146`, `108`->`149`)

