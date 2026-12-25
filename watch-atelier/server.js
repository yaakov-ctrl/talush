import { createServer } from 'node:http';
import { readFile, writeFile, rename, mkdir, unlink, stat, appendFile } from 'node:fs/promises';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { dirname, join, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as market from './public/js/market.js';
import { VERIFIED_FILE } from './server/verify-maker.js';
import { createGoogleVerifier } from './server/google.js';
import { createVisualiser, designKey, angleOf } from './server/imagegen.js';
import { createArtist, artworkKey, artworkWords, surfaceOf, techniqueOf, coverOf, ARTWORK_OPTIONS, ARTWORK_BUSY } from './server/artwork.js';
import { readDetails, artStored } from './public/js/details.js';
import { demoPayments, paymentsFromEnv } from './server/payments.js';
import { createOrders } from './server/orders.js';
import { createMailer, mailerFromEnv } from './server/mail.js';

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
const NONCE_COOKIE = 'atelier_gnonce';
const NONCE_MS = 15 * 60_000;
const MAX_NONCES = 10_000;
const SMALL_BODY = 64_000;
const IMAGE_BODY = Math.ceil(market.MAX_IMAGE_BYTES * 1.4) + 10_000;
const MAX_DESIGN_IMAGES = 2;
const DAY_MS = 24 * 3600 * 1000;
/** Each can be overridden through createApp's `limits`, or the environment variable beside it. */
const DEFAULT_LIMITS = {
  auth: 10, design: 10, write: 60, // per minute
  loginPerEmail: 10, // failed sign-ins per address in 15 minutes: LOGIN_PER_EMAIL
  designPerUser: 40, designGlobal: 500, designConcurrency: 4, // DESIGN_DAILY_PER_USER, DESIGN_DAILY_GLOBAL, DESIGN_CONCURRENCY
  userBytes: 20 * 1024 * 1024, globalBytes: 1024 * 1024 * 1024, // UPLOAD_USER_BYTES, UPLOAD_GLOBAL_BYTES
  unusedUploads: 5, unusedMs: 3600 * 1000, // uploads no commission shows: how many per user, and for how long
  sessions: 5, // SESSIONS_PER_USER
  registrations: 200, registrationsPerIp: 20, // per day: REGISTRATIONS_PER_DAY, REGISTRATIONS_PER_IP
  imagePerUser: 20, imageGlobal: 150, imageConcurrency: 2, // photos and dial artworks made per day (design quality first; each is paid for): IMAGE_DAILY_PER_USER, MAX_PHOTOS_PER_DAY (or IMAGE_DAILY_GLOBAL), IMAGE_CONCURRENCY
  heroPhotos: 1, heroKeepUser: 2, heroKeepGlobal: 10, // the photo the boldest idea of a round gets by itself: HERO_PHOTOS=0 switches it off; it never takes a client's last two photos of the day or the site's last ten: HERO_KEEP_PER_USER, HERO_KEEP_GLOBAL
  rendersPerUser: 20, renderBytes: 1024 * 1024 * 1024, // stored pictures: RENDERS_PER_USER, RENDER_GLOBAL_BYTES
  artworkOptions: ARTWORK_OPTIONS, artworksPerUser: 90, // drawings made for one artwork request (each is one of the day's photos): ARTWORK_OPTIONS; drawings kept per user that no saved design uses: ARTWORKS_PER_USER
  messages: 20, uploads: 20, pay: 10, // per minute: messages sent, photos stored, payments started
};
const ENV_LIMITS = {
  LOGIN_PER_EMAIL: 'loginPerEmail', DESIGN_DAILY_PER_USER: 'designPerUser', DESIGN_DAILY_GLOBAL: 'designGlobal',
  DESIGN_CONCURRENCY: 'designConcurrency', UPLOAD_USER_BYTES: 'userBytes', UPLOAD_GLOBAL_BYTES: 'globalBytes',
  SESSIONS_PER_USER: 'sessions', REGISTRATIONS_PER_DAY: 'registrations', REGISTRATIONS_PER_IP: 'registrationsPerIp',
  IMAGE_DAILY_PER_USER: 'imagePerUser', IMAGE_DAILY_GLOBAL: 'imageGlobal', MAX_PHOTOS_PER_DAY: 'imageGlobal', IMAGE_CONCURRENCY: 'imageConcurrency', // MAX_PHOTOS_PER_DAY is the cost guard: each photo is paid for
  HERO_PHOTOS: 'heroPhotos', HERO_KEEP_PER_USER: 'heroKeepUser', HERO_KEEP_GLOBAL: 'heroKeepGlobal',
  RENDERS_PER_USER: 'rendersPerUser', RENDER_GLOBAL_BYTES: 'renderBytes', ARTWORK_OPTIONS: 'artworkOptions', ARTWORKS_PER_USER: 'artworksPerUser',
};
/** Google's sign-in script is allowed only when a client ID is configured. */
const csp = (google) => {
  const gsi = (path) => (google ? ` https://accounts.google.com/gsi/${path}` : '');
  return [
    "default-src 'self'", `script-src 'self'${gsi('client')}`, `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com${gsi('style')}`,
    "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob:", `connect-src 'self'${gsi('')}`,
    ...(google ? [`frame-src${gsi('')}`] : []),
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'self'",
  ].join('; ');
};
/** Google's button checks the page's origin in the referrer; on plain http://localhost it asks for the looser policy. */
const referrerPolicy = (google, host) => {
  if (!google) return 'same-origin';
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? 'no-referrer-when-downgrade' : 'strict-origin-when-cross-origin';
};

/** A private image: never cached by others, never able to run anything. `keep`: one that never changes may be kept by the browser that asked. */
async function sendImage(res, file, mime, keep = false) {
  const data = await readFile(file).catch(() => { throw new MarketError(404, 'Image not found'); });
  res.writeHead(200, {
    'content-type': mime, 'cache-control': keep ? 'private, max-age=31536000, immutable' : 'private, no-store', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox", 'cross-origin-resource-policy': 'same-origin',
  });
  res.end(data);
}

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

/** A sliding window per key, one minute unless told otherwise. */
function limiter(max, windowMs = 60_000, message = 'Too many requests, try again in a minute') {
  const hits = new Map();
  const hit = (key) => {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, times] of hits) if (now - times.at(-1) > windowMs) hits.delete(k);
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) throw new MarketError(429, message);
    recent.push(now);
    hits.set(key, recent);
  };
  hit.clear = (key) => hits.delete(key);
  return hit;
}

/** Only strings reach the designer from the conversation and the locks. */
const words = (v) => (typeof v === 'string' ? v : '');
const turns = (list) => (Array.isArray(list) ? list.slice(-40) : []).map((h) => (h && typeof h === 'object'
  ? { who: words(h.who), from: words(h.from), text: words(h.text) } : words(h)));

const readCookie = (req, name) => String(req.headers.cookie ?? '').split(';').map((c) => c.trim().split('='))
  .find(([key]) => key === name)?.[1] ?? null;

const cookie = (req, value, maxAge, name = COOKIE, path = '/') => {
  const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
  return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
};

/** Reached over HTTPS, directly or through a proxy that says so. */
const isSecure = (req) => Boolean(req.socket.encrypted) || req.headers['x-forwarded-proto'] === 'https';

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
 * @param {{dataFile?:string, uploadDir?:string, designer?:Function|null, limits?:Partial<typeof DEFAULT_LIMITS>,
 *   visualiser?:{model:string, generate:Function}|null, openMakers?:boolean, trustProxy?:number, allowedHosts?:string[], googleClientId?:string,
 *   fetchJwks?:() => Promise<{keys:object[], maxAge?:number}>}} options
 * `trustProxy` is the number of reverse proxies in front, each appending to X-Forwarded-For.
 */
export async function createApp({
  dataFile = join(root, 'data', 'db.json'), uploadDir, designer = null, visualiser = null, artist = null, limits = {},
  openMakers = false, trustProxy = 0, allowedHosts = [], googleClientId = '', fetchJwks,
  payments = demoPayments(), feePercent = market.RULES.feePercent, payoutHoldDays = market.RULES.payoutHoldDays, ownerEmail = '', ownerPassword = '', publicUrl = '', galleryAuto = false, mailer = createMailer(),
} = {}) {
  const clientId = String(googleClientId ?? '').trim() || null;
  const verifyGoogle = clientId && createGoogleVerifier({ clientId, fetchJwks });
  const nonces = new Map(); // nonce -> expiry; each signs in once
  const max = { ...DEFAULT_LIMITS, ...limits };
  const hosts = new Set(allowedHosts.map((h) => h.trim().toLowerCase()).filter(Boolean));
  const files = uploadDir ?? join(dirname(dataFile), 'uploads');
  const renders = join(dirname(dataFile), 'renders'); // generated pictures, apart from clients' own uploads
  const db = await loadDb(dataFile);
  if (!Array.isArray(db.renders)) db.renders = [];
  const artworks = join(dirname(dataFile), 'artworks'); // drawings made for a dial: the flat artwork alone
  if (!Array.isArray(db.artworks)) db.artworks = [];
  if (!Array.isArray(db.resets)) db.resets = []; // password reset links: {hash, userId, expires}; the link itself is never stored
  Object.defineProperty(db, 'openMakers', { value: openMakers }); // not enumerable, so never saved
  // Orders: the fee and the payment provider are settings, and the audit trail goes to a file of its own. None is saved with the data.
  Object.defineProperty(db, 'config', { value: { feePercent, payoutHoldDays, provider: payments.name, requirePayout: payments.live === true, mail: false, galleryAuto: galleryAuto === true } });
  Object.defineProperty(db, 'audit', { value: [], writable: true });
  const verifiedFile = join(dirname(dataFile), VERIFIED_FILE);
  let verifiedStamp = null;
  /** server/verify-maker.js writes its own file, so it never races with our saves of the data. */
  async function syncVerified() {
    const info = await stat(verifiedFile).catch(() => null);
    const stamp = info && `${info.mtimeMs}:${info.size}:${info.ino}`;
    if (stamp === verifiedStamp) return;
    try {
      const marks = info ? JSON.parse(await readFile(verifiedFile, 'utf8')) : {};
      for (const u of db.users) if (Object.hasOwn(marks, u.id)) u.verified = marks[u.id] === true;
      verifiedStamp = stamp;
    } catch (err) {
      console.error(`Could not read ${verifiedFile}:`, err.message);
    }
  }
  let writing = Promise.resolve();
  const save = () => {
    writing = writing.catch(() => {}).then(() => writeSafely(dataFile, JSON.stringify(db)));
    return writing;
  };

  const authLimit = limiter(max.auth);
  const designLimit = limiter(max.design); // each AI call costs money
  const writeLimit = limiter(max.write);
  const loginLimit = limiter(max.loginPerEmail, 15 * 60_000, 'Too many sign-in attempts for this address, try again later');
  const nonceLimit = limiter(max.write);
  const resetLimit = limiter(3, 15 * 60_000, 'Too many reset requests for this address, try again later');
  let designing = 0;
  // Why the last smart-chat call failed, in a word: shown on /api/health so the owner can fix the key. Never a secret.
  let aiIssue = null;
  const aiReason = (err) => {
    const status = err?.status;
    const text = String(err?.message ?? '');
    const kind = status === 401 ? 'key-refused'
      : /credit balance/i.test(text) ? 'no-credit'
      : status === 403 ? 'not-permitted'
      : status === 404 ? 'model-unavailable'
      : status === 429 ? 'rate-limited'
      : status === 400 ? 'request-rejected'
      : status >= 500 ? 'service-busy'
      : status ? `status-${status}` : 'no-answer';
    return { kind, ...(status && { status }), detail: text.replace(/sk-[A-Za-z0-9_-]+/g, '[key]').slice(0, 200) };
  };
  const imageLimit = limiter(max.design);
  const picturing = new Map(); // owner and design hash -> the request in flight, so a double click pays once
  const heroes = new Map(); // ticket -> { userId, hash, at }: one photo, of one idea, for the round of ideas the designer just gave
  const orders = createOrders({ db, save, dataDir: dirname(dataFile), payments, limiter, limits: max, ownerEmail, ownerPassword, hashPassword, publicUrl, syncVerified, mailer });

  const clientIp = (req) => (trustProxy > 0
    && String(req.headers['x-forwarded-for'] ?? '').split(',').map((v) => v.trim()).filter(Boolean).at(-trustProxy))
    || req.socket.remoteAddress;

  /** Today's counters, kept with the data so that a restart does not refill a budget. */
  const today = () => {
    const day = new Date(Math.floor(Date.now() / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
    if (db.usage?.day !== day) db.usage = { day, counts: {} };
    return db.usage.counts;
  };
  /** Take one from each budget, or none if any is spent. */
  const spend = (budgets) => {
    const counts = today();
    for (const [key, limit, message] of budgets) if ((counts[key] ?? 0) >= limit) throw new MarketError(429, message);
    for (const [key] of budgets) counts[key] = (counts[key] ?? 0) + 1;
  };

  /** Drop images no commission shows: old ones, and all but each user's newest few. */
  async function sweepUploads() {
    const used = market.usedUploads(db); // reference photos, and photos in conversations, on milestones and on profiles
    const kept = new Map();
    const drop = new Set();
    for (const u of [...db.uploads].reverse()) {
      if (used.has(u.id)) continue;
      const n = (kept.get(u.ownerId) ?? 0) + 1;
      kept.set(u.ownerId, n);
      if (n > max.unusedUploads || Date.now() - Date.parse(u.createdAt) > max.unusedMs) drop.add(u);
    }
    if (!drop.size) return;
    db.uploads = db.uploads.filter((u) => !drop.has(u));
    await save(); // forget the record before the file, so no record ever points at nothing
    await Promise.all([...drop].map((u) => unlink(join(files, u.id)).catch(() => {})));
  }
  const dummySalt = randomBytes(16).toString('hex');

  const currentUser = (req) => {
    const token = readCookie(req, COOKIE);
    if (!token) return null;
    const hash = sha(token);
    const session = db.sessions.find((s) => s.hash === hash && s.expires > Date.now());
    return (session && db.users.find((u) => u.id === session.userId)) || null;
  };

  const endSession = (req) => {
    const token = readCookie(req, COOKIE);
    const hash = token && sha(token);
    db.sessions = db.sessions.filter((s) => s.hash !== hash && s.expires > Date.now());
  };

  async function startSession(req, res, user) {
    endSession(req);
    const token = randomBytes(32).toString('base64url');
    db.sessions.push({ hash: sha(token), userId: user.id, expires: Date.now() + SESSION_MS });
    const excess = new Set(db.sessions.filter((s) => s.userId === user.id).slice(0, -max.sessions));
    db.sessions = db.sessions.filter((s) => !excess.has(s)); // the oldest sign-ins end first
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
    if (db.users.some((u) => u.email === email) || orders.isOwnerEmail(email)) throw new MarketError(409, 'An account with this email already exists');
    return startSession(req, res, addUser(req, { ...profile, email, salt, hash }));
  }

  /** The one place an account is made: daily budgets apply, and every watchmaker starts unverified. */
  function addUser(req, fields) {
    const full = 'No more accounts can be created today, please try again tomorrow';
    spend([['register', max.registrations, full], [`register:${sha(String(clientIp(req)))}`, max.registrationsPerIp, full]]);
    const user = { id: market.uid(), ...fields, verified: false, createdAt: new Date().toISOString() };
    db.users.push(user);
    return user;
  }

  /** The nonce Google must sign into the token. A browser keeps its live one, so two tabs do not clash. */
  function googleNonce(req, res) {
    const now = Date.now();
    let nonce = readCookie(req, NONCE_COOKIE);
    if (!(nonces.get(nonce) > now)) {
      if (nonces.size >= MAX_NONCES) for (const [key, expires] of nonces) if (expires <= now) nonces.delete(key);
      if (nonces.size >= MAX_NONCES) nonces.delete(nonces.keys().next().value);
      nonce = randomBytes(24).toString('base64url');
      nonces.set(nonce, now + NONCE_MS);
    }
    res.setHeader('set-cookie', cookie(req, nonce, NONCE_MS / 1000, NONCE_COOKIE, '/api'));
    return { nonce };
  }

  /**
   * Accounts are matched by Google's `sub`, never by email alone. Addresses on password accounts were
   * never proved, so someone may have registered another person's: joining one takes its password too.
   */
  async function google(req, res, body) {
    const claims = await verifyGoogle(body.credential);
    const stale = () => new MarketError(401, 'That Google sign-in has expired. Please try again.');
    const live = () => claims.nonce === readCookie(req, NONCE_COOKIE) && nonces.get(claims.nonce) > Date.now();
    if (!live()) throw stale();
    // Used up only when it signs someone in, so a role or password can still be asked for.
    const consume = () => {
      if (!live()) throw stale();
      nonces.delete(claims.nonce);
    };

    let user = db.users.find((u) => u.googleSub === claims.sub);
    if (user) {
      consume();
      return startSession(req, res, user);
    }

    user = db.users.find((u) => u.email === claims.email);
    if (user) {
      const taken = new MarketError(409, 'This email belongs to another sign-in. Please contact the atelier.');
      if (user.googleSub || !user.hash) throw taken;
      const ask = (message) => Object.assign(new MarketError(409, message), { code: 'password_required' });
      const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
      if (!password) throw ask('An account with this email already exists. Enter its password to connect Google to it.');
      loginLimit(claims.email);
      const hash = await hashPassword(password, user.salt);
      if (!timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.hash, 'hex'))) throw ask('That password is not correct');
      loginLimit.clear(claims.email);
      if (user.googleSub) throw taken; // another request linked it while we hashed
      consume();
      user.googleSub = claims.sub;
      return startSession(req, res, user);
    }

    if (body.role === undefined || body.role === null || body.role === '') {
      throw Object.assign(new MarketError(409, 'Choose whether you are a client or a watchmaker'), { code: 'role_required' });
    }
    const name = words(body.name).trim() || claims.name.trim() || claims.email.split('@')[0];
    const profile = market.profile({ ...body, name });
    consume();
    return startSession(req, res, addUser(req, { ...profile, email: claims.email, googleSub: claims.sub }));
  }

  async function login(req, res, body) {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
    const attempt = email.slice(0, 200);
    loginLimit(attempt); // counted for unknown addresses too, so it reveals nothing
    const user = db.users.find((u) => u.email && u.email === email);
    // Hash even for unknown addresses, so timing does not reveal who has an account.
    const hash = await hashPassword(password, user?.salt ?? dummySalt);
    if (!user?.hash || !timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.hash, 'hex'))) {
      throw new MarketError(401, 'Email or password is incorrect');
    }
    loginLimit.clear(attempt);
    return startSession(req, res, user);
  }

  // ---------- passwords: forgotten, and changed ----------
  const RESET_MS = 3600 * 1000;
  const checkPassword = (password) => {
    if (typeof password !== 'string' || password.length < 8 || password.length > 200) throw new MarketError(400, 'Password must be 8 to 200 characters');
    return password;
  };
  const setPassword = async (user, password) => {
    user.salt = randomBytes(16).toString('hex');
    user.hash = await hashPassword(password, user.salt);
  };
  const siteOrigin = (req) => String(publicUrl ?? '').replace(/\/+$/, '')
    || `${req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}`;
  /**
   * "Forgot password": the answer is the same whether or not the address has an account, so it reveals nothing.
   * The mail with the link goes through the mail stub: it is written to mail.log in the data folder.
   */
  async function forgotPassword(req, body) {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 200) : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new MarketError(400, 'Enter a valid email address');
    resetLimit(email);
    const user = db.users.find((u) => u.email && u.email === email && u.role !== 'owner');
    if (user) {
      const token = randomBytes(32).toString('base64url');
      const now = Date.now();
      db.resets = [...db.resets.filter((r) => r.userId !== user.id && r.expires > now), { hash: sha(token), userId: user.id, expires: now + RESET_MS }]; // one live link per account
      await save();
      const mail = { at: new Date(now).toISOString(), sent: false, to: email, subject: 'Choose a new Trait password', link: `${siteOrigin(req)}/?reset=${token}#reset`, expires: new Date(now + RESET_MS).toISOString() };
      mail.sent = await mailer.send({ to: email, subject: mail.subject, text: `Someone asked to choose a new password for your Trait account.\n\nOpen this link within one hour to choose it:\n${mail.link}\n\nIf this was not you, ignore this message: your password stays as it is.` });
      await mkdir(dirname(dataFile), { recursive: true });
      await appendFile(join(dirname(dataFile), 'mail.log'), `${JSON.stringify(mail)}\n`, { mode: 0o600 }); // EMAIL STUB: replace this line with a real mail provider
    }
    return { ok: true };
  }
  /** The link from the mail: it works once, for an hour. Every earlier sign-in of the account ends. */
  async function resetPassword(req, res, body) {
    const password = checkPassword(body.password);
    const hash = sha(typeof body.token === 'string' ? body.token.slice(0, 200) : '');
    const entry = db.resets.find((r) => r.hash === hash && r.expires > Date.now());
    const user = entry && db.users.find((u) => u.id === entry.userId);
    if (!user) throw new MarketError(400, 'This link has expired or was already used. Ask for a new one.');
    db.resets = db.resets.filter((r) => r.userId !== user.id);
    await setPassword(user, password);
    db.sessions = db.sessions.filter((x) => x.userId !== user.id);
    loginLimit.clear(user.email);
    return startSession(req, res, user);
  }
  /** Signed in: the current password is asked for again; an account made with Google alone has none and may set one. */
  async function changePassword(req, res, user, body) {
    if (!user) throw new MarketError(401, 'Please sign in');
    if (user.role === 'owner') throw new MarketError(403, 'Trait’s own password is set on the server');
    const next = checkPassword(body.next);
    if (user.hash) {
      loginLimit(user.email);
      const current = typeof body.current === 'string' ? body.current.slice(0, 200) : '';
      const hash = await hashPassword(current, user.salt);
      if (!timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.hash, 'hex'))) throw new MarketError(403, 'Your current password is not correct');
      loginLimit.clear(user.email);
    }
    await setPassword(user, next);
    db.sessions = db.sessions.filter((x) => x.userId !== user.id); // every other device is signed out; this one gets a fresh sign-in
    db.resets = db.resets.filter((r) => r.userId !== user.id);
    return startSession(req, res, user);
  }

  const assertRoom = (user, size) => {
    const total = (list) => list.reduce((sum, u) => sum + u.size, 0);
    if (total(db.uploads.filter((u) => u.ownerId === user.id)) + size > max.userBytes) throw new MarketError(409, 'You have reached your photo storage limit');
    if (total(db.uploads) + size > max.globalBytes) throw new MarketError(507, 'The atelier cannot store more photos right now');
  };

  async function upload(user, dataUrl) {
    market.assertCanUpload(db, user);
    const { mime, size, base64 } = market.parseImage(dataUrl);
    await sweepUploads();
    assertRoom(user, size);
    const id = market.uid();
    await writeSafely(join(files, id), Buffer.from(base64, 'base64'));
    try {
      assertRoom(user, size); // again: another upload may have finished meanwhile
      const out = market.addUpload(db, user, { id, mime, size });
      await save();
      await sweepUploads();
      return out;
    } catch (err) {
      await unlink(join(files, id)).catch(() => {});
      throw err;
    }
  }

  async function design(req, user) {
    if (!designer) throw new MarketError(503, 'The designer is not configured on this server');
    if (!user) throw new MarketError(401, 'Please sign in to use the designer');
    designLimit(user.id);
    const body = await readBody(req, IMAGE_BODY * MAX_DESIGN_IMAGES + SMALL_BODY);
    const prompt = words(body.prompt).trim().slice(0, 600);
    if (!prompt) throw new MarketError(400, 'Describe what you would like');
    const images = body.images ?? [];
    if (!Array.isArray(images) || images.length > MAX_DESIGN_IMAGES) throw new MarketError(400, `Attach up to ${MAX_DESIGN_IMAGES} images`);
    images.forEach(market.parseImage);
    const current = body.current && typeof body.current === 'object' ? body.current : null;
    const locks = (Array.isArray(body.locks) ? body.locks : []).filter((l) => typeof l === 'string').slice(0, 20);
    if (designing >= max.designConcurrency) throw new MarketError(429, 'The designer is busy, please try again in a moment');
    spend([
      [`design:${user.id}`, max.designPerUser, 'You have used today’s designer requests, please come back tomorrow'],
      ['design', max.designGlobal, 'The designer has reached its limit for today'],
    ]);
    designing += 1;
    try {
      await save();
      // The chat guide's memory (budget, wrist, build position): a small plain object or nothing.
      const state = body.state && typeof body.state === 'object' && !Array.isArray(body.state) && JSON.stringify(body.state).length <= 4000 ? body.state : undefined;
      const reply = await designer(prompt, current, turns(body.history), locks, images, ...(state ? [state] : []));
      aiIssue = null;
      return heroTicket(reply, user);
    } catch (err) {
      console.error('AI design failed:', err.status ?? '', err.message);
      aiIssue = aiReason(err);
      throw new MarketError(502, 'The designer could not complete this request');
    } finally {
      designing -= 1;
    }
  }

  /** Keep each user's newest pictures, within a size for all of them together. */
  async function sweepRenders() {
    const count = new Map();
    let bytes = 0;
    const drop = new Set([...db.renders].reverse().filter((r) => {
      const n = (count.get(r.ownerId) ?? 0) + 1;
      count.set(r.ownerId, n);
      bytes += r.size;
      return n > max.rendersPerUser || bytes > max.renderBytes;
    }));
    if (!drop.size) return;
    db.renders = db.renders.filter((r) => !drop.has(r));
    await save();
    await Promise.all([...drop].map((r) => unlink(join(renders, r.id)).catch(() => {})));
  }

  async function paint(user, design, references, hash, angle) {
    const counts = [`image:${user.id}`, 'image'];
    try {
      spend([
        [counts[0], max.imagePerUser, `You have made today’s ${max.imagePerUser} photos. Please come back tomorrow; the 3D still and the drawing can be downloaded at any time.`],
        [counts[1], max.imageGlobal, 'Photos have reached their limit for today for everyone. Please come back tomorrow; the 3D still and the drawing can be downloaded at any time.'],
      ]);
    } catch (err) { throw Object.assign(err, { code: 'photo_budget' }); }
    const day = db.usage.day;
    await save();
    let picture;
    try {
      picture = await visualiser.generate(design, { ...references, artwork: await artworkOf(design) }, { angle });
    } catch (err) {
      if (err.refund && db.usage.day === day) {
        for (const key of counts) db.usage.counts[key] -= 1;
        await save();
      }
      if (err instanceof MarketError) throw err;
      console.error('Photo view failed:', err.message);
      throw new MarketError(502, 'The picture could not be made. Please try again.');
    }
    const record = { id: market.uid(), ownerId: user.id, hash, angle, mime: picture.mime, size: picture.data.length, createdAt: new Date().toISOString() };
    await writeSafely(join(renders, record.id), picture.data);
    db.renders.push(record);
    await save();
    await sweepRenders();
    return record;
  }

  // artwork (begin): the drawing for a dial, made by the picture service as flat line art, three options at a time.
  // Each drawing made is one of the day's photos (the same two budgets); a round that exists is found again, free.
  /** The stored drawing a design's dial artwork points at, for the photo of that design: {mime, data} or null. */
  async function artworkOf(design) {
    const m = readDetails(design?.details).find((q) => q.kind === 'art' && artStored(q.image));
    const record = m && db.artworks.find((r) => r.id === m.image.slice(-32));
    const data = record && await readFile(join(artworks, record.id)).catch(() => null);
    return data ? { mime: record.mime, data } : null;
  }
  const artAnswer = (records, cached, user) => ({ options: records.map((r) => ({ id: r.id, url: `api/artwork/${r.id}` })), cached, left: photosLeft(user) });
  /** Keep each user's newest drawings; one that a saved design or a commission uses is never dropped. */
  async function sweepArtworks() {
    const count = new Map();
    let used = null;
    const drop = new Set([...db.artworks].reverse().filter((r) => {
      const n = (count.get(r.ownerId) ?? 0) + 1;
      count.set(r.ownerId, n);
      if (n <= max.artworksPerUser) return false;
      used ??= JSON.stringify([db.designs ?? [], db.commissions ?? [], db.gallery ?? []]);
      return !used.includes(r.id);
    }));
    if (!drop.size) return;
    db.artworks = db.artworks.filter((r) => !drop.has(r));
    await save();
    await Promise.all([...drop].map((r) => unlink(join(artworks, r.id)).catch(() => {})));
  }
  async function drawRound(user, request, hash) {
    const want = Math.min(Math.max(1, max.artworkOptions), photosLeft(user));
    const mine = max.imagePerUser - (today()[`image:${user.id}`] ?? 0) <= 0;
    if (want < 1) throw Object.assign(new MarketError(429, mine ? `You have used today’s ${max.imagePerUser} pictures. Please come back tomorrow; the simple marks in the library are always there.` : 'Pictures have reached their limit for today for everyone. Please come back tomorrow; the simple marks in the library are always there.'), { code: 'art_budget' });
    const counts = today(), day = db.usage.day;
    for (const key of [`image:${user.id}`, 'image']) counts[key] = (counts[key] ?? 0) + want;
    await save();
    const started = Date.now();
    const drawn = await Promise.allSettled(Array.from({ length: want }, (_, i) => artist.draw(request, request.page * max.artworkOptions + i)));
    const good = drawn.filter((r) => r.status === 'fulfilled').map((r) => r.value), bad = drawn.filter((r) => r.status === 'rejected').map((r) => r.reason);
    // a drawing that was not made is not paid for from the day's pictures
    if (bad.length && db.usage.day === day) for (const key of [`image:${user.id}`, 'image']) db.usage.counts[key] -= bad.length;
    const records = [];
    for (const [i, picture] of good.entries()) {
      const record = { id: randomBytes(16).toString('hex'), ownerId: user.id, hash, n: i, mime: picture.mime, size: picture.data.length, createdAt: new Date().toISOString() };
      await writeSafely(join(artworks, record.id), picture.data);
      db.artworks.push(record); records.push(record);
    }
    await save();
    // the cost log: who, how many, how long and what it cost; never the words or the picture
    console.log('artwork', JSON.stringify({ user: user.id, made: good.length, failed: bad.length, ms: Date.now() - started, model: artist.model, usd: Math.round(good.length * (artist.costUsd ?? 0) * 1000) / 1000 }));
    if (!records.length) {
      for (const err of bad) if (!(err instanceof MarketError)) console.error('Artwork failed:', err?.message);
      const declined = bad.every((err) => err?.status === 422);
      throw Object.assign(new MarketError(declined ? 422 : 502, declined ? 'The artwork service would not draw that. Describe it another way and try again.' : ARTWORK_BUSY), { code: declined ? 'art_declined' : 'art_busy' });
    }
    await sweepArtworks();
    return records;
  }
  async function artwork(req, user) {
    if (!user) throw new MarketError(401, 'Sign in to have artwork drawn for your dial');
    if (!artist) throw Object.assign(new MarketError(503, 'Artwork drawing is not switched on for this site yet: the owner has to add the picture key (GEMINI_API_KEY)'), { code: 'art_off' });
    imageLimit(user.id);
    const body = await readBody(req, IMAGE_BODY + SMALL_BODY);
    const said = artworkWords(words(body.words));
    if (!said) throw new MarketError(400, 'Say what the artwork should show');
    if (!body.design || typeof body.design !== 'object' || Array.isArray(body.design)) throw new MarketError(400, 'A design is required');
    const reference = body.reference ?? null;
    if (reference !== null) market.parseImage(reference);
    const page = Number.isInteger(body.page) && body.page >= 0 && body.page <= 40 ? body.page : 0;
    const request = { words: said, design: body.design, surface: surfaceOf(body.surface), technique: techniqueOf(body.technique), coverage: coverOf(body.coverage), page, reference };
    // Kept per user: the reference is whatever the browser sent, so it must never shape another's drawings.
    const hash = artworkKey({ ...request, model: artist.model });
    const stored = [];
    for (const r of db.artworks.filter((q) => q.ownerId === user.id && q.hash === hash)) if (await stat(join(artworks, r.id)).catch(() => null)) stored.push(r);
    if (stored.length) return artAnswer(stored, true, user);
    const key = `art:${user.id}:${hash}`;
    let job = picturing.get(key);
    if (!job) {
      if (picturing.size >= max.imageConcurrency) throw Object.assign(new MarketError(429, ARTWORK_BUSY), { code: 'art_busy' });
      job = drawRound(user, request, hash).finally(() => picturing.delete(key));
      picturing.set(key, job);
    }
    return artAnswer(await job, false, user);
  }
  // artwork (end)

  // photos (begin): a photoreal picture of a design, made on request and kept per user, design and angle
  const photoAnswer = (record, cached) => ({ id: record.id, url: `api/visualise/${record.id}`, angle: record.angle ?? 'three-quarter', cached });
  const photosLeft = (user) => Math.max(0, Math.min(max.imagePerUser - (today()[`image:${user.id}`] ?? 0), max.imageGlobal - (today().image ?? 0)));
  const storedPhoto = async (user, hash) => {
    const stored = db.renders.findLast((r) => r.ownerId === user.id && r.hash === hash);
    return stored && await stat(join(renders, stored.id)).catch(() => null) ? stored : null;
  };

  // The boldest idea of a round gets a real photo without being asked. The ticket is what makes that safe to offer:
  // one per round, for that idea only, used once, inside the same daily budgets as a photo the client asks for
  // (and never their last ones), and silent when it cannot be made.
  const HERO_MS = 15 * 60 * 1000;
  function heroTicket(reply, user) {
    const idea = Number.isInteger(reply?.hero) ? reply.options?.[reply.hero] : null;
    if (!idea?.design || !visualiser || !user || max.heroPhotos < 1) return reply;
    for (const [id, t] of heroes) if (Date.now() - t.at > HERO_MS || t.userId === user.id) heroes.delete(id); // a new round replaces the last one's offer
    const ticket = market.uid();
    heroes.set(ticket, { userId: user.id, hash: designKey(idea.design, { model: visualiser.model, angle: 'three-quarter' }), at: Date.now() });
    return { ...reply, heroPhoto: { ticket } };
  }
  /** The automatic photo: never an error for the page to show, only a picture or the reason there is none. */
  async function heroPhoto(body, user) {
    const quiet = (why) => ({ made: false, why, left: photosLeft(user) });
    const ticket = heroes.get(String(body.auto));
    const hash = designKey(body.design, { model: visualiser.model, angle: 'three-quarter' });
    if (!ticket || ticket.userId !== user.id || ticket.hash !== hash || Date.now() - ticket.at > HERO_MS) return quiet('ticket');
    heroes.delete(String(body.auto)); // once
    const stored = await storedPhoto(user, hash);
    if (stored) return { made: true, ...photoAnswer(stored, true), left: photosLeft(user) };
    if (max.imagePerUser - (today()[`image:${user.id}`] ?? 0) <= max.heroKeepUser || max.imageGlobal - (today().image ?? 0) <= max.heroKeepGlobal) return quiet('limit');
    const key = `${user.id}:${hash}`;
    let job = picturing.get(key);
    if (!job) {
      if (picturing.size >= max.imageConcurrency) return quiet('busy');
      job = paint(user, body.design, { drawing: body.reference ?? null, model: body.model ?? null }, hash, 'three-quarter').finally(() => picturing.delete(key));
      picturing.set(key, job);
    }
    try { return { made: true, ...photoAnswer(await job, false), left: photosLeft(user) }; } catch (err) { return quiet(err.code === 'photo_budget' ? 'limit' : 'failed'); }
  }

  async function visualise(req, user) {
    if (!visualiser) throw Object.assign(new MarketError(503, 'Photos are not switched on for this site yet: the owner has to add the picture key (GEMINI_API_KEY)'), { code: 'photo_off' });
    if (!user) throw new MarketError(401, 'Please sign in to make a photo');
    imageLimit(user.id);
    const body = await readBody(req, IMAGE_BODY * 2 + SMALL_BODY);
    if (!body.design || typeof body.design !== 'object') throw new MarketError(400, 'A design is required');
    const angle = angleOf(body.angle);
    // Our own pictures of the design, drawn by the browser: the drawing (PNG) and a still of the 3D model (PNG or JPEG).
    const reference = body.reference ?? null, still = body.model ?? null;
    if (reference !== null && market.parseImage(reference).mime !== 'image/png') throw new MarketError(400, 'The reference drawing must be a PNG');
    if (still !== null && !['image/png', 'image/jpeg'].includes(market.parseImage(still).mime)) throw new MarketError(400, 'The 3D still must be a PNG or JPEG');
    if (body.auto !== undefined) return heroPhoto(body, user);
    // Kept per user: the references are whatever the browser sent, so they must never shape another's picture.
    const hash = designKey(body.design, { model: visualiser.model, angle });
    const stored = await storedPhoto(user, hash);
    if (stored) return { ...photoAnswer(stored, true), left: photosLeft(user) };
    const key = `${user.id}:${hash}`;
    let job = picturing.get(key);
    if (!job) {
      if (picturing.size >= max.imageConcurrency) throw new MarketError(429, 'Photos are busy, please try again in a moment');
      job = paint(user, body.design, { drawing: reference, model: still }, hash, angle).finally(() => picturing.delete(key));
      picturing.set(key, job);
    }
    return { ...photoAnswer(await job, false), left: photosLeft(user) };
  }

  /** The photos this user already has of exactly this design, one per angle. Costs nothing and makes nothing. */
  async function findPhotos(req, user) {
    if (!user) throw new MarketError(401, 'Please sign in');
    const body = await readBody(req, IMAGE_BODY);
    if (!body.design || typeof body.design !== 'object') throw new MarketError(400, 'A design is required');
    if (!visualiser) return { photos: [], left: 0 };
    const photos = [];
    for (const angle of ['three-quarter', 'front', 'wrist', 'back']) {
      const stored = await storedPhoto(user, designKey(body.design, { model: visualiser.model, angle }));
      if (stored) photos.push(photoAnswer(stored, true));
    }
    return { photos, left: photosLeft(user) };
  }
  // photos (end)

  async function api(req, res, path, query) {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': TYPES['.json'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(isSecure(req) && { 'strict-transport-security': 'max-age=31536000; includeSubDomains' }) });
      res.end(JSON.stringify(body));
    };
    const m = req.method;
    // The payment provider's own call: proved by its signature, not by a cookie or an origin.
    if (path === '/api/payments/webhook' && m === 'POST') return orders.webhook(req, res);
    if (m !== 'GET' && m !== 'POST') throw new MarketError(405, 'Method not allowed');
    if (m === 'POST') {
      checkSameOrigin(req);
      if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw new MarketError(415, 'application/json required');
    }
    await syncVerified();
    const user = currentUser(req);
    const body = () => readBody(req, SMALL_BODY);
    // Run a change from market.js and persist it before answering.
    const change = async (status, fn, ...args) => {
      if (user) writeLimit(user.id);
      const out = fn(db, user, ...args);
      await save();
      await orders.after(); // money instructions for the payment provider, then the audit trail
      return send(status, out);
    };
    let match;

    if (path === '/api/health' && m === 'GET') {
      return send(200, { ai: Boolean(designer), ...((orders.ownerState() !== 'no-email' || query?.has('owner')) && { owner: orders.ownerState() }), ...(aiIssue && { aiIssue }), ...(visualiser && { visualise: true }), ...(artist && { artwork: true }), ...(mailer.live && { mail: true }), ...(mailer.issue() && { mailIssue: mailer.issue() }), ...(clientId && { google: clientId }) });
    }
    if (path === '/api/google/nonce' && m === 'GET' && clientId) {
      nonceLimit(clientIp(req));
      return send(200, googleNonce(req, res));
    }
    if (path === '/api/google' && m === 'POST' && clientId) {
      authLimit(clientIp(req));
      return send(200, await google(req, res, await body()));
    }
    if (path === '/api/profile' && m === 'POST') return change(200, market.updateProfile, await body());
    if (path === '/api/design' && m === 'POST') return send(200, await design(req, user));
    if (path === '/api/visualise' && m === 'POST') return send(200, await visualise(req, user));
    if (path === '/api/visualise/find' && m === 'POST') return send(200, await findPhotos(req, user));
    if (path === '/api/artwork' && m === 'POST') return send(200, await artwork(req, user));
    if (path === '/api/me' && m === 'GET') return send(200, { user: market.publicUser(user) });
    if ((path === '/api/register' || path === '/api/login') && m === 'POST') {
      authLimit(clientIp(req));
      const handler = path === '/api/register' ? register : login;
      return send(path === '/api/register' ? 201 : 200, await handler(req, res, await body()));
    }
    if (path === '/api/password/forgot' && m === 'POST') {
      authLimit(clientIp(req));
      return send(200, await forgotPassword(req, await body()));
    }
    if (path === '/api/password/reset' && m === 'POST') {
      authLimit(clientIp(req));
      return send(200, await resetPassword(req, res, await body()));
    }
    if (path === '/api/password' && m === 'POST') {
      authLimit(clientIp(req));
      return send(200, await changePassword(req, res, user, await body()));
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
    // A watch is all the saved versions that share a watchId.
    if ((match = path.match(/^\/api\/watches\/([\w-]+)\/(rename|remove)$/)) && m === 'POST') {
      if (match[2] === 'remove') return change(200, market.removeWatch, match[1]);
      return change(200, market.renameWatch, match[1], (await body())?.name);
    }
    if (path === '/api/commissions') {
      if (m === 'GET') return send(200, market.listCommissions(db, user));
      return change(201, market.createCommission, await body());
    }
    // How many verified watchmakers there are in each country: counts only, so a client can choose where offers come from.
    if (path === '/api/makers' && m === 'GET') return send(200, market.makerCounts(db));
    if (await orders.handle({ req, res, path, m, user, send, body, change })) return undefined;
    if ((match = path.match(/^\/api\/commissions\/([\w-]+)(?:\/(quotes|accept|decline|withdraw|messages|region))?$/))) {
      const [, id, action] = match;
      if (m === 'GET' && !action) return send(200, market.getCommission(db, user, id));
      if (m === 'GET' && action === 'messages') return send(200, market.listMessages(db, user, id, query.get('maker') || undefined));
      if (m === 'POST' && action) {
        const data = await body();
        if (action === 'quotes') return change(201, market.quoteCommission, id, data);
        if (action === 'accept') return change(200, market.acceptQuote, id, data.quoteId);
        if (action === 'decline') return change(200, market.declineQuote, id, data.quoteId, data.reason);
        if (action === 'withdraw') return change(200, market.withdrawQuote, id);
        if (action === 'region') return change(200, market.setOffersFrom, id, data.offersFrom);
        if (user) orders.messageLimit(user.id);
        return change(201, market.sendMessage, id, data.text, data.makerId || undefined, data.photos);
      }
    }
    if (path === '/api/uploads' && m === 'POST') {
      if (!user) throw new MarketError(401, 'Please sign in');
      writeLimit(user.id);
      orders.uploadLimit(user.id);
      return send(201, await upload(user, (await readBody(req, IMAGE_BODY)).dataUrl));
    }
    if ((match = path.match(/^\/api\/uploads\/([\w-]+)$/)) && m === 'GET') {
      const record = market.getUpload(db, user, match[1]);
      return sendImage(res, join(files, record.id), record.mime);
    }
    // A drawing is shown wherever the design that uses it is shown (a maker's bench, a shared piece), so its long random id is its key.
    if ((match = path.match(/^\/api\/artwork\/([a-f0-9]{32})$/)) && m === 'GET') {
      const record = db.artworks.find((r) => r.id === match[1]);
      if (!record) throw new MarketError(404, 'Image not found');
      return sendImage(res, join(artworks, record.id), record.mime, true);
    }
    if ((match = path.match(/^\/api\/visualise\/([\w-]+)$/)) && m === 'GET') {
      if (!user) throw new MarketError(401, 'Please sign in');
      const record = db.renders.find((r) => r.id === match[1] && r.ownerId === user.id);
      if (!record) throw new MarketError(404, 'Image not found');
      return sendImage(res, join(renders, record.id), record.mime);
    }
    throw new MarketError(404, 'Not found');
  }

  await sweepUploads();
  const sweeper = setInterval(() => sweepUploads().catch((err) => console.error(err)), 10 * 60_000);
  sweeper.unref();
  await orders.ensureOwner();
  await orders.tick();
  const ticker = setInterval(() => orders.tick().catch((err) => console.error(err)), 60_000); // auto-confirm, late alerts, payouts
  ticker.unref();

  const server = createServer(async (req, res) => {
    try {
      const host = String(req.headers.host ?? '').toLowerCase();
      if (hosts.size && !hosts.has(host) && !hosts.has(host.replace(/:\d+$/, ''))) throw new MarketError(421, 'Unknown host');
      const url = new URL(req.url, 'http://x');
      const path = decodeURIComponent(url.pathname);
      if (path.startsWith('/api/')) return await api(req, res, path, url.searchParams);
      const file = resolve(publicDir, `.${path === '/' ? '/index.html' : path}`);
      if (!file.startsWith(publicDir + sep)) throw new MarketError(404, 'Not found');
      const body = await readFile(file).catch(() => { throw new MarketError(404, 'Not found'); });
      res.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff',
        'referrer-policy': referrerPolicy(clientId, host), 'x-frame-options': 'SAMEORIGIN', 'content-security-policy': csp(clientId),
        // security headers (orders/security pass): no device features are used; Google's sign-in pop-up needs the looser opener policy
        'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()', 'cross-origin-opener-policy': clientId ? 'same-origin-allow-popups' : 'same-origin',
        ...(isSecure(req) && { 'strict-transport-security': 'max-age=31536000; includeSubDomains' }),
      });
      res.end(body);
    } catch (err) {
      const status = err instanceof MarketError ? err.status : err instanceof URIError || err.code?.startsWith?.('ERR_INVALID') ? 400 : 500;
      if (status === 500) console.error(err);
      if (res.headersSent) return res.end();
      res.writeHead(status, { 'content-type': TYPES['.json'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(JSON.stringify({ error: status === 500 ? 'Server error' : err.message, ...(err instanceof MarketError && err.code && { code: err.code }) }));
    }
  });
  server.on('close', () => { clearInterval(sweeper); clearInterval(ticker); });
  server.tick = () => orders.tick();
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let designer = null;
  if (process.env.ANTHROPIC_API_KEY || process.env.ENABLE_AI) {
    const { createDesigner } = await import('./server/ai.js');
    designer = createDesigner(undefined, { log: (m) => console.log('design reply', JSON.stringify(m)) }); // time and tokens only, never words
  }
  // Behind a proxy, Node's fetch also needs NODE_USE_ENV_PROXY=1.
  const visualiser = process.env.GEMINI_API_KEY ? createVisualiser() : null;
  const artist = process.env.GEMINI_API_KEY && process.env.ARTWORK !== 'off' ? createArtist() : null; // the dial artwork drawn by the same service: ARTWORK=off switches it off
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  const dataFile = process.env.DATA_DIR ? join(resolve(process.env.DATA_DIR), 'db.json') : undefined;
  const limits = {};
  for (const [name, key] of Object.entries(ENV_LIMITS)) {
    const value = process.env[name];
    if (value === undefined || value === '') continue;
    if (!/^\d+$/.test(value) || (key === 'sessions' && Number(value) < 1)) throw new Error(`${name} must be a whole number`);
    limits[key] = Number(value);
  }
  const paying = paymentsFromEnv();
  const hold = process.env.PAYOUT_HOLD_DAYS;
  if (hold !== undefined && hold !== '' && !(/^\d+(\.\d+)?$/.test(hold) && Number(hold) <= 30)) throw new Error('PAYOUT_HOLD_DAYS must be a number from 0 to 30');
  const fee = process.env.PLATFORM_FEE_PERCENT;
  if (fee !== undefined && fee !== '' && !(/^\d+(\.\d+)?$/.test(fee) && Number(fee) <= 50)) throw new Error('PLATFORM_FEE_PERCENT must be a number from 0 to 50');
  const mailer = mailerFromEnv();
  console.log(`Payments: ${paying.note}. E-mail: ${mailer.live ? 'on' : 'off (intended mail is written to mail.log in the data folder; set RESEND_API_KEY and MAIL_FROM to send it)'}.`);
  const options = {
    payments: paying.provider, ...(fee && { feePercent: Number(fee) }), ...(hold && { payoutHoldDays: Number(hold) }), galleryAuto: process.env.GALLERY_AUTO_APPROVE === '1', ownerEmail: process.env.OWNER_EMAIL, ownerPassword: process.env.OWNER_PASSWORD, publicUrl: process.env.PUBLIC_URL,
    designer, visualiser, artist, mailer, dataFile, limits, googleClientId: process.env.GOOGLE_CLIENT_ID, openMakers: process.env.OPEN_MAKERS === '1',
    trustProxy: Number(process.env.TRUST_PROXY) || 0, allowedHosts: [process.env.ALLOWED_HOSTS, process.env.RENDER_EXTERNAL_HOSTNAME].filter(Boolean).join(',').split(','),
  };
  (await createApp(options)).listen(port, host, () => console.log(`http://${host}:${port}  (AI: ${designer ? 'on' : 'off'}, photo view: ${visualiser ? visualiser.model : 'off'}, dial artwork: ${artist ? artist.model : 'off'})`));
}
