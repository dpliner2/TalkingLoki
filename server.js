// Talking Loki: serves the game and turns text into speech with macOS `say`.
// Listens on this Mac only, and only ever serves the files listed below.
const http = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const PUBLIC = path.join(__dirname, 'public');
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/loki.js': ['loki.js', 'text/javascript; charset=utf-8'],
  '/voice.js': ['voice.js', 'text/javascript; charset=utf-8'],
  '/game.js': ['game.js', 'text/javascript; charset=utf-8'],
};
// Spoken a little fast because the page slows playback down to deepen the voice.
const VOICES = {
  classic: { name: 'Ralph', rate: 185 },
  gent: { name: 'Daniel', rate: 195 },
  growly: { name: 'Rocko (English (US))', rate: 185 },
  grandpa: { name: 'Grandpa (English (US))', rate: 185 },
  goodboy: { name: 'Reed (English (US))', rate: 180 },
};
const MAX_CHARS = 300;
const MAX_BODY = 8192;

class UserError extends Error {}

function cleanText(input) {
  if (typeof input !== 'string') throw new UserError('Type something for Loki to say.');
  // Brackets are dropped so `say` never sees its [[command]] syntax.
  const text = input.replace(/[\[\]]/g, ' ').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(text)) throw new UserError('Type something for Loki to say.');
  if ([...text].length > MAX_CHARS) throw new UserError(`Keep it under ${MAX_CHARS} characters. Loki has a short attention span.`);
  return text;
}

async function synthesize(text, voice) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'talking-loki-'));
  const file = path.join(dir, 'speech.wav');
  try {
    await new Promise((resolve, reject) => {
      const say = spawn('/usr/bin/say',
        ['-v', voice.name, '-r', String(voice.rate), '-o', file, '--data-format=LEI16@22050', '-f', '-'],
        { stdio: ['pipe', 'ignore', 'pipe'], timeout: 20000 });
      let err = '';
      say.stderr.on('data', d => { err += d; });
      say.stdin.on('error', () => {});
      say.on('error', reject);
      say.on('close', code => code === 0 ? resolve() : reject(new Error(`say exited with ${code}: ${err}`)));
      say.stdin.end(text);
    });
    return await fs.readFile(file);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new UserError('That message is too long.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) ?? {};
  } catch {
    throw new UserError('That message could not be read.');
  }
}

function send(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
const sendError = (res, status, error) => send(res, status, 'application/json', JSON.stringify({ error }));

const server = http.createServer(async (req, res) => {
  try {
    // Other websites must not be able to use this server through the browser.
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) return sendError(res, 403, 'Forbidden');
    const { pathname } = new URL(req.url, 'http://localhost');

    if (pathname === '/speak' && req.method === 'POST') {
      if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) return sendError(res, 415, 'JSON only');
      const body = await readJson(req);
      const text = cleanText(body.text);
      if (!Object.hasOwn(VOICES, body.voice)) throw new UserError('Unknown voice.');
      return send(res, 200, 'audio/wav', await synthesize(text, VOICES[body.voice]));
    }
    if (req.method === 'GET' && Object.hasOwn(FILES, pathname)) {
      const [name, type] = FILES[pathname];
      return send(res, 200, type, await fs.readFile(path.join(PUBLIC, name)));
    }
    sendError(res, 404, 'Not found');
  } catch (err) {
    if (err instanceof UserError) return sendError(res, 400, err.message);
    console.error(err);
    if (!res.headersSent) sendError(res, 500, 'Loki lost his voice. Try again.');
  }
});

let port = Number(process.env.PORT) || 5170;
let attempts = 0;
server.on('error', err => {
  if (err.code !== 'EADDRINUSE' || attempts++ >= 10) throw err;
  server.listen(++port, '127.0.0.1');
});
server.on('listening', () => {
  const url = `http://localhost:${port}`;
  console.log(`Loki is ready at ${url}\nClose this window or press Control-C to stop.`);
  if (process.argv.includes('--open')) spawn('/usr/bin/open', [url], { stdio: 'ignore' });
});
server.listen(port, '127.0.0.1');
