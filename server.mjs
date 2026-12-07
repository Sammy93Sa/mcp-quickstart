import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { completable } from '@modelcontextprotocol/sdk/server/completable.js';
import { z } from 'zod';

// Suggestions offered by completion/complete for the `game` argument of the roll-for-game prompt.
const GAMES = ['Dungeons & Dragons', 'Monopoly', 'Risk', 'Yahtzee', 'Backgammon', 'Ludo'];

// Suggestions for the variables of the dice://odds/{sides}/{count} resource template.
const SIDES = ['4', '6', '8', '10', '12', '20', '100'];
const COUNTS = Array.from({ length: 10 }, (_, i) => String(i + 1));

function buildServer() {
  const server = new McpServer({ name: 'quickstart-server', version: '1.0.0' }); // the name Claude sees

  // One tool: its name, the description Claude reads to decide when to call it, and its inputs.
  server.registerTool(
    'roll_dice',
    {
      title: 'Roll dice',
      description: 'Roll `count` dice with `sides` sides each. Returns each roll and the total.',
      inputSchema: {
        sides: z.number().int().min(2).max(100).describe('Number of sides per die (2-100)'),
        count: z.number().int().min(1).max(10).default(1).describe('How many dice to roll (1-10)'),
      },
    },
    // Runs when Claude calls the tool. The text you return is what Claude reads.
    async ({ sides, count }) => {
      const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
      const total = rolls.reduce((a, b) => a + b, 0);
      return { content: [{ type: 'text', text: `Rolled ${count}d${sides}: [${rolls.join(', ')}] total=${total}` }] };
    },
  );

  // Second primitive: a resource is read-only data the client can load as context.
  server.registerResource(
    'dice-rules',
    'dice://rules',
    {
      title: 'Dice rules',
      description: 'The limits that roll_dice enforces.',
      mimeType: 'text/plain',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, text: 'sides: whole number from 2 to 100. count: whole number from 1 to 10, default 1.' }],
    }),
  );

  // A resource template is a parameterised URI. Each variable can offer completion/complete suggestions.
  server.registerResource(
    'dice-odds',
    new ResourceTemplate('dice://odds/{sides}/{count}', {
      list: undefined, // templates are discovered through resources/templates/list, not listed one by one
      complete: {
        sides: (value) => SIDES.filter((s) => s.startsWith(String(value ?? ''))),
        count: (value) => COUNTS.filter((c) => c.startsWith(String(value ?? ''))),
      },
    }),
    {
      title: 'Dice odds',
      description: 'Lowest, highest and average total for `count` dice with `sides` sides each.',
      mimeType: 'application/json',
    },
    async (uri, { sides, count }) => {
      const s = Number(sides);
      const c = Number(count);
      if (!Number.isInteger(s) || s < 2 || s > 100 || !Number.isInteger(c) || c < 1 || c > 10) {
        throw new Error('sides must be a whole number from 2 to 100 and count from 1 to 10');
      }
      const odds = { sides: s, count: c, min: c, max: c * s, average: (c * (s + 1)) / 2 };
      return { contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(odds) }] };
    },
  );

  // Third primitive: a prompt is a reusable template the user (not the model) picks.
  server.registerPrompt(
    'roll-for-game',
    {
      title: 'Roll for a game',
      description: 'Ask the model to roll the right dice for a tabletop game.',
      argsSchema: {
        game: completable(z.string().describe('Name of the game, for example Dungeons & Dragons'), (value) =>
          GAMES.filter((g) => g.toLowerCase().startsWith(String(value ?? '').toLowerCase())),
        ),
      },
    },
    ({ game }) => ({
      messages: [{ role: 'user', content: { type: 'text', text: `Use the roll_dice tool to make a typical opening roll for ${game}, then explain what the result means.` } }],
    }),
  );

  // Fourth tool: asks a model through OpenRouter. The API key is read from the server's environment, never from code.
  server.registerTool(
    'ask_model',
    {
      title: 'Ask a model through OpenRouter',
      description: 'Send a short prompt to a model through OpenRouter and return its reply. Needs OPENROUTER_API_KEY in the server environment.',
      inputSchema: {
        prompt: z.string().min(1).max(2000).describe('What to ask'),
        model: z.string().min(1).max(100).optional().describe('OpenRouter model id, for example openai/gpt-4o-mini. Defaults to OPENROUTER_MODEL, then openrouter/auto'),
      },
    },
    async ({ prompt, model }) => askOpenRouter(prompt, model),
  );
  return server;
}

const fail = (text) => ({ isError: true, content: [{ type: 'text', text }] });

// Calls OpenRouter's chat completions endpoint. Errors come back as tool results (isError), never as a crash,
// and nothing derived from the key or the response body is put in the message.
async function askOpenRouter(prompt, model) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return fail('OPENROUTER_API_KEY is not set on the server, so ask_model cannot call OpenRouter.');
  const base = process.env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1';
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model ?? process.env.OPENROUTER_MODEL ?? 'openrouter/auto',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 300, // keeps one call cheap
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return fail(`OpenRouter answered HTTP ${res.status}.`);
    const text = (await res.json()).choices?.[0]?.message?.content;
    return text ? { content: [{ type: 'text', text }] } : fail('OpenRouter returned no text.');
  } catch (err) {
    return fail(`Could not reach OpenRouter: ${err.name === 'TimeoutError' ? 'timed out after 30 seconds' : err.message}`);
  }
}

// Streamable HTTP: every MCP message arrives as a POST to /mcp. Stateless, so each request gets a fresh server.
const app = createMcpExpressApp(); // Express app with JSON parsing and localhost protection built in
app.post('/mcp', async (req, res) => {
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined }); // undefined = no sessions
  res.on('close', () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
const notAllowed = (req, res) => res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
app.get('/mcp', notAllowed);
app.delete('/mcp', notAllowed);

const PORT = Number(process.env.PORT ?? 3000);
app.listen(PORT, '127.0.0.1', (err) => { // Express 5 reports a taken port here instead of throwing
  if (err) { console.error(`failed to listen on ${PORT}: ${err.message}`); process.exit(1); }
  console.log(`quickstart-server listening on http://localhost:${PORT}/mcp`);
});
