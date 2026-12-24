import { createServer } from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { dirname, join, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MarketError, createRequest, listRequests, addQuote, ownerView, acceptQuote } from './public/js/market.js';

const root = dirname(fileURLToPath(import.meta.url));
const publicDir = join(root, 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

async function loadDb(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return { requests: [] };
    throw err; // never overwrite a corrupt data file
  }
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32_000) throw new MarketError(413, 'Request too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') ?? {};
  } catch {
    throw new MarketError(400, 'Invalid JSON');
  }
}

/** @param {{dataFile?:string, designer?:Function|null}} options */
export async function createApp({ dataFile = join(root, 'data', 'db.json'), designer = null } = {}) {
  const db = await loadDb(dataFile);
  let writing = Promise.resolve();
  const save = () => {
    writing = writing.catch(() => {}).then(async () => {
      await mkdir(dirname(dataFile), { recursive: true });
      await writeFile(`${dataFile}.tmp`, JSON.stringify(db));
      await rename(`${dataFile}.tmp`, dataFile);
    });
    return writing;
  };

  // Each AI call costs money: 10 per minute per address.
  const hits = new Map();
  const limited = (ip) => {
    const now = Date.now();
    const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
    recent.push(now);
    hits.set(ip, recent);
    return recent.length > 10;
  };

  async function api(req, res, path) {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(body));
    };
    const m = req.method;
    const token = req.headers['x-owner-token'];
    let match;
    if (m === 'GET' && path === '/api/health') return send(200, { ai: Boolean(designer) });
    if (m === 'POST' && req.headers['content-type']?.split(';')[0] !== 'application/json') {
      throw new MarketError(415, 'application/json required');
    }
    if (m === 'POST' && path === '/api/design') {
      if (!designer) throw new MarketError(503, 'The designer is not configured on this server');
      if (limited(req.socket.remoteAddress)) throw new MarketError(429, 'Too many requests, try again in a minute');
      const body = await readBody(req);
      const prompt = String(body.prompt ?? '').trim().slice(0, 600);
      if (!prompt) throw new MarketError(400, 'Describe what you would like');
      try {
        return send(200, await designer(prompt, body.current, body.history, body.locks));
      } catch (err) {
        console.error('AI design failed:', err.status ?? '', err.message);
        throw new MarketError(502, 'The designer could not complete this request');
      }
    }
    if (path === '/api/requests') {
      if (m === 'GET') return send(200, listRequests(db));
      if (m === 'POST') {
        const out = createRequest(db, await readBody(req));
        await save();
        return send(201, out);
      }
    }
    if ((match = path.match(/^\/api\/requests\/([\w-]+)(?:\/(quotes|accept))?$/))) {
      const [, id, action] = match;
      if (m === 'GET' && !action) return send(200, ownerView(db, id, token));
      if (m === 'POST' && action) {
        const body = await readBody(req);
        const out = action === 'quotes' ? addQuote(db, id, body) : acceptQuote(db, id, token, body.quoteId);
        await save();
        return send(201, out);
      }
    }
    throw new MarketError(404, 'Not found');
  }

  return createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (path.startsWith('/api/')) return await api(req, res, path);
      const file = resolve(publicDir, `.${path === '/' ? '/index.html' : path}`);
      if (!file.startsWith(publicDir + sep)) throw new MarketError(404, 'Not found');
      const body = await readFile(file).catch(() => { throw new MarketError(404, 'Not found'); });
      res.writeHead(200, { 'content-type': `${TYPES[extname(file)] ?? 'application/octet-stream'}; charset=utf-8`, 'x-content-type-options': 'nosniff' });
      res.end(body);
    } catch (err) {
      const status = err instanceof MarketError ? err.status : err instanceof URIError ? 400 : 500;
      if (status === 500) console.error(err);
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: status === 500 ? 'Server error' : err.message }));
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let designer = null;
  if (process.env.ANTHROPIC_API_KEY || process.env.ENABLE_AI) {
    const { createDesigner } = await import('./server/ai.js');
    designer = createDesigner();
  }
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  (await createApp({ designer })).listen(port, host, () => console.log(`http://${host}:${port}  (AI: ${designer ? 'on' : 'off'})`));
}
