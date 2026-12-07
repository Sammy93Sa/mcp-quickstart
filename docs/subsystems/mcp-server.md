---
title: MCP server (server.mjs)
type: subsystem
created: 2026-12-07
updated: 2026-12-07
sources:
  - code: server.mjs
  - code: package.json
  - code: README.md
  - code: .github/workflows/mcp-check.yml
  - code: test/smoke.test.mjs
verified_at: 33bdb64
---

# MCP server (server.mjs)

The whole project is one file, `server.mjs`. It builds an MCP server with the TypeScript SDK and serves it over Streamable HTTP at `POST /mcp` on `127.0.0.1:3000` (`PORT` overrides the port, `server.mjs:149`).

## What it exposes

`buildServer()` (`server.mjs:14`) registers every server primitive once:

- **Tool `roll_dice`** (`server.mjs:18`): `sides` is a whole number from 2 to 100, `count` from 1 to 10 and defaults to 1 (`server.mjs:25`). It returns one text block with the rolls and the total.
- **Tool `ask_model`** (`server.mjs:94`): sends `prompt` (up to 2,000 characters) to OpenRouter and returns the reply. The key comes from `OPENROUTER_API_KEY`, the model from the `model` argument, then `OPENROUTER_MODEL`, then `openrouter/auto`. Each call is capped at 300 output tokens and 30 seconds. `OPENROUTER_BASE_URL` points it elsewhere, which the tests use to run a fake OpenRouter.
- **Resource `dice://rules`** (`server.mjs:37`): read-only text describing those limits.
- **Resource template `dice://odds/{sides}/{count}`** (`server.mjs:51`): returns the lowest, highest and average total as JSON. It shows up in `resources/templates/list`, not in `resources/list`. Each variable offers suggestions through `completion/complete` with `ref/resource` (`SIDES` at `server.mjs:11`).
- **Prompt `roll-for-game`** (`server.mjs:77`): takes a `game` string and returns a user message asking the model to call `roll_dice`. The `game` argument is wrapped in `completable()` and suggests names from `GAMES` (`server.mjs:8`) through `completion/complete` with `ref/prompt`.

The model calls tools, the client loads resources, and the user picks prompts. That is why the same limits appear as a tool schema, a resource and a template check. Using `completable()` makes the SDK advertise the `completions` capability by itself (checked with `initialize`).

## How a request is handled

`createMcpExpressApp()` (`server.mjs:137`) gives an Express app with JSON parsing and localhost protection. Each `POST /mcp` builds a fresh server and transport with no session id, hands the request over, and closes both when the response ends (`server.mjs:137-103`). `GET` and `DELETE` on `/mcp` answer 405 (`server.mjs:145`).

> ⚠️ Clients must send `Accept: application/json, text/event-stream`. Without it the SDK answers 406 and the tool never runs. Replies come back as a server-sent event, so read the `data:` line, not a bare JSON body.

> ⚠️ The server is stateless: `buildServer()` runs on every request, so anything stored on the server object or in its closures is gone after the response. Keep state outside `buildServer()`, or switch to sessions by giving the transport a `sessionIdGenerator`.

> ⚠️ A bad tool argument, such as `sides: 1`, comes back as HTTP 200 with `isError: true` inside the result, not as an HTTP error. A health check that only looks at the status code will not notice it.

> ⚠️ A bad resource read is different: `resources/read` on `dice://odds/1/3` returns a JSON-RPC error `-32603` (the thrown message is passed on), not an `isError` result (`server.mjs:69`). Handle both shapes when writing a client.

> ⚠️ Completion only suggests values. `prompts/get` with `game: "Chess"` works even though `Chess` is not in `GAMES`, and the template accepts any `sides` and `count` that pass its own check. Do not rely on `completable()` for validation.

> ⚠️ The server listens on `127.0.0.1` only and has no authentication. claude.ai cannot reach it until it is hosted at a public HTTPS address, and once hosted anyone who can reach it can call its tools. Add sign-in before exposing it.

> ⚠️ The CI workflow `.github/workflows/mcp-check.yml` starts `node server.mjs` and targets `http://127.0.0.1:3000/mcp`. It hard-codes port 3000 and treats any HTTP answer to `GET /mcp` as "up", which the server's 405 satisfies (`server.mjs:146`). If you change the default port, or make `GET /mcp` hang or refuse the connection, update that workflow or CI will fail at startup.

> ⚠️ A client that starts with `server/discover` and the 2026-07-28 header is rejected with HTTP 400, not "method not found". Starling's default `auto` mode does exactly that and gives up with `transport_error` instead of falling back to `initialize`, so `.github/workflows/mcp-check.yml` pins `protocol: '2025-11-25'`. Remove the pin only after the SDK supports 2026-07-28.

> ⚠️ `ask_model` spends a real key: anyone who can reach the server can make calls billed to `OPENROUTER_API_KEY`, and the server has no sign-in. Keep it on `127.0.0.1`, keep the key in the environment (never in the code or a committed file), and do not widen the prompt or token caps without adding authentication. A missing key, an HTTP error or a timeout comes back as an `isError` result with only the status or a short reason; the response body is never echoed.

## Versions

Written against `@modelcontextprotocol/sdk` 1.32.2 and `zod` 4.6.7 (the Anthropic quickstart this came from was verified with 1.30.1 and 4.6.5). The SDK marks the older `resource()` and `prompt()` methods deprecated in favour of `registerResource()` and `registerPrompt()`, which this file uses.

The official docs for the 2026-07-28 revision show results with a `resultType` field, per-request `_meta`, and caching hints (`ttlMs`, `cacheScope`). The replies from this server, checked with curl, carry none of these, so it answers in the older shape. SDK 1.32.2 does not accept the newer revision: a request carrying `mcp-protocol-version: 2026-07-28` gets HTTP 400 ("Unsupported protocol version", supported up to 2025-11-25), checked with curl and seen in the Starling CI log.

## Tests

`npm test` runs `test/smoke.test.mjs`, which spawns `server.mjs` with `PORT` set to a free port and calls it over HTTP. It covers the tools (`ask_model` against a fake OpenRouter, so no key or network is needed), both resources, the prompt, completion, the two error shapes and the 405 and 406 answers. Because it starts the real file, it fails if the server stops answering `GET /mcp` or changes an error shape the traps above describe.

## Not verified here

The official Inspector CLI (`npx @modelcontextprotocol/inspector --cli ...`, command in `README.md`) was not run against this server in the build environment, because the environment refused it. The curl checks in `README.md` were run and passed. On GitHub the Test workflow and the Starling check pass (5 of 5 checks on revision 2025-11-25). A ZAP active scan was tried and removed: it imported 11 requests from this server but did not finish within 30 minutes on three runs, so no ZAP report exists and the server has not been security-scanned.
