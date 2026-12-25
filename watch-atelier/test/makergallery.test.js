// Watchmakers' own designs in the public gallery: who may add, what Trait approves, what the public is told,
// a direct order that goes to one watchmaker only, and the credit that stays with a design made from theirs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import * as market from '../public/js/market.js';
import { seedDemoMakers } from '../public/js/demomakers.js';
import { validate } from '../public/js/engine.js';

const PIECE = { title: 'Harbour Night', text: 'Deep blue, engraved by hand.', price: 7600, currency: 'EUR', weeks: 22, design: { caseDiameter: 40 } };
const OFFER = { price: 7600, weeks: 22, currency: 'EUR', quality: 'fine', notes: '', confirmed: true };
const status = (fn) => { try { fn(); return 200; } catch (e) { if (!(e instanceof market.MarketError)) throw e; return e.status; } };

function world({ galleryAuto = false } = {}) {
  const db = market.prepare({});
  Object.defineProperty(db, 'config', { value: { feePercent: 10, payoutHoldDays: 0, provider: 'demo', galleryAuto } });
  const add = (role, name, extra = {}) => { const u = { id: market.uid(), role, name, email: `${name.toLowerCase()}@example.com`, verified: role === 'maker', country: role === 'maker' ? 'CH' : '', workshop: role === 'maker' ? `${name} & Co` : '', ...extra }; db.users.push(u); return u; };
  const w = { db, client: add('client', 'Noa'), maker: add('maker', 'Avi'), other: add('maker', 'Ben'), fresh: add('maker', 'Gil', { verified: false }), owner: add('owner', 'Trait') };
  let n = 0;
  w.photo = (user) => market.addUpload(db, user, { id: `up${++n}`, mime: 'image/jpeg', size: 8 }).id;
  return w;
}

test('only a verified watchmaker adds a design, with a design or a photograph, a price and a lead time; 24 at most', () => {
  const w = world();
  for (const who of [w.client, w.owner]) assert.equal(status(() => market.saveGalleryPiece(w.db, who, PIECE)), 403);
  assert.equal(status(() => market.saveGalleryPiece(w.db, w.fresh, PIECE)), 403, 'not before Trait has verified the workshop');
  const bad = [{ title: '' }, { title: 'Untitled' }, { price: 0 }, { price: 'lots' }, { weeks: 0 }, { weeks: 1.5 }, { design: null }, { design: 'x' }, { text: 'Write to me at avi@example.com' }, { title: 'Call +41 79 555 12 34' }, { photos: ['nope'], design: null }];
  for (const patch of bad) assert.equal(status(() => market.saveGalleryPiece(w.db, w.maker, { ...PIECE, ...patch })), 400, JSON.stringify(patch));
  assert.equal(status(() => market.saveGalleryPiece(w.db, w.maker, { ...PIECE, design: null, photos: [w.photo(w.other)] })), 400, 'not with another watchmaker’s photograph');
  assert.equal(w.db.gallery.length, 0);
  const drawn = market.saveGalleryPiece(w.db, w.maker, PIECE);
  assert.deepEqual([drawn.state, drawn.design.caseDiameter, drawn.photos.length, drawn.price, drawn.weeks], ['pending', 40, 0, 7600, 22]);
  const shot = market.saveGalleryPiece(w.db, w.maker, { ...PIECE, title: 'A watch I made', design: null, photos: [w.photo(w.maker)] });
  assert.deepEqual([shot.design, shot.photos.length], [null, 1], 'photographs alone are enough');
  for (let i = 0; i < market.GALLERY.perMaker - 2; i += 1) market.saveGalleryPiece(w.db, w.maker, { ...PIECE, title: `Piece number ${i}` });
  assert.equal(status(() => market.saveGalleryPiece(w.db, w.maker, { ...PIECE, title: 'One too many' })), 409);
  assert.deepEqual([market.myGallery(w.db, w.maker).left, market.myGallery(w.db, w.maker).needsApproval], [0, true]);
  assert.equal(market.saveGalleryPiece(w.db, w.maker, { ...PIECE, id: drawn.id, title: 'Harbour Night II' }).title, 'Harbour Night II', 'changing one is not adding one');
  assert.equal(status(() => market.saveGalleryPiece(w.db, w.other, { ...PIECE, id: drawn.id })), 404, 'never another watchmaker’s');
});

test('nothing is public until Trait approves it; a change waits again; the watchmaker can take it out; a switch shows new ones at once', () => {
  const w = world();
  const g = market.saveGalleryPiece(w.db, w.maker, PIECE);
  assert.deepEqual(market.publicGallery(w.db), []);
  assert.equal(status(() => market.galleryPiece(w.db, g.id)), 404);
  for (const who of [w.client, w.maker]) assert.equal(status(() => market.reviewGalleryPiece(w.db, who, g.id, { approve: true })), 403);
  assert.equal(status(() => market.ownerGallery(w.db, w.maker)), 403);
  assert.equal(status(() => market.reviewGalleryPiece(w.db, w.owner, g.id, { approve: false })), 400, 'a refusal needs a reason');
  market.reviewGalleryPiece(w.db, w.owner, g.id, { approve: false, reason: 'This is a photograph of another brand’s watch.' });
  assert.deepEqual([market.myGallery(w.db, w.maker).pieces[0].state, market.myGallery(w.db, w.maker).pieces[0].note], ['rejected', 'This is a photograph of another brand’s watch.']);
  assert.equal(market.ownerGallery(w.db, w.owner).pieces[0].state, 'rejected');
  market.reviewGalleryPiece(w.db, w.owner, g.id, { approve: true });
  assert.deepEqual(market.publicGallery(w.db).map((p) => p.title), ['Harbour Night']);
  // Changed: it waits again. Taken out and shown again: it waits again.
  market.saveGalleryPiece(w.db, w.maker, { ...PIECE, id: g.id, text: 'New words.' });
  assert.equal(market.publicGallery(w.db).length, 0);
  market.reviewGalleryPiece(w.db, w.owner, g.id, { approve: true });
  market.setGalleryPiece(w.db, w.maker, g.id, 'unpublish');
  assert.equal(market.publicGallery(w.db).length, 0);
  assert.equal(status(() => market.setGalleryPiece(w.db, w.other, g.id, 'publish')), 404);
  assert.equal(market.setGalleryPiece(w.db, w.maker, g.id, 'publish').pieces[0].state, 'pending');
  market.reviewGalleryPiece(w.db, w.owner, g.id, { approve: true });
  // A watchmaker who is no longer verified is not shown, and is shown again when verified again.
  w.maker.verified = false;
  assert.equal(market.publicGallery(w.db).length, 0);
  w.maker.verified = true;
  assert.equal(market.publicGallery(w.db).length, 1);
  assert.equal(market.setGalleryPiece(w.db, w.maker, g.id, 'remove').pieces.length, 0);
  assert.ok(w.db.audit.some((e) => e.type === 'gallery.added' && e.notify?.includes('owner')) && w.db.audit.some((e) => e.type === 'gallery.approved'));
  // The switch.
  const open = world({ galleryAuto: true });
  assert.equal(market.saveGalleryPiece(open.db, open.maker, PIECE).state, 'approved');
  assert.deepEqual([market.publicGallery(open.db).length, market.myGallery(open.db, open.maker).needsApproval], [1, false]);
});

test('the public reads the watchmaker’s name, place and portrait with each design, and never an e-mail address', () => {
  const w = world();
  const portrait = w.photo(w.maker), cover = w.photo(w.maker), shot = w.photo(w.maker), hidden = w.photo(w.maker);
  market.savePage(w.db, w.maker, { page: { portrait, cover, story: 'I have made watches at this bench for twenty years, one at a time, from the first sketch to the last screw. Each one takes me about five months, and I make every dial myself.', city: 'Bienne' }, publish: true });
  const g = market.saveGalleryPiece(w.db, w.maker, { ...PIECE, photos: [shot] });
  assert.equal(market.publicUpload(w.db, shot), null, 'a photograph is private until the piece is approved');
  assert.equal(status(() => market.getUpload(w.db, null, shot)), 401);
  market.reviewGalleryPiece(w.db, w.owner, g.id, { approve: true });
  const [p] = market.publicGallery(w.db);
  assert.deepEqual(Object.keys(p).sort(), ['currency', 'design', 'id', 'maker', 'photos', 'price', 'text', 'title', 'weeks']);
  assert.deepEqual([p.maker.name, p.maker.workshop, p.maker.city, p.maker.country, p.maker.portrait.id, p.maker.hasPage], ['Avi', 'Avi & Co', 'Bienne', 'CH', portrait, true]);
  assert.ok(!JSON.stringify(market.publicGallery(w.db)).includes('example.com'), 'no e-mail address');
  assert.deepEqual(market.galleryPiece(w.db, g.id), p);
  // Anybody, signed in or not, can load the photograph and the portrait; nothing else of the watchmaker's.
  for (const id of [shot, portrait]) assert.equal(market.getUpload(w.db, null, id).id, id);
  for (const id of [cover, hidden]) assert.equal(status(() => market.getUpload(w.db, null, id)), 401);
  assert.equal(status(() => market.getUpload(w.db, w.other, hidden)), 404);
  // The profile page lists their gallery designs.
  assert.deepEqual(market.makerPage(w.db, w.client, w.maker.id).gallery.map((x) => x.id), [g.id]);
  market.setGalleryPiece(w.db, w.maker, g.id, 'unpublish');
  assert.equal(status(() => market.getUpload(w.db, null, shot)), 401, 'taken out: private again');
});

test('ordering from a gallery design goes to that watchmaker alone, through the normal offer and payment steps', () => {
  const w = world();
  const g = market.saveGalleryPiece(w.db, w.maker, PIECE);
  assert.equal(status(() => market.createCommission(w.db, w.client, { title: 'Mine', design: PIECE.design, invite: w.maker.id, only: true, piece: g.id })), 400, 'not from a design that is not shown');
  market.reviewGalleryPiece(w.db, w.owner, g.id, { approve: true });
  const changed = { caseDiameter: 38 }; // the visitor changed it first: the changed design is what is sent
  const c = market.createCommission(w.db, w.client, { title: 'Harbour Night for me', design: changed, invite: w.maker.id, only: true, piece: g.id });
  assert.deepEqual([c.direct, c.invited, c.basedOn.maker, c.basedOn.title, c.design.caseDiameter], [true, 'Avi & Co', 'Avi & Co', 'Harbour Night', 38]);
  // Only he sees it, though the other watchmaker is in the same country.
  assert.deepEqual(market.listCommissions(w.db, w.maker).map((x) => [x.id, x.direct, x.askedForYou]), [[c.id, true, true]]);
  assert.deepEqual(market.listCommissions(w.db, w.other), []);
  assert.equal(status(() => market.getCommission(w.db, w.other, c.id)), 404);
  assert.equal(status(() => market.quoteCommission(w.db, w.other, c.id, OFFER)), 404);
  assert.equal(status(() => market.sendMessage(w.db, w.other, c.id, 'May I?')), 404);
  // He answers with a firm offer; the client accepts; the usual three payments follow.
  const q = market.quoteCommission(w.db, w.maker, c.id, OFFER);
  const order = market.acceptQuote(w.db, w.client, c.id, q.id).order;
  assert.deepEqual([order.step, order.money.payments.map((p) => p.amount)], ['deposit', [228000, 304000, 228000]]);
  assert.equal(market.getCommission(w.db, w.maker, c.id).basedOn.title, 'Harbour Night');
  // "Also ask other watchmakers": the same request without `only` is open to the others, and he is still asked by name.
  const wide = market.createCommission(w.db, w.client, { title: 'Harbour Night, anyone', design: { caseDiameter: 37 }, invite: w.maker.id, piece: g.id });
  assert.equal(wide.direct, undefined);
  assert.deepEqual(market.listCommissions(w.db, w.other).map((x) => [x.id, x.basedOn.maker]), [[wide.id, 'Avi & Co']], 'the credit goes with it');
  // `only` means nothing without a watchmaker to ask.
  assert.equal(market.createCommission(w.db, w.client, { title: 'No one named', design: { caseDiameter: 36 }, only: true }).direct, undefined);
});

test('a design made from a watchmaker’s keeps its credit on every saved version; a made-up credit is dropped', () => {
  const w = world();
  const g = market.saveGalleryPiece(w.db, w.maker, PIECE);
  market.reviewGalleryPiece(w.db, w.owner, g.id, { approve: true });
  const saved = market.saveDesign(w.db, w.client, { name: 'My Harbour Night', design: { caseDiameter: 38 }, basedOn: g.id });
  assert.deepEqual(saved.basedOn, { piece: g.id, makerId: w.maker.id, title: 'Harbour Night', maker: 'Avi & Co' });
  const next = market.saveDesign(w.db, w.client, { name: 'My Harbour Night', design: { caseDiameter: 37 }, watchId: saved.watchId, basedOn: { piece: g.id, maker: 'Somebody Else' } });
  assert.equal(next.basedOn.maker, 'Avi & Co', 'the name comes from Trait’s record, not from the browser');
  assert.equal(market.listDesigns(w.db, w.client).filter((d) => d.basedOn).length, 2);
  assert.equal(market.saveDesign(w.db, w.client, { name: 'Invented', design: {}, basedOn: 'no-such-piece' }).basedOn, undefined);
  assert.equal(market.saveDesign(w.db, w.client, { name: 'Plain', design: {} }).basedOn, undefined);
});

test('the demo shows two example designs for each of the five example watchmakers, each a real studio design', () => {
  const db = market.prepare({});
  seedDemoMakers(db);
  seedDemoMakers(db); // twice changes nothing
  Object.defineProperty(db, 'openMakers', { value: true });
  const pieces = market.publicGallery(db);
  assert.equal(pieces.length, 10);
  const perMaker = Object.values(Object.groupBy(pieces, (p) => p.maker.id)).map((list) => list.length);
  assert.deepEqual(perMaker, [2, 2, 2, 2, 2]);
  for (const p of pieces) {
    assert.ok(p.example && p.maker.demo, 'labelled as an example');
    assert.deepEqual(validate(p.design).filter((i) => i.level === 'error'), [], `${p.title} can be made`);
    assert.equal(p.maker.portrait, null, 'no invented face');
  }
});

// ---------- over HTTP ----------
async function start(options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'atelier-gallery-'));
  const app = await createApp({ dataFile: join(dir, 'db.json'), openMakers: false, ownerEmail: 'owner@example.com', ownerPassword: 'a long owner password', ...options, limits: { auth: 1000, write: 1000, registrationsPerIp: 1000, pay: 1000 } });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const browser = () => {
    let cookie = '';
    const call = async (path, body) => {
      const res = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }) }, body: body === undefined ? body : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: res.status, headers: res.headers, data: (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
    };
    return call;
  };
  let n = 0;
  const join_ = async (role) => { const call = browser(); const res = await call('/api/register', { role, name: `${role} ${++n}`, email: `g${n}@example.com`, password: 'correct horse', workshop: role === 'maker' ? `Workshop ${n}` : '', ...(role === 'maker' && { country: 'CH' }) }); call.user = res.data.user; return call; };
  const owner = browser();
  await owner('/api/login', { email: 'owner@example.com', password: 'a long owner password' });
  return { app, dir, browser, join: join_, owner };
}
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')}`;

test('HTTP: the gallery is public to read; adding, approving and the photographs each answer only to who may', async (t) => {
  const { app, dir, browser, join: join_, owner } = await start();
  t.after(() => app.close());
  const anon = browser(), client = await join_('client'), maker = await join_('maker'), other = await join_('maker');
  assert.deepEqual([(await anon('/api/gallery')).status, (await anon('/api/gallery')).data], [200, []]);
  for (const path of ['/api/profile/gallery', '/api/owner/gallery']) assert.equal((await anon(path)).status, 401, path);
  for (const path of ['/api/profile/gallery', '/api/profile/gallery/x/remove', '/api/owner/gallery/x/review']) assert.equal((await anon(path, {})).status, 401, path);
  assert.equal((await client('/api/profile/gallery', PIECE)).status, 403);
  assert.equal((await maker('/api/profile/gallery', PIECE)).status, 403, 'not verified yet');
  for (const m of [maker, other]) await owner(`/api/owner/makers/${m.user.id}/verify`, { approve: true, checks: { identity: true, workshop: true } });
  const photo = (await maker('/api/uploads', { dataUrl: JPEG })).data.id;
  const made = await maker('/api/profile/gallery', { ...PIECE, photos: [photo] });
  assert.deepEqual([made.status, made.data.state], [201, 'pending']);
  assert.equal((await other('/api/profile/gallery', { ...PIECE, title: 'Stolen photo', design: null, photos: [photo] })).status, 400);
  assert.equal((await anon('/api/gallery')).data.length, 0);
  assert.equal((await anon(`/api/uploads/${photo}`)).status, 401);
  for (const who of [client, maker]) { assert.equal((await who('/api/owner/gallery')).status, 403); assert.equal((await who(`/api/owner/gallery/${made.data.id}/review`, { approve: true })).status, 403); }
  assert.equal((await owner('/api/owner/gallery')).data.pieces[0].state, 'pending');
  assert.equal((await owner(`/api/owner/gallery/${made.data.id}/review`, { approve: true })).status, 200);
  const shown = await anon('/api/gallery');
  assert.equal(shown.data.length, 1);
  assert.ok(!JSON.stringify(shown.data).includes('@'), 'no e-mail address in the public list');
  assert.equal((await anon(`/api/gallery/${made.data.id}`)).data.maker.workshop, maker.user.workshop);
  const img = await anon(`/api/uploads/${photo}`);
  assert.deepEqual([img.status, img.headers.get('content-type'), img.headers.get('x-content-type-options')], [200, 'image/jpeg', 'nosniff']);
  // A direct order over HTTP: only that watchmaker.
  const c = await client('/api/commissions', { title: 'Harbour Night for me', design: { caseDiameter: 38 }, invite: maker.user.id, only: true, piece: made.data.id });
  assert.deepEqual([c.status, c.data.direct, c.data.basedOn.title], [201, true, 'Harbour Night']);
  assert.equal((await other(`/api/commissions/${c.data.id}`)).status, 404);
  assert.equal((await maker(`/api/commissions/${c.data.id}`)).data.direct, true);
  assert.equal((await client('/api/designs', { name: 'Mine', design: { caseDiameter: 38 }, basedOn: made.data.id })).data.basedOn.maker, maker.user.workshop);
  // Unpublish and remove belong to the watchmaker alone.
  assert.equal((await other(`/api/profile/gallery/${made.data.id}/unpublish`, {})).status, 404);
  assert.equal((await maker(`/api/profile/gallery/${made.data.id}/unpublish`, {})).status, 200);
  assert.equal((await anon('/api/gallery')).data.length, 0);
  assert.equal((await anon(`/api/uploads/${photo}`)).status, 401);
  const stored = JSON.parse(await readFile(join(dir, 'db.json'), 'utf8'));
  assert.equal(stored.gallery.length, 1, 'kept in the data file');
});

test('HTTP: with GALLERY_AUTO_APPROVE a verified watchmaker’s design is shown at once', async (t) => {
  const { app, browser, join: join_, owner } = await start({ galleryAuto: true });
  t.after(() => app.close());
  const maker = await join_('maker');
  await owner(`/api/owner/makers/${maker.user.id}/verify`, { approve: true, checks: { identity: true, workshop: true } });
  assert.equal((await maker('/api/profile/gallery', PIECE)).data.state, 'approved');
  assert.equal((await browser()('/api/gallery')).data.length, 1);
});
