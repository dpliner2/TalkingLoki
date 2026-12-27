// Serves the game from the public folder so it can be played on this computer.
// Online, any static web host can serve that folder instead.
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm' };

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://localhost');
    const file = path.join(PUBLIC, decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(PUBLIC + path.sep)) throw new Error('Outside the public folder');
    const body = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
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
