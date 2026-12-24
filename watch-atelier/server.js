import { createServer } from 'node:http';
import { readFile, writeFile, rename, mkdir, unlink } from 'node:fs/promises';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { dirname, join, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as market from './public/js/market.js';

const { MarketError } = market;
const root = dirname(fileURLToPath(import.meta.url));
const publicDir = join(root, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};
const COOKIE = 'atelier_session';
const SESSION_MS = 30 * 24 * 3600 * 1000;
const SMALL_BODY = 64_000;
const IMAGE_BODY = Math.ceil(market.MAX_IMAGE_BYTES * 1.4) + 10_000;
const MAX_DESIGN_IMAGES = 2;

const derive = promisify(scrypt);
const sha = (v) => createHash('sha256').update(v).digest('hex');
const hashPassword = async (password, salt) => (await derive(password, salt, 64)).toString('hex');

async function loadDb(file) {
  try {
    return market.prepare(JSON.parse(await readFile(file, 'utf8')));
  } catch (err) {
    if (err.code === 'ENOENT') return market.prepare({});
    throw err; // never overwrite a corrupt data file
  }
}

/** Write beside the target and rename, so a crash never leaves half a file. */
async function writeSafely(file, data) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, data, { mode: 0o600 });
  await rename(`${file}.tmp`, file);
}

async function readBody(req, limit) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    // Keep draining a moderately oversized body so the client can read the answer.
    if (size > limit * 4) throw new MarketError(413, 'Request too large');
    if (size <= limit) chunks.push(chunk);
  }
  if (size > limit) throw new MarketError(413, 'Request too large');
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new MarketError(400, 'Invalid JSON');
  }
  return body && typeof body === 'object' ? body : {};
}

/** A sliding one-minute window per key. */
function limiter(max) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, times] of hits) if (now - times.at(-1) > 60_000) hits.delete(k);
    const recent = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= max) throw new MarketError(429, 'Too many requests, try again in a minute');
    recent.push(now);
    hits.set(key, recent);
  };
}

const cookieToken = (req) => String(req.headers.cookie ?? '').split(';').map((c) => c.trim().split('='))
  .find(([name]) => name === COOKIE)?.[1] ?? null;

const cookie = (req, value, maxAge) => {
  const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
};

function checkSameOrigin(req) {
  const site = req.headers['sec-fetch-site'];
  const { origin, host } = req.headers;
  let same = !site || site === 'same-origin' || site === 'none';
  if (same && origin !== undefined) {
    try { same = new URL(origin).host === host; } catch { same = false; }
  }
  if (!same) throw new MarketError(403, 'Cross-site requests are not allowed');
}

/**
 * @param {{dataFile?:string, uploadDir?:string, designer?:Function|null,
 *   limits?:{auth?:number, design?:number, write?:number}}} options
 */
export async function createApp({ dataFile = join(root, 'data', 'db.json'), uploadDir, designer = null, limits = {} } = {}) {
  const files = uploadDir ?? join(dirname(dataFile), 'uploads');
  const db = await loadDb(dataFile);
  let writing = Promise.resolve();
  const save = () => {
    writing = writing.catch(() => {}).then(() => writeSafely(dataFile, JSON.stringify(db)));
    return writing;
  };

  const authLimit = limiter(limits.auth ?? 10);
  const designLimit = limiter(limits.design ?? 10); // each AI call costs money
  const writeLimit = limiter(limits.write ?? 60);
  const dummySalt = randomBytes(16).toString('hex');

  const currentUser = (req) => {
    const token = cookieToken(req);
    if (!token) return null;
    const hash = sha(token);
    const session = db.sessions.find((s) => s.hash === hash && s.expires > Date.now());
    return (session && db.users.find((u) => u.id === session.userId)) || null;
  };

  const endSession = (req) => {
    const token = cookieToken(req);
    const hash = token && sha(token);
    db.sessions = db.sessions.filter((s) => s.hash !== hash && s.expires > Date.now());
  };

  async function startSession(req, res, user) {
    endSession(req);
    const token = randomBytes(32).toString('base64url');
    db.sessions.push({ hash: sha(token), userId: user.id, expires: Date.now() + SESSION_MS });
    await save();
    res.setHeader('set-cookie', cookie(req, token, SESSION_MS / 1000));
    return { user: market.publicUser(user) };
  }

  async function register(req, res, body) {
    const profile = market.profile(body);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const { password } = body;
    if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new MarketError(400, 'Enter a valid email address');
    if (typeof password !== 'string' || password.length < 8 || password.length > 200) throw new MarketError(400, 'Password must be 8 to 200 characters');
    const salt = randomBytes(16).toString('hex');
    const hash = await hashPassword(password, salt);
    // Checked after hashing: nothing may interleave between this check and the insert.
    if (db.users.some((u) => u.email === email)) throw new MarketError(409, 'An account with this email already exists');
    const user = { id: market.uid(), ...profile, email, verified: false, salt, hash, createdAt: new Date().toISOString() };
    db.users.push(user);
    return startSession(req, res, user);
  }

  async function login(req, res, body) {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
    const user = db.users.find((u) => u.email && u.email === email);
    // Hash even for unknown addresses, so timing does not reveal who has an account.
    const hash = await hashPassword(password, user?.salt ?? dummySalt);
    if (!user || !timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.hash, 'hex'))) {
      throw new MarketError(401, 'Email or password is incorrect');
    }
    return startSession(req, res, user);
  }

  async function upload(user, dataUrl) {
    market.assertCanUpload(db, user);
    const { mime, size, base64 } = market.parseImage(dataUrl);
    const id = market.uid();
    await writeSafely(join(files, id), Buffer.from(base64, 'base64'));
    try {
      const out = market.addUpload(db, user, { id, mime, size });
      await save();
      return out;
    } catch (err) {
      await unlink(join(files, id)).catch(() => {});
      throw err;
    }
  }

  async function design(req) {
    if (!designer) throw new MarketError(503, 'The designer is not configured on this server');
    designLimit(req.socket.remoteAddress);
    const body = await readBody(req, IMAGE_BODY * MAX_DESIGN_IMAGES + SMALL_BODY);
    const prompt = String(body.prompt ?? '').trim().slice(0, 600);
    if (!prompt) throw new MarketError(400, 'Describe what you would like');
    const images = body.images ?? [];
    if (!Array.isArray(images) || images.length > MAX_DESIGN_IMAGES) throw new MarketError(400, `Attach up to ${MAX_DESIGN_IMAGES} images`);
    images.forEach(market.parseImage);
    const current = body.current && typeof body.current === 'object' ? body.current : null;
    const list = (v) => (Array.isArray(v) ? v : []);
    try {
      return await designer(prompt, current, list(body.history), list(body.locks), images);
    } catch (err) {
      console.error('AI design failed:', err.status ?? '', err.message);
      throw new MarketError(502, 'The designer could not complete this request');
    }
  }

  async function api(req, res, path, query) {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': TYPES['.json'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(JSON.stringify(body));
    };
    const m = req.method;
    if (m !== 'GET' && m !== 'POST') throw new MarketError(405, 'Method not allowed');
    if (m === 'POST') {
      checkSameOrigin(req);
      if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw new MarketError(415, 'application/json required');
    }
    const user = currentUser(req);
    const body = () => readBody(req, SMALL_BODY);
    // Run a change from market.js and persist it before answering.
    const change = async (status, fn, ...args) => {
      if (user) writeLimit(user.id);
      const out = fn(db, user, ...args);
      await save();
      return send(status, out);
    };
    let match;

    if (path === '/api/health' && m === 'GET') return send(200, { ai: Boolean(designer) });
    if (path === '/api/design' && m === 'POST') return send(200, await design(req));
    if (path === '/api/me' && m === 'GET') return send(200, { user: market.publicUser(user) });
    if ((path === '/api/register' || path === '/api/login') && m === 'POST') {
      authLimit(req.socket.remoteAddress);
      const handler = path === '/api/register' ? register : login;
      return send(path === '/api/register' ? 201 : 200, await handler(req, res, await body()));
    }
    if (path === '/api/logout' && m === 'POST') {
      endSession(req);
      await save();
      res.setHeader('set-cookie', cookie(req, '', 0));
      return send(200, { user: null });
    }
    if (path === '/api/designs') {
      if (m === 'GET') return send(200, market.listDesigns(db, user));
      return change(201, market.saveDesign, await body());
    }
    if ((match = path.match(/^\/api\/designs\/([\w-]+)\/remove$/)) && m === 'POST') {
      return change(200, market.removeDesign, match[1]);
    }
    if (path === '/api/commissions') {
      if (m === 'GET') return send(200, market.listCommissions(db, user));
      return change(201, market.createCommission, await body());
    }
    if ((match = path.match(/^\/api\/commissions\/([\w-]+)(?:\/(quotes|accept|advance|messages))?$/))) {
      const [, id, action] = match;
      if (m === 'GET' && !action) return send(200, market.getCommission(db, user, id));
      if (m === 'GET' && action === 'messages') return send(200, market.listMessages(db, user, id, query.get('maker') || undefined));
      if (m === 'POST' && action) {
        const data = await body();
        if (action === 'quotes') return change(201, market.quoteCommission, id, data);
        if (action === 'accept') return change(200, market.acceptQuote, id, data.quoteId);
        if (action === 'advance') return change(200, market.advanceCommission, id, data.stage);
        return change(201, market.sendMessage, id, data.text, data.makerId || undefined);
      }
    }
    if (path === '/api/uploads' && m === 'POST') {
      if (!user) throw new MarketError(401, 'Please sign in');
      writeLimit(user.id);
      return send(201, await upload(user, (await readBody(req, IMAGE_BODY)).dataUrl));
    }
    if ((match = path.match(/^\/api\/uploads\/([\w-]+)$/)) && m === 'GET') {
      const record = market.getUpload(db, user, match[1]);
      const data = await readFile(join(files, record.id)).catch(() => { throw new MarketError(404, 'Image not found'); });
      res.writeHead(200, {
        'content-type': record.mime, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox", 'cross-origin-resource-policy': 'same-origin',
      });
      return res.end(data);
    }
    throw new MarketError(404, 'Not found');
  }

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      const path = decodeURIComponent(url.pathname);
      if (path.startsWith('/api/')) return await api(req, res, path, url.searchParams);
      const file = resolve(publicDir, `.${path === '/' ? '/index.html' : path}`);
      if (!file.startsWith(publicDir + sep)) throw new MarketError(404, 'Not found');
      const body = await readFile(file).catch(() => { throw new MarketError(404, 'Not found'); });
      res.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff',
        'referrer-policy': 'same-origin', 'x-frame-options': 'SAMEORIGIN',
      });
      res.end(body);
    } catch (err) {
      const status = err instanceof MarketError ? err.status : err instanceof URIError || err.code?.startsWith?.('ERR_INVALID') ? 400 : 500;
      if (status === 500) console.error(err);
      if (res.headersSent) return res.end();
      res.writeHead(status, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' });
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
  const dataFile = process.env.DATA_DIR ? join(resolve(process.env.DATA_DIR), 'db.json') : undefined;
  (await createApp({ designer, dataFile })).listen(port, host, () => console.log(`http://${host}:${port}  (AI: ${designer ? 'on' : 'off'})`));
}
