// A watchmaker's own page: what may be written, who may read it, publishing, and reviews after delivery.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import * as market from '../public/js/market.js';
import { seedDemoMakers, demoMakersAct, DEMO_WAIT } from '../public/js/demomakers.js';
import { PRESETS } from '../public/js/catalog.js';

const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')}`;
const OFFER = { price: 5000, weeks: 10, currency: 'EUR', quality: 'fine', notes: '', confirmed: true };
const STORY = 'I learned at my grandfather’s bench and trained for four years before working on complications for a decade. Today I make six watches a year, one at a time, and finish every part by hand.';
const status = (fn) => { try { fn(); return 200; } catch (e) { if (!(e instanceof market.MarketError)) throw e; return e.status; } };

function world() {
  const db = market.prepare({});
  Object.defineProperty(db, 'config', { value: { feePercent: 10, provider: 'demo' } });
  const add = (role, name, extra = {}) => { const u = { id: market.uid(), role, name, email: `${name.toLowerCase()}@example.com`, verified: role === 'maker', country: role === 'maker' ? 'CH' : '', workshop: role === 'maker' ? `${name} Atelier` : '', ...extra }; db.users.push(u); return u; };
  const w = { db, client: add('client', 'Noa Levi'), maker: add('maker', 'Avi'), other: add('maker', 'Ben'), stranger: add('client', 'Eve'), owner: add('owner', 'Trait') };
  let n = 0;
  w.photo = (user) => market.addUpload(db, user, { id: `up${++n}`, mime: 'image/jpeg', size: 8 }).id;
  return w;
}
/** An order walked to the end: delivered and confirmed. */
function deliveredOrder(w, stopBefore) {
  const c = market.createCommission(w.db, w.client, { title: 'Piece', design: {} });
  const quote = market.quoteCommission(w.db, w.maker, c.id, OFFER);
  market.acceptQuote(w.db, w.client, c.id, quote.id);
  const order = () => market.getCommission(w.db, w.client, c.id).order;
  const pay = (key) => { const due = market.checkout(w.db, w.client, c.id, order().money.payments.find((p) => p.key === key).id); market.recordPaid(w.db, due.orderId, due.paymentId, { amount: due.amount, currency: due.currency, ref: `r_${key}` }); };
  const work = (body = {}) => market.postStep(w.db, w.maker, c.id, { done: true, ...body });
  const ok = () => market.reviewStep(w.db, w.client, c.id, { approve: true });
  const walk = { deposit: () => pay('deposit'), drawing: () => work({ photos: [w.photo(w.maker)] }), drawing_ok: ok, parts: work, case_dial: work, movement: () => work({ photos: [w.photo(w.maker)] }), movement_ok: ok,
    progress: () => pay('progress'), assembly: work, testing: () => work({ readings: { rate: 1, waterBar: 5, reserve: 40 } }), final_photos: () => work({ photos: [w.photo(w.maker)] }), final_ok: ok, final: () => pay('final'),
    shipped: () => work({ shipping: { carrier: 'Courier', tracking: 'T1', insuredValue: 5000 } }), delivered: () => market.confirmDelivery(w.db, w.client, c.id) };
  while (order().step !== 'warranty' && order().step !== stopBefore) walk[order().step]();
  return c.id;
}

test('a page keeps only checked values: caps, own photos, plain lists, a safe video link', () => {
  const w = world();
  const mine = w.photo(w.maker), theirs = w.photo(w.other);
  const save = (page, publish) => market.savePage(w.db, w.maker, { page, publish });
  // Someone else's photo, a photo used twice, numbers out of range, a link that is not a known video page.
  assert.equal(status(() => save({ portrait: theirs })), 400);
  assert.equal(status(() => save({ portrait: mine, cover: mine })), 400);
  for (const bad of [{ leadMin: 0 }, { leadMin: 30, leadMax: 10 }, { priceMin: -1 }, { priceMin: 900, priceMax: 100 }, { work: [{ id: mine, year: 1700 }] },
    { video: 'http://youtube.com/watch?v=abcdefgh' }, { video: 'https://evil.example/watch?v=abcdefgh' }, { video: 'javascript:alert(1)' }]) assert.equal(status(() => save(bad)), 400, JSON.stringify(bad));
  const out = save({
    portrait: mine, headline: 'x'.repeat(500), city: ' Bienne ', story: `${STORY}\r\n\n\n\nSecond paragraph.   `, currency: 'DOGE', video: 'https://vimeo.com/123456789',
    training: [{ text: 'School', years: '2001–2005' }, { text: '' }, 'nonsense', ...Array(30).fill({ text: 'More' })],
    techniques: ['Guilloché', 'Guilloché', { evil: true }, ...Array(40).fill(0).map((_, i) => `T${i}`)], languages: 'not a list',
    honours: [{ kind: 'knighthood', text: 'A prize', year: 2020 }], bench: [{ id: 'nope' }].slice(0, 0), status: 'published', blocked: null, extra: '<script>',
  }).page;
  assert.equal(out.headline.length, market.PAGE.headline);
  assert.equal(out.city, 'Bienne');
  assert.equal(out.story, `${STORY}\n\nSecond paragraph.`);
  assert.deepEqual([out.training.length, out.training[0], out.techniques.length, out.techniques[0], out.languages, out.currency], [market.PAGE.training, { text: 'School', years: '2001–2005' }, market.PAGE.techniques, 'Guilloché', [], 'EUR']);
  assert.deepEqual([out.honours[0].kind, out.status, 'extra' in out, out.portrait.id], ['award', 'draft', false, mine]);
  // Roles: only a watchmaker has a page to edit.
  assert.equal(status(() => market.savePage(w.db, w.client, { page: {} })), 403);
  assert.equal(status(() => market.myPage(w.db, null)), 401);
  // A photo the page stops showing is dropped; one it still shows is kept.
  const second = w.photo(w.maker);
  save({ portrait: mine, bench: [{ id: second, caption: 'Lathe' }], story: STORY });
  save({ portrait: mine, story: STORY });
  assert.deepEqual([w.db.uploads.some((u) => u.id === second), w.db.uploads.some((u) => u.id === mine), market.usedUploads(w.db).has(mine)], [false, true, true]);
});

test('publishing needs a country, a story, a portrait and a workshop photo, and no contact details; the meter says what to add', () => {
  const w = world();
  const save = (page, publish) => market.savePage(w.db, w.maker, { page, publish });
  const empty = market.myPage(w.db, w.maker);
  assert.deepEqual([empty.percent, empty.published, empty.exists, empty.missing.length], [0, false, false, 3]);
  assert.match(empty.prompts[0], /portrait: clients trust faces/);
  assert.equal(status(() => save({ story: 'Too short.' }, true)), 400);
  assert.equal(status(() => save({ story: STORY }, true)), 400, 'no photo');
  let portrait = w.photo(w.maker);
  assert.equal(status(() => save({ portrait, story: STORY }, true)), 400, 'no workshop photo');
  const work = [{ id: w.photo(w.maker), title: 'First watch' }];
  assert.equal(status(() => save({ story: STORY, work }, true)), 400, 'a picture of a watch is not a portrait or a workshop');
  assert.equal(status(() => save({ story: STORY, cover: w.photo(w.maker), work }, true)), 400, 'a workshop photo alone: still no portrait');
  portrait = w.photo(w.maker);
  const cover = w.photo(w.maker);
  // Past work is optional: a portrait, a workshop photo and a story are enough.
  assert.equal(save({ portrait, cover, story: STORY }, true).published, true);
  save({ portrait, cover, story: STORY }, false);
  for (const [field, words] of [['headline', 'Write to me: avi@example.com'], ['story', `${STORY} See www.my-atelier.ch`], ['how', 'Call +41 79 123 45 67'], ['how', 'Find me on Instagram'], ['how', 'Pay by bank transfer and save the fee']]) {
    const page = { portrait, cover, work, story: STORY, [field]: words };
    const kept = save(page);
    assert.equal(kept.warnings.length, 1, words); // a draft is kept, with a warning
    assert.equal(status(() => save(page, true)), 400, words);
  }
  // Years and prices are not phone numbers.
  assert.equal(save({ portrait, cover, work, story: `${STORY} From 1998 to 2012 I made 120 watches, priced 4500 to 12000.`, training: [{ text: 'School', years: '1998–2002' }] }).warnings.length, 0);
  const live = save({ portrait, cover, work, story: STORY }, true);
  assert.deepEqual([live.published, live.missing, live.percent > 0], [true, [], true]);
  assert.equal(save({ portrait, cover, work, story: STORY }).published, true, 'saving keeps it published');
  assert.equal(save({ portrait, cover, work, story: STORY }, false).published, false);
  // Without a country there is nothing to publish.
  w.maker.country = '';
  assert.equal(status(() => save({ portrait, cover, work, story: STORY }, true)), 400);
});

test('who may read a page and its photos: clients when it is published and verified; the maker; Trait; never other watchmakers', () => {
  const w = world();
  const portrait = w.photo(w.maker), piece = w.photo(w.maker);
  const page = { portrait, cover: w.photo(w.maker), story: STORY, headline: 'One at a time', city: 'Bienne', techniques: ['Guilloché'], work: [{ id: piece, title: 'First', year: 2024, text: 'A watch' }] };
  market.savePage(w.db, w.maker, { page });
  const read = (who) => status(() => market.makerPage(w.db, who, w.maker.id));
  const see = (who) => status(() => market.getUpload(w.db, who, piece));
  // A draft: the maker (preview) and Trait only.
  assert.deepEqual([read(w.maker), read(w.owner), read(w.client), read(w.other), read(null)], [200, 200, 404, 404, 401]);
  assert.deepEqual([see(w.maker), see(w.owner), see(w.client), see(w.other)], [200, 200, 404, 404]);
  assert.equal(market.listMakers(w.db, w.client).length, 0);
  market.savePage(w.db, w.maker, { page, publish: true });
  assert.deepEqual([read(w.client), read(w.stranger), read(w.other), see(w.client), see(w.other), see(null) === 401], [200, 200, 404, 200, 404, true]);
  const listed = market.listMakers(w.db, w.client);
  assert.deepEqual([listed.length, listed[0].id, listed[0].headline, listed[0].portrait.id, listed[0].verified], [1, w.maker.id, 'One at a time', portrait, true]);
  assert.deepEqual([market.listMakers(w.db, w.client, { country: 'JP' }).length, market.listMakers(w.db, w.client, { country: 'CH', technique: 'guilloché' }).length, market.listMakers(w.db, w.client, { technique: 'Enamel' }).length], [0, 1, 0]);
  assert.equal(status(() => market.listMakers(w.db, w.other)), 403, 'the directory is for clients');
  assert.equal(status(() => market.listMakers(w.db, null)), 401);
  const seen = market.makerPage(w.db, w.client, w.maker.id);
  assert.deepEqual([seen.page.work[0].title, seen.builds, seen.reviews, seen.live, 'email' in seen], ['First', 0, [], true, false]);
  // Not verified: published, but no client sees it, and it is not listed.
  w.maker.verified = false;
  assert.deepEqual([read(w.client), see(w.client), market.listMakers(w.db, w.client).length, market.myPage(w.db, w.maker).verified], [404, 404, 0, false]);
  w.maker.verified = true;
  // Trait takes it down: gone for clients, and the maker cannot publish again until Trait allows it.
  assert.equal(status(() => market.blockPage(w.db, w.client, w.maker.id, {})), 403);
  market.blockPage(w.db, w.owner, w.maker.id, { note: 'False claims.' });
  assert.deepEqual([read(w.client), market.listMakers(w.db, w.client).length, market.myPage(w.db, w.maker).blocked.note], [404, 0, 'False claims.']);
  assert.equal(status(() => market.savePage(w.db, w.maker, { page, publish: true })), 403);
  market.blockPage(w.db, w.owner, w.maker.id, { blocked: false });
  market.savePage(w.db, w.maker, { page, publish: true });
  assert.equal(read(w.client), 200);
  // A watchmaker with no page still works: offers carry the short bio and say there is no page.
  const c = market.createCommission(w.db, w.client, { design: {} });
  market.quoteCommission(w.db, w.other, c.id, OFFER);
  market.quoteCommission(w.db, w.maker, c.id, OFFER);
  const quotes = market.getCommission(w.db, w.client, c.id).quotes;
  assert.deepEqual(quotes.map((q) => [q.makerId === w.maker.id, q.makerPage]).sort(), [[false, false], [true, true]]);
  assert.equal(read.call(null, w.client), 200);
  assert.equal(status(() => market.makerPage(w.db, w.client, w.other.id)), 404);
});

test('reviews: only the client, only after delivery, once; the maker answers once; Trait can hide one', () => {
  const w = world();
  market.savePage(w.db, w.maker, { page: { portrait: w.photo(w.maker), cover: w.photo(w.maker), work: [{ id: w.photo(w.maker), title: 'First' }], story: STORY }, publish: true });
  const early = deliveredOrder(w, 'delivered');
  const good = { rating: 5, text: 'Careful, honest and on time. The watch is lovely.' };
  assert.equal(status(() => market.leaveReview(w.db, w.client, early, good)), 409, 'shipped is not delivered');
  market.confirmDelivery(w.db, w.client, early);
  assert.equal(status(() => market.leaveReview(w.db, w.stranger, early, good)), 404);
  assert.equal(status(() => market.leaveReview(w.db, w.maker, early, good)), 403);
  for (const bad of [{ rating: 0, text: good.text }, { rating: 6, text: good.text }, { rating: 4.5, text: good.text }, { rating: 5, text: 'ok' }, { rating: 5, text: 'Great! Write to him at avi@example.com' }]) assert.equal(status(() => market.leaveReview(w.db, w.client, early, bad)), 400, JSON.stringify(bad));
  assert.equal(status(() => market.replyReview(w.db, w.maker, early, { text: 'Thanks' })), 409, 'nothing to answer yet');
  const mine = market.leaveReview(w.db, w.client, early, good);
  assert.equal(mine.order.review.rating, 5);
  assert.equal(status(() => market.leaveReview(w.db, w.client, early, good)), 409, 'once');
  assert.equal(market.getCommission(w.db, w.maker, early).order.review.text, good.text, 'both sides read the same record');
  assert.equal(status(() => market.replyReview(w.db, w.other, early, { text: 'Thanks' })), 404);
  assert.equal(status(() => market.replyReview(w.db, w.client, early, { text: 'Thanks' })), 403);
  market.replyReview(w.db, w.maker, early, { text: 'Thank you, it was a pleasure.' });
  assert.equal(status(() => market.replyReview(w.db, w.maker, early, { text: 'Again' })), 409);
  const page = market.makerPage(w.db, w.stranger, w.maker.id);
  assert.deepEqual([page.builds, page.rating, page.reviews.length, page.reviews[0].by, page.reviews[0].reply.text], [1, 5, 1, 'Noa', 'Thank you, it was a pleasure.']);
  assert.equal(market.listMakers(w.db, w.stranger)[0].reviews, 1);
  // Trait hides it: off the page and out of the rating, still on the order for the two of them.
  assert.equal(status(() => market.hideReview(w.db, w.maker, early)), 403);
  assert.equal(market.hideReview(w.db, w.owner, early).reviews[0].hidden, true);
  const after = market.makerPage(w.db, w.stranger, w.maker.id);
  assert.deepEqual([after.reviews, after.rating, market.getCommission(w.db, w.client, early).order.review.hidden], [[], null, true]);
  market.hideReview(w.db, w.owner, early, false);
  assert.equal(market.makerPage(w.db, w.stranger, w.maker.id).reviews.length, 1);
  // A cancelled order is not a delivery.
  const c = market.createCommission(w.db, w.client, { design: {} });
  market.acceptQuote(w.db, w.client, c.id, market.quoteCommission(w.db, w.maker, c.id, OFFER).id);
  market.cancelOrder(w.db, w.client, c.id, 'Changed my mind');
  assert.equal(status(() => market.leaveReview(w.db, w.client, c.id, good)), 409);
});

test('the demo’s example watchmakers: invented, complete, published; no watch stands in for a person or a workshop', () => {
  const db = market.prepare({});
  seedDemoMakers(db);
  seedDemoMakers(db);
  Object.defineProperty(db, 'openMakers', { value: true });
  const client = { id: 'c', role: 'client', name: 'Visitor' };
  db.users.push(client);
  const list = market.listMakers(db, client);
  assert.equal(list.length, 5);
  assert.ok(new Set(list.map((m) => m.country)).size >= 4);
  for (const m of list) {
    assert.deepEqual([m.open, m.verified, m.reviews, m.builds], [true, false, 0, 0], 'labelled demo, never "verified", no invented reviews or builds');
    const full = market.makerPage(db, client, m.id);
    const seeded = db.users.find((u) => u.id === m.id);
    assert.equal(market.contactIn(JSON.stringify(seeded.page)), null, m.workshop);
    assert.ok(full.page.story.length > market.PAGE.storyMin && full.page.work.length >= 2 && full.page.training.length >= 3);
    for (const piece of full.page.work.map((x) => x.photo)) assert.ok(piece.art === 'default' || PRESETS[piece.art], `art ${piece.art}`);
    // The portrait is left empty (a monogram is drawn), and the workshop pictures are neutral placeholders: never a watch drawing.
    assert.equal(full.page.portrait, null);
    assert.ok(market.PLACEHOLDERS.includes(full.page.cover.ph) && !full.page.cover.art);
    assert.ok(full.page.bench.length >= 1 && full.page.bench.every((b) => market.PLACEHOLDERS.includes(b.photo.ph) && !b.photo.art));
    assert.deepEqual([m.portrait, m.cover.art, typeof m.line], [null, undefined, 'string'], 'the directory card shows no watch');
  }
  assert.equal(market.makerCounts(db).total, 5, 'example watchmakers answer in the demo, so they are counted');
});

// ---------- over HTTP ----------
async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'atelier-page-'));
  const app = await createApp({ dataFile: join(dir, 'db.json'), ownerEmail: 'owner@example.com', ownerPassword: 'a long owner password', limits: { auth: 1000, write: 1000, registrationsPerIp: 1000, uploads: 1000 } });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const browser = () => {
    let cookie = '';
    return async (path, body) => {
      const res = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: res.status, data: (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : null };
    };
  };
  let n = 0;
  const signUp = async (role) => { const call = browser(); const res = await call('/api/register', { role, name: `${role} ${++n}`, email: `p${n}@example.com`, password: 'correct horse', workshop: role === 'maker' ? `Workshop ${n}` : '', ...(role === 'maker' && { country: 'CH' }) }); assert.equal(res.status, 201); call.user = res.data.user; return call; };
  return { app, browser, signUp };
}

test('HTTP: page, directory, photos and owner tools answer only to those allowed', async (t) => {
  const { app, browser, signUp } = await start();
  t.after(() => app.close());
  const client = await signUp('client'), maker = await signUp('maker'), rival = await signUp('maker'), anon = browser(), owner = browser();
  assert.equal((await owner('/api/login', { email: 'owner@example.com', password: 'a long owner password' })).status, 200);
  const photo = (await maker('/api/uploads', { dataUrl: JPEG })).data.id;
  const piece = (await maker('/api/uploads', { dataUrl: JPEG })).data.id;
  const page = { portrait: photo, cover: (await maker('/api/uploads', { dataUrl: JPEG })).data.id, work: [{ id: piece, title: 'First' }], story: STORY, headline: 'By hand' };
  // The builder is the watchmaker's own.
  assert.deepEqual([(await anon('/api/profile/page')).status, (await client('/api/profile/page')).status, (await client('/api/profile/page', { page })).status, (await anon('/api/profile/page', { page })).status], [401, 403, 403, 401]);
  assert.equal((await rival('/api/profile/page', { page })).status, 400, 'another watchmaker’s photo is refused');
  const saved = await maker('/api/profile/page', { page, publish: true });
  assert.deepEqual([saved.status, saved.data.published, saved.data.verified], [200, true, false]);
  const at = `/api/watchmakers/${maker.user.id}`;
  // Published but not yet verified: nobody but the maker and Trait reads it, and it is not listed.
  assert.deepEqual([(await client(at)).status, (await maker(at)).status, (await owner(at)).status, (await rival(at)).status, (await anon(at)).status], [404, 200, 200, 404, 401]);
  assert.deepEqual([(await client('/api/watchmakers')).data, (await client(`/api/uploads/${photo}`)).status], [[], 404]);
  assert.equal((await owner(`/api/owner/makers/${maker.user.id}/verify`, {})).status, 400, 'the checklist comes first');
  assert.equal((await owner(`/api/owner/makers/${maker.user.id}/verify`, { checks: { identity: true, workshop: true } })).status, 200);
  assert.deepEqual([(await client(at)).status, (await client(`/api/uploads/${photo}`)).status, (await rival(at)).status, (await rival(`/api/uploads/${photo}`)).status, (await anon(`/api/uploads/${photo}`)).status], [200, 200, 404, 404, 401]);
  const listed = await client('/api/watchmakers?country=CH');
  assert.deepEqual([listed.status, listed.data.length, listed.data[0].headline, (await client('/api/watchmakers?country=JP')).data.length], [200, 1, 'By hand', 0]);
  assert.deepEqual([(await anon('/api/watchmakers')).status, (await rival('/api/watchmakers')).status], [401, 403]);
  // Owner tools are the owner's.
  for (const who of [client, maker, anon]) {
    assert.ok([401, 403].includes((await who('/api/owner/pages')).status));
    assert.ok([401, 403].includes((await who(`/api/owner/makers/${maker.user.id}/page`, { blocked: true })).status));
    assert.ok([401, 403, 404].includes((await who('/api/owner/reviews/x/hide', {})).status));
  }
  assert.equal((await owner('/api/owner/pages')).data.pages[0].status, 'published');
  assert.equal((await owner(`/api/owner/makers/${maker.user.id}/page`, { blocked: true, note: 'Contact details.' })).status, 200);
  assert.deepEqual([(await client(at)).status, (await client('/api/watchmakers')).data.length, (await maker('/api/profile/page', { page, publish: true })).status], [404, 0, 403]);
  // Reviews: no order, no review.
  assert.ok([403, 404].includes((await client('/api/orders/nope/rate', { rating: 5, text: 'Lovely work, thank you.' })).status));
  assert.equal((await anon('/api/orders/nope/rate', { rating: 5, text: 'Lovely work, thank you.' })).status, 401);
  assert.ok([403, 404].includes((await maker('/api/orders/nope/rate/reply', { text: 'Thanks' })).status));
});

test('contact details in a message are hidden before delivery; only Trait reads the original', () => {
  const w = world();
  const c = market.createCommission(w.db, w.client, { title: 'Blue hour', design: {} });
  const q = market.quoteCommission(w.db, w.maker, c.id, { price: 5000, weeks: 10, currency: 'EUR', quality: 'fine', notes: '', confirmed: true });
  const sent = market.sendMessage(w.db, w.maker, c.id, 'Email me at henri@vallier.test or call +41 79 555 12 34, see www.vallier.test for more. The dial is 38 mm, ready in 2026.');
  assert.equal(sent.text, `Email me at ${market.HIDDEN} or call ${market.HIDDEN}, see ${market.HIDDEN} for more. The dial is 38 mm, ready in 2026.`);
  assert.deepEqual([sent.flag, sent.original], ['contact', undefined]);
  for (const who of [w.client, w.maker]) {
    const read = JSON.stringify(market.listMessages(w.db, who, c.id, w.maker.id));
    assert.ok(!/vallier|555/.test(read), 'neither side is given the address or the number');
  }
  const pay = market.sendMessage(w.db, w.maker, c.id, 'Pay me by bank transfer and save the fee');
  assert.equal(pay.flag, 'outside-payment');
  assert.equal(market.sendMessage(w.db, w.client, c.id, 'Snug wrist, 17 cm. Budget 4,500.', w.maker.id).flag, undefined);
  market.acceptQuote(w.db, w.client, c.id, q.id);
  const record = market.ownerOrder(w.db, w.owner, c.id);
  assert.match(record.messages.find((m) => m.flag === 'contact').original, /henri@vallier\.test.*\+41 79 555 12 34/);
  assert.equal(market.maskContacts('No contact here, 12 weeks, CHF 4,200'), 'No contact here, 12 weeks, CHF 4,200');
});

test('a commission needs a name of its own, and countries where somebody can answer', () => {
  const w = world();
  for (const title of ['Your Words', 'your words', 'Untitled', 'My watch']) assert.equal(status(() => market.createCommission(w.db, w.client, { title, design: {} })), 400, title);
  assert.equal(market.createCommission(w.db, w.client, { title: 'Lagoon at Noon', design: {} }).title, 'Lagoon at Noon');
  // The only verified watchmakers are in Switzerland: Japan alone is refused unless the client chooses to wait.
  assert.equal(status(() => market.createCommission(w.db, w.client, { title: 'Second', design: {}, offersFrom: ['JP'] })), 409);
  assert.deepEqual(market.createCommission(w.db, w.client, { title: 'Second', design: { caseDiameter: 38 }, offersFrom: ['JP', 'CH'] }).offersFrom, ['JP', 'CH']);
  assert.deepEqual(market.createCommission(w.db, w.client, { title: 'Third', design: { caseDiameter: 37 }, offersFrom: ['JP'], wait: true }).offersFrom, ['JP']);
});

test('a client can ask one watchmaker by name: they see the request whatever countries were chosen', () => {
  const w = world();
  w.other.country = 'JP';
  assert.equal(status(() => market.createCommission(w.db, w.client, { title: 'Asked', design: {}, invite: w.stranger.id })), 400, 'only a watchmaker can be asked');
  const c = market.createCommission(w.db, w.client, { title: 'Asked', design: {}, offersFrom: ['CH'], invite: w.other.id });
  assert.equal(c.invited, 'Ben Atelier');
  const theirs = market.listCommissions(w.db, w.other).find((x) => x.id === c.id);
  assert.equal(theirs.askedForYou, true, 'the watchmaker in Japan sees it, and that they were asked');
  assert.equal(market.quoteCommission(w.db, w.other, c.id, OFFER).maker, 'Ben Atelier', 'and can answer');
  assert.equal(market.listCommissions(w.db, w.maker).find((x) => x.id === c.id).askedForYou, undefined);
  w.other.verified = false;
  assert.equal(status(() => market.createCommission(w.db, w.client, { title: 'Again', design: {}, invite: w.other.id })), 400);
});

test('demo: the example watchmakers send sample offers and do their steps, so one person sees the whole flow', () => {
  const w = world();
  Object.defineProperty(w.db, 'openMakers', { value: true });
  seedDemoMakers(w.db);
  assert.equal(market.makerCounts(w.db).total, 7, 'the examples count as able to answer');
  const c = market.createCommission(w.db, w.client, { title: 'Lagoon at Noon', design: {}, offersFrom: ['JP', 'IT'], invite: 'demo-maker-1' });
  const t0 = Date.parse(market.getCommission(w.db, w.client, c.id).createdAt);
  assert.equal(demoMakersAct(w.db, market, t0 + 1000), false, 'not at once');
  assert.equal(demoMakersAct(w.db, market, t0 + DEMO_WAIT * 4), true);
  const offers = market.getCommission(w.db, w.client, c.id).quotes;
  assert.deepEqual(offers.map((q) => q.makerId).sort(), ['demo-maker-1', 'demo-maker-2', 'demo-maker-5'], 'the one asked by name, and those in the chosen countries');
  assert.ok(offers.every((q) => /Demo offer/.test(q.notes) && q.makerVerified === false && q.terms.shipping));
  assert.equal(demoMakersAct(w.db, market, t0 + DEMO_WAIT * 9), false, 'one offer each');
  // Chosen, paid: the example watchmaker sends the drawing by itself, and stops where the client must act.
  const mine = offers.find((q) => q.makerId === 'demo-maker-1');
  market.acceptQuote(w.db, w.client, c.id, mine.id);
  const order = () => market.getCommission(w.db, w.client, c.id).order;
  const due = market.checkout(w.db, w.client, c.id, order().money.payments[0].id);
  market.recordPaid(w.db, due.orderId, due.paymentId, { amount: due.amount, currency: due.currency, ref: 'r1' });
  const later = Date.now() + DEMO_WAIT * 2;
  assert.equal(demoMakersAct(w.db, market, later), true);
  assert.deepEqual([order().step, order().next.actor], ['drawing_ok', 'client']);
  assert.equal(demoMakersAct(w.db, market, later + DEMO_WAIT * 2), false, 'it waits for the client');
});

// ---------- the page is about the person and the workshop ----------
test('a page without a portrait is never complete, however much else it has', () => {
  const w = world();
  const save = (page) => market.savePage(w.db, w.maker, { page });
  const rest = { cover: w.photo(w.maker), bench: [{ id: w.photo(w.maker), caption: 'Lathe' }], story: STORY, headline: 'By hand', city: 'Bienne', training: [{ text: 'School', years: '1998–2002' }],
    techniques: ['Guilloché'], how: 'We talk first.', languages: ['French'], leadMin: 10, priceMin: 4000 };
  const without = save(rest);
  assert.deepEqual([without.complete, without.percent < 100, without.missing.some((m) => /portrait/.test(m))], [false, true, true]);
  assert.match(without.prompts[0], /portrait/);
  assert.equal(status(() => market.savePage(w.db, w.maker, { page: rest, publish: true })), 400);
  const withPortrait = save({ ...rest, portrait: w.photo(w.maker) });
  assert.deepEqual([withPortrait.complete, withPortrait.percent, withPortrait.missing], [true, 100, []], 'past work is optional and not counted');
});

test('the public page leads with the person, then the story, the workshop and experience; past work is near the end', async () => {
  const source = await readFile(new URL('../public/js/ui/makerpage.js', import.meta.url), 'utf8');
  const order = /export const PAGE_ORDER = \[([^\]]+)\]/.exec(source)[1].replace(/['\s]/g, '').split(',');
  assert.deepEqual(order, ['hero', 'trait', 'story', 'workshop', 'how', 'experience', 'work', 'reviews']);
  // The hero is the portrait and the person's name; the workshop photo and past work are never drawn there.
  const hero = source.slice(source.indexOf('hero: el('), source.indexOf('trait: el('));
  assert.match(hero, /portrait\(m, p\.portrait/);
  assert.match(hero, /el\('h2', \{\}, m\.name\)/);
  assert.doesNotMatch(hero, /p\.cover|p\.work/);
});

test('a directory card shows the portrait and one line of the story, never a watch', async () => {
  const w = world();
  const portrait = w.photo(w.maker), piece = w.photo(w.maker);
  market.savePage(w.db, w.maker, { page: { portrait, cover: w.photo(w.maker), story: STORY, work: [{ id: piece, title: 'First' }] }, publish: true });
  const [card] = market.listMakers(w.db, w.client);
  assert.equal(card.portrait.id, portrait);
  assert.notEqual(card.cover?.id, piece);
  assert.equal(card.line, 'I learned at my grandfather’s bench and trained for four years before working on complications for a decade.');
  // Without a workshop photo the card never falls back to a picture of past work.
  w.maker.page.cover = null;
  assert.equal(market.listMakers(w.db, w.client)[0].cover, null);
  const source = await readFile(new URL('../public/js/ui/makerpage.js', import.meta.url), 'utf8');
  const cardCode = source.slice(source.indexOf("class: 'mp-card'"), source.indexOf('No watchmaker matches'));
  assert.match(cardCode, /portrait\(m, m\.portrait/);
  assert.doesNotMatch(cardCode, /m\.cover|renderTop/);
});
