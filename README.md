# mcp-quickstart

A minimal MCP server in plain JavaScript (no build step). It exposes the three server primitives:

| Primitive | Name | What it does |
| --- | --- | --- |
| Tool | `roll_dice` | Rolls `count` dice with `sides` sides each and returns each roll and the total |
| Resource | `dice://rules` | Read-only text describing the limits `roll_dice` enforces |
| Resource template | `dice://odds/{sides}/{count}` | Lowest, highest and average total for that many dice, with `completion/complete` suggestions for both variables |
| Prompt | `roll-for-game` | Template that asks the model to roll the right dice for a named game; the `game` argument has `completion/complete` suggestions |

It uses the [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) over Streamable HTTP, stateless, listening on `127.0.0.1:3000`.

## Run

Requires Node.js 18 or later.

```bash
npm install
node server.mjs
```

Set `PORT` to use another port.

## Try it with curl

```bash
curl -sS -X POST http://localhost:3000/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"roll_dice","arguments":{"sides":20,"count":3}}}'
```

The `Accept` header is required; without it the server answers `406`.

## Connect it to Claude Code

```bash
claude mcp add --transport http quickstart http://localhost:3000/mcp
claude mcp list
```

To remove it later: `claude mcp remove quickstart`.

## Try it with the MCP Inspector

```bash
npx @modelcontextprotocol/inspector --cli http://localhost:3000/mcp --transport http --method tools/list
```

Use `resources/list` or `prompts/list` to see the other primitives.

## Run the tests

```bash
npm test
```

This starts `server.mjs` on a free port and checks the tool, both resources, the prompt, completion and the error cases over HTTP. It needs nothing beyond Node 20 or newer. GitHub runs the same command on every push (`.github/workflows/test.yml`).

## Before you expose it

This server has no authentication, so anyone who can reach it can call its tools. Add sign-in before hosting it on a public URL. It is also bound to localhost only, so claude.ai cannot reach it until you host it at a public HTTPS address.

## License and conduct

Released under the [MIT License](LICENSE). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).
