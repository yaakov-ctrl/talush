// Marketplace rules shared by the server and the browser demo, so the two cannot drift.
// Every function takes the data (db) and the signed-in user, checks what that user may do, and
// returns a fresh copy of what they may see. Nothing here knows about HTTP, cookies or storage.
import { normalize, validate } from './engine.js';
import { countryCode, MAX_REGIONS } from './countries.js';

export class MarketError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new MarketError(status, message); };

/** A commission's life, in order. `open` and `awarded` are reached by creating and accepting. */
export const STAGES = ['open', 'awarded', 'drawing_sent', 'drawing_approved', 'in_production', 'testing', 'delivered'];
/** Who may move a commission into each later stage. */
export const STAGE_ACTOR = { drawing_sent: 'maker', drawing_approved: 'client', in_production: 'maker', testing: 'maker', delivered: 'maker' };

export const CURRENCIES = ['ILS', 'USD', 'EUR', 'CHF'];
export const QUALITIES = ['standard', 'fine', 'haute'];
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const LIMITS = { designs: 400, commissions: 100, messages: 500, messagesPerSender: 250, uploads: 100 };
export const PENDING = 'Your workshop is waiting to be verified. You can see and quote commissions once it has been approved.';

const text = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
export const uid = () => (globalThis.crypto.randomUUID
  ? globalThis.crypto.randomUUID()
  : Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
const now = () => new Date().toISOString();
const copy = (v) => JSON.parse(JSON.stringify(v));

/** Add any missing collection to stored data. */
export function prepare(db) {
  const out = db && typeof db === 'object' ? db : {};
  for (const key of ['users', 'sessions', 'designs', 'commissions', 'uploads']) if (!Array.isArray(out[key])) out[key] = [];
  groupLegacy(out.designs);
  return out;
}

// ---------- people ----------
export function profile(body) {
  const role = body?.role;
  if (role !== 'client' && role !== 'maker') fail(400, 'Choose whether you are a client or a watchmaker');
  const name = text(body.name, 60);
  if (!name) fail(400, 'Name is required');
  // A country is one from the list, kept as its code. A watchmaker must give one: clients choose where offers come from.
  const country = countryCode(text(body.country, 60));
  if (role === 'maker' && !country) fail(400, 'Choose the country your workshop is in');
  return { role, name, workshop: text(body.workshop, 60), country, bio: text(body.bio, 600) };
}

/** The signed-in user's own record, without secrets. */
export const publicUser = (u) => (u ? {
  id: u.id, role: u.role, name: u.name, ...(u.email && { email: u.email }),
  workshop: u.workshop ?? '', country: countryCode(u.country), bio: u.bio ?? '', verified: Boolean(u.verified),
} : null);

const signedIn = (user) => user ?? fail(401, 'Please sign in');

/** Change one's own name and workshop details. Fields left out stay; role, email and verification never change here. */
export function updateProfile(db, user, body) {
  signedIn(user);
  const { role, ...fields } = profile({
    role: user.role,
    name: body?.name ?? user.name, workshop: body?.workshop ?? user.workshop,
    country: body?.country ?? user.country, bio: body?.bio ?? user.bio,
  });
  return publicUser(Object.assign(user, fields));
}
const as = (user, role) => {
  signedIn(user);
  if (user.role !== role) fail(403, role === 'maker' ? 'Only watchmakers can do this' : 'Only clients can do this');
  return user;
};
// `openMakers` is a local-testing switch set by the server; it is never stored.
const isVerified = (db, user) => Boolean(user?.verified) || db.openMakers === true;
const assertVerified = (db, user) => {
  if (user.role === 'maker' && !isVerified(db, user)) fail(403, PENDING);
};

// ---------- saved designs ----------
const designView = ({ ownerId, ...d }) => copy(d);

// Every saved version is a record of its own. Versions of one watch share a `watchId` and are numbered by `version`.
const WATCH_ID = /^[\w-]{1,40}$/;
const MAX_VERSION = 9999;
const SITTING = 6 * 60 * 60 * 1000; // designs kept before watches existed: this close together, with one name, is one watch
const isWatchId = (v) => typeof v === 'string' && WATCH_ID.test(v);
const isVersion = (v) => Number.isInteger(v) && v >= 1 && v <= MAX_VERSION;
const stamp = (d) => Date.parse(d.createdAt ?? d.updatedAt) || 0;

/**
 * Designs saved before watches existed get a watch: the same name kept in one sitting is one watch, anything else
 * a watch of its own. The answer depends only on the records, so it is the same on every load until it is stored.
 * Nothing is ever dropped.
 */
function groupLegacy(designs) {
  const legacy = designs.filter((d) => d && typeof d === 'object' && !isWatchId(d.watchId));
  const last = new Map(); // owner and name -> the latest of that run
  for (const d of legacy.sort((a, b) => stamp(a) - stamp(b))) {
    const key = `${d.ownerId}\n${String(d.name ?? '').trim().toLowerCase()}`, before = last.get(key);
    const joins = before && stamp(d) - stamp(before) <= SITTING;
    d.watchId = joins ? before.watchId : `w${String(d.id).replace(/[^\w-]/g, '')}`.slice(0, 40);
    d.version = joins ? before.version + 1 : 1;
    last.set(key, d);
  }
  for (const d of designs) {
    if (!d || typeof d !== 'object') continue;
    if (!isVersion(d.version)) d.version = 1;
    d.createdAt ??= d.updatedAt;
  }
}

/**
 * Saved designs as watches, for the page that lists them: one entry per watch, its versions newest first.
 * @returns {{id:string, name:string, updatedAt:string, versions:object[]}[]} `name` is the latest version's.
 */
export function watches(list) {
  const byId = new Map();
  for (const item of list) {
    const id = item.watchId ?? item.id;
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(item);
  }
  return [...byId].map(([id, versions]) => {
    versions.sort((a, b) => (b.version ?? 1) - (a.version ?? 1) || String(b.createdAt ?? b.updatedAt).localeCompare(String(a.createdAt ?? a.updatedAt)));
    return { id, name: versions[0].name, updatedAt: versions.map((v) => v.updatedAt).sort().at(-1), versions };
  });
}

export function listDesigns(db, user) {
  signedIn(user);
  return db.designs.filter((d) => d.ownerId === user.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(designView);
}

const ownDesign = (db, user, id) => db.designs.find((d) => d.id === id && d.ownerId === user.id) ?? fail(404, 'Design not found');

export function saveDesign(db, user, body) {
  signedIn(user);
  if (!body?.design || typeof body.design !== 'object') fail(400, 'A design is required');
  const existing = body.id ? ownDesign(db, user, body.id) : null;
  const mine = db.designs.filter((d) => d.ownerId === user.id);
  if (!existing && mine.length >= LIMITS.designs) fail(409, 'You have reached the limit of saved designs');
  // Which watch this is a version of. Left out, it is a new watch; the version number follows the watch's last.
  const given = (v) => v !== undefined && v !== null;
  if (given(body.watchId) && !isWatchId(body.watchId)) fail(400, 'Invalid watch');
  if (given(body.version) && !isVersion(body.version)) fail(400, 'Invalid version');
  // Built in full before anything stored is touched.
  const at = now(), note = text(body.note, 140);
  const fields = { name: text(body.name, 60) || 'Untitled piece', design: normalize(body.design), updatedAt: at, ...((note || given(body.note)) && { note }) };
  if (existing) return designView(Object.assign(existing, fields)); // a saved version stays in its watch
  const watchId = body.watchId ?? uid();
  const version = body.version ?? Math.min(MAX_VERSION, 1 + Math.max(0, ...mine.filter((d) => d.watchId === watchId).map((d) => d.version ?? 1)));
  const record = { id: uid(), ownerId: user.id, watchId, version, createdAt: at, ...fields };
  db.designs.unshift(record);
  return designView(record);
}

export function removeDesign(db, user, id) {
  signedIn(user);
  db.designs.splice(db.designs.indexOf(ownDesign(db, user, id)), 1);
  return { ok: true };
}

const ownWatch = (db, user, watchId) => {
  const versions = isWatchId(watchId) ? db.designs.filter((d) => d.ownerId === user.id && d.watchId === watchId) : [];
  return versions.length ? versions : fail(404, 'Design not found');
};

/** One name for every version of a watch. */
export function renameWatch(db, user, watchId, name) {
  signedIn(user);
  const versions = ownWatch(db, user, watchId), next = text(name, 60);
  if (!next) fail(400, 'Name is required');
  for (const d of versions) d.name = next;
  return { ok: true, name: next };
}

/** Remove a watch with all its versions. */
export function removeWatch(db, user, watchId) {
  signedIn(user);
  const gone = new Set(ownWatch(db, user, watchId));
  db.designs = db.designs.filter((d) => !gone.has(d));
  return { ok: true, removed: gone.size };
}

// ---------- images ----------
/** Check a data URL: type, size and leading bytes. Returns {mime, size, base64}. */
export function parseImage(dataUrl) {
  const bad = () => fail(400, 'Please choose a JPEG, PNG or WebP image');
  if (typeof dataUrl !== 'string') bad();
  if (dataUrl.length > MAX_IMAGE_BYTES * 1.4 + 100) fail(413, 'Images must be 2 MB or smaller');
  const comma = dataUrl.indexOf(',');
  const head = /^data:(image\/(?:jpeg|png|webp));base64$/.exec(dataUrl.slice(0, Math.max(comma, 0)));
  const base64 = dataUrl.slice(comma + 1);
  if (!head || !base64 || base64.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) bad();
  const size = (base64.length / 4) * 3 - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
  if (size > MAX_IMAGE_BYTES) fail(413, 'Images must be 2 MB or smaller');
  const magic = atob(base64.slice(0, 16));
  const mime = head[1];
  const matches = mime === 'image/jpeg' ? magic.startsWith('\xff\xd8\xff')
    : mime === 'image/png' ? magic.startsWith('\x89PNG\r\n\x1a\n')
      : magic.startsWith('RIFF') && magic.slice(8, 12) === 'WEBP';
  if (!matches) fail(400, 'That file is not the image it claims to be');
  return { mime, size, base64 };
}

const uploadUrl = (u) => u.url ?? `api/uploads/${u.id}`;

export function assertCanUpload(db, user) {
  signedIn(user);
  if (db.uploads.filter((u) => u.ownerId === user.id).length >= LIMITS.uploads) fail(409, 'You have reached the upload limit');
}

/** Record an image already checked with parseImage. `url` is set only by the demo, which keeps the data itself. */
export function addUpload(db, user, { id = uid(), mime, size, url }) {
  assertCanUpload(db, user);
  const record = { id, ownerId: user.id, mime, size, createdAt: now(), ...(url && { url }) };
  db.uploads.push(record);
  return { id, url: uploadUrl(record) };
}

/** An image is private: its owner, or a verified watchmaker while the commission is open, then only the chosen one. */
export function getUpload(db, user, id) {
  signedIn(user);
  const upload = db.uploads.find((u) => u.id === id);
  const allowed = upload && (upload.ownerId === user.id
    || (user.role === 'maker' && db.commissions.some((c) => c.referenceId === upload.id && keepsAccess(db, c, user))));
  return allowed ? upload : fail(404, 'Image not found');
}

// ---------- commissions ----------
const myQuote = (c, user) => c.quotes.find((q) => q.makerId === user.id);
const isChosen = (c, user) => Boolean(c.acceptedQuoteId) && myQuote(c, user)?.id === c.acceptedQuoteId;
/** Where the client asked for offers from: country codes, or none for anywhere. Commissions made before the choice existed are open to all. */
const offersFrom = (c) => (Array.isArray(c.offersFrom) ? c.offersFrom.filter((code) => countryCode(code) === code) : []);
/** A watchmaker with no country on file matches only "anywhere". */
const inRegion = (c, user) => { const from = offersFrom(c); return !from.length || from.includes(countryCode(user.country)); };
function canSee(db, c, user) {
  if (user.role === 'client') return c.clientId === user.id;
  return isVerified(db, user) && (Boolean(myQuote(c, user)) || (c.status === 'open' && inRegion(c, user)));
}
/** Check a client's choice of countries. Nothing, 'anywhere' or an empty list means anywhere. */
function regionList(value) {
  if (value === undefined || value === null || value === 'anywhere') return [];
  if (!Array.isArray(value)) fail(400, 'Choose countries from the list, or Anywhere');
  const codes = [...new Set(value.map((v) => countryCode(v) || fail(400, 'Choose countries from the list, or Anywhere')))];
  if (codes.length > MAX_REGIONS) fail(400, `Choose up to ${MAX_REGIONS} countries, or Anywhere`);
  return codes;
}
/** What a client is told about whoever made an offer, read from the watchmaker's record as it is now. */
const makerFacts = (db, q) => {
  const maker = db.users.find((u) => u.id === q.makerId);
  // With the testing switch on (and in the browser demo) nobody has been checked, so nobody is shown as verified.
  return { makerCountry: countryCode(maker?.country), makerVerified: Boolean(maker?.verified) && db.openMakers !== true, makerAbout: text(maker?.bio, 600) };
};
/** Photos and new messages: the client, and makers while it is open; after the award only the chosen maker. */
const keepsAccess = (db, c, user) => canSee(db, c, user) && (user.role === 'client' || c.status === 'open' || isChosen(c, user));
const findCommission = (db, user, id) => {
  assertVerified(db, user);
  const c = db.commissions.find((x) => x.id === id);
  if (!c || !canSee(db, c, user)) fail(404, 'Commission not found');
  return c;
};

function view(db, c, user) {
  const reference = keepsAccess(db, c, user) ? db.uploads.find((u) => u.id === c.referenceId) : null;
  return copy({
    id: c.id, title: c.title, notes: c.notes, design: c.design, reference: reference ? uploadUrl(reference) : null,
    status: c.status, createdAt: c.createdAt, client: { name: db.users.find((u) => u.id === c.clientId)?.name ?? 'Client' },
    // Offers are sealed: a watchmaker only ever sees their own.
    ...(user.role === 'client' ? { quotes: c.quotes.map((q) => ({ ...q, ...makerFacts(db, q) })) } : { myQuote: myQuote(c, user) ?? null }),
    acceptedQuoteId: c.acceptedQuoteId ?? null, offersFrom: offersFrom(c), ...(db.openMakers === true && { openMakers: true }),
  });
}

export function createCommission(db, user, body) {
  as(user, 'client');
  if (!body?.design || typeof body.design !== 'object') fail(400, 'A design is required');
  const design = normalize(body.design);
  const errors = validate(design).filter((i) => i.level === 'error');
  if (errors.length) fail(422, `This design cannot be made: ${errors[0].message}`);
  if (db.commissions.filter((c) => c.clientId === user.id).length >= LIMITS.commissions) fail(409, 'You have reached the limit of commissions');
  const from = regionList(body.offersFrom);
  let referenceId = null;
  if (body.reference) {
    // Accepts the id or the url returned by upload(), and only for the client's own image.
    const upload = db.uploads.find((u) => u.ownerId === user.id && (u.id === body.reference || uploadUrl(u) === body.reference));
    if (!upload) fail(400, 'Reference image not found');
    referenceId = upload.id;
  }
  const c = {
    id: uid(), clientId: user.id, createdAt: now(), status: 'open', title: text(body.title, 60) || 'Untitled piece',
    notes: text(body.notes, 500), design, referenceId, quotes: [], acceptedQuoteId: null, threads: {}, offersFrom: from,
  };
  db.commissions.unshift(c);
  return view(db, c, user);
}

export function listCommissions(db, user) {
  signedIn(user);
  assertVerified(db, user);
  return db.commissions.filter((c) => canSee(db, c, user)).map((c) => view(db, c, user));
}

/**
 * The client changes where offers may come from, while the commission is open. Widening shows it to more watchmakers at once.
 * Offers already received stay; a watchmaker outside the new choice can no longer revise theirs.
 */
export function setOffersFrom(db, user, id, value) {
  as(user, 'client');
  const c = findCommission(db, user, id);
  if (c.status !== 'open') fail(409, 'An offer has already been accepted');
  c.offersFrom = regionList(value);
  return view(db, c, user);
}

/**
 * How many watchmakers can send offers, by country: {total, countries:{CH:2,…}, open}. Only counts, never names.
 * `total` includes those with no country on file. `open` is true when nobody has been checked (testing switch, demo).
 */
export function makerCounts(db) {
  const countries = {};
  let total = 0;
  for (const u of db.users) {
    if (u.role !== 'maker' || !isVerified(db, u)) continue;
    total += 1;
    const code = countryCode(u.country);
    if (code) countries[code] = (countries[code] ?? 0) + 1;
  }
  return { total, countries, ...(db.openMakers === true && { open: true }) };
}

export function getCommission(db, user, id) {
  signedIn(user);
  return view(db, findCommission(db, user, id), user);
}

export function quoteCommission(db, user, id, body) {
  as(user, 'maker');
  const c = findCommission(db, user, id);
  if (c.status !== 'open') fail(409, 'This commission is closed');
  if (!inRegion(c, user)) fail(403, 'The client now asks for offers from other countries, so your offer cannot be changed');
  const number = (v) => (typeof v === 'number' || typeof v === 'string' ? Number(v) : NaN);
  const price = number(body?.price), weeks = number(body?.weeks);
  if (!(price > 0 && price < 1e7)) fail(400, 'Invalid price');
  if (!(Number.isInteger(weeks) && weeks > 0 && weeks <= 156)) fail(400, 'Lead time must be 1 to 156 weeks');
  if (!body.confirmed) fail(400, 'Please confirm you have reviewed the specification');
  // A revised offer gets a new id, so a client can never accept terms they have not seen.
  const quote = {
    id: uid(), makerId: user.id, maker: user.workshop || user.name, price, weeks,
    currency: CURRENCIES.includes(body.currency) ? body.currency : 'USD',
    quality: QUALITIES.includes(body.quality) ? body.quality : 'standard',
    notes: text(body.notes, 500), createdAt: now(),
  };
  c.quotes = [...c.quotes.filter((q) => q.makerId !== user.id), quote];
  return copy(quote);
}

export function acceptQuote(db, user, id, quoteId) {
  as(user, 'client');
  const c = findCommission(db, user, id);
  if (c.status !== 'open') fail(409, 'An offer has already been accepted');
  const quote = c.quotes.find((q) => q.id === quoteId) ?? fail(404, 'Offer not found. It may have been revised');
  const maker = db.users.find((u) => u.id === quote.makerId);
  if (!isVerified(db, maker)) fail(409, 'This watchmaker is not yet verified, so the offer cannot be accepted');
  c.status = 'awarded';
  c.acceptedQuoteId = quoteId;
  return view(db, c, user);
}

export function advanceCommission(db, user, id, stage) {
  signedIn(user);
  const c = findCommission(db, user, id);
  if (typeof stage !== 'string' || !Object.hasOwn(STAGE_ACTOR, stage)) fail(400, 'Unknown stage');
  as(user, STAGE_ACTOR[stage]);
  if (user.role === 'maker' && c.quotes.find((q) => q.id === c.acceptedQuoteId)?.makerId !== user.id) {
    fail(403, 'Only the chosen watchmaker can do this');
  }
  if (STAGES.indexOf(stage) !== STAGES.indexOf(c.status) + 1) fail(409, 'That step is not next for this commission');
  c.status = stage;
  return view(db, c, user);
}

// ---------- private threads: one per commission and watchmaker ----------
function thread(db, user, id, makerId) {
  signedIn(user);
  const c = findCommission(db, user, id);
  if (user.role === 'maker') {
    if (makerId && makerId !== user.id) fail(403, 'This conversation is private');
    return { c, key: user.id, open: Boolean(myQuote(c, user)) };
  }
  if (!makerId) fail(400, 'Choose a watchmaker to write to');
  if (!c.quotes.some((q) => q.makerId === makerId)) fail(404, 'That watchmaker has not made an offer');
  return { c, key: makerId, open: true };
}

export function listMessages(db, user, id, makerId) {
  const { c, key } = thread(db, user, id, makerId);
  return copy(Object.hasOwn(c.threads, key) ? c.threads[key] : []);
}

export function sendMessage(db, user, id, body, makerId) {
  const { c, key, open } = thread(db, user, id, makerId);
  if (!open) fail(403, 'Send your offer first, then you can write to the client');
  // Earlier messages stay readable; new ones pass only between the client and the chosen maker.
  if (c.status !== 'open' && c.quotes.find((q) => q.id === c.acceptedQuoteId)?.makerId !== key) {
    fail(403, 'This commission went to another watchmaker, so the conversation is closed');
  }
  const words = text(body, 2000);
  if (!words) fail(400, 'Write a message first');
  const messages = Object.hasOwn(c.threads, key) ? c.threads[key] : (c.threads[key] = []);
  if (messages.length >= LIMITS.messages) fail(409, 'This conversation is full');
  if (messages.filter((m) => m.from === user.role).length >= LIMITS.messagesPerSender) fail(409, 'You have reached the message limit for this conversation');
  const message = { id: uid(), from: user.role, text: words, createdAt: now() };
  messages.push(message);
  return copy(message);
}
