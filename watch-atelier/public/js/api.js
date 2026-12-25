// The client's data layer. One interface, two homes:
//   server mode: the atelier's own API (accounts, sessions, files);
//   demo mode:   this browser alone (no passwords, no emails, nothing leaves the device).
// Both run the same rules from market.js. Every method is async and throws Error(message).
import * as market from './market.js';
import { seedDemoMakers, demoMakersAct } from './demomakers.js';

const KEY = 'atelier.demo';
const SESSION = 'atelier.demo.user';

export async function createBackend() {
  const health = await probe();
  return health
    ? serverBackend(health.ai, typeof health.google === 'string' ? health.google : null, health.visualise === true, health.artwork === true)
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
function serverBackend(serverAi, googleClientId, canVisualise, canArtwork = false) {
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
    // Passwords. `forgotPassword` always answers the same, whether or not the address has an account.
    passwords: true,
    forgotPassword: async (email) => http('api/password/forgot', { email }),
    resetPassword: async (token, password) => seen((await http('api/password/reset', { token, password })).user),
    changePassword: async (current, next) => seen((await http('api/password', { current, next })).user),
    // Sign in with Google: null unless the server has a client ID. The nonce goes to google.accounts.id.initialize.
    googleClientId,
    googleNonce: async () => (await http('api/google/nonce')).nonce,
    loginWithGoogle: async ({ credential, role, name, workshop, country, bio, password } = {}) => seen(
      (await http('api/google', { credential, role, name, workshop, country, bio, password })).user,
    ),
    updateProfile: async ({ name, workshop, country, bio, specialities, years, availability } = {}) => http('api/profile', { name, workshop, country, bio, specialities, years, availability }),
    portfolio: {
      list: async () => http('api/profile/portfolio'),
      add: async (upload, caption) => http('api/profile/portfolio', { upload, caption }),
      remove: async (id) => http('api/profile/portfolio/remove', { id }),
    },
    // Watchmaker pages: the builder's own page, the directory for clients, one page, and reviews after delivery.
    // maker gallery (begin): watchmakers' own designs. list/get need no sign-in.
    gallery: {
      list: async () => http('api/gallery'), get: async (id) => http(`api/gallery/${encodeURIComponent(id)}`),
      mine: async () => http('api/profile/gallery'), save: async (piece) => http('api/profile/gallery', piece),
      set: async (id, action) => http(`api/profile/gallery/${encodeURIComponent(id)}/${action}`, {}),
      all: async () => http('api/owner/gallery'), review: async (id, approve, reason = '') => http(`api/owner/gallery/${encodeURIComponent(id)}/review`, { approve, reason }),
    },
    // maker gallery (end)
    makers: {
      mine: async () => http('api/profile/page'),
      save: async (page, publish) => http('api/profile/page', { page, publish }),
      list: async ({ country = '', technique = '' } = {}) => http(`api/watchmakers?country=${encodeURIComponent(country)}&technique=${encodeURIComponent(technique)}`),
      get: async (id) => http(`api/watchmakers/${encodeURIComponent(id)}`),
      review: async (orderId, body) => http(`api/orders/${encodeURIComponent(orderId)}/rate`, body),
      reply: async (orderId, text) => http(`api/orders/${encodeURIComponent(orderId)}/rate/reply`, { text }),
    },
    // A watchmaker's payout account with the payment provider: {url, ready}. `url` is the provider's own page, or null.
    payoutLink: async () => http('api/payouts/link', {}),
    orders: {
      ...orderCalls((id, action, body = {}) => http(`api/orders/${encodeURIComponent(id)}/${action}`, body)),
      // orders pass (begin): documents to keep. Each is {filename, text}.
      receipt: async (id, paymentId) => http(`api/orders/${encodeURIComponent(id)}/receipt/${encodeURIComponent(paymentId)}`),
      statement: async (id) => http(`api/orders/${encodeURIComponent(id)}/statement`),
      // orders pass (end)
    },
    // Trait's own account.
    owner: {
      overview: async () => http('api/owner'),
      order: async (id) => http(`api/owner/orders/${encodeURIComponent(id)}`),
      resolve: async (id, body) => http(`api/owner/orders/${encodeURIComponent(id)}/resolve`, body),
      note: async (id, text) => http(`api/owner/orders/${encodeURIComponent(id)}/note`, { text }),
      // `details`: {checks:{identity, workshop, work, references}} to approve; {reason} to turn down or suspend.
      verify: async (makerId, approve = true, details = {}) => http(`api/owner/makers/${encodeURIComponent(makerId)}/verify`, { approve, ...details }),
      pages: async () => http('api/owner/pages'),
      hideReview: async (orderId, hidden = true) => http(`api/owner/reviews/${encodeURIComponent(orderId)}/hide`, { hidden }),
      blockPage: async (makerId, blocked = true, note = '') => http(`api/owner/makers/${encodeURIComponent(makerId)}/page`, { blocked, note }),
    },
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
      decline: async (id, quoteId, reason) => http(at(id, '/decline'), { quoteId, reason }), // orders pass: the client turns one offer down
      withdraw: async (id) => http(at(id, '/withdraw'), {}), // orders pass: the watchmaker takes their offer back
      setOffersFrom: async (id, offersFrom) => http(at(id, '/region'), { offersFrom }),
      messages: async (id, makerId) => http(at(id, `/messages${makerId ? `?maker=${encodeURIComponent(makerId)}` : ''}`)),
      send: async (id, text, makerId, photos) => http(at(id, '/messages'), { text, makerId, photos }),
    },
    // Verified watchmakers by country: {total, countries:{CH:2,…}}. Counts only.
    makerCounts: async () => http('api/makers'),
    upload: async (dataUrl) => http('api/uploads', { dataUrl }),
    // Photo: -> {id, url, angle, cached, left}. `url` is private to the signed-in user. `reference` is our drawing (PNG),
    // `model` a still of our 3D model from the same angle; `angle` is 'three-quarter', 'front', 'wrist' or 'back'.
    canVisualise,
    visualise: async ({ design, reference, model, angle, auto } = {}) => http('api/visualise', { design, reference, model, angle, ...(auto && { auto }) }), // `auto`: the ticket for the one photo a round of ideas gets by itself -> {made, why?, url?}
    /** Dial artwork drawn by the picture service, for a signed-in client: {options:[{id, url}], cached, left}. Each drawing made is one of the day's photos. */
    canArtwork,
    artwork: async ({ words, design, reference, surface, technique, coverage, page } = {}) => http('api/artwork', { words, design, ...(reference && { reference }), surface, technique, coverage, page }),
    /** The photos already made of exactly this design: {photos:[{id, url, angle}], left}. Makes nothing. */
    photos: async (design) => http('api/visualise/find', { design }),
  };
}

/** The calls of an order, the same in both homes. `post(id, action, body)` returns the commission as the caller may see it. */
function orderCalls(post) {
  return {
    step: async (id, body) => post(id, 'step', body), // watchmaker: {notes, photos, done, readings, shipping}
    review: async (id, body) => post(id, 'review', body), // client: {approve:true} or {note}
    deliver: async (id) => post(id, 'deliver'),
    pay: async (id, paymentId) => post(id, 'pay', { paymentId }), // -> {paid:true, commission} or {url}
    change: async (id, body) => post(id, 'change', body), // {text, price?, weeks?}
    answer: async (id, changeId, body) => post(id, 'answer', { ...body, changeId }),
    cancel: async (id, reason) => post(id, 'cancel', { reason }),
    dispute: async (id, reason) => post(id, 'dispute', { reason }),
    read: async (id, makerId) => post(id, 'read', { makerId }),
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
    seedDemoMakers(db); // example watchmakers with complete pages: invented, and labelled as demo
    for (const u of db.users) if (u.role === 'maker') u.verified = true;
    Object.defineProperty(db, 'config', { value: { payoutHoldDays: 20 / 86400 } }); // the demo waits seconds, not days, before a payout
    Object.defineProperty(db, 'openMakers', { value: true }); // never stored; clients are told these are demo watchmakers, not verified ones
    return db;
  };
  /** The demo's payment provider: nothing moves. Releases and refunds are "sent" at once, and paid out a little later. */
  const settle = (db) => {
    for (const op of market.moneyOps(db)) {
      if (op.kind === 'payout' && Date.now() - Date.parse(op.releasedAt) < 20_000) continue;
      market.confirmOp(db, op, `demo_${op.kind}`);
    }
    if (Array.isArray(db.audit) && db.audit.length > 200) db.audit.splice(0, db.audit.length - 200); // browser storage is small
  };
  const commit = (db) => {
    settle(db);
    if (!disk) { memory = db; return; }
    // The example watchmakers are added afresh on every load, so they take no room in the browser's storage.
    try { disk.setItem(KEY, JSON.stringify({ ...db, users: db.users.filter((u) => !u.seed), gallery: (db.gallery ?? []).filter((g) => !g.example) })); } catch { // (the example gallery designs are seeded afresh too)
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

  // Time passing (the delivery auto-confirm, payouts) is noticed whenever something is read.
  const read = async (fn, ...args) => {
    const db = load();
    // In a browser the example watchmakers answer by themselves, so one person can see the whole flow.
    let acted = false;
    if (typeof document !== 'undefined') try { acted = demoMakersAct(db, market); } catch { /* the demo goes on without them */ }
    if (acted) { try { commit(db); } catch { /* storage full: the answer is simply not kept */ } }
    if (market.sweep(db) || market.moneyOps(db).some((op) => op.kind !== 'payout' || Date.now() - Date.parse(op.releasedAt) >= 20_000)) commit(db);
    return fn(db, user(db), ...args);
  };
  const write = async (fn, ...args) => { const db = load(); const out = fn(db, user(db), ...args); commit(db); return out; };

  // No passwords or emails are asked for or kept: a demo identity is a role, a name and a workshop.
  const enter = async (body) => {
    // The demo has no real Trait account: anyone may look at the owner's page, and it is labelled as a demo.
    const { role, name, workshop, country, bio } = body?.role === 'owner' ? { role: 'owner', name: 'Trait (demo)', workshop: '', country: '', bio: '' } : market.profile(body);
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
    visualise: async () => { throw new Error('Photoreal pictures need the live site; they are not available in the demo preview.'); },
    photos: async () => ({ photos: [], left: 0 }),
    canArtwork: false,
    artwork: async () => { throw Object.assign(new Error('Sign in to have artwork drawn for your dial'), { status: 401 }); }, // nothing is ever drawn in the demo
    googleNonce: noGoogle,
    loginWithGoogle: noGoogle,
    updateProfile: async (body) => write(market.updateProfile, body),
    portfolio: {
      list: async () => read(market.listPortfolio),
      add: async (upload, caption) => write(market.addPortfolio, { upload, caption }),
      remove: async (id) => write(market.removePortfolio, id),
    },
    // maker gallery (begin)
    gallery: {
      list: async () => market.publicGallery(load()), get: async (id) => market.galleryPiece(load(), id),
      mine: async () => read(market.myGallery), save: async (piece) => write(market.saveGalleryPiece, piece),
      set: async (id, action) => write(market.setGalleryPiece, id, action),
      all: async () => read(market.ownerGallery), review: async (id, approve, reason = '') => write(market.reviewGalleryPiece, id, { approve, reason }),
    },
    // maker gallery (end)
    makers: {
      mine: async () => read(market.myPage),
      save: async (page, publish) => write(market.savePage, { page, publish }),
      list: async (filter = {}) => read(market.listMakers, filter),
      get: async (id) => read(market.makerPage, id),
      review: async (orderId, body) => write(market.leaveReview, orderId, body),
      reply: async (orderId, text) => write(market.replyReview, orderId, { text }),
    },
    payoutLink: async () => ({ url: null, ready: true }),
    orders: { receipt: async (id, paymentId) => read(market.receipt, id, paymentId), statement: async (id) => read(market.statement, id), ...orderCalls(async (id, action, body = {}) => {
      if (action === 'pay') {
        return write((db, me) => {
          const due = market.checkout(db, me, id, body.paymentId);
          market.recordPaid(db, due.orderId, due.paymentId, { amount: due.amount, currency: due.currency, ref: `demo_pay_${market.uid()}` });
          return { paid: true, commission: market.getCommission(db, me, id) };
        });
      }
      const [fn, ...args] = {
        step: [market.postStep, id, body], review: [market.reviewStep, id, body], deliver: [market.confirmDelivery, id],
        change: [market.proposeChange, id, body], answer: [market.answerChange, id, body.changeId, body],
        cancel: [market.cancelOrder, id, body.reason], dispute: [market.openDispute, id, body.reason], read: [market.markRead, id, body.makerId || undefined],
      }[action];
      return write(fn, ...args);
    }) },
    owner: {
      overview: async () => read(market.ownerOverview),
      order: async (id) => read(market.ownerOrder, id),
      note: async (id, text) => write(market.ownerNote, id, { text }),
      resolve: async (id, body) => write(market.resolveDispute, id, body),
      pages: async () => read(market.ownerPages),
      hideReview: async (orderId, hidden = true) => write(market.hideReview, orderId, hidden),
      blockPage: async (makerId, blocked = true, note = '') => write(market.blockPage, makerId, { blocked, note }),
      verify: async () => { throw new Error('Nobody is verified in the demo.'); },
    },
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
      decline: async (id, quoteId, reason) => write(market.declineQuote, id, quoteId, reason),
      withdraw: async (id) => write(market.withdrawQuote, id),
      setOffersFrom: async (id, offersFrom) => write(market.setOffersFrom, id, offersFrom),
      messages: async (id, makerId) => read(market.listMessages, id, makerId),
      send: async (id, text, makerId, photos) => write(market.sendMessage, id, text, makerId, photos),
    },
    makerCounts: async () => market.makerCounts(load()),
    upload: async (dataUrl) => {
      market.parseImage(dataUrl);
      const url = await shrink(dataUrl);
      const { mime, size } = market.parseImage(url);
      return write((db, me) => {
        market.assertCanUpload(db, me);
        // Browser storage is tiny: drop older images that no commission shows.
        const used = market.usedUploads(db);
        const spare = db.uploads.filter((u) => !used.has(u.id));
        const drop = new Set(spare.slice(0, Math.max(0, spare.length - market.RULES.maxPhotos)));
        db.uploads = db.uploads.filter((u) => !drop.has(u));
        return market.addUpload(db, me, { mime, size, url });
      });
    },
  };
}

/** Re-draw a large picture smaller, where the browser can. Otherwise keep it as it is. */
async function shrink(dataUrl) {
  if (dataUrl.length < 120_000 || !globalThis.document || !globalThis.Image) return dataUrl;
  try {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const scale = Math.min(1, 720 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff'; // JPEG has no transparency
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(img, 0, 0, canvas.width, canvas.height);
    const small = canvas.toDataURL('image/jpeg', 0.72);
    return small.length < dataUrl.length ? small : dataUrl;
  } catch {
    return dataUrl;
  }
}
