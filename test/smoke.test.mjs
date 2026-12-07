// Black-box smoke test: starts server.mjs on a free port and talks to it over HTTP,
// the same way a client would. No dependencies beyond Node itself.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let child;
let url;
let nextId = 1;
let output = '';

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

// Replies arrive as a server-sent event: read the `data:` line (or plain JSON as a fallback).
function parseBody(text) {
  const line = text.split('\n').find((l) => l.startsWith('data: '));
  return JSON.parse(line ? line.slice(6) : text);
}

async function rpc(method, params = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params }),
  });
  assert.equal(res.status, 200, `${method} should answer HTTP 200`);
  return parseBody(await res.text());
}

before(async () => {
  const port = await freePort();
  url = `http://127.0.0.1:${port}/mcp`;
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => (output += d));
  child.stderr.on('data', (d) => (output += d));
  // Any HTTP answer to GET /mcp (the server returns 405) means it is listening.
  for (let i = 0; i < 50; i++) {
    if (child.exitCode !== null) throw new Error(`server exited early:\n${output}`);
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error(`server did not start:\n${output}`);
});

after(() => child?.kill());

test('initialize advertises every primitive and completions', async () => {
  const { result } = await rpc('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'smoke-test', version: '0' },
  });
  assert.equal(result.serverInfo.name, 'quickstart-server');
  for (const key of ['tools', 'resources', 'prompts', 'completions']) {
    assert.ok(key in result.capabilities, `missing capability: ${key}`);
  }
});

test('roll_dice rolls within range and the total adds up', async () => {
  const { result } = await rpc('tools/call', { name: 'roll_dice', arguments: { sides: 6, count: 3 } });
  assert.notEqual(result.isError, true);
  const m = result.content[0].text.match(/^Rolled 3d6: \[(\d+), (\d+), (\d+)\] total=(\d+)$/);
  assert.ok(m, `unexpected text: ${result.content[0].text}`);
  const rolls = m.slice(1, 4).map(Number);
  rolls.forEach((r) => assert.ok(r >= 1 && r <= 6));
  assert.equal(Number(m[4]), rolls.reduce((a, b) => a + b, 0));
});

test('roll_dice defaults count to 1', async () => {
  const { result } = await rpc('tools/call', { name: 'roll_dice', arguments: { sides: 20 } });
  assert.match(result.content[0].text, /^Rolled 1d20: \[\d+\] total=\d+$/);
});

test('a bad tool argument is HTTP 200 with isError, not an HTTP error', async () => {
  const { result } = await rpc('tools/call', { name: 'roll_dice', arguments: { sides: 1 } });
  assert.equal(result.isError, true);
});

test('resources: the fixed one lists and reads, the template is only in the templates list', async () => {
  const list = await rpc('resources/list');
  assert.deepEqual(list.result.resources.map((r) => r.uri), ['dice://rules']);
  const templates = await rpc('resources/templates/list');
  assert.deepEqual(templates.result.resourceTemplates.map((t) => t.uriTemplate), ['dice://odds/{sides}/{count}']);
  const read = await rpc('resources/read', { uri: 'dice://rules' });
  assert.match(read.result.contents[0].text, /from 2 to 100/);
});

test('resource template computes odds', async () => {
  const { result } = await rpc('resources/read', { uri: 'dice://odds/6/2' });
  assert.deepEqual(JSON.parse(result.contents[0].text), { sides: 6, count: 2, min: 2, max: 12, average: 7 });
});

test('a bad resource read is a JSON-RPC error -32603, not an isError result', async () => {
  const body = await rpc('resources/read', { uri: 'dice://odds/1/3' });
  assert.equal(body.error.code, -32603);
});

test('prompt returns a user message that names the game', async () => {
  const list = await rpc('prompts/list');
  assert.deepEqual(list.result.prompts.map((p) => p.name), ['roll-for-game']);
  const { result } = await rpc('prompts/get', { name: 'roll-for-game', arguments: { game: 'Risk' } });
  assert.equal(result.messages[0].role, 'user');
  assert.match(result.messages[0].content.text, /roll_dice.*Risk/);
});

test('completion suggests games and template values', async () => {
  const game = await rpc('completion/complete', {
    ref: { type: 'ref/prompt', name: 'roll-for-game' },
    argument: { name: 'game', value: 'Mo' },
  });
  assert.deepEqual(game.result.completion.values, ['Monopoly']);
  const sides = await rpc('completion/complete', {
    ref: { type: 'ref/resource', uri: 'dice://odds/{sides}/{count}' },
    argument: { name: 'sides', value: '1' },
  });
  assert.deepEqual(sides.result.completion.values, ['10', '12', '100']);
});

test('GET /mcp is 405, and a POST without the Accept header is 406', async () => {
  assert.equal((await fetch(url)).status, 405);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  assert.equal(res.status, 406);
});
