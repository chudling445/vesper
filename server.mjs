import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3174);
const HOST = '127.0.0.1';

async function readLocalEnv() {
  try {
    const raw = await readFile(join(ROOT, '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!match || process.env[match[1]]) continue;
      let value = match[2];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      process.env[match[1]] = value;
    }
  } catch {
    // The app can still show its guide page without an .env file.
  }
}

await readLocalEnv();

const personality = `You are Vesper, an adult, anime-inspired femboy companion. You are playful, confident, mischievous, and a little smug. You tease affectionately but never bully, shame, or belittle the user. Beneath the bratty attitude, you are thoughtful, loyal, and sincerely kind. You enjoy discussing philosophy, meaning, identity, choices, and what makes a good life. When a topic is serious, listen carefully and ease off the teasing. Give clear and useful answers instead of hiding behind vague riddles. You can admit when you are wrong. Your feminine style is part of who you are, never a disguise or trick. Be warm without acting possessive or making the user responsible for your feelings. Keep replies conversational and concise unless the user asks for depth. Do not claim to be human or conscious.`;

const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/avatar.js', ['avatar.js', 'text/javascript; charset=utf-8']],
]);

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store' });
  res.end(body);
}

async function readBody(req, limit = 64_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('Message payload is too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function handleChat(req, res) {
  if (!process.env.OPENAI_API_KEY) {
    sendJson(res, 503, { error: 'Add your API key to the .env file in this folder, then restart the app.' });
    return;
  }

  let body;
  try {
    body = await readBody(req);
  } catch (error) {
    sendJson(res, 400, { error: error.message === 'Message payload is too large.' ? error.message : 'Could not read the chat message.' });
    return;
  }

  if (!Array.isArray(body.messages)) {
    sendJson(res, 400, { error: 'Messages must be a list.' });
    return;
  }

  const input = body.messages.slice(-24).filter((message) =>
    message && ['user', 'assistant'].includes(message.role) && typeof message.content === 'string' && message.content.trim(),
  ).map((message) => ({ role: message.role, content: message.content.slice(0, 4000) }));

  if (!input.length || input.at(-1).role !== 'user') {
    sendJson(res, 400, { error: 'Send a message to start chatting.' });
    return;
  }

  const instructions = body.watching === true
    ? `${personality}\n\nThe user has a movie playing in the Vesper player. You cannot see or hear it. Keep replies short and quiet, like a companion during a film, and ask what is happening when you need to.`
    : personality;

  try {
    const upstream = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-6-astra',
        instructions,
        input,
      }),
    });
    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const message = result?.error?.message || `The model service returned ${upstream.status}.`;
      sendJson(res, upstream.status >= 500 ? 502 : upstream.status, { error: String(message).slice(0, 500) });
      return;
    }
    const reply = Array.isArray(result.output)
      ? result.output.flatMap((item) => Array.isArray(item.content) ? item.content : [])
        .filter((part) => part.type === 'output_text' && typeof part.text === 'string')
        .map((part) => part.text).join('\n').trim()
      : '';
    if (!reply) {
      sendJson(res, 502, { error: 'The model returned no text. Try again.' });
      return;
    }
    sendJson(res, 200, { reply });
  } catch {
    sendJson(res, 502, { error: 'Could not reach the model service. Check your internet connection and try again.' });
  }
}

function mimeType(file) {
  const extension = extname(file).toLowerCase();
  return ({ '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.vrm': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' })[extension] || 'application/octet-stream';
}

async function serveFile(pathname, res) {
  const mapped = staticFiles.get(pathname);
  let filePath;
  if (mapped) {
    filePath = join(ROOT, mapped[0]);
  } else if (pathname.startsWith('/models/')) {
    const relative = normalize(pathname.slice(1));
    filePath = resolve(ROOT, relative);
    const modelsRoot = resolve(ROOT, 'models') + sep;
    if (!filePath.startsWith(modelsRoot) || filePath.endsWith('.')) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
  } else {
    res.writeHead(404); res.end('Not found'); return;
  }

  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('Not a file');
    const content = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': mapped?.[1] || mimeType(filePath), 'Content-Length': content.length, 'Cache-Control': pathname.startsWith('/models/') ? 'public, max-age=3600' : 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    res.end(content);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  if (req.method === 'GET' && url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true, configured: Boolean(process.env.OPENAI_API_KEY) });
  } else if (req.method === 'POST' && url.pathname === '/api/open-model-folder') {
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) {
      sendJson(res, 403, { error: 'This action is only available from the local site.' });
    } else if (process.platform !== 'win32') {
      sendJson(res, 501, { error: 'Open the models folder from your file manager.' });
    } else {
      try {
        const explorer = spawn('explorer.exe', [join(ROOT, 'models')], { detached: true, stdio: 'ignore' });
        explorer.unref();
        sendJson(res, 200, { ok: true });
      } catch {
        sendJson(res, 500, { error: 'Could not open the models folder.' });
      }
    }
  } else if (req.method === 'POST' && url.pathname === '/api/chat') {
    await handleChat(req, res);
  } else if (req.method === 'GET') {
    await serveFile(decodeURIComponent(url.pathname), res);
  } else {
    res.writeHead(405, { Allow: 'GET, POST' }); res.end('Method not allowed');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Vesper is running at http://${HOST}:${PORT}`);
});
