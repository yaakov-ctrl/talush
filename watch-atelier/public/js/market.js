// Marketplace rules shared by the server and the browser demo, so the two cannot drift.
// Every function takes the data (db) and the signed-in user, checks what that user may do, and
// returns a fresh copy of what they may see. Nothing here knows about HTTP, cookies or storage.
import { normalize, validate } from './engine.js';
import { countryCode, MAX_REGIONS } from './countries.js';

export class MarketError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new MarketError(status, message); };

/** A commission's coarse status, for lists and badges. The order itself moves through STEPS (below). */
export const STAGES = ['open', 'awarded', 'drawing_sent', 'drawing_approved', 'in_production', 'testing', 'shipped', 'delivered', 'cancelled'];

export const CURRENCIES = ['ILS', 'USD', 'EUR', 'CHF'];
export const QUALITIES = ['standard', 'fine', 'haute'];
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const LIMITS = { designs: 400, commissions: 100, messages: 1000, messagesPerSender: 250, uploads: 400 };
export const PENDING = 'Your workshop is waiting to be verified. You can see and quote commissions once it has been approved.';
/** What Trait checks before it calls a watchmaker verified. The owner ticks each one; clients read the ticked ones as plain facts. */
export const CHECKS = [
  ['identity', 'Identity', 'Identity checked against an official document'],
  ['workshop', 'Workshop', 'Workshop address and photographs checked'],
  ['work', 'Sample work', 'Sample work seen'],
  ['references', 'References', 'References checked'],
];
const REQUIRED_CHECKS = ['identity', 'workshop'];
/** What Trait checked for this watchmaker and when: [{key, label, fact, ok, at}]. Empty unless they are verified now. */
const checksOf = (db, u) => (u?.role === 'maker' && Boolean(u.verified) && db.openMakers !== true
  ? CHECKS.map(([key, label, fact]) => ({ key, label, fact, ok: Boolean(u.checks?.[key]), at: u.checks?.[key] ?? null })) : []);
/** Why an unverified watchmaker sees nothing: still waiting, turned down, or suspended. */
const pendingWords = (u) => (u?.review?.state === 'suspended' ? `Trait has suspended your workshop: ${u.review.reason} You can still finish the orders that are already yours. Write to Trait to have it looked at again.`
  : u?.review?.state === 'rejected' ? `Trait did not approve your workshop: ${u.review.reason} You can change your details and page, then write to Trait to be looked at again.` : PENDING);

const text = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
export const uid = () => (globalThis.crypto.randomUUID
  ? globalThis.crypto.randomUUID()
  : Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
// The clock can be moved in tests (time limits, the delivery auto-confirm).
let clock = () => Date.now();
export const setClock = (fn) => { clock = typeof fn === 'function' ? fn : () => Date.now(); };
const now = () => new Date(clock()).toISOString();
const copy = (v) => JSON.parse(JSON.stringify(v));
/** The same values, whatever order the keys were written in. */
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

/** Add any missing collection to stored data. */
export function prepare(db) {
  const out = db && typeof db === 'object' ? db : {};
  for (const key of ['users', 'sessions', 'designs', 'commissions', 'uploads', 'gallery']) if (!Array.isArray(out[key])) out[key] = [];
  groupLegacy(out.designs);
  for (const c of out.commissions) legacyOrder(c);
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

const DAY_STRING = /^\d{4}-\d{2}-\d{2}$/;
const today = () => now().slice(0, 10);
/** A watchmaker's extra details: specialities, years at the bench, and whether they take new work. */
function makerDetails(body, before = {}) {
  const out = {};
  if (body?.specialities !== undefined) {
    const list = Array.isArray(body.specialities) ? body.specialities : String(body.specialities ?? '').split(',');
    out.specialities = [...new Set(list.map((v) => text(v, 40)).filter(Boolean))].slice(0, 8);
  }
  if (body?.years !== undefined && body.years !== '') {
    const years = Number(body.years);
    if (!(Number.isInteger(years) && years >= 0 && years <= 80)) fail(400, 'Years of experience must be 0 to 80');
    out.years = years;
  }
  if (body?.availability !== undefined) {
    const a = body.availability ?? {};
    if (a.state === 'busy') {
      if (typeof a.until !== 'string' || !DAY_STRING.test(a.until) || Number.isNaN(Date.parse(a.until)) || a.until < today()) fail(400, 'Choose the date you are busy until');
      out.availability = { state: 'busy', until: a.until };
    } else out.availability = { state: 'open' };
  }
  return { ...before, ...out };
}
/** Busy only until the date given: after it, a watchmaker is accepting work again without doing anything. */
const availability = (u) => (u?.availability?.state === 'busy' && u.availability.until >= today() ? { state: 'busy', until: u.availability.until } : { state: 'open' });

/** The signed-in user's own record, without secrets. */
export const publicUser = (u) => (u ? {
  id: u.id, role: u.role, name: u.name, ...(u.email && { email: u.email }),
  workshop: u.workshop ?? '', country: countryCode(u.country), bio: u.bio ?? '', verified: Boolean(u.verified),
  ...(u.role === 'maker' && {
    specialities: Array.isArray(u.specialities) ? u.specialities : [], years: Number.isInteger(u.years) ? u.years : null, availability: availability(u),
    payoutReady: Boolean(u.payout?.ready), review: u.review ? { state: u.review.state, reason: u.review.reason, at: u.review.at } : null,
  }),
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
  const details = user.role === 'maker' ? makerDetails(body, { specialities: user.specialities, years: user.years, availability: user.availability }) : {};
  for (const key of Object.keys(details)) if (details[key] === undefined) delete details[key];
  return publicUser(Object.assign(user, fields, details));
}
const as = (user, role) => {
  signedIn(user);
  if (user.role !== role) fail(403, role === 'maker' ? 'Only watchmakers can do this' : role === 'owner' ? 'Only Trait can do this' : 'Only clients can do this');
  return user;
};
// `openMakers` is a local-testing switch set by the server; it is never stored.
const isVerified = (db, user) => Boolean(user?.verified) || db.openMakers === true;
const assertVerified = (db, user) => {
  if (user.role === 'maker' && !isVerified(db, user)) fail(403, pendingWords(user));
};

// ---------- saved designs ----------
const designView = ({ ownerId, ...d }) => copy(d);
/** Whose design this began as: {piece, makerId, maker, title}. The name is read fresh, so it follows the watchmaker's own. */
const creditView = (db, b) => { const m = db.users.find((u) => u.id === b.makerId); return { piece: b.piece, makerId: b.makerId, title: b.title ?? '', maker: m?.workshop || m?.name || 'a watchmaker' }; };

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
  // Begun from a watchmaker's gallery design: the credit stays with every version saved from it.
  const from = given(body.basedOn) ? db.gallery.find((g) => g.id === (body.basedOn?.piece ?? body.basedOn)) : null;
  const fields = { name: text(body.name, 60) || 'Untitled piece', design: normalize(body.design), updatedAt: at, ...((note || given(body.note)) && { note }), ...(from && { basedOn: creditView(db, { piece: from.id, makerId: from.makerId, title: from.title }) }) };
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

/**
 * An image is private. Its owner always sees it. A reference photo: verified watchmakers while the commission is open,
 * then only the chosen one. A photo in a conversation or on a milestone: the two people in that conversation, and Trait.
 * A photo of past work on a watchmaker's profile: clients that watchmaker has written or made an offer to, and Trait.
 * A photo on a watchmaker's published page: any signed-in client, and Trait. Never other watchmakers, never the public.
 */
/** A picture anybody may see: a photograph on an approved gallery piece, or the portrait of the watchmaker who published one. */
export function publicUpload(db, id) {
  const shown = shownPieces(db);
  const upload = db.uploads.find((u) => u.id === id);
  const open = upload && (shown.some((g) => g.photos.includes(upload.id)) || shown.some((g) => { const m = db.users.find((u) => u.id === g.makerId); return pageVisible(db, m) && m.page.portrait === upload.id; }));
  return open ? upload : null;
}

export function getUpload(db, user, id) {
  const open = publicUpload(db, id);
  if (open) return open;
  signedIn(user);
  const upload = db.uploads.find((u) => u.id === id);
  const allowed = upload && (upload.ownerId === user.id
    || (user.role === 'owner' && Boolean(upload.gp))
    || (user.role === 'owner' && Boolean(upload.at || upload.pf))
    || (user.role === 'maker' && db.commissions.some((c) => c.referenceId === upload.id && keepsAccess(db, c, user)))
    || (upload.at && inThread(db, user, upload.at))
    || (upload.pf && user.role === 'client' && pageVisible(db, db.users.find((u) => u.id === upload.pf)))
    || (upload.pf && user.role === 'client' && db.commissions.some((c) => c.clientId === user.id && (c.quotes.some((q) => q.makerId === upload.pf) || Object.hasOwn(c.threads, upload.pf)))));
  return allowed ? upload : fail(404, 'Image not found');
}
function inThread(db, user, { c: id, k: key }) {
  const c = db.commissions.find((x) => x.id === id);
  if (!c) return false;
  if (user.role === 'client') return c.clientId === user.id;
  return user.role === 'maker' && user.id === key && keepsAccess(db, c, user);
}
/** Images something still shows: these are never swept away. */
export const usedUploads = (db) => new Set([...db.commissions.map((c) => c.referenceId), ...db.uploads.filter((u) => u.at || u.pf || u.gp).map((u) => u.id)]);
/** Tie the signed-in user's own fresh uploads to one conversation. Returns their ids. */
function attach(db, user, c, key, ids, max = RULES.maxPhotos) {
  if (ids === undefined || ids === null) return [];
  if (!Array.isArray(ids) || ids.length > max) fail(400, `Attach up to ${max} photos`);
  const found = [...new Set(ids)].map((id) => {
    const upload = db.uploads.find((u) => u.ownerId === user.id && (u.id === id || uploadUrl(u) === id));
    if (!upload || upload.pf || (upload.at && (upload.at.c !== c.id || upload.at.k !== key))) fail(400, 'Photo not found. Please add it again');
    return upload;
  });
  for (const upload of found) upload.at = { c: c.id, k: key };
  return found.map((u) => u.id);
}
const photoList = (db, ids) => (ids ?? []).map((id) => db.uploads.find((u) => u.id === id)).filter(Boolean).map((u) => ({ id: u.id, url: uploadUrl(u) }));

// ---------- commissions ----------
const myQuote = (c, user) => c.quotes.find((q) => q.makerId === user.id);
const isChosen = (c, user) => Boolean(c.acceptedQuoteId) && myQuote(c, user)?.id === c.acceptedQuoteId;
/** Where the client asked for offers from: country codes, or none for anywhere. Commissions made before the choice existed are open to all. */
const offersFrom = (c) => (Array.isArray(c.offersFrom) ? c.offersFrom.filter((code) => countryCode(code) === code) : []);
/** A watchmaker with no country on file matches only "anywhere". */
const inRegion = (c, user) => { const from = offersFrom(c); return !from.length || from.includes(countryCode(user.country)); };
const hasThread = (c, key) => Object.hasOwn(c.threads, key) && c.threads[key].length > 0;
/** The client asked this watchmaker by name, from their page. They see the request whatever countries were chosen. */
const invited = (c, user) => Array.isArray(c.invited) && c.invited.includes(user.id);
function canSee(db, c, user) {
  if (user.role === 'client') return c.clientId === user.id;
  if (user.role !== 'maker') return false; // Trait's own account reads orders through the owner functions only
  // A watchmaker suspended in the middle of an order keeps that order, so the client is never left without an answer.
  if (c.order && isChosen(c, user)) return true;
  if (c.direct && !invited(c, user) && !myQuote(c, user)) return false; // asked of one watchmaker only
  return isVerified(db, user) && (Boolean(myQuote(c, user)) || (c.status === 'open' && (inRegion(c, user) || hasThread(c, user.id) || invited(c, user))));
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
const makerFacts = (db, makerId) => {
  const maker = db.users.find((u) => u.id === makerId);
  // With the testing switch on (and in the browser demo) nobody has been checked, so nobody is shown as verified.
  return {
    makerCountry: countryCode(maker?.country), makerVerified: Boolean(maker?.verified) && db.openMakers !== true, makerAbout: text(maker?.bio, 600),
    makerYears: Number.isInteger(maker?.years) ? maker.years : null, makerSpecialities: Array.isArray(maker?.specialities) ? maker.specialities : [],
    makerAvailability: availability(maker), makerWork: portfolioOf(db, maker), makerPage: pageVisible(db, maker), makerChecks: checksOf(db, maker),
  };
};
/** Photos and new messages: the client, and makers while it is open; after the award only the chosen maker. */
const keepsAccess = (db, c, user) => canSee(db, c, user) && (user.role === 'client' || c.status === 'open' || isChosen(c, user));
const findCommission = (db, user, id) => {
  const c = db.commissions.find((x) => x.id === id);
  if (!(c?.order && user.role === 'maker' && isChosen(c, user))) assertVerified(db, user);
  if (!c || !canSee(db, c, user)) fail(404, 'Commission not found');
  return c;
};

function view(db, c, user) {
  const reference = keepsAccess(db, c, user) ? db.uploads.find((u) => u.id === c.referenceId) : null;
  const client = user.role === 'client';
  // The order is one record. The client and the chosen watchmaker are handed the very same copy of it.
  const party = client || isChosen(c, user);
  return copy({
    id: c.id, title: c.title, notes: c.notes, design: c.design, reference: reference ? uploadUrl(reference) : null,
    status: c.status, createdAt: c.createdAt, client: { name: db.users.find((u) => u.id === c.clientId)?.name ?? 'Client' },
    // Offers are sealed: a watchmaker only ever sees their own.
    ...(client ? {
      quotes: c.quotes.map((q) => ({ ...quoteView(q), ...makerFacts(db, q.makerId), unread: unreadIn(c, q.makerId, user) })),
      // Watchmakers who asked a question before making an offer.
      questions: Object.keys(c.threads).filter((key) => hasThread(c, key) && c.threads[key].some((m) => m.from !== 'system') && !c.quotes.some((q) => q.makerId === key)).map((key) => {
        const maker = db.users.find((u) => u.id === key);
        return { makerId: key, maker: maker?.workshop || maker?.name || 'Watchmaker', ...makerFacts(db, key), unread: unreadIn(c, key, user) };
      }),
    } : { myQuote: myQuote(c, user) ? quoteView(myQuote(c, user)) : null, unread: unreadIn(c, user.id, user), ...(invited(c, user) && { askedForYou: true }) }),
    ...(c.direct && { direct: true }), ...(c.basedOn && { basedOn: creditView(db, c.basedOn) }),
    acceptedQuoteId: c.acceptedQuoteId ?? null, offersFrom: offersFrom(c), ...(client && c.invited?.length && { invited: db.users.find((u) => u.id === c.invited[0])?.workshop || db.users.find((u) => u.id === c.invited[0])?.name || 'A watchmaker' }), ...(db.openMakers === true && { openMakers: true }),
    order: party ? orderView(db, c) : null, payments: settings(db).provider, feePercent: settings(db).feePercent,
  });
}

/** Names the studio gives a first sketch. A commission needs a name of its own. */
export const PLACEHOLDER_NAMES = /^(your words|untitled(?: piece| watch)?|my watch|new watch|watch)$/i;

export function createCommission(db, user, body) {
  as(user, 'client');
  if (!body?.design || typeof body.design !== 'object') fail(400, 'A design is required');
  const design = normalize(body.design);
  const errors = validate(design).filter((i) => i.level === 'error');
  if (errors.length) fail(422, `This design cannot be made: ${errors[0].message}`);
  if (db.commissions.filter((c) => c.clientId === user.id).length >= LIMITS.commissions) fail(409, 'You have reached the limit of commissions');
  const from = regionList(body.offersFrom);
  const title = text(body.title, 60) || 'Untitled piece';
  if (body.title !== undefined && PLACEHOLDER_NAMES.test(text(body.title, 60))) fail(400, 'Give this watch a name of its own before you send it: the watchmakers will know it by that name');
  const counts = makerCounts(db);
  if (from.length && body.wait !== true && !body.invite && !from.some((code) => counts.countries[code])) {
    fail(409, 'No watchmaker in the countries you chose can send offers yet. Choose Anywhere, or send it anyway and wait');
  }
  // A watchmaker asked for by name must be one whose page the client can read.
  let invite = [];
  if (body.invite !== undefined && body.invite !== null) {
    const maker = db.users.find((u) => u.id === body.invite && u.role === 'maker');
    if (!maker || !isVerified(db, maker)) fail(400, 'That watchmaker cannot be asked right now');
    invite = [maker.id];
  }
  // Ordered straight from a watchmaker's gallery piece: the request goes to that watchmaker alone, and says which piece.
  const direct = invite.length > 0 && body.only === true;
  let basedOn = null;
  if (body.piece !== undefined && body.piece !== null) {
    const piece = shownPieces(db).find((g) => g.id === body.piece) ?? fail(400, 'That gallery design is no longer shown');
    basedOn = { piece: piece.id, makerId: piece.makerId, title: piece.title };
  }
  let referenceId = null;
  if (body.reference) {
    // Accepts the id or the url returned by upload(), and only for the client's own image.
    const upload = db.uploads.find((u) => u.ownerId === user.id && (u.id === body.reference || uploadUrl(u) === body.reference));
    if (!upload) fail(400, 'Reference image not found');
    referenceId = upload.id;
  }
  // The same design is sent for offers once. It can be sent again when that commission is cancelled or the watch is delivered.
  const twin = db.commissions.find((c) => c.clientId === user.id && same(c.design, design) && (c.status === 'open' || (c.order && !c.order.cancelled && !delivered(c))));
  if (twin) throw Object.assign(new MarketError(409, `You have already sent this design for offers, as “${twin.title}”. Open that commission, or change the design first`), { code: 'duplicate' });
  const c = {
    id: uid(), clientId: user.id, createdAt: now(), status: 'open', title,
    notes: text(body.notes, 500), design, referenceId, quotes: [], acceptedQuoteId: null, threads: {}, offersFrom: from, ...(invite.length && { invited: invite }), ...(direct && { direct: true }), ...(basedOn && { basedOn }),
  };
  db.commissions.unshift(c);
  event(db, c, 'commission.created', user, invite.length ? { invited: invite[0] } : {});
  return view(db, c, user);
}

export function listCommissions(db, user) {
  signedIn(user);
  const mine = db.commissions.filter((c) => canSee(db, c, user));
  if (!mine.length) assertVerified(db, user); // an unverified watchmaker with no order of their own is told why they see nothing
  return mine.map((c) => view(db, c, user));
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

// ---------- the platform's rules: every number here is the owner's decision ----------
export const RULES = {
  feePercent: 10, // OWNER'S DECISION. Kept by Trait from every payment released to a watchmaker. Server: PLATFORM_FEE_PERCENT.
  deposit: { min: 10, max: 50, usual: 30 }, // % of the price paid on acceptance
  progress: { usual: 40 }, // % paid when the movement and case are approved; 0 is allowed
  finalMin: 20, // % that must stay for the final payment, held until delivery
  designFeeMax: 10, // % of the price a watchmaker may keep for the drawing if the client cancels before approving it
  payDays: 7, reviewDays: 7, // how long a client has to pay or to answer before Trait is alerted
  payoutHoldDays: 3, // days a released payment waits before it is sent to the watchmaker's bank, so a dispute can still stop it. Server: PAYOUT_HOLD_DAYS.
  autoConfirmDays: 21, // days after shipping when delivery is confirmed without the client (the only automatic release)
  offerDays: 180, // an offer can be valid at most this long
  maxPhotos: 4, questions: 5, changes: 20, updates: 20, portfolio: 8,
};
/** Settings the server (or the browser demo) hangs on the data without storing them: fee, payment provider, payout rule. */
const settings = (db) => ({ feePercent: RULES.feePercent, provider: 'demo', requirePayout: false, mail: false, payoutHoldDays: RULES.payoutHoldDays, ...(db.config ?? {}) });

const DAY = 864e5;
const whole = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN);
const between = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const minor = (amount) => Math.round(Number(amount) * 100);
const laterDay = (days) => new Date(clock() + days * DAY).toISOString().slice(0, 10);

// ---------- offers ----------
const USUAL_TERMS = { deposit: RULES.deposit.usual, progress: RULES.progress.usual, final: 100 - RULES.deposit.usual - RULES.progress.usual,
  revisions: 2, warranty: 24, validUntil: '', included: '', shipping: '', insured: true, designFee: 0, cancelTerms: '' };
// Offers made before terms had fields of their own carried them on the first line of the notes.
const OLD_TERMS = /^Terms: deposit (\d{1,3})% · (\d{1,2}) drawing revisions? · (\d{1,3})-month warranty · valid until (\d{4}-\d{2}-\d{2})(?:\n|$)/;

/** The terms of any offer, new or old, in one shape. Amounts are in minor units; percentages add up to 100. */
export function quoteTerms(q) {
  if (q?.terms && typeof q.terms === 'object') return { ...USUAL_TERMS, ...q.terms };
  const m = OLD_TERMS.exec(q?.notes ?? '');
  if (!m) return { ...USUAL_TERMS };
  const deposit = Math.min(100, Number(m[1]));
  return { ...USUAL_TERMS, deposit, progress: 0, final: 100 - deposit, revisions: Number(m[2]), warranty: Number(m[3]), validUntil: m[4] };
}
const expired = (terms) => Boolean(terms.validUntil) && terms.validUntil < today();
const quoteView = (q) => {
  const terms = quoteTerms(q);
  return { ...q, notes: String(q.notes ?? '').replace(OLD_TERMS, '').trim(), terms, expired: expired(terms) };
};

/** Check the terms a watchmaker proposes against the platform's bounds. Left out, the usual terms apply. */
function readTerms(body, price) {
  const t = body && typeof body === 'object' ? body : {};
  const pick = (key, fallback) => (t[key] === undefined || t[key] === '' ? fallback : whole(t[key]));
  const deposit = pick('deposit', USUAL_TERMS.deposit), progress = pick('progress', USUAL_TERMS.progress);
  if (!between(deposit, RULES.deposit.min, RULES.deposit.max)) fail(400, `The deposit must be ${RULES.deposit.min}% to ${RULES.deposit.max}%`);
  if (!between(progress, 0, 100) || 100 - deposit - progress < RULES.finalMin) fail(400, `At least ${RULES.finalMin}% must stay for the final payment`);
  const revisions = pick('revisions', USUAL_TERMS.revisions), warranty = pick('warranty', USUAL_TERMS.warranty);
  if (!between(revisions, 0, 20)) fail(400, 'Drawing revisions must be 0 to 20');
  if (!between(warranty, 0, 120)) fail(400, 'Warranty must be 0 to 120 months');
  const validUntil = t.validUntil === undefined || t.validUntil === '' ? laterDay(30) : t.validUntil;
  if (typeof validUntil !== 'string' || !DAY_STRING.test(validUntil) || Number.isNaN(Date.parse(validUntil)) || validUntil < today() || validUntil > laterDay(RULES.offerDays)) {
    fail(400, `The offer must be valid until a day within the next ${RULES.offerDays} days`);
  }
  const designFee = t.designFee === undefined || t.designFee === '' ? 0 : minor(whole(t.designFee));
  const cap = Math.min(Math.round(minor(price) * RULES.designFeeMax / 100), Math.round(minor(price) * deposit / 100));
  if (!(Number.isInteger(designFee) && designFee >= 0 && designFee <= cap)) fail(400, `The drawing fee can be at most ${RULES.designFeeMax}% of the price, and no more than the deposit`);
  return {
    deposit, progress, final: 100 - deposit - progress, revisions, warranty, validUntil, designFee,
    included: text(t.included, 400), shipping: text(t.shipping, 200), insured: t.insured !== false, cancelTerms: text(t.cancelTerms, 400),
  };
}

export function quoteCommission(db, user, id, body) {
  as(user, 'maker');
  const c = findCommission(db, user, id);
  if (c.status !== 'open') fail(409, 'This commission is closed');
  if (!inRegion(c, user) && !invited(c, user)) fail(403, 'The client now asks for offers from other countries, so your offer cannot be changed');
  if (settings(db).requirePayout && !user.payout?.ready) fail(409, 'Set up your payouts first, so that you can be paid');
  const price = whole(body?.price), weeks = whole(body?.weeks);
  if (!(price > 0 && price < 1e7)) fail(400, 'Invalid price');
  if (!(Number.isInteger(weeks) && weeks > 0 && weeks <= 156)) fail(400, 'Lead time must be 1 to 156 weeks');
  if (!body.confirmed) fail(400, 'Please confirm you have reviewed the specification');
  const terms = readTerms(body.terms, price);
  // A revised offer gets a new id, so a client can never accept terms they have not seen.
  const quote = {
    id: uid(), makerId: user.id, maker: user.workshop || user.name, price, weeks,
    currency: CURRENCIES.includes(body.currency) ? body.currency : 'USD',
    quality: QUALITIES.includes(body.quality) ? body.quality : 'standard',
    notes: text(body.notes, 500), terms, createdAt: now(),
  };
  const revised = c.quotes.some((q) => q.makerId === user.id);
  c.quotes = [...c.quotes.filter((q) => q.makerId !== user.id), quote];
  event(db, c, revised ? 'offer.revised' : 'offer.sent', user, { quote: quote.id, price, currency: quote.currency }, ['client']);
  return quoteView(copy(quote));
}

/** A line nobody typed, in one watchmaker's conversation, before there is an order. */
function note(c, key, words) {
  const list = Object.hasOwn(c.threads, key) ? c.threads[key] : (c.threads[key] = []);
  list.push({ id: uid(), from: 'system', text: words, createdAt: now() });
}

/** The client turns one offer down. The others stay; that watchmaker is told, and may send a new offer. */
export function declineQuote(db, user, id, quoteId, reason) {
  as(user, 'client');
  const c = findCommission(db, user, id);
  if (c.status !== 'open') fail(409, 'An offer has already been accepted');
  const quote = c.quotes.find((q) => q.id === quoteId) ?? fail(404, 'Offer not found. It may have been revised or withdrawn');
  if (quote.declined) fail(409, 'You have already declined this offer');
  const why = text(reason, 300);
  quote.declined = { at: now(), ...(why && { reason: maskContacts(why) }) };
  note(c, quote.makerId, `The client declined this offer${why ? `: ${maskContacts(why)}` : '.'}`);
  event(db, c, 'offer.declined', user, { quote: quote.id, thread: quote.makerId }, ['maker']);
  return view(db, c, user);
}

/** The watchmaker takes their own offer back, while no offer has been accepted. The conversation stays. */
export function withdrawQuote(db, user, id) {
  as(user, 'maker');
  const c = findCommission(db, user, id);
  if (c.status !== 'open') fail(409, c.acceptedQuoteId && isChosen(c, user) ? 'The client has accepted your offer. Cancel the order instead' : 'This commission is closed');
  const quote = myQuote(c, user) ?? fail(404, 'You have no offer on this commission');
  c.quotes = c.quotes.filter((q) => q !== quote);
  note(c, user.id, 'The watchmaker withdrew their offer.');
  event(db, c, 'offer.withdrawn', user, { quote: quote.id, thread: user.id }, ['client']);
  return view(db, c, user);
}

export function acceptQuote(db, user, id, quoteId) {
  as(user, 'client');
  const c = findCommission(db, user, id);
  if (c.status !== 'open') fail(409, 'An offer has already been accepted');
  const quote = c.quotes.find((q) => q.id === quoteId) ?? fail(404, 'Offer not found. It may have been revised');
  if (quote.declined) fail(409, 'You declined this offer. Ask the watchmaker to send it again');
  const maker = db.users.find((u) => u.id === quote.makerId);
  if (!isVerified(db, maker)) fail(409, 'This watchmaker is not yet verified, so the offer cannot be accepted');
  const terms = quoteTerms(quote);
  if (expired(terms)) fail(409, 'This offer has expired. Ask the watchmaker to confirm it');
  if (settings(db).requirePayout && !maker.payout?.ready) fail(409, 'This watchmaker cannot be paid yet. Ask them to finish setting up payouts');
  c.status = 'awarded';
  c.acceptedQuoteId = quoteId;
  const total = minor(quote.price);
  const deposit = Math.round(total * terms.deposit / 100), progress = Math.round(total * terms.progress / 100);
  const amounts = { deposit, progress, final: total - deposit - progress };
  c.order = {
    makerId: quote.makerId, acceptedAt: now(), currency: quote.currency, total, weeks: quote.weeks, feePercent: settings(db).feePercent, terms,
    at: 0, since: now(), steps: { accepted: { doneAt: now(), by: 'client' } }, revision: 0, shipBy: null,
    payments: PAYMENTS.filter((key) => amounts[key] > 0).map((key) => ({ id: uid(), key, amount: amounts[key], state: 'not_due', refunded: 0, fee: 0 })),
    ledger: [], changes: [],
  };
  say(c, `Offer accepted: ${quote.maker}, ${money(total, quote.currency)}, ${weeksOf(quote.weeks)}.`);
  event(db, c, 'offer.accepted', user, { quote: quoteId, total, currency: quote.currency }, ['maker']);
  advance(db, c);
  return view(db, c, user);
}

// ---------- the order: one record, read by both sides ----------
/**
 * The steps of an order, in order. `work`: the watchmaker posts photos and notes and marks it done. `approve`: the client
 * approves the step named in `of`, or asks for a change. `pay`: the client pays; the money is held by Trait.
 * `release` names the payment that goes to the watchmaker when the step is done. Money is never released without the
 * client's approval, except the delivery confirmation after RULES.autoConfirmDays.
 */
export const STEPS = [
  { key: 'accepted', label: 'Offer accepted', kind: 'auto', status: 'awarded' },
  { key: 'deposit', label: 'Deposit paid', kind: 'pay', pay: 'deposit', status: 'awarded' },
  { key: 'drawing', label: 'Technical drawing sent', kind: 'work', photo: true, status: 'awarded' },
  { key: 'drawing_ok', label: 'Drawing approved', kind: 'approve', of: 'drawing', release: 'deposit', status: 'drawing_sent' },
  { key: 'parts', label: 'Parts ordered', kind: 'work', status: 'drawing_approved' },
  { key: 'case_dial', label: 'Case and dial', kind: 'work', status: 'in_production' },
  { key: 'movement', label: 'Movement fitted and regulated', kind: 'work', photo: true, status: 'in_production' },
  { key: 'movement_ok', label: 'Movement and case approved', kind: 'approve', of: 'movement', needs: 'progress', status: 'in_production' },
  { key: 'progress', label: 'Second payment', kind: 'pay', pay: 'progress', release: 'progress', status: 'in_production' },
  { key: 'assembly', label: 'Assembly', kind: 'work', status: 'in_production' },
  { key: 'testing', label: 'Testing', kind: 'work', readings: true, status: 'testing' },
  { key: 'final_photos', label: 'Final photos', kind: 'work', photo: true, status: 'testing' },
  { key: 'final_ok', label: 'Final photos approved', kind: 'approve', of: 'final_photos', status: 'testing' },
  { key: 'final', label: 'Final payment', kind: 'pay', pay: 'final', status: 'testing' },
  { key: 'shipped', label: 'Shipped', kind: 'work', shipping: true, status: 'testing' },
  { key: 'delivered', label: 'Delivered', kind: 'confirm', release: 'final', status: 'shipped' },
  { key: 'warranty', label: 'Warranty', kind: 'end', status: 'delivered' },
];
const PAYMENTS = ['deposit', 'progress', 'final'];
const PAYMENT_NAMES = { deposit: 'Deposit', progress: 'Second payment', final: 'Final payment' };
const WHEN_RELEASED = {
  deposit: 'when the client approves the drawing',
  progress: 'at once when it is paid. It is only asked for after the client approves the movement and case',
  final: `when the client confirms delivery, or ${RULES.autoConfirmDays} days after shipping`,
};
/** What the conversation says when a step is finished: a whole sentence, not a label. */
const DONE = {
  drawing: 'The watchmaker sent the technical drawing.', drawing_ok: 'The client approved the drawing.', parts: 'The parts are ordered.',
  case_dial: 'The case and dial are finished.', movement: 'The movement is fitted and regulated.', movement_ok: 'The client approved the movement and case.',
  assembly: 'The watch is assembled.', final_photos: 'The watchmaker sent the final photos.', final_ok: 'The client approved the final photos.',
};
const stepIndex = (key) => STEPS.findIndex((s) => s.key === key);
const payment = (o, key) => o.payments.find((p) => p.key === key);
const SIGNS = { USD: '$', EUR: '€', ILS: '₪' };
/** Money in words, written as the pages write it: €450, CHF 4,200. */
const money = (amount, currency) => `${SIGNS[currency] ?? `${currency} `}${(amount / 100).toLocaleString('en-US', { minimumFractionDigits: amount % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const weeksOf = (n) => `${n} ${n === 1 ? 'week' : 'weeks'}`;
const disputed = (o) => o.dispute?.status === 'open';
/** A step with nothing to do is passed over: a payment of nothing, and the approval that only exists to trigger it. */
const skipped = (o, s) => (s.kind === 'pay' && !payment(o, s.pay)) || (Boolean(s.needs) && !payment(o, s.needs));

/** Orders accepted before this lifecycle existed keep their place; no payment was ever taken for them here. */
function legacyOrder(c) {
  if (!c || typeof c !== 'object' || c.order || !c.acceptedQuoteId || c.status === 'open' || !Array.isArray(c.quotes)) return;
  const quote = c.quotes.find((q) => q.id === c.acceptedQuoteId);
  if (!quote) return;
  const at = Math.max(2, stepIndex({ awarded: 'drawing', drawing_sent: 'drawing_ok', drawing_approved: 'parts', in_production: 'case_dial', testing: 'testing', delivered: 'warranty' }[c.status] ?? 'drawing'));
  const steps = {};
  for (const s of STEPS.slice(0, at)) if (s.kind !== 'pay' && !s.needs) steps[s.key] = { doneAt: null };
  c.order = {
    makerId: quote.makerId, acceptedAt: c.createdAt, currency: quote.currency, total: minor(quote.price), weeks: quote.weeks, feePercent: 0,
    terms: quoteTerms(quote), at, since: c.createdAt, steps, revision: 0, shipBy: null, payments: [], ledger: [], changes: [], legacy: true,
  };
  if (!c.threads || typeof c.threads !== 'object') c.threads = {};
}

/** A line in the order's conversation that nobody typed: every change of state leaves one. */
function say(c, words) {
  const key = c.order?.makerId;
  if (!key) return;
  const list = Object.hasOwn(c.threads, key) ? c.threads[key] : (c.threads[key] = []);
  list.push({ id: uid(), from: 'system', text: words, createdAt: now() });
}

/** The append-only record of every change of state and every movement of money. The server writes it to a file of its own. */
function event(db, c, type, by, data = {}, notify = []) {
  if (!Array.isArray(db.audit)) db.audit = [];
  db.audit.push({ at: now(), type, order: c?.id ?? null, by: by?.id ?? 'system', role: by?.role ?? 'system', ...(notify.length && { notify }), data });
}

/** Move to the next step that needs someone. */
function advance(db, c) {
  const o = c.order;
  do { o.at += 1; } while (skipped(o, STEPS[o.at]));
  o.since = now();
  const s = STEPS[o.at];
  if (s.kind === 'pay') payment(o, s.pay).state = 'due';
  c.status = s.status;
  event(db, c, 'step.current', null, { step: s.key }, [actorOf(s)].filter(Boolean));
}
const actorOf = (s) => (s.kind === 'work' ? 'maker' : s.kind === 'end' || s.kind === 'auto' ? null : 'client');

// ---------- the ledger ----------
// A payment goes: not_due > due > held (paid, kept by Trait) > released (to the watchmaker, less the fee) > paid_out.
// A held payment can be refunded in full or in part; a dispute freezes whatever is held. `void`: never asked for.
function entry(o, type, p, amount, note) {
  o.ledger.push({ id: uid(), at: now(), type, payment: p.id, key: p.key, amount, ...(note && { note }) });
}
function release(db, c, p) {
  const o = c.order;
  if (!p || p.state !== 'held') return;
  const net = p.amount - p.refunded;
  p.state = 'released';
  p.releasedAt = now();
  p.fee = Math.round(net * o.feePercent / 100);
  delete p.frozen;
  delete p.recalled;
  entry(o, 'release', p, net - p.fee);
  if (p.fee) entry(o, 'fee', p, p.fee);
  say(c, `${PAYMENT_NAMES[p.key]} released to the watchmaker: ${money(net - p.fee, o.currency)}${p.fee ? ` after Trait’s ${o.feePercent}% fee` : ''}.`);
  event(db, c, 'money.released', null, { payment: p.id, key: p.key, amount: net - p.fee, fee: p.fee, currency: o.currency }, ['maker']);
}
function refund(db, c, p, amount, why) {
  const o = c.order;
  if (!p || p.state !== 'held' || !Number.isInteger(amount) || amount <= 0 || amount > p.amount - p.refunded) fail(409, 'That amount cannot be refunded');
  p.refunded += amount;
  if (p.refunded === p.amount) { p.state = 'refunded'; p.refundedAt = now(); delete p.frozen; }
  entry(o, 'refund', p, amount, why);
  say(c, `${money(amount, o.currency)} of the ${PAYMENT_NAMES[p.key].toLowerCase()} refunded to the client.`);
  event(db, c, 'money.refunded', null, { payment: p.id, key: p.key, amount, currency: o.currency, why }, ['client']);
}
const held = (o) => o.payments.filter((p) => p.state === 'held');
/**
 * A payment released to the watchmaker but not yet sent to their bank is taken back into Trait's hands when a dispute
 * opens: it is still within reach, so Trait can still decide about it. If the order goes on, it is released again.
 */
function recall(db, c, p) {
  const o = c.order;
  if (p.state !== 'released' || p.transferRef) return;
  entry(o, 'recall', p, p.amount - p.refunded - p.fee, 'Dispute opened before it was paid out');
  if (p.fee) entry(o, 'fee_back', p, p.fee);
  p.state = 'held';
  p.fee = 0;
  p.recalled = true;
  delete p.releasedAt;
  say(c, `${PAYMENT_NAMES[p.key]} taken back into Trait’s hands until the dispute is decided: ${money(p.amount - p.refunded, o.currency)}.`);
  event(db, c, 'money.recalled', null, { payment: p.id, key: p.key, amount: p.amount - p.refunded, currency: o.currency }, ['maker']);
}

/** What the order's money looks like right now. Both sides are given exactly this. */
function moneyView(o) {
  const sum = (list, value = (p) => p.amount) => list.reduce((total, p) => total + value(p), 0);
  const of = (...states) => o.payments.filter((p) => states.includes(p.state));
  const gone = of('released', 'paid_out');
  return {
    currency: o.currency, total: o.total, feePercent: o.feePercent,
    due: sum(of('due')), held: sum(held(o), (p) => p.amount - p.refunded), released: sum(of('released'), (p) => p.amount - p.refunded),
    paidOut: sum(of('paid_out'), (p) => p.amount - p.refunded), refunded: sum(o.payments, (p) => p.refunded), fees: sum(gone, (p) => p.fee),
    toMaker: sum(gone, (p) => p.amount - p.refunded - p.fee), frozen: o.payments.some((p) => p.frozen),
    payments: o.payments.map((p) => ({
      id: p.id, key: p.key, name: PAYMENT_NAMES[p.key], amount: p.amount, state: p.state, refunded: p.refunded, fee: p.fee, frozen: Boolean(p.frozen),
      net: p.amount - p.refunded - p.fee, releases: WHEN_RELEASED[p.key], paidAt: p.paidAt ?? null, releasedAt: p.releasedAt ?? null, paidOutAt: p.paidOutAt ?? null,
    })),
    ledger: o.ledger.map(({ id, at, type, key, amount, note }) => ({ id, at, type, key, amount, ...(note && { note }) })),
  };
}

// Carriers whose public tracking page takes the number in its address. Anything else is shown as text only.
const CARRIERS = [
  [/\bdhl\b/i, 'https://www.dhl.com/global-en/home/tracking.html?tracking-id='], [/fedex|federal express/i, 'https://www.fedex.com/fedextrack/?trknbr='],
  [/\bups\b|united parcel/i, 'https://www.ups.com/track?tracknum='], [/\busps\b/i, 'https://tools.usps.com/go/TrackConfirmAction?tLabels='],
  [/royal\s*mail/i, 'https://www.royalmail.com/track-your-item#/tracking-results/'], [/swiss\s*post|die\s+post|post\s*ch/i, 'https://service.post.ch/ekp-web/ui/entry/search/'],
  [/japan\s*post/i, 'https://trackings.post.japanpost.jp/services/srv/search/direct?locale=en&reqCodeNo1='], [/la\s*poste|colissimo/i, 'https://www.laposte.fr/outils/suivre-vos-envois?code='],
  [/deutsche\s*post/i, 'https://www.deutschepost.de/de/s/sendungsverfolgung.html?piececode='], [/\btnt\b/i, 'https://www.tnt.com/express/en_gc/site/shipping-tools/tracking.html?searchType=con&cons='],
  [/israel\s*post/i, 'https://israelpost.co.il/en/itemtrace?itemcode='],
];
/** The carrier's own tracking page for this parcel, or null when the carrier is not one we know or the number is not a plain one. */
export function trackingUrl(carrier, tracking) {
  const number = String(tracking ?? '').replace(/[\s-]/g, '');
  if (!/^[A-Za-z0-9]{6,40}$/.test(number)) return null;
  const known = CARRIERS.find(([name]) => name.test(String(carrier ?? '')));
  return known ? `${known[1]}${encodeURIComponent(number)}` : null;
}

/** What happens next, who must act, and by when. `late` once the time has passed: Trait is then alerted. */
function nextAction(o) {
  if (o.cancelled) return { actor: null, key: 'cancelled', text: 'This order was cancelled.', due: null, late: false };
  if (disputed(o)) return { actor: 'owner', key: 'dispute', text: 'Trait is looking into this order. Payments that are held stay frozen until it decides.', due: null, late: false };
  const s = STEPS[o.at], since = Date.parse(o.since) || clock();
  const p = s.pay && payment(o, s.pay);
  const [actor, words, due] = s.kind === 'pay' ? ['client', `The client pays the ${PAYMENT_NAMES[s.pay].toLowerCase()}: ${money(p.amount, o.currency)}.`, since + RULES.payDays * DAY]
    : s.kind === 'approve' ? ['client', `The client checks “${STEPS[stepIndex(s.of)].label}” and approves it, or asks for a change.`, since + RULES.reviewDays * DAY]
      : s.kind === 'confirm' ? ['client', `The client confirms the watch has arrived. Without an answer it is confirmed after ${RULES.autoConfirmDays} days.`, since + RULES.autoConfirmDays * DAY]
        : s.kind === 'work' ? ['maker', `The watchmaker completes “${s.label}”.`, o.shipBy ? Date.parse(o.shipBy) : null]
          : [null, o.warrantyUntil ? `Delivered. Under warranty until ${o.warrantyUntil.slice(0, 10)}.` : 'Delivered.', null];
  const when = o.legacy ? null : due; // orders from before this lifecycle carry no dates
  return { actor, key: s.key, kind: s.kind, text: words, due: when ? new Date(when).toISOString() : null, late: Boolean(when) && when < clock(), ...(s.kind === 'confirm' && { auto: true }) };
}

function orderView(db, c) {
  const o = c.order;
  if (!o) return null;
  const done = (s, i) => (o.at > i ? 'done' : o.at === i ? 'current' : 'todo');
  const steps = STEPS.map((s, i) => ({ s, i })).filter(({ s }) => !skipped(o, s)).map(({ s, i }) => {
    const rec = o.steps[s.key] ?? {};
    return {
      key: s.key, label: s.label, kind: s.kind, actor: actorOf(s), state: o.cancelled && o.at === i ? 'todo' : done(s, i), doneAt: rec.doneAt ?? null,
      ...(s.pay && { payment: s.pay }), ...(s.photo && { photo: true }), ...(s.readings && { readings: true }), ...(s.shipping && { shipping: true }),
      ...(s.of && { of: s.of }), ...(rec.auto && { auto: true }),
      updates: (rec.updates ?? []).map((u) => ({ id: u.id, at: u.at, notes: u.notes, photos: photoList(db, u.photos), ...(u.readings && { readings: u.readings }), ...(u.shipping && { shipping: { ...u.shipping, trackUrl: trackingUrl(u.shipping.carrier, u.shipping.tracking) } }) })),
      asks: rec.asks ?? [],
    };
  });
  const maker = db.users.find((u) => u.id === o.makerId);
  return {
    makerId: o.makerId, maker: maker?.workshop || maker?.name || 'Watchmaker', makerPage: pageVisible(db, maker), acceptedAt: o.acceptedAt, terms: o.terms, weeks: o.weeks,
    review: o.review ? { rating: o.review.rating, text: o.review.text, at: o.review.at, reply: o.review.reply ?? null, ...(o.review.hidden && { hidden: true }) } : null,
    step: STEPS[o.at].key, steps, next: nextAction(o), money: moneyView(o), shipBy: o.shipBy, shipping: o.shipping ? { ...o.shipping, trackUrl: trackingUrl(o.shipping.carrier, o.shipping.tracking) } : null,
    ...(!isVerified(db, maker) && { makerSuspended: true, ...(maker?.review?.state === 'suspended' && { makerSuspendedAt: maker.review.at }) }),
    revision: o.revision, warrantyUntil: o.warrantyUntil ?? null,
    changes: o.changes, dispute: o.dispute ?? null, cancelled: o.cancelled ?? null,
    messages: (Object.hasOwn(c.threads, o.makerId) ? c.threads[o.makerId] : []).length,
    payments: settings(db).provider, ...(o.legacy && { legacy: true }),
  };
}

/** The order a signed-in client or its chosen watchmaker is working on. */
function ownOrder(db, user, id, role) {
  if (role) as(user, role); else signedIn(user);
  const c = findCommission(db, user, id);
  if (!c.order || (user.role === 'maker' && !isChosen(c, user))) fail(user.role === 'maker' ? 403 : 409, user.role === 'maker' ? 'Only the chosen watchmaker can do this' : 'No offer has been accepted yet');
  return c;
}
/** Nothing moves while an order is cancelled or under review. */
function live(c) {
  if (c.order.cancelled) fail(409, 'This order was cancelled');
  if (disputed(c.order)) fail(409, 'This order is paused while Trait looks into it');
}

function readReadings(body) {
  const rate = whole(body?.rate), waterBar = whole(body?.waterBar), reserve = body?.reserve === undefined || body.reserve === '' ? null : whole(body.reserve);
  if (!(rate >= -120 && rate <= 120)) fail(400, 'Enter the accuracy you measured, in seconds a day');
  if (!(waterBar >= 0 && waterBar <= 300)) fail(400, 'Enter the pressure you tested to, in bar (0 if not tested)');
  if (reserve !== null && !(reserve >= 0 && reserve <= 1000)) fail(400, 'Power reserve must be 0 to 1000 hours');
  return { rate, waterBar, ...(reserve !== null && { reserve }) };
}
function readShipping(body, o) {
  const carrier = text(body?.carrier, 60), tracking = text(body?.tracking, 80), insured = minor(whole(body?.insuredValue));
  if (!carrier) fail(400, 'Name the carrier');
  if (!tracking) fail(400, 'Enter the tracking number');
  if (!(Number.isInteger(insured) && insured > 0 && insured < 1e11)) fail(400, 'Enter the value the parcel is insured for');
  return { carrier, tracking, insuredValue: insured, currency: o.currency, signature: body?.signature !== false };
}

/**
 * The watchmaker's work on the current step: a note, photos, and `done` when it is finished.
 * Some steps need more before they can be done: a photo, the test readings, or the shipping details.
 */
export function postStep(db, user, id, body) {
  const c = ownOrder(db, user, id, 'maker');
  live(c);
  const o = c.order, s = STEPS[o.at];
  if (s.kind !== 'work') fail(409, 'It is not your turn yet');
  const notes = text(body?.notes, 1000), finish = body?.done === true;
  const rec = o.steps[s.key] ?? (o.steps[s.key] = {});
  if (!Array.isArray(rec.updates)) rec.updates = [];
  if (rec.updates.length >= RULES.updates && !finish) fail(409, 'This step has many updates already. Mark it done');
  const readings = finish && s.readings ? readReadings(body.readings) : null;
  const shipping = finish && s.shipping ? readShipping(body.shipping, o) : null;
  if (!notes && !finish && !(Array.isArray(body?.photos) && body.photos.length)) fail(400, 'Add a note or a photo');
  const photos = attach(db, user, c, o.makerId, body?.photos);
  const update = { id: uid(), at: now(), notes, photos, ...(readings && { readings }), ...(shipping && { shipping }) };
  if (finish && s.photo && ![...rec.updates.slice(rec.from ?? 0), update].some((u) => u.photos.length)) fail(400, 'Add at least one photo before you mark this done');
  if (notes || photos.length || readings || shipping) rec.updates.push(update);
  event(db, c, finish ? 'step.done' : 'step.update', user, { step: s.key, photos: photos.length, ...(readings && { readings }), ...(shipping && { shipping }) });
  if (finish) {
    rec.doneAt = now();
    rec.by = 'maker';
    if (shipping) o.shipping = { ...shipping, at: now() };
    say(c, s.shipping ? `Shipped with ${shipping.carrier}, tracking ${shipping.tracking}, insured for ${money(shipping.insuredValue, o.currency)}.`
      : s.readings ? `Testing done: ${readings.rate >= 0 ? '+' : ''}${readings.rate} s/day${readings.waterBar ? `, water tested to ${readings.waterBar} bar` : ''}.` : DONE[s.key] ?? `${s.label}.`);
    advance(db, c);
  }
  return view(db, c, user);
}

/** The client approves the step waiting for them, or asks for a change with a note. Approving is what releases money. */
export function reviewStep(db, user, id, body) {
  const c = ownOrder(db, user, id, 'client');
  live(c);
  const o = c.order, s = STEPS[o.at];
  if (s.kind !== 'approve') fail(409, 'There is nothing to approve right now');
  const rec = o.steps[s.key] ?? (o.steps[s.key] = {});
  if (body?.approve === true) {
    rec.doneAt = now();
    rec.by = 'client';
    say(c, DONE[s.key] ?? `${s.label}.`);
    event(db, c, 'step.approved', user, { step: s.key }, ['maker']);
    if (s.release) release(db, c, payment(o, s.release));
    advance(db, c);
    return view(db, c, user);
  }
  const note = text(body?.note, 600);
  if (!note) fail(400, 'Say what should change');
  (rec.asks ?? (rec.asks = [])).push({ note, at: now() });
  // Back to the watchmaker: the same step is open again, and needs a new photo.
  const work = o.steps[s.of];
  delete work.doneAt;
  work.from = work.updates.length;
  o.at = stepIndex(s.of);
  o.since = now();
  if (s.of === 'drawing') o.revision += 1;
  c.status = STEPS[o.at].status;
  say(c, `The client asked for a change to “${STEPS[o.at].label}”: ${note}`);
  event(db, c, 'step.change_asked', user, { step: s.of, note }, ['maker']);
  return view(db, c, user);
}

function deliver(db, c, by) {
  const o = c.order;
  o.steps.delivered = { doneAt: now(), by: by?.role ?? 'system', ...(by ? {} : { auto: true }) };
  const until = new Date(clock());
  until.setMonth(until.getMonth() + (o.terms.warranty || 0));
  o.warrantyUntil = until.toISOString();
  say(c, by ? 'The client confirmed the watch has arrived.' : `Delivery confirmed automatically, ${RULES.autoConfirmDays} days after shipping.`);
  event(db, c, by ? 'delivery.confirmed' : 'delivery.auto_confirmed', by, {}, ['maker', 'client']);
  for (const p of held(o)) release(db, c, p);
  advance(db, c);
}
export function confirmDelivery(db, user, id) {
  const c = ownOrder(db, user, id, 'client');
  live(c);
  if (STEPS[c.order.at].key !== 'delivered') fail(409, 'The watch has not been shipped yet');
  deliver(db, c, user);
  return view(db, c, user);
}

/** What the client is about to pay, checked: the payment provider is given exactly this and nothing from the browser. */
export function checkout(db, user, id, paymentId) {
  const c = ownOrder(db, user, id, 'client');
  live(c);
  const o = c.order, p = o.payments.find((x) => x.id === paymentId);
  if (!p || p.state !== 'due') fail(409, 'Nothing is due for this payment');
  return { orderId: c.id, paymentId: p.id, key: p.key, name: PAYMENT_NAMES[p.key], amount: p.amount, currency: o.currency, title: c.title };
}

/**
 * The payment provider says money arrived. Called by the server (never by a browser) with what was actually paid;
 * the amount and currency must be exactly what was due. Safe to call twice for one payment.
 */
export function recordPaid(db, orderId, paymentId, { amount, currency, ref } = {}) {
  const c = db.commissions.find((x) => x.id === orderId), o = c?.order;
  const p = o?.payments.find((x) => x.id === paymentId);
  if (!p) fail(404, 'Payment not found');
  if (p.state !== 'due') {
    if (p.ref && p.ref === ref) return { ok: true, repeated: true };
    fail(409, 'This payment is not due');
  }
  if (amount !== p.amount || String(currency ?? '').toUpperCase() !== o.currency) {
    event(db, c, 'money.mismatch', null, { payment: p.id, expected: p.amount, got: amount, currency }, ['owner']);
    fail(409, 'The amount paid does not match what is due');
  }
  p.state = 'held';
  p.paidAt = now();
  p.ref = String(ref ?? '');
  entry(o, 'charge', p, p.amount);
  say(c, `${PAYMENT_NAMES[p.key]} paid: ${money(p.amount, o.currency)}. Held by Trait.${settings(db).provider === 'demo' ? ' (Demo payment: no money moved.)' : ''}`);
  event(db, c, 'money.paid', null, { payment: p.id, key: p.key, amount: p.amount, currency: o.currency, ref: p.ref }, ['maker', 'client']);
  if (o.cancelled) refund(db, c, p, p.amount, 'Paid after the order was cancelled');
  else if (disputed(o)) p.frozen = true;
  else paidStep(db, c);
  return { ok: true };
}
/** The payment the order was waiting for has arrived: the step is done and the order moves on. */
function paidStep(db, c) {
  const o = c.order, s = STEPS[o.at], p = s.kind === 'pay' && payment(o, s.pay);
  if (!p || p.state === 'due' || p.state === 'not_due') return;
  o.steps[s.key] = { doneAt: now(), by: 'client' };
  if (!o.shipBy) o.shipBy = new Date(clock() + o.weeks * 7 * DAY).toISOString();
  if (s.release) release(db, c, p);
  advance(db, c);
}

/** Money the ledger has moved that the payment provider has not been told about yet. The server works through these. */
export function moneyOps(db) {
  const ops = [];
  for (const c of db.commissions) {
    const o = c.order;
    if (!o) continue;
    const maker = db.users.find((u) => u.id === o.makerId);
    for (const p of o.payments) {
      const base = { orderId: c.id, paymentId: p.id, key: p.key, currency: o.currency, chargeRef: p.ref ?? '', destination: maker?.payout?.accountId ?? null };
      if (p.refunded > (p.refundSent ?? 0)) ops.push({ ...base, kind: 'refund', amount: p.refunded - (p.refundSent ?? 0), idempotencyKey: `${p.id}:refund:${p.refundSent ?? 0}` });
      const net = p.amount - p.refunded - p.fee;
      const waits = disputed(o) || (Date.parse(p.releasedAt) || 0) + settings(db).payoutHoldDays * DAY > clock();
      if (p.state === 'released' && !p.transferRef && net > 0 && !waits) ops.push({ ...base, kind: 'release', amount: net, idempotencyKey: `${p.id}:release` });
      if (p.state === 'released' && p.transferRef) ops.push({ ...base, kind: 'payout', amount: net, transferRef: p.transferRef, releasedAt: p.releasedAt });
    }
  }
  return ops;
}
/** The provider did it: remember its reference, so it is never asked twice. */
export function confirmOp(db, op, ref) {
  const c = db.commissions.find((x) => x.id === op.orderId), p = c?.order?.payments.find((x) => x.id === op.paymentId);
  if (!p) return;
  if (op.kind === 'refund') p.refundSent = Math.min(p.refunded, (p.refundSent ?? 0) + op.amount);
  if (op.kind === 'release' && p.state === 'released') p.transferRef = String(ref ?? 'sent');
  if (op.kind === 'payout' && p.state === 'released') {
    p.state = 'paid_out';
    p.paidOutAt = now();
    entry(c.order, 'payout', p, op.amount);
  }
  event(db, c, `provider.${op.kind}`, null, { payment: p.id, amount: op.amount, ref: String(ref ?? '') }, op.kind === 'payout' ? ['maker'] : []);
}

// ---------- receipts and statements: plain text a person can keep ----------
const money2 = (amount, currency) => `${currency} ${(amount / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dayOf = (iso) => (iso ? `${new Date(iso).toISOString().slice(0, 16).replace('T', ' ')} UTC` : 'not yet');
const DEMO_LINE = 'DEMO PAYMENT: no money moved. This document shows what a real one would say.';
const STATE_WORDS = { not_due: 'Not due yet', due: 'Due', held: 'Paid, held by Trait', released: 'Released to the watchmaker', paid_out: 'Paid out to the watchmaker', refunded: 'Refunded to the client', void: 'Not taken' };
const person = (db, id) => db.users.find((u) => u.id === id);

/** A receipt for one payment the client has made: {filename, text}. Only that client can ask for it. */
export function receipt(db, user, id, paymentId) {
  as(user, 'client');
  const c = db.commissions.find((x) => x.id === id && x.clientId === user.id && x.order) ?? fail(404, 'Order not found');
  const o = c.order, p = o.payments.find((x) => x.id === paymentId) ?? fail(404, 'Payment not found');
  if (!p.paidAt) fail(409, 'This payment has not been made yet, so there is no receipt');
  const maker = person(db, o.makerId), demo = settings(db).provider === 'demo';
  const number = `R-${String(p.id).replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase()}`;
  const lines = [
    'TRAIT', 'Payment receipt', ...(demo ? ['', DEMO_LINE] : []), '',
    `Receipt number:   ${number}`, `Paid on:          ${dayOf(p.paidAt)}`, `Paid by:          ${user.name}${user.email ? ` <${user.email}>` : ''}`, '',
    `Order:            ${c.title}`, `Order number:     ${c.id}`, `Watchmaker:       ${maker?.workshop || maker?.name || 'Watchmaker'}`, '',
    `Payment:          ${PAYMENT_NAMES[p.key]} (${o.payments.indexOf(p) + 1} of ${o.payments.length})`, `Amount paid:      ${money2(p.amount, o.currency)}`,
    ...(p.refunded ? [`Refunded to you:  ${money2(p.refunded, o.currency)}`] : []), `Order total:      ${money2(o.total, o.currency)}`, `Status now:       ${STATE_WORDS[p.state] ?? p.state}${p.frozen ? ' (frozen by a dispute)' : ''}`,
    ...(p.ref ? [`Reference:        ${p.ref}`] : []), '',
    'You paid Trait, not the watchmaker. Trait holds each payment and releases it to the watchmaker when you approve the step it belongs to.',
    'This receipt is not a tax invoice.',
  ];
  return { filename: `trait-receipt-${number}.txt`, text: `${lines.join('\n')}\n` };
}

/** The watchmaker's payout statement for one order: every payment, Trait's fee, what was paid out and when. Only that watchmaker. */
export function statement(db, user, id) {
  as(user, 'maker');
  const c = db.commissions.find((x) => x.id === id && x.order?.makerId === user.id) ?? fail(404, 'Order not found');
  const o = c.order, m = moneyView(o), demo = settings(db).provider === 'demo';
  const row = (label, value) => `  ${label.padEnd(26)}${value}`;
  const lines = [
    'TRAIT', 'Payout statement', ...(demo ? ['', DEMO_LINE] : []), '',
    `Watchmaker:       ${user.workshop || user.name}${user.email ? ` <${user.email}>` : ''}`, `Order:            ${c.title}`, `Order number:     ${c.id}`,
    `Client:           ${String(person(db, c.clientId)?.name ?? 'Client')}`, `Made on:          ${dayOf(now())}`, `Order total:      ${money2(o.total, o.currency)}`, `Trait’s fee:      ${o.feePercent}% of each payment released to you`, '',
    ...m.payments.flatMap((p) => [
      `${p.name}: ${STATE_WORDS[p.state] ?? p.state}${p.frozen ? ' (frozen by a dispute)' : ''}`,
      row('Paid by the client', `${money2(p.amount, o.currency)}${p.paidAt ? ` on ${dayOf(p.paidAt)}` : ' (not paid)'}`),
      ...(p.refunded ? [row('Refunded to the client', money2(p.refunded, o.currency))] : []),
      ...(['released', 'paid_out'].includes(p.state) ? [row('Released', `${money2(p.amount - p.refunded, o.currency)} on ${dayOf(p.releasedAt)}`), row(`Trait’s fee (${o.feePercent}%)`, `- ${money2(p.fee, o.currency)}`), row('You receive', money2(p.net, o.currency)),
        row('Paid out to you', p.state === 'paid_out' ? dayOf(p.paidOutAt) : `not yet: ${settings(db).payoutHoldDays} days after release`)] : []), '']),
    'Totals', row('Released to you so far', money2(m.released + m.paidOut, o.currency)), row('Trait’s fees', `- ${money2(m.fees, o.currency)}`), row('You receive', money2(m.toMaker, o.currency)),
    row('Of which paid out', money2(m.payments.filter((p) => p.state === 'paid_out').reduce((t, p) => t + p.net, 0), o.currency)), row('Held by Trait now', money2(m.held, o.currency)), row('Refunded to the client', money2(m.refunded, o.currency)), '',
    'This statement is not a tax invoice.',
  ];
  return { filename: `trait-payout-statement-${String(c.id).replace(/[^A-Za-z0-9]/g, '').slice(0, 10)}.txt`, text: `${lines.join('\n')}\n` };
}

// ---------- change orders ----------
/**
 * After the drawing is approved, a change to the watch is a priced change order that both must accept.
 * The client asks in words; the watchmaker prices it (extra cost, extra weeks); the client accepts or declines.
 * An accepted change is added to the final payment.
 */
export function proposeChange(db, user, id, body) {
  const c = ownOrder(db, user, id);
  live(c);
  const o = c.order;
  if (o.at <= stepIndex('drawing_ok')) fail(409, 'The drawing is not approved yet. Ask for the change on the drawing instead');
  const last = payment(o, 'final');
  if (!last || last.state !== 'not_due') fail(409, 'It is too late to change this order');
  if (o.changes.length >= RULES.changes) fail(409, 'This order has had many changes already. Please write to Trait');
  if (o.changes.some((ch) => ch.status === 'asked' || ch.status === 'priced')) fail(409, 'Answer the open change request first');
  const words = text(body?.text, 600);
  if (!words) fail(400, 'Describe the change');
  const change = { id: uid(), by: user.role, text: words, status: 'asked', createdAt: now() };
  if (user.role === 'maker') Object.assign(change, priced(body), { status: 'priced' });
  o.changes.push(change);
  say(c, `${user.role === 'maker' ? 'The watchmaker proposed' : 'The client asked for'} a change: ${words}${change.status === 'priced' ? ` (${money(change.price, o.currency)}, ${weeksOf(change.weeks)} more)` : ''}`);
  event(db, c, 'change.proposed', user, { change: change.id }, [user.role === 'maker' ? 'client' : 'maker']);
  return view(db, c, user);
}
function priced(body) {
  const price = minor(whole(body?.price)), weeks = whole(body?.weeks ?? 0);
  if (!(Number.isInteger(price) && price >= 0 && price < 1e11)) fail(400, 'Enter the extra cost (0 if none)');
  if (!between(weeks, 0, 52)) fail(400, 'Extra weeks must be 0 to 52');
  return { price, weeks };
}
/** The watchmaker prices or declines what the client asked; the client accepts or declines the price; whoever asked may withdraw. */
export function answerChange(db, user, id, changeId, body) {
  const c = ownOrder(db, user, id);
  live(c);
  const o = c.order, change = o.changes.find((ch) => ch.id === changeId) ?? fail(404, 'Change request not found');
  const close = (status, words) => { change.status = status; change.closedAt = now(); say(c, words); };
  if (change.status !== 'asked' && change.status !== 'priced') fail(409, 'This change request is already closed');
  if (body?.withdraw === true && change.by === user.role) close('withdrawn', 'The change request was withdrawn.');
  else if (change.status === 'asked' && user.role === 'maker') {
    if (body?.decline === true) close('declined', 'The watchmaker cannot make this change.');
    else { Object.assign(change, priced(body), { status: 'priced' }); say(c, `The watchmaker priced the change: ${money(change.price, o.currency)}${change.weeks ? ` and ${weeksOf(change.weeks)} more` : ', no extra time'}.`); }
  } else if (change.status === 'priced' && user.role === 'client') {
    if (body?.accept === true) {
      const last = payment(o, 'final');
      if (!last || last.state !== 'not_due') fail(409, 'It is too late to change this order');
      last.amount += change.price;
      o.total += change.price;
      if (o.shipBy && change.weeks) o.shipBy = new Date(Date.parse(o.shipBy) + change.weeks * 7 * DAY).toISOString();
      o.weeks += change.weeks;
      close('accepted', `Change accepted by both: ${money(change.price, o.currency)} added to the final payment${change.weeks ? `, ${weeksOf(change.weeks)} more` : ''}.`);
    } else if (body?.accept === false) close('declined', 'The client declined the change. The order goes on as agreed.');
    else fail(400, 'Accept or decline the change');
  } else fail(403, 'It is not your turn on this change request');
  event(db, c, `change.${change.status}`, user, { change: change.id, price: change.price ?? 0 }, [user.role === 'maker' ? 'client' : 'maker']);
  return view(db, c, user);
}

// ---------- cancelling, disputes ----------
function closeOrder(db, c, by, why, words) {
  const o = c.order;
  for (const p of o.payments) if (p.state === 'not_due' || p.state === 'due') p.state = 'void';
  o.cancelled = { at: now(), by: by.role, reason: why };
  c.status = 'cancelled';
  say(c, words);
  event(db, c, 'order.cancelled', by, { reason: why }, ['client', 'maker', 'owner']);
}
function openCase(db, c, user, kind, why) {
  const o = c.order;
  for (const p of o.payments) recall(db, c, p);
  for (const p of held(o)) p.frozen = true;
  o.dispute = { id: uid(), kind, by: user.role, reason: why, at: now(), status: 'open', frozen: held(o).reduce((sum, p) => sum + p.amount - p.refunded, 0) };
  const who = user.role === 'maker' ? 'The watchmaker' : user.role === 'client' ? 'The client' : 'The payment provider';
  say(c, `${who} ${kind === 'cancel' ? 'asked to cancel' : 'opened a dispute'}: ${why} Trait will look into it. ${o.dispute.frozen ? `${money(o.dispute.frozen, o.currency)} is frozen until it decides.` : 'No money is held right now.'}`);
  event(db, c, 'dispute.opened', user.id ? user : null, { kind, reason: why, frozen: o.dispute.frozen }, ['owner', ...(user.role === 'maker' ? ['client'] : user.role === 'client' ? ['maker'] : ['client', 'maker'])]);
}

/**
 * Cancelling depends on the stage, as both were told before acceptance.
 * Before the drawing is approved it is settled at once: the deposit goes back to the client, less the drawing fee stated
 * in the offer if the client cancels after a drawing was sent. After that, Trait decides by the offer's terms.
 */
export function cancelOrder(db, user, id, reason) {
  const c = ownOrder(db, user, id);
  live(c);
  const o = c.order, why = text(reason, 600);
  if (!why) fail(400, 'Say why you are cancelling');
  if (o.at >= stepIndex('delivered')) fail(409, 'The watch has shipped. Open a dispute instead');
  if (o.at > stepIndex('drawing_ok')) {
    openCase(db, c, user, 'cancel', why);
    return view(db, c, user);
  }
  const deposit = payment(o, 'deposit');
  if (deposit?.state === 'held') {
    const fee = user.role === 'client' && o.steps.drawing?.updates?.length ? Math.min(o.terms.designFee ?? 0, deposit.amount) : 0;
    if (deposit.amount - fee > 0) refund(db, c, deposit, deposit.amount - fee, 'Order cancelled before the drawing was approved');
    if (fee > 0) release(db, c, deposit);
  }
  closeOrder(db, c, user, why, `${user.role === 'maker' ? 'The watchmaker' : 'The client'} cancelled the order: ${why}`);
  return view(db, c, user);
}

/** Either side can ask Trait to step in. Whatever is held is frozen until Trait decides. */
export function openDispute(db, user, id, reason) {
  const c = ownOrder(db, user, id);
  live(c);
  const why = text(reason, 600);
  if (!why) fail(400, 'Say what went wrong');
  openCase(db, c, user, 'dispute', why);
  return view(db, c, user);
}

/** The client's bank is taking a payment back (a chargeback). The order is frozen for Trait, whoever is at fault. */
export function chargeback(db, ref) {
  const c = db.commissions.find((x) => x.order?.payments.some((p) => p.ref && p.ref === ref));
  if (!c || c.order.cancelled || disputed(c.order)) return { ok: Boolean(c) };
  openCase(db, c, { role: 'system' }, 'chargeback', 'The client’s bank is disputing a payment.');
  return { ok: true };
}

// ---------- Trait's own account ----------
const ownerCase = (db, c) => {
  const o = c.order, person = (id) => { const u = db.users.find((x) => x.id === id); return u ? { id: u.id, name: u.name, workshop: u.workshop ?? '', email: u.email ?? '', country: countryCode(u.country) } : null; };
  const quote = c.quotes.find((q) => q.id === c.acceptedQuoteId);
  return copy({
    id: c.id, title: c.title, notes: c.notes, design: c.design, status: c.status, createdAt: c.createdAt, client: person(c.clientId), maker: person(o.makerId),
    quote: quote ? quoteView(quote) : null, order: orderView(db, c), messages: messageList(db, c.threads[o.makerId] ?? [], true),
  });
};

/**
 * Trait approves, turns down or suspends a watchmaker. Approving needs the checklist: identity and workshop at least.
 * Turning down or suspending needs a reason, which the watchmaker reads. The `verified` mark itself is set by the server.
 * @returns {{approve:boolean, state:string}}
 */
export function reviewMaker(db, user, makerId, body) {
  as(user, 'owner');
  const maker = db.users.find((u) => u.id === makerId && u.role === 'maker') ?? fail(404, 'Watchmaker not found');
  if (body?.approve !== false) {
    const ticked = body?.checks && typeof body.checks === 'object' ? body.checks : {};
    const missing = REQUIRED_CHECKS.filter((key) => ticked[key] !== true && !maker.checks?.[key]);
    if (missing.length) fail(400, `Tick what you checked first. Identity and workshop are needed before a watchmaker is verified (missing: ${missing.join(', ')})`);
    const checks = {};
    for (const [key] of CHECKS) if (ticked[key] === true || (ticked[key] === undefined && maker.checks?.[key])) checks[key] = maker.checks?.[key] ?? now();
    maker.checks = checks;
    delete maker.review;
    event(db, null, 'maker.checked', user, { maker: maker.id, checks: Object.keys(checks) });
    return { approve: true, state: 'verified' };
  }
  const reason = text(body?.reason, 300);
  if (!reason) fail(400, 'Write the reason: the watchmaker will read it');
  const state = maker.verified || maker.review?.state === 'suspended' ? 'suspended' : 'rejected';
  maker.review = { state, reason, at: now() };
  if (state === 'suspended') {
    // Clients with an order in progress are told in the order's own conversation.
    for (const c of db.commissions) if (c.order?.makerId === maker.id && !c.order.cancelled && !delivered(c)) say(c, 'Trait has suspended this watchmaker. Payments Trait holds stay protected. The watchmaker can still finish this order; if the work stops, open a dispute.');
  }
  event(db, null, state === 'suspended' ? 'maker.suspended' : 'maker.rejected', user, { maker: maker.id, reason });
  return { approve: false, state };
}

/** Everything Trait must act on: workshops waiting for approval, open disputes, and steps that are late. */
export function ownerOverview(db, user) {
  as(user, 'owner');
  const orders = db.commissions.filter((c) => c.order);
  const row = (c) => ({ id: c.id, title: c.title, status: c.status, next: nextAction(c.order), dispute: c.order.dispute ?? null, money: { currency: c.order.currency, held: moneyView(c.order).held } });
  const makerRow = (u) => ({
    id: u.id, name: u.name, workshop: u.workshop ?? '', email: u.email ?? '', country: countryCode(u.country), about: text(u.bio, 600), createdAt: u.createdAt ?? null,
    checks: Object.keys(u.checks ?? {}), review: u.review ?? null, hasPage: Boolean(u.page),
    activeOrders: orders.filter((c) => c.order.makerId === u.id && !c.order.cancelled && !delivered(c)).length,
  });
  return copy({
    waiting: db.users.filter((u) => u.role === 'maker' && !u.verified && !u.review).map(makerRow),
    rejected: db.users.filter((u) => u.role === 'maker' && !u.verified && u.review?.state === 'rejected').map(makerRow),
    suspended: db.users.filter((u) => u.role === 'maker' && !u.verified && u.review?.state === 'suspended').map(makerRow),
    verified: db.users.filter((u) => u.role === 'maker' && u.verified).map(makerRow),
    checklist: CHECKS.map(([key, label, fact]) => ({ key, label, fact, required: REQUIRED_CHECKS.includes(key) })),
    disputes: orders.filter((c) => disputed(c.order)).map(row),
    late: orders.filter((c) => !c.order.cancelled && !disputed(c.order) && nextAction(c.order).late).map(row),
    orders: orders.length, payments: settings(db).provider, mail: settings(db).mail, feePercent: settings(db).feePercent,
  });
}
export function ownerOrder(db, user, id) {
  as(user, 'owner');
  const c = db.commissions.find((x) => x.id === id && x.order) ?? fail(404, 'Order not found');
  return ownerCase(db, c);
}

/** Trait writes a line into the order's conversation. Both sides read it there, marked as Trait's. */
export function ownerNote(db, user, id, body) {
  as(user, 'owner');
  const c = db.commissions.find((x) => x.id === id && x.order) ?? fail(404, 'Order not found');
  const words = text(body?.text, 1000);
  if (!words) fail(400, 'Write the note first');
  const key = c.order.makerId, list = Object.hasOwn(c.threads, key) ? c.threads[key] : (c.threads[key] = []);
  list.push({ id: uid(), from: 'owner', text: words, createdAt: now() });
  event(db, c, 'owner.note', user, {}, ['client', 'maker']);
  return ownerCase(db, c);
}

/**
 * Trait's decision on a dispute. `continue`: nothing moves and the order goes on. `release`: what is held goes to the
 * watchmaker. `refund`: what is held goes back to the client and the order ends. `split`: `refund` (minor units) goes
 * back to the client, the rest to the watchmaker, and the order ends. Only held money is ever moved here.
 */
export function resolveDispute(db, user, id, body) {
  as(user, 'owner');
  const c = db.commissions.find((x) => x.id === id && x.order) ?? fail(404, 'Order not found');
  const o = c.order;
  if (!disputed(o)) fail(409, 'This order has no open dispute');
  const decision = body?.decision, note = text(body?.note, 600);
  if (!['continue', 'release', 'refund', 'split', 'close'].includes(decision)) fail(400, 'Choose a decision');
  if (!note) fail(400, 'Write the reason for your decision: both sides will read it');
  const frozen = held(o), total = frozen.reduce((sum, p) => sum + p.amount - p.refunded, 0);
  if (!total && decision !== 'continue' && decision !== 'close') fail(409, 'No money is held on this order, so there is nothing to release or refund');
  if (decision === 'close' && total) fail(409, 'Money is held on this order: decide where it goes');
  let back = decision === 'refund' ? total : decision === 'split' ? whole(body.refund) : 0;
  if (decision === 'split' && !(Number.isInteger(back) && back > 0 && back < total)) fail(400, 'For a split, the refund must be more than nothing and less than what is held');
  o.dispute = { ...o.dispute, status: 'resolved', decision, note, refunded: back, resolvedAt: now() };
  say(c, `Trait decided: ${{ continue: 'the order goes on as agreed', release: 'the held payments go to the watchmaker', refund: 'the held payments go back to the client', split: 'the held payments are shared', close: 'the order ends here' }[decision]}. ${note}`);
  event(db, c, 'dispute.resolved', user, { decision, refund: back, note }, ['client', 'maker']);
  for (const p of frozen) {
    delete p.frozen;
    const part = Math.min(back, p.amount - p.refunded);
    if (part > 0) { refund(db, c, p, part, 'Decided by Trait'); back -= part; }
    // If the order goes on, what had already been released before the dispute goes back to the watchmaker.
    if ((decision !== 'continue' || p.recalled) && p.state === 'held') release(db, c, p);
  }
  const ends = decision === 'refund' || decision === 'split' || decision === 'close' || (decision === 'release' && (o.dispute.kind === 'cancel' || body?.close === true));
  if (ends) closeOrder(db, c, user, note, 'The order is closed.');
  else paidStep(db, c); // a payment that arrived while the order was frozen
  return ownerCase(db, c);
}

/**
 * Time passing: the delivery auto-confirm, and one alert to Trait for each step that is late.
 * Run by the server on a timer and by the demo when it loads. Returns true when something changed.
 */
export function sweep(db) {
  let changed = false;
  for (const c of db.commissions) {
    const o = c.order;
    if (!o || o.cancelled || disputed(o)) continue;
    const next = nextAction(o);
    if (!next.late) continue;
    if (next.auto) { deliver(db, c, null); changed = true; continue; }
    const mark = `${next.key}:${o.since}`;
    if (o.alerted === mark) continue;
    o.alerted = mark;
    changed = true;
    event(db, c, 'step.late', null, { step: next.key, actor: next.actor, due: next.due }, ['owner', next.actor].filter(Boolean));
  }
  return changed;
}

// ---------- a watchmaker's past work, shown to clients ----------
function portfolioOf(db, maker) {
  return (Array.isArray(maker?.portfolio) ? maker.portfolio : []).map((item) => {
    const upload = db.uploads.find((u) => u.id === item.id);
    return upload ? { id: item.id, url: uploadUrl(upload), caption: item.caption ?? '' } : null;
  }).filter(Boolean);
}
export function listPortfolio(db, user) {
  as(user, 'maker');
  return copy(portfolioOf(db, user));
}
export function addPortfolio(db, user, body) {
  as(user, 'maker');
  if (!Array.isArray(user.portfolio)) user.portfolio = [];
  if (user.portfolio.length >= RULES.portfolio) fail(409, `You can show up to ${RULES.portfolio} photos. Remove one first`);
  const upload = db.uploads.find((u) => u.ownerId === user.id && !u.at && !u.pf && (u.id === body?.upload || uploadUrl(u) === body?.upload)) ?? fail(400, 'Photo not found. Please add it again');
  upload.pf = user.id;
  user.portfolio.push({ id: upload.id, caption: text(body?.caption, 80) });
  return copy(portfolioOf(db, user));
}
export function removePortfolio(db, user, id) {
  as(user, 'maker');
  const list = Array.isArray(user.portfolio) ? user.portfolio : [];
  if (!list.some((item) => item.id === id)) fail(404, 'Photo not found');
  user.portfolio = list.filter((item) => item.id !== id);
  db.uploads = db.uploads.filter((u) => !(u.id === id && u.ownerId === user.id)); // the server sweeps the file
  return copy(portfolioOf(db, user));
}

// ---------- private threads: one per commission and watchmaker ----------
// Words that usually mean "pay me somewhere else". A message that has them is delivered, with a warning for both readers.
const OFF_PLATFORM = /\b(pay\s?pal|venmo|zelle|cash\s?app|western\s+union|money\s?gram|revolut|wise\s+transfer|wire\s+(?:me|transfer|the)|bank\s+transfer|bank\s+details|iban|swift\s+code|bitcoin|btc|usdt|crypto|pay\s+(?:me\s+)?(?:directly|outside|privately)|off[\s-]?platform)\b|\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,}/i;
export const mentionsOutsidePayment = (words) => OFF_PLATFORM.test(String(words ?? ''));

/** Messages as the two sides read them. What Trait hid from a message is only ever given to Trait (`full`). */
const messageList = (db, list, full = false) => copy(list).map(({ original, ...m }) => ({ ...m, ...(m.photos && { photos: photoList(db, m.photos) }), ...(full && original && { original }) }));
const unreadIn = (c, key, user) => {
  const list = Object.hasOwn(c.threads, key) ? c.threads[key] : [];
  const seen = c.reads?.[`${key}|${user.id}`] ?? 0;
  return list.slice(seen).filter((m) => m.from !== user.role && m.from !== 'system').length; // what a person wrote; system lines show on the order itself
};

function thread(db, user, id, makerId) {
  signedIn(user);
  const c = findCommission(db, user, id);
  if (user.role === 'maker') {
    if (makerId && makerId !== user.id) fail(403, 'This conversation is private');
    return { c, key: user.id, quoted: Boolean(myQuote(c, user)) };
  }
  if (!makerId) fail(400, 'Choose a watchmaker to write to');
  if (!c.quotes.some((q) => q.makerId === makerId) && !hasThread(c, makerId)) fail(404, 'That watchmaker has not made an offer');
  return { c, key: makerId, quoted: true };
}

export function listMessages(db, user, id, makerId) {
  const { c, key } = thread(db, user, id, makerId);
  return messageList(db, Object.hasOwn(c.threads, key) ? c.threads[key] : []);
}

/** Everything in this conversation so far has been seen by the signed-in user. */
export function markRead(db, user, id, makerId) {
  const { c, key } = thread(db, user, id, makerId);
  if (!c.reads || typeof c.reads !== 'object') c.reads = {};
  c.reads[`${key}|${user.id}`] = (Object.hasOwn(c.threads, key) ? c.threads[key] : []).length;
  return { ok: true };
}

/**
 * @param {string} body the words. @param {string[]} [photos] ids of the sender's own uploads, up to RULES.maxPhotos.
 * Before making an offer a watchmaker may ask a few questions; after the award only the chosen one may write.
 */
export function sendMessage(db, user, id, body, makerId, photos) {
  const { c, key, quoted } = thread(db, user, id, makerId);
  const messages = Object.hasOwn(c.threads, key) ? c.threads[key] : [];
  if (!quoted) {
    if (c.status !== 'open') fail(403, 'This commission is closed');
    if (messages.filter((m) => m.from === 'maker').length >= RULES.questions) fail(403, 'Send your offer first, then you can write more to the client');
  }
  // Earlier messages stay readable; new ones pass only between the client and the chosen maker.
  if (c.status !== 'open' && c.quotes.find((q) => q.id === c.acceptedQuoteId)?.makerId !== key) {
    fail(403, 'This commission went to another watchmaker, so the conversation is closed');
  }
  const words = text(body, 2000);
  if (!words && !(Array.isArray(photos) && photos.length)) fail(400, 'Write a message first');
  if (messages.length >= LIMITS.messages) fail(409, 'This conversation is full');
  if (messages.filter((m) => m.from === user.role).length >= LIMITS.messagesPerSender) fail(409, 'You have reached the message limit for this conversation');
  const attached = attach(db, user, c, key, photos);
  // Addresses, links and phone numbers are taken out before the message is delivered. Trait keeps the original.
  const shown = maskContacts(words);
  const flag = mentionsOutsidePayment(words) ? 'outside-payment' : shown !== words ? 'contact' : null;
  const message = { id: uid(), from: user.role, text: shown, createdAt: now(), ...(attached.length && { photos: attached }), ...(flag && { flag }), ...(shown !== words && { original: words }) };
  if (!Object.hasOwn(c.threads, key)) c.threads[key] = messages;
  messages.push(message);
  if (!c.reads || typeof c.reads !== 'object') c.reads = {};
  c.reads[`${key}|${user.id}`] = messages.length;
  event(db, c, flag ? 'message.flagged' : 'message.sent', user, { thread: key, message: message.id }, [user.role === 'maker' ? 'client' : 'maker', ...(flag ? ['owner'] : [])]);
  return messageList(db, [message])[0];
}

// ---------- watchmaker pages: a watchmaker's own story, shown to signed-in clients ----------
// Everything on a page is written by the watchmaker and shown as such. Only Trait's own facts (verified, builds, reviews) are not.
export const TECHNIQUES = ['Hand engraving', 'Guilloché', 'Grand feu enamel', 'Skeletonising', 'Restoration', 'Case making', 'Dial making', 'Hand finishing',
  'Anglage', 'Movement design', 'Complications', 'Gem setting', 'Hand-made hands', 'Heat bluing', 'Regulation'];
export const PAGE = {
  story: 4000, storyMin: 150, headline: 120, city: 60, note: 600, how: 1500, training: 10, honours: 10, techniques: 12, languages: 8, bench: 8, work: 12,
};
const HONOURS = ['award', 'membership', 'press'];
const VIDEO = /^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=[\w-]{6,20}|youtu\.be\/[\w-]{6,20}|vimeo\.com\/\d{6,12})$/;
// A page is not a place for contact details: clients reach a watchmaker through Trait.
// Each finder returns the pieces of the words that are contact details: [{index, text}].
const finder = (pattern, keep = () => true) => (s) => [...s.matchAll(pattern)].filter((m) => keep(m[0], s.slice(Math.max(0, m.index - 24), m.index), s.slice(m.index + m[0].length, m.index + m[0].length + 12))).map((m) => ({ index: m.index, text: m[0] }));
/**
 * A run of digits is a phone number when it is written like one. Reference numbers (311.30.42.30.01.005), sizes, weights,
 * prices, serial and tracking numbers are part of talking about a watch and are left alone.
 */
function isPhone(match, before, after) {
  const digits = match.replace(/\D/g, '');
  if (/[a-z0-9]-?$/i.test(before) || /^[a-z]/i.test(after)) return false; // part of a longer code, such as an order number
  if (/^(?:\+|00)/.test(match.trim())) return digits.length >= 8 && digits.length <= 17;
  if (digits.length < 9 || digits.length > 15) return false;
  if (/(?:\bref(?:erence)?|\bno|\bnr|\bcal(?:ibre|iber)?|\bserial|\bmodel|\border|\btracking|\bpart|\bsku|\bitem|#)[\s.:#]*$/i.test(before)) return false;
  if (/^\s*(?:mm|cm|m|g|kg|bar|atm|hz|vph|bph|a\/h|s|sec|h|hrs?|hours?|days?|weeks?|jewels?|chf|usd|eur|ils|gbp|jpy|€|\$|₪|£|%)(?![a-z])/i.test(after)) return false;
  if (/\d\.\d/.test(match)) return /^0\d(?:\.\d\d){4}$/.test(match) || /^\(?\d{3}\)?[.\s-]\d{3}\.\d{4}$/.test(match); // dotted: only the two usual phone shapes
  if (/^\d{4,}(?:[\s-]\d{4,}){2,}$/.test(match) || /^(?:19|20)\d\d(?:[\s-](?:19|20)\d\d)+$/.test(match)) return false; // years, grouped sizes
  return true;
}
const TLD = 'com|net|org|ch|de|fr|it|uk|io|co|jp|watch|shop|store';
const CONTACT = [
  [finder(/[\w.+-]+@[\w-]+\.[a-z]{2,}/gi), 'an e-mail address'],
  // A bare name.tld counts only when the ending is written as one (all lower or all upper case): "polish it.It will" is a missing space.
  [(s) => [...finder(/\b(?:https?:\/\/|www\.)\S+/gi)(s), ...finder(new RegExp(`\\b[\\w-]+\\.(?:${TLD})\\b`, 'gi'), (m) => { const end = m.slice(m.lastIndexOf('.') + 1); return end === end.toLowerCase() || end === end.toUpperCase(); })(s)], 'a web address'],
  [finder(/(?:\+|\b00)?\(?\d(?:[\s().-]{0,2}\d){6,}/g, isPhone), 'a phone number'],
  [finder(/(?:^|\s)@\w{3,}|\b(?:whats\s?app|telegram|instagram|facebook|wechat|signal me|dm me|call me|e-?mail me)\b/gi), 'a way to reach you outside Trait'],
];
export const HIDDEN = '[hidden by Trait]';
/** The same words with e-mail addresses, web addresses and phone numbers taken out. */
export function maskContacts(words) {
  let s = String(words ?? '');
  for (const [find] of CONTACT.slice(0, 3)) {
    const spans = [];
    for (const hit of find(s).sort((x, y) => x.index - y.index)) {
      const last = spans.at(-1), to = hit.index + hit.text.length;
      if (last && hit.index <= last[1]) last[1] = Math.max(last[1], to); else spans.push([hit.index, to]); // two finds of one address are hidden once
    }
    for (const [from, to] of spans.reverse()) s = s.slice(0, from) + HIDDEN + s.slice(to);
  }
  return s;
}
/** What in these words would take a client off the platform, or null. */
export function contactIn(words) {
  const s = String(words ?? '');
  for (const [find, what] of CONTACT) if (find(s).length) return what;
  return mentionsOutsidePayment(s) ? 'payment outside Trait' : null;
}
const longText = (v, max) => (typeof v === 'string' ? v.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '');
const rows = (v, max, read) => (Array.isArray(v) ? v : []).slice(0, 200).map(read).filter(Boolean).slice(0, max);
const pagePhotoIds = (p) => [p?.portrait, p?.cover, ...(p?.bench ?? []).map((b) => b.id), ...(p?.work ?? []).map((w) => w.id)].filter(Boolean);

/** A watchmaker's page as it is kept: only checked values, only their own photos. Nothing is published here. */
function readPage(db, user, body, before = {}) {
  const b = body && typeof body === 'object' ? body : {};
  const photo = (value) => {
    if (value === undefined || value === null || value === '') return null;
    const id = typeof value === 'object' ? value.id : value;
    const upload = db.uploads.find((u) => u.ownerId === user.id && !u.at && (!u.pf || u.pf === user.id) && (u.id === id || uploadUrl(u) === id));
    return upload ? upload.id : fail(400, 'Photo not found. Please add it again');
  };
  const number = (v, min, max, label) => {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? n : fail(400, `${label} must be ${min} to ${max}`);
  };
  const year = (v) => { const n = number(v, 1900, new Date(clock()).getUTCFullYear(), 'The year'); return n === null ? null : Math.round(n); };
  const page = {
    status: before.status === 'published' ? 'published' : 'draft',
    portrait: photo(b.portrait), cover: photo(b.cover),
    city: text(b.city, PAGE.city), headline: text(b.headline, PAGE.headline), story: longText(b.story, PAGE.story),
    training: rows(b.training, PAGE.training, (t) => { const what = text(t?.text, 160); return what && { text: what, years: text(t?.years, 20) }; }),
    techniques: [...new Set(rows(b.techniques, 40, (t) => text(t, 40)))].slice(0, PAGE.techniques),
    techniquesNote: longText(b.techniquesNote, PAGE.note), inHouse: longText(b.inHouse, PAGE.note), sourced: longText(b.sourced, PAGE.note),
    bench: rows(b.bench, PAGE.bench, (p) => { const id = photo(p?.id ?? p); return id && { id, caption: text(p?.caption, 80) }; }),
    work: rows(b.work, PAGE.work, (w) => { const id = photo(w?.id); return id && { id, title: text(w?.title, 80), year: year(w?.year), text: longText(w?.text, 400), techniques: text(w?.techniques, 120) }; }),
    honours: rows(b.honours, PAGE.honours, (h) => { const what = text(h?.text, 160); return what && { kind: HONOURS.includes(h?.kind) ? h.kind : 'award', text: what, year: year(h?.year) }; }),
    languages: [...new Set(rows(b.languages, 20, (l) => text(l, 30)))].slice(0, PAGE.languages),
    leadMin: number(b.leadMin, 1, 156, 'Lead time in weeks'), leadMax: number(b.leadMax, 1, 156, 'Lead time in weeks'),
    priceMin: number(b.priceMin, 0, 9999999, 'The price'), priceMax: number(b.priceMax, 0, 9999999, 'The price'),
    currency: CURRENCIES.includes(b.currency) ? b.currency : 'EUR',
    how: longText(b.how, PAGE.how), video: text(b.video, 200),
    ...(before.blocked && { blocked: before.blocked }), ...(before.publishedAt && { publishedAt: before.publishedAt }), updatedAt: now(),
  };
  if (page.video && !VIDEO.test(page.video)) fail(400, 'The video must be a YouTube or Vimeo link that starts with https://');
  if (page.leadMin !== null && page.leadMax !== null && page.leadMin > page.leadMax) fail(400, 'The shortest lead time is longer than the longest');
  if (page.priceMin !== null && page.priceMax !== null && page.priceMin > page.priceMax) fail(400, 'The lowest price is above the highest');
  const ids = pagePhotoIds(page);
  if (new Set(ids).size !== ids.length) fail(400, 'A photo is used twice. Please use each photo once');
  return page;
}
const PAGE_TEXTS = [['headline', 'Headline'], ['story', 'My story'], ['techniquesNote', 'Techniques'], ['inHouse', 'Made in-house'], ['sourced', 'Sourced'], ['how', 'How I work with clients'], ['city', 'City']];
/** Where a page gives contact details or asks for payment elsewhere: [{field, label, what}]. */
function pageWarnings(page) {
  const out = [];
  const check = (field, label, words) => { const what = contactIn(words); if (what) out.push({ field, label, what }); };
  for (const [field, label] of PAGE_TEXTS) check(field, label, page[field]);
  page.training.forEach((t) => check('training', 'Training and experience', t.text));
  page.honours.forEach((h) => check('honours', 'Awards, memberships and press', h.text));
  page.bench.forEach((p) => check('bench', 'Workshop photos', p.caption));
  page.work.forEach((w) => check('work', 'Past work', `${w.title} ${w.text} ${w.techniques}`));
  return out.filter((w, i) => out.findIndex((x) => x.field === w.field) === i);
}
/** What is still missing before a page may be published. */
function pageMissing(user, page) {
  return [
    !countryCode(user.country) && 'your country',
    page.story.length < PAGE.storyMin && `your story (at least ${PAGE.storyMin} characters, a few sentences)`,
    !page.portrait && 'your portrait: a photo of you',
    !(page.cover || page.bench.length) && 'a photo of your workshop',
  ].filter(Boolean);
}
/** How complete a page is, with a plain prompt for each thing still to add. */
function pageProgress(page) {
  // The page is about the person and the workshop: the portrait and the workshop photo come first. Past work is optional and is not counted.
  const checks = [
    [page.portrait, 'Add a portrait: clients trust faces.'], [page.cover, 'Add a photo of your workshop.'],
    [page.story.length >= PAGE.storyMin, 'Tell your story: how you came to watchmaking.'], [page.bench.length, 'Show your bench and tools, and you at work.'],
    [page.headline, 'Write one line about yourself.'], [page.city, 'Add your city.'], [page.training.length, 'Add where you trained and worked.'],
    [page.techniques.length, 'Choose your techniques.'], [page.how, 'Say how you work with clients.'], [page.languages.length, 'Add the languages you speak.'],
    [page.leadMin !== null || page.leadMax !== null, 'Give your usual lead time.'], [page.priceMin !== null || page.priceMax !== null, 'Give your usual price range.'],
  ];
  const percent = Math.round(checks.filter(([ok]) => ok).length / checks.length * 100);
  // Without a portrait a page is never complete, whatever else it has.
  return { percent: page.portrait ? percent : Math.min(percent, 90), complete: percent === 100 && Boolean(page.portrait), prompts: checks.filter(([ok]) => !ok).map(([, prompt]) => prompt) };
}
const EMPTY_PAGE = () => readPage({ uploads: [] }, { id: '' }, {});
const pageOf = (u) => (u?.page && typeof u.page === 'object' ? { ...EMPTY_PAGE(), ...u.page } : null);
/** Neutral line drawings that stand where an example watchmaker has no photograph: never a watch, never a person. */
export const PLACEHOLDERS = ['bench', 'tools', 'room'];
/** A photo on a page: a stored upload, or (demo watchmakers only) one of the site's own drawings or a neutral placeholder. */
const pagePhoto = (db, id) => {
  if (id && typeof id === 'object') return id.art ? { art: id.art } : PLACEHOLDERS.includes(id.ph) ? { ph: id.ph } : null;
  const upload = db.uploads.find((u) => u.id === id);
  return upload ? { id: upload.id, url: uploadUrl(upload) } : null;
};
function pageContent(db, page) {
  return {
    ...page, portrait: pagePhoto(db, page.portrait), cover: pagePhoto(db, page.cover),
    bench: page.bench.map((p) => ({ ...p, photo: pagePhoto(db, p.ph ? p : p.id) })).filter((p) => p.photo),
    work: page.work.map((w) => ({ ...w, photo: pagePhoto(db, w.art ? w : w.id) })).filter((w) => w.photo),
  };
}
/** Clients see a page when it is published, not taken down, and the watchmaker is verified (in the demo nobody is checked). */
// ---------- the gallery: a watchmaker's own designs, shown to everybody once Trait has approved them ----------
export const GALLERY = { perMaker: 24, photos: 4, title: 60, text: 400 };
const PIECE_STATES = { pending: 'Waiting for Trait to approve', approved: 'Shown in the gallery', rejected: 'Not approved', unpublished: 'Taken out by you' };
/** Pieces anybody may see: approved, and by a watchmaker who is verified now. */
const shownPieces = (db) => (db.gallery ?? []).filter((g) => g.state === 'approved' && isVerified(db, db.users.find((u) => u.id === g.makerId)));
/** One piece as the public reads it. Never an e-mail address, never anything of the watchmaker's that is not on their page. */
function pieceView(db, g) {
  const m = db.users.find((u) => u.id === g.makerId), page = pageVisible(db, m) ? m.page : null;
  const portrait = page?.portrait ? db.uploads.find((u) => u.id === page.portrait) : null;
  return {
    id: g.id, title: g.title, text: g.text, price: g.price, currency: g.currency, weeks: g.weeks, design: g.design ? copy(g.design) : null, photos: photoList(db, g.photos), ...(g.example && { example: true }),
    maker: { id: m.id, name: m.name, workshop: m.workshop ?? '', city: page?.city ?? '', country: countryCode(m.country), portrait: portrait ? { id: portrait.id, url: uploadUrl(portrait) } : null, hasPage: Boolean(page), ...(db.openMakers === true && { demo: true }) },
  };
}
const ownPieceView = (db, g) => ({ ...pieceView(db, g), state: g.state, stateWords: PIECE_STATES[g.state], note: g.note ?? '', createdAt: g.createdAt, updatedAt: g.updatedAt });
/** The public gallery of watchmakers' own designs, newest first. No sign-in is needed. */
export const publicGallery = (db) => shownPieces(db).map((g) => pieceView(db, g));
export const galleryPiece = (db, id) => { const g = shownPieces(db).find((x) => x.id === id) ?? fail(404, 'This design is not in the gallery'); return pieceView(db, g); };
/** The watchmaker's own list: every piece with where it stands, how many more fit, and whether new ones wait for approval. */
export function myGallery(db, user) {
  as(user, 'maker');
  const mine = db.gallery.filter((g) => g.makerId === user.id);
  return { pieces: mine.map((g) => ownPieceView(db, g)), limit: GALLERY.perMaker, left: Math.max(0, GALLERY.perMaker - mine.length), needsApproval: settings(db).galleryAuto !== true, verified: isVerified(db, user) };
}
/**
 * A verified watchmaker adds a design to the gallery, or changes one of theirs. It costs nothing.
 * A piece is a studio design (drawn and checked like any other), their own photographs of a watch they made, or both.
 * A new or changed piece waits for Trait unless the server is set to show them at once.
 */
export function saveGalleryPiece(db, user, body) {
  as(user, 'maker');
  assertVerified(db, user);
  const existing = body?.id ? db.gallery.find((g) => g.id === body.id && g.makerId === user.id) ?? fail(404, 'Design not found') : null;
  if (!existing && db.gallery.filter((g) => g.makerId === user.id).length >= GALLERY.perMaker) fail(409, `You can show ${GALLERY.perMaker} designs. Remove one first`);
  const title = text(body?.title, GALLERY.title), words = text(body?.text, GALLERY.text);
  if (title.length < 3 || PLACEHOLDER_NAMES.test(title)) fail(400, 'Give the design a name of its own');
  for (const [label, value] of [['name', title], ['description', words]]) if (contactIn(value)) fail(400, `Leave contact details out of the ${label}: clients reach you through Trait`);
  let design = null;
  if (body.design !== undefined && body.design !== null) {
    if (typeof body.design !== 'object') fail(400, 'Invalid design');
    design = normalize(body.design);
    const errors = validate(design).filter((i) => i.level === 'error');
    if (errors.length) fail(422, `This design cannot be made: ${errors[0].message}`);
  }
  const ids = Array.isArray(body.photos) ? [...new Set(body.photos.map((x) => String(x?.id ?? x)))] : [];
  if (ids.length > GALLERY.photos) fail(400, `At most ${GALLERY.photos} photographs`);
  const photos = ids.map((id) => db.uploads.find((u) => u.ownerId === user.id && !u.at && !u.pf && (!u.gp || u.gp === user.id) && (u.id === id || uploadUrl(u) === id)) ?? fail(400, 'Photo not found. Please add it again'));
  if (!design && !photos.length) fail(400, 'Add a design from the studio, or at least one photograph of the watch');
  const price = Number(body.price), weeks = whole(body.weeks), currency = ['USD', 'EUR', 'CHF', 'ILS'].includes(body.currency) ? body.currency : 'USD';
  if (!Number.isFinite(price) || price <= 0 || price > 1e7) fail(400, 'Give your indicative price');
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 260) fail(400, 'Give your lead time in weeks');
  const at = now(), state = settings(db).galleryAuto === true ? 'approved' : 'pending';
  const fields = { title, text: words, price: Math.round(price * 100) / 100, currency, weeks, design, photos: photos.map((u) => u.id), state, updatedAt: at };
  const g = existing ? Object.assign(existing, fields) : { id: uid(), makerId: user.id, createdAt: at, ...fields };
  delete g.note;
  if (!existing) db.gallery.unshift(g);
  for (const u of photos) u.gp = user.id;
  event(db, null, existing ? 'gallery.changed' : 'gallery.added', user, { piece: g.id, state }, state === 'pending' ? ['owner'] : []);
  return ownPieceView(db, g);
}
/** The watchmaker takes a piece out of the gallery, puts it back (it waits for approval again), or removes it for good. */
export function setGalleryPiece(db, user, id, action) {
  as(user, 'maker');
  const g = db.gallery.find((x) => x.id === id && x.makerId === user.id) ?? fail(404, 'Design not found');
  if (action === 'remove') {
    db.gallery = db.gallery.filter((x) => x !== g);
    for (const u of db.uploads) if (g.photos.includes(u.id) && !db.gallery.some((x) => x.photos.includes(u.id))) delete u.gp;
    event(db, null, 'gallery.removed', user, { piece: g.id });
    return myGallery(db, user);
  }
  if (action === 'unpublish') g.state = 'unpublished';
  else if (action === 'publish') { assertVerified(db, user); if (g.state === 'unpublished' || g.state === 'rejected') g.state = settings(db).galleryAuto === true ? 'approved' : 'pending'; }
  else fail(400, 'Unknown action');
  g.updatedAt = now();
  event(db, null, `gallery.${action}`, user, { piece: g.id, state: g.state });
  return myGallery(db, user);
}
/** Trait's list: what waits for approval first, then everything else. */
export function ownerGallery(db, user) {
  as(user, 'owner');
  const order = { pending: 0, approved: 1, rejected: 2, unpublished: 3 };
  return { needsApproval: settings(db).galleryAuto !== true, pieces: [...db.gallery].sort((a, b) => order[a.state] - order[b.state]).map((g) => ({ ...ownPieceView(db, g), makerVerified: isVerified(db, db.users.find((u) => u.id === g.makerId)) })) };
}
/** Trait approves a piece, or turns it down with a reason the watchmaker reads. */
export function reviewGalleryPiece(db, user, id, body) {
  as(user, 'owner');
  const g = db.gallery.find((x) => x.id === id) ?? fail(404, 'Design not found');
  if (body?.approve === false) {
    const reason = text(body.reason, 300);
    if (!reason) fail(400, 'Write the reason: the watchmaker will read it');
    g.state = 'rejected'; g.note = reason;
  } else { g.state = 'approved'; g.approvedAt = now(); delete g.note; }
  event(db, null, g.state === 'approved' ? 'gallery.approved' : 'gallery.rejected', user, { piece: g.id, maker: g.makerId });
  return ownerGallery(db, user);
}

const pageVisible = (db, maker) => Boolean(maker?.role === 'maker' && maker.page?.status === 'published' && !maker.page.blocked && isVerified(db, maker));

/** The watchmaker's own page, for the builder: the draft, what is missing, and how complete it is. */
export function myPage(db, user) {
  as(user, 'maker');
  const page = pageOf(user) ?? EMPTY_PAGE();
  return copy({
    page: pageContent(db, page), ...pageProgress(page), missing: pageMissing(user, page), warnings: pageWarnings(page),
    published: page.status === 'published', blocked: page.blocked ?? null, verified: isVerified(db, user), exists: Boolean(user.page),
  });
}
/**
 * Keep the page. `publish: true` publishes it, `publish: false` takes it back to a draft; left out, its state stays.
 * A page that names contact details or payment elsewhere is kept, with warnings, but cannot be published.
 */
export function savePage(db, user, body) {
  as(user, 'maker');
  const before = pageOf(user) ?? {};
  const page = readPage(db, user, body?.page, before);
  const warnings = pageWarnings(page), missing = pageMissing(user, page);
  if (body?.publish === true) {
    if (page.blocked) fail(403, 'Trait has taken this page down. Write to Trait to have it looked at again');
    if (missing.length) fail(400, `Before publishing, add ${missing.join(', ')}`);
    if (warnings.length) fail(400, `Please take out ${warnings[0].what} (${warnings[0].label}). Clients reach you through Trait`);
    if (page.status !== 'published') { page.status = 'published'; page.publishedAt = now(); event(db, null, 'page.published', user, { maker: user.id }); }
  } else if (body?.publish === false && page.status === 'published') {
    page.status = 'draft';
    event(db, null, 'page.unpublished', user, { maker: user.id });
  }
  // Photos the page shows are tied to it; ones it no longer shows are dropped (the server sweeps the files).
  const keep = new Set([...pagePhotoIds(page), ...(Array.isArray(user.portfolio) ? user.portfolio.map((p) => p.id) : [])]);
  for (const id of pagePhotoIds(page)) db.uploads.find((u) => u.id === id).pf = user.id;
  const dropped = new Set(pagePhotoIds(before).filter((id) => typeof id === 'string' && !keep.has(id)));
  if (dropped.size) db.uploads = db.uploads.filter((u) => !(dropped.has(u.id) && u.ownerId === user.id));
  user.page = page;
  return myPage(db, user);
}

const delivered = (c) => Boolean(c.order) && !c.order.cancelled && STEPS[c.order.at]?.key === 'warranty';
const reviewView = (db, c, all = false) => {
  const r = c.order?.review;
  if (!r || (r.hidden && !all)) return null;
  const client = db.users.find((u) => u.id === c.clientId);
  return { id: c.id, rating: r.rating, text: r.text, at: r.at, by: String(client?.name ?? 'Client').split(/\s+/)[0], reply: r.reply ?? null, ...(r.hidden && { hidden: true }) };
};
/** What Trait itself knows about a watchmaker: builds through Trait and reviews by clients whose watch was delivered. */
function trackRecord(db, maker) {
  const mine = db.commissions.filter((c) => c.order?.makerId === maker.id);
  const reviews = mine.map((c) => reviewView(db, c)).filter(Boolean).sort((a, b) => b.at.localeCompare(a.at));
  return {
    builds: mine.filter(delivered).length, active: mine.filter((c) => !c.order.cancelled && !delivered(c)).length, reviews,
    rating: reviews.length ? Math.round(reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length * 10) / 10 : null,
  };
}
const makerHead = (db, u) => ({
  id: u.id, name: u.name, workshop: u.workshop ?? '', country: countryCode(u.country), verified: Boolean(u.verified) && db.openMakers !== true,
  ...(db.openMakers === true && { open: true }), years: Number.isInteger(u.years) ? u.years : null, availability: availability(u), checks: checksOf(db, u),
});
/**
 * A watchmaker's page as others read it. Clients: only a published page of a verified watchmaker. The watchmaker: their own,
 * draft or not (the preview). Trait: any. Other watchmakers: never.
 */
export function makerPage(db, user, makerId) {
  signedIn(user);
  const maker = db.users.find((u) => u.id === makerId && u.role === 'maker');
  const page = pageOf(maker);
  const allowed = maker && page && (user.id === maker.id || user.role === 'owner' || (user.role === 'client' && pageVisible(db, maker)));
  if (!allowed) fail(404, 'This watchmaker has no page yet');
  return copy({ ...makerHead(db, maker), bio: text(maker.bio, 600), page: pageContent(db, page), ...trackRecord(db, maker), live: pageVisible(db, maker), gallery: shownPieces(db).filter((g) => g.makerId === maker.id).map((g) => pieceView(db, g)) });
}
/** The directory, for signed-in clients (and Trait): verified watchmakers with a published page. */
export function listMakers(db, user, filter = {}) {
  signedIn(user);
  if (user.role !== 'client' && user.role !== 'owner') fail(403, 'The directory is for clients');
  const country = countryCode(text(filter.country, 60)), technique = text(filter.technique, 40).toLowerCase();
  return copy(db.users.filter((u) => pageVisible(db, u)).map((u) => {
    const page = pageContent(db, pageOf(u)), record = trackRecord(db, u);
    // A card is about the person: the portrait, and one line in their own words. Never a picture of a watch.
    const line = page.headline || (page.story.split(/(?<=[.!?])\s/)[0] ?? '').slice(0, 160);
    return { ...makerHead(db, u), city: page.city, headline: page.headline, line, portrait: page.portrait, cover: page.cover ?? null,
      techniques: page.techniques, builds: record.builds, rating: record.rating, reviews: record.reviews.length };
  }).filter((m) => (!country || m.country === country) && (!technique || m.techniques.some((t) => t.toLowerCase() === technique)))
    .sort((a, b) => b.reviews - a.reviews || b.builds - a.builds || (a.workshop || a.name).localeCompare(b.workshop || b.name)));
}

/** A client's review of the watchmaker, once, and only after the watch was delivered. */
export function leaveReview(db, user, id, body) {
  as(user, 'client');
  const c = db.commissions.find((x) => x.id === id && x.clientId === user.id) ?? fail(404, 'Order not found');
  if (!delivered(c)) fail(409, 'You can leave a review once your watch is delivered');
  if (c.order.review) fail(409, 'You have already reviewed this order');
  const rating = Number(body?.rating), words = longText(body?.text, 600);
  if (!(Number.isInteger(rating) && rating >= 1 && rating <= 5)) fail(400, 'Choose 1 to 5 stars');
  if (words.length < 10) fail(400, 'Please write a sentence or two');
  if (contactIn(words)) fail(400, `Please leave out ${contactIn(words)}`);
  c.order.review = { rating, text: words, at: now() };
  say(c, `The client left a review: ${rating} of 5.`);
  event(db, c, 'review.left', user, { rating }, ['maker']);
  return view(db, c, user);
}
/** The watchmaker may answer a review once. */
export function replyReview(db, user, id, body) {
  as(user, 'maker');
  const c = db.commissions.find((x) => x.id === id && x.order?.makerId === user.id) ?? fail(404, 'Order not found');
  const r = c.order.review ?? fail(409, 'There is no review to answer yet');
  if (r.reply) fail(409, 'You have already answered this review');
  const words = longText(body?.text, 600);
  if (words.length < 2) fail(400, 'Write your answer first');
  if (contactIn(words)) fail(400, `Please leave out ${contactIn(words)}`);
  r.reply = { text: words, at: now() };
  event(db, c, 'review.answered', user, {}, ['client']);
  return view(db, c, user);
}
/** Trait hides an abusive review, or shows it again. It stays on the order for both parties. */
export function hideReview(db, user, id, hidden = true) {
  as(user, 'owner');
  const c = db.commissions.find((x) => x.id === id && x.order?.review) ?? fail(404, 'Review not found');
  if (hidden) c.order.review.hidden = true; else delete c.order.review.hidden;
  event(db, c, hidden ? 'review.hidden' : 'review.shown', user);
  return ownerPages(db, user);
}
/** Trait takes a page down (`blocked: true`, with a reason the watchmaker reads) or lets it be published again. */
export function blockPage(db, user, makerId, body) {
  as(user, 'owner');
  const maker = db.users.find((u) => u.id === makerId && u.role === 'maker' && u.page) ?? fail(404, 'This watchmaker has no page');
  if (body?.blocked === false) delete maker.page.blocked;
  else { maker.page.blocked = { at: now(), note: text(body?.note, 300) || 'It does not meet Trait’s rules.' }; maker.page.status = 'draft'; }
  event(db, null, body?.blocked === false ? 'page.allowed' : 'page.taken_down', user, { maker: maker.id });
  return ownerPages(db, user);
}
/** Pages and reviews, for Trait. */
export function ownerPages(db, user) {
  as(user, 'owner');
  return copy({
    pages: db.users.filter((u) => u.role === 'maker' && u.page).map((u) => ({ id: u.id, name: u.name, workshop: u.workshop ?? '', status: u.page.status, blocked: u.page.blocked ?? null, verified: isVerified(db, u), warnings: pageWarnings(pageOf(u)).length })),
    reviews: db.commissions.filter((c) => c.order?.review).map((c) => ({ ...reviewView(db, c, true), title: c.title, maker: db.users.find((u) => u.id === c.order.makerId)?.workshop ?? '' })),
  });
}
