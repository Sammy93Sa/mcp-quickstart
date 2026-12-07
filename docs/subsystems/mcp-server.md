---
title: MCP server (server.mjs)
type: subsystem
created: 2026-12-07
updated: 2026-12-07
sources:
  - code: server.mjs
  - code: package.json
  - code: README.md
verified_at: 1d32f42
---

# MCP server (server.mjs)

The whole project is one file, `server.mjs`. It builds an MCP server with the TypeScript SDK and serves it over Streamable HTTP at `POST /mcp` on `127.0.0.1:3000` (`PORT` overrides the port, `server.mjs:70`).

## What it exposes

`buildServer()` (`server.mjs:6`) registers one of each server primitive:

- **Tool `roll_dice`** (`server.mjs:10`): `sides` is a whole number from 2 to 100, `count` from 1 to 10 and defaults to 1 (`server.mjs:17`). It returns one text block with the rolls and the total.
- **Resource `dice://rules`** (`server.mjs:29`): read-only text describing those limits.
- **Prompt `roll-for-game`** (`server.mjs:43`): takes a `game` string and returns a user message asking the model to call `roll_dice`.

The model calls tools, the client loads resources, and the user picks prompts. That is why the same limits appear as a tool schema and as a resource.

## How a request is handled

`createMcpExpressApp()` (`server.mjs:58`) gives an Express app with JSON parsing and localhost protection. Each `POST /mcp` builds a fresh server and transport with no session id, hands the request over, and closes both when the response ends (`server.mjs:59-64`). `GET` and `DELETE` on `/mcp` answer 405 (`server.mjs:66`).

> ⚠️ Clients must send `Accept: application/json, text/event-stream`. Without it the SDK answers 406 and the tool never runs. Replies come back as a server-sent event, so read the `data:` line, not a bare JSON body.

> ⚠️ The server is stateless: `buildServer()` runs on every request, so anything stored on the server object or in its closures is gone after the response. Keep state outside `buildServer()`, or switch to sessions by giving the transport a `sessionIdGenerator`.

> ⚠️ A bad tool argument, such as `sides: 1`, comes back as HTTP 200 with `isError: true` inside the result, not as an HTTP error. A health check that only looks at the status code will not notice it.

> ⚠️ The server listens on `127.0.0.1` only and has no authentication. claude.ai cannot reach it until it is hosted at a public HTTPS address, and once hosted anyone who can reach it can call its tools. Add sign-in before exposing it.

## Versions

Written against `@modelcontextprotocol/sdk` 1.32.2 and `zod` 4.6.7 (the Anthropic quickstart this came from was verified with 1.30.1 and 4.6.5). The SDK marks the older `resource()` and `prompt()` methods deprecated in favour of `registerResource()` and `registerPrompt()`, which this file uses.

## Not verified here

The official Inspector CLI (`npx @modelcontextprotocol/inspector --cli ...`, command in `README.md`) was not run against this server in the build environment, because the environment refused it. The curl checks in `README.md` were run and passed.
