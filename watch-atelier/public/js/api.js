// The client's data layer. One interface, two homes:
//   server mode: the atelier's own API (accounts, sessions, files);
//   demo mode:   this browser alone (no passwords, no emails, nothing leaves the device).
// Both run the same rules from market.js. Every method is async and throws Error(message).
import * as market from './market.js';

const KEY = 'atelier.demo';
const SESSION = 'atelier.demo.user';

export async function createBackend() {
  const health = await probe();
  return health
    ? serverBackend(health.ai, typeof health.google === 'string' ? health.google : null, health.visualise === true)
    : demoBackend();
}

async function probe() {
  try {
    const signal = globalThis.AbortSignal?.timeout?.(5000);
    const res = await fetch('api/health', { signal });
    const data = res.ok ? await res.json() : null;
    return typeof data?.ai === 'boolean' ? data : null;
  } catch {
    return null; // a shared page or plain files: no server
  }
}

// ---------- server ----------
function serverBackend(serverAi, googleClientId, canVisualise) {
  // The server's Claude designer needs a session; signed out, `ai` is false and the studio sketches offline.
  let signedIn = false;
  const seen = (user) => { signedIn = Boolean(user); return user; };
  async function http(path, body) {
    let res, data;
    try {
      res = await fetch(path, {
        method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin',
        ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      });
      data = await res.json();
    } catch {
      throw new Error('Trait could not be reached. Please try again.');
    }
    if (res.status === 401 && path !== 'api/login' && path !== 'api/google') signedIn = false;
    if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: res.status, ...(data.code && { code: data.code }) });
    return data;
  }
  const at = (id, rest = '') => `api/commissions/${encodeURIComponent(id)}${rest}`;
  return {
    mode: 'server',
    serverAi,
    get ai() { return serverAi && signedIn; },
    me: async () => seen((await http('api/me')).user),
    register: async (body) => seen((await http('api/register', body)).user),
    login: async ({ email, password } = {}) => seen((await http('api/login', { email, password })).user),
    logout: async () => { await http('api/logout', {}); signedIn = false; },
    // Sign in with Google: null unless the server has a client ID. The nonce goes to google.accounts.id.initialize.
    googleClientId,
    googleNonce: async () => (await http('api/google/nonce')).nonce,
    loginWithGoogle: async ({ credential, role, name, workshop, country, bio, password } = {}) => seen(
      (await http('api/google', { credential, role, name, workshop, country, bio, password })).user,
    ),
    updateProfile: async ({ name, workshop, country, bio } = {}) => http('api/profile', { name, workshop, country, bio }),
    designs: {
      list: async () => http('api/designs'),
      save: async (body) => http('api/designs', body),
      remove: async (id) => { await http(`api/designs/${encodeURIComponent(id)}/remove`, {}); },
      renameWatch: async (watchId, name) => http(`api/watches/${encodeURIComponent(watchId)}/rename`, { name }),
      removeWatch: async (watchId) => { await http(`api/watches/${encodeURIComponent(watchId)}/remove`, {}); },
    },
    commissions: {
      create: async (body) => http('api/commissions', body),
      list: async () => http('api/commissions'),
      get: async (id) => http(at(id)),
      quote: async (id, body) => http(at(id, '/quotes'), body),
      accept: async (id, quoteId) => http(at(id, '/accept'), { quoteId }),
      advance: async (id, stage) => http(at(id, '/advance'), { stage }),
      setOffersFrom: async (id, offersFrom) => http(at(id, '/region'), { offersFrom }),
      messages: async (id, makerId) => http(at(id, `/messages${makerId ? `?maker=${encodeURIComponent(makerId)}` : ''}`)),
      send: async (id, text, makerId) => http(at(id, '/messages'), { text, makerId }),
    },
    // Verified watchmakers by country: {total, countries:{CH:2,…}}. Counts only.
    makerCounts: async () => http('api/makers'),
    upload: async (dataUrl) => http('api/uploads', { dataUrl }),
    // Photo view: -> {id, url, cached}. `url` is private to the signed-in user.
    canVisualise,
    visualise: async ({ design, reference } = {}) => http('api/visualise', { design, reference }),
  };
}

// ---------- demo ----------
function demoBackend() {
  const store = (name) => {
    try { return globalThis[name] ?? null; } catch { return null; } // blocked storage throws on access
  };
  let disk = store('localStorage');
  try { disk.setItem(`${KEY}.probe`, '1'); disk.removeItem(`${KEY}.probe`); } catch { disk = null; }
  const tab = store('sessionStorage');
  let memory = market.prepare({});
  let session = null;

  // Read afresh each time so that two open tabs see each other's work.
  // There is nobody to verify a demo watchmaker, so every one counts as verified.
  const stored = () => {
    if (!disk) return JSON.parse(JSON.stringify(memory));
    try { return market.prepare(JSON.parse(disk.getItem(KEY))); } catch { return market.prepare({}); }
  };
  const load = () => {
    const db = stored();
    for (const u of db.users) if (u.role === 'maker') u.verified = true;
    Object.defineProperty(db, 'openMakers', { value: true }); // never stored; clients are told these are demo watchmakers, not verified ones
    return db;
  };
  const commit = (db) => {
    if (!disk) { memory = db; return; }
    try { disk.setItem(KEY, JSON.stringify(db)); } catch {
      throw new Error('This browser’s storage is full, so that could not be kept in the demo.');
    }
  };
  // Who is signed in: this tab's choice first, otherwise the last one used in this browser.
  const current = () => {
    try {
      const own = tab?.getItem(SESSION);
      return own ?? disk?.getItem(SESSION) ?? session;
    } catch { return session; }
  };
  const remember = (id) => {
    session = id;
    for (const s of [tab, disk]) try { s?.setItem(SESSION, id); } catch { /* private mode */ }
  };
  const user = (db) => db.users.find((u) => u.id === current()) ?? null;

  const read = async (fn, ...args) => { const db = load(); return fn(db, user(db), ...args); };
  const write = async (fn, ...args) => { const db = load(); const out = fn(db, user(db), ...args); commit(db); return out; };

  // No passwords or emails are asked for or kept: a demo identity is a role, a name and a workshop.
  const enter = async (body) => {
    const { role, name, workshop, country, bio } = market.profile(body);
    const db = load();
    let found = db.users.find((u) => u.role === role && u.name === name && u.workshop === workshop);
    if (!found) {
      found = { id: market.uid(), role, name, workshop, country, bio, verified: role === 'maker' };
      db.users.push(found);
      commit(db);
    } else if (country && found.country !== country) {
      found.country = country; // the same demo watchmaker, now saying where the workshop is
      commit(db);
    }
    remember(found.id);
    return market.publicUser(found);
  };

  const noGoogle = async () => { throw new Error('Google sign-in is not available in the demo preview.'); };

  return {
    mode: 'demo',
    ai: false,
    googleClientId: null,
    canVisualise: false,
    visualise: async () => { throw new Error('Photo views are not available in the demo preview.'); },
    googleNonce: noGoogle,
    loginWithGoogle: noGoogle,
    updateProfile: async (body) => write(market.updateProfile, body),
    me: async () => market.publicUser(user(load())),
    register: enter,
    login: enter,
    logout: async () => remember(''),
    designs: {
      list: async () => read(market.listDesigns),
      save: async (body) => write(market.saveDesign, body),
      remove: async (id) => { await write(market.removeDesign, id); },
      renameWatch: async (watchId, name) => write(market.renameWatch, watchId, name),
      removeWatch: async (watchId) => { await write(market.removeWatch, watchId); },
    },
    commissions: {
      create: async (body) => write(market.createCommission, body),
      list: async () => read(market.listCommissions),
      get: async (id) => read(market.getCommission, id),
      quote: async (id, body) => write(market.quoteCommission, id, body),
      accept: async (id, quoteId) => write(market.acceptQuote, id, quoteId),
      advance: async (id, stage) => write(market.advanceCommission, id, stage),
      setOffersFrom: async (id, offersFrom) => write(market.setOffersFrom, id, offersFrom),
      messages: async (id, makerId) => read(market.listMessages, id, makerId),
      send: async (id, text, makerId) => write(market.sendMessage, id, text, makerId),
    },
    makerCounts: async () => market.makerCounts(load()),
    upload: async (dataUrl) => {
      market.parseImage(dataUrl);
      const url = await shrink(dataUrl);
      const { mime, size } = market.parseImage(url);
      return write((db, me) => {
        market.assertCanUpload(db, me);
        // Browser storage is tiny: drop older images that no commission shows.
        const used = new Set(db.commissions.map((c) => c.referenceId));
        const spare = db.uploads.filter((u) => !used.has(u.id));
        const drop = new Set(spare.slice(0, Math.max(0, spare.length - 2)));
        db.uploads = db.uploads.filter((u) => !drop.has(u));
        return market.addUpload(db, me, { mime, size, url });
      });
    },
  };
}

/** Re-draw a large picture smaller, where the browser can. Otherwise keep it as it is. */
async function shrink(dataUrl) {
  if (dataUrl.length < 300_000 || !globalThis.document || !globalThis.Image) return dataUrl;
  try {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff'; // JPEG has no transparency
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(img, 0, 0, canvas.width, canvas.height);
    const small = canvas.toDataURL('image/jpeg', 0.82);
    return small.length < dataUrl.length ? small : dataUrl;
  } catch {
    return dataUrl;
  }
}
