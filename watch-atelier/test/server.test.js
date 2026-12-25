import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync, createSign, createHmac } from 'node:crypto';
import { createApp } from '../server.js';
import { createDesigner } from '../server/ai.js';
import { createBackend } from '../public/js/api.js';
import { verifyMaker } from '../server/verify-maker.js';
import { COUNTRIES, REGIONS, countryCode } from '../public/js/countries.js';
import { normalize } from '../public/js/engine.js';
import * as market from '../public/js/market.js';

const image = (mime, bytes) => `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
const PNG = image('image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const JPEG = image('image/jpeg', [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const WEBP = image('image/webp', [...Buffer.from('RIFF\0\0\0\0WEBPVP8 ')]);
const TOO_BIG = image('image/png', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(2 * 1024 * 1024)]));
const UNBUILDABLE = { waterResistance: 200, crown: 'push-pull' };
const OFFER = { price: 5000, weeks: 10, currency: 'ILS', quality: 'fine', notes: 'With pleasure', confirmed: true };

async function start(options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'atelier-'));
  const dataFile = join(dir, 'db.json');
  const app = await createApp({ dataFile, openMakers: true, ...options, limits: { auth: 1000, design: 1000, write: 1000, registrationsPerIp: 1000, ...options.limits } });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  /** A browser of its own: keeps the session cookie between calls. */
  const browser = () => {
    let cookie = '';
    const call = async (path, body, headers = {}) => {
      const res = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...headers },
        body: typeof body === 'string' || body === undefined ? body : JSON.stringify(body),
      });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const type = res.headers.get('content-type') ?? '';
      const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
      return { status: res.status, data, headers: res.headers, setCookie: set };
    };
    call.cookie = () => cookie;
    return call;
  };
  return { app, base, dir, dataFile, browser };
}

let people = 0;
async function join_(browser, role, extra = {}) {
  const call = browser();
  const n = ++people;
  const res = await call('/api/register', { role, name: `${role} ${n}`, email: `p${n}@example.com`, password: 'correct horse', workshop: role === 'maker' ? `Workshop ${n}` : '', ...(role === 'maker' && { country: 'CH' }), ...extra });
  assert.equal(res.status, 201);
  call.user = res.data.user;
  return call;
}

test('accounts and sessions', async (t) => {
  const { app, dataFile, browser } = await start();
  t.after(() => app.close());
  const call = browser();
  assert.deepEqual((await call('/api/me')).data, { user: null });

  const good = { role: 'client', name: 'Dana', email: 'Dana@Example.com', password: 'long enough', country: 'IL', verified: true };
  for (const bad of [{ role: 'admin' }, { name: ' ' }, { email: 'nope' }, { password: 'short' }, { password: 12345678 }]) {
    assert.equal((await call('/api/register', { ...good, ...bad })).status, 400, JSON.stringify(bad));
  }
  const made = await call('/api/register', good);
  assert.equal(made.status, 201);
  assert.equal(made.data.user.email, 'dana@example.com');
  assert.equal(made.data.user.verified, false);
  assert.equal('hash' in made.data.user || 'salt' in made.data.user, false);
  assert.match(made.setCookie, /HttpOnly; SameSite=Strict/);
  assert.equal((await call('/api/register', { ...good, email: 'dana@example.com' })).status, 409);

  const stored = await readFile(dataFile, 'utf8');
  assert.equal(stored.includes('long enough'), false);
  assert.equal(stored.includes(call.cookie().split('=')[1]), false, 'only a hash of the session token is stored');

  assert.equal((await call('/api/me')).data.user.name, 'Dana');
  const old = call.cookie();
  assert.equal((await call('/api/logout', {})).status, 200);
  assert.equal((await browser()('/api/me', undefined, { cookie: old })).data.user, null, 'a logged-out token is dead');

  assert.equal((await call('/api/login', { email: 'dana@example.com', password: 'wrong password' })).status, 401);
  assert.equal((await call('/api/login', { email: 'nobody@example.com', password: 'long enough' })).status, 401);
  assert.equal((await call('/api/login', { email: ' DANA@example.com', password: 'long enough' })).status, 200);
  assert.equal((await call('/api/me')).data.user.name, 'Dana');
  assert.equal((await browser()('/api/me', undefined, { cookie: 'atelier_session=forged' })).data.user, null);
});

test('accounts survive a restart, and a corrupt data file is never overwritten', async (t) => {
  const { app, dataFile, browser } = await start();
  t.after(() => app.close());
  const client = await join_(browser, 'client');
  const again = await createApp({ dataFile });
  await new Promise((r) => again.listen(0, '127.0.0.1', r));
  t.after(() => again.close());
  const res = await fetch(`http://127.0.0.1:${again.address().port}/api/me`, { headers: { cookie: client.cookie() } });
  assert.equal((await res.json()).user.id, client.user.id);

  await writeFile(dataFile, '{broken');
  await assert.rejects(createApp({ dataFile }));
  assert.equal(await readFile(dataFile, 'utf8'), '{broken');
});

test('saved designs belong to their owner', async (t) => {
  const { app, browser } = await start();
  t.after(() => app.close());
  const anon = browser();
  assert.equal((await anon('/api/designs')).status, 401);
  assert.equal((await anon('/api/designs', { design: {} })).status, 401);
  assert.equal((await anon('/api/designs/x/remove', {})).status, 401);

  const a = await join_(browser, 'client'), b = await join_(browser, 'client');
  assert.equal((await a('/api/designs', { name: 'No design' })).status, 400);
  const { status, data: saved } = await a('/api/designs', { name: 'One', design: { caseDiameter: 999 } });
  assert.equal(status, 201);
  assert.ok(saved.id && saved.updatedAt && saved.design.caseDiameter < 999);
  assert.equal('ownerId' in saved, false);
  assert.equal((await a('/api/designs', { id: saved.id, name: 'Renamed', design: {} })).data.name, 'Renamed');
  assert.equal((await a('/api/designs')).data.length, 1);

  assert.deepEqual((await b('/api/designs')).data, []);
  assert.equal((await b('/api/designs', { id: saved.id, name: 'Stolen', design: {} })).status, 404);
  assert.equal((await b(`/api/designs/${saved.id}/remove`, {})).status, 404);
  assert.equal((await a(`/api/designs/${saved.id}/remove`, {})).status, 200);
  assert.deepEqual((await a('/api/designs')).data, []);
});

test('a design\u2019s logo picture is checked on the server: a small PNG data URL or nothing', async (t) => {
  const { app, browser } = await start();
  t.after(() => app.close());
  const a = await join_(browser, 'client');
  const { MARK_IMAGE_MAX } = await import('../public/js/catalog.js');
  const logo = `data:image/png;base64,${'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='}`;
  const marks = JSON.stringify([{ kind: 'logo', place: 'back' }, { kind: 'text', text: 'W', place: 'back' }]);
  const save = async (markImage) => (await a('/api/designs', { name: 'Logo', design: { marks, markImage } })).data.design;
  const kept = await save(logo);
  assert.equal(kept.markImage, logo);
  assert.equal(JSON.parse(kept.marks).length, 2);
  const refused = [
    logo.replace('image/png', 'image/jpeg'), // not a PNG
    `data:image/png;base64,${Buffer.from('<svg onload=alert(1)>'.repeat(4)).toString('base64')}`, // says PNG, is not
    `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'.repeat(3)).toString('base64')}`,
    `https://example.com/logo.png${'x'.repeat(60)}`, // not a data URL
    `${logo.slice(0, -2)}${'A'.repeat(MARK_IMAGE_MAX)}==`, // over the cap
    { not: 'text' },
  ];
  for (const bad of refused) {
    const d = await save(bad);
    assert.equal(d.markImage, '', String(bad).slice(0, 40));
    assert.deepEqual(JSON.parse(d.marks).map((m) => m.kind), ['text'], 'a logo mark without its picture is dropped');
  }
});

test('uploads are checked and private', async (t) => {
  const { app, dir, browser } = await start();
  t.after(() => app.close());
  assert.equal((await browser()('/api/uploads', { dataUrl: PNG })).status, 401);
  const owner = await join_(browser, 'client'), other = await join_(browser, 'client'), maker = await join_(browser, 'maker');

  for (const dataUrl of [undefined, 'hello', image('image/gif', 'GIF89a'), image('image/svg+xml', '<svg/>'),
    image('image/png', '<script>alert(1)</script>'), image('image/jpeg', [0x89, 0x50, 0x4e, 0x47]), 'data:image/png;base64,@@@@']) {
    assert.equal((await owner('/api/uploads', { dataUrl })).status, 400, String(dataUrl));
  }
  assert.equal((await owner('/api/uploads', { dataUrl: TOO_BIG })).status, 413);
  assert.equal((await owner('/api/uploads', { dataUrl: `data:image/png;base64,${'A'.repeat(5_000_000)}` })).status, 413);
  for (const dataUrl of [JPEG, WEBP]) assert.equal((await owner('/api/uploads', { dataUrl })).status, 201);

  const { data: up } = await owner('/api/uploads', { dataUrl: PNG });
  assert.equal(up.url, `api/uploads/${up.id}`);
  assert.equal((await readdir(join(dir, 'uploads'))).length, 3);
  const got = await owner(`/${up.url}`);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('content-type'), 'image/png');
  assert.equal(got.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(got.data.length, 12);

  assert.equal((await browser()(`/${up.url}`)).status, 401);
  assert.equal((await other(`/${up.url}`)).status, 404);
  assert.equal((await maker(`/${up.url}`)).status, 404, 'not shown on any commission yet');
  assert.equal((await other('/api/commissions', { design: {}, reference: up.url })).status, 400, 'cannot attach another person’s image');

  const { data: c } = await owner('/api/commissions', { design: {}, reference: up.url });
  assert.equal(c.reference, up.url);
  assert.equal((await maker(`/${up.url}`)).status, 200);
  assert.equal((await other(`/${up.url}`)).status, 404);
  // Once awarded to someone else, a maker who never quoted loses sight of it.
  const chosen = await join_(browser, 'maker');
  const { data: q } = await chosen(`/api/commissions/${c.id}/quotes`, OFFER);
  await owner(`/api/commissions/${c.id}/accept`, { quoteId: q.id });
  assert.equal((await chosen(`/${up.url}`)).status, 200);
  assert.equal((await maker(`/${up.url}`)).status, 404);
  assert.equal((await owner('/api/uploads/nope')).status, 404);
});

test('commission, sealed offers, acceptance and production stages', async (t) => {
  const { app, browser } = await start();
  t.after(() => app.close());
  const anon = browser();
  const client = await join_(browser, 'client'), stranger = await join_(browser, 'client');
  const m1 = await join_(browser, 'maker'), m2 = await join_(browser, 'maker'), late = await join_(browser, 'maker');

  for (const [path, body] of [['', undefined], ['', { design: {} }], ['/x', undefined], ['/x/quotes', OFFER], ['/x/accept', {}], ['/x/messages', undefined], ['/x/messages', { text: 'hi' }]]) {
    assert.equal((await anon(`/api/commissions${path}`, body)).status, 401, path);
  }
  assert.equal((await m1('/api/commissions', { design: {} })).status, 403);
  assert.equal((await client('/api/commissions', {})).status, 400);
  assert.equal((await client('/api/commissions', { design: UNBUILDABLE })).status, 422);
  assert.equal((await client('/api/commissions', { design: {}, reference: 'https://evil.example/x.png' })).status, 400);

  const made = await client('/api/commissions', { title: 'Mine', notes: 'No rush', design: {} });
  assert.equal(made.status, 201);
  const c = made.data, at = `/api/commissions/${c.id}`;
  assert.deepEqual([c.status, c.reference, c.quotes, c.client.name, c.acceptedQuoteId], ['open', null, [], client.user.name, null]);
  assert.equal((await client('/api/commissions/unknown')).status, 404);

  assert.equal((await client(`${at}/quotes`, OFFER)).status, 403);
  for (const bad of [{ price: 0 }, { price: 'x' }, { weeks: 1.5 }, { weeks: 200 }, { confirmed: false }]) {
    assert.equal((await m1(`${at}/quotes`, { ...OFFER, ...bad })).status, 400, JSON.stringify(bad));
  }
  const first = (await m1(`${at}/quotes`, OFFER)).data;
  const revised = (await m1(`${at}/quotes`, { ...OFFER, price: 4500, currency: 'XXX' })).data;
  const other = (await m2(`${at}/quotes`, { ...OFFER, price: 9000 })).data;
  assert.equal(revised.currency, 'USD');
  assert.equal(revised.maker, m1.user.workshop);
  assert.equal(revised.makerId, m1.user.id);

  const mine = (await client(at)).data;
  assert.equal(mine.quotes.length, 2, 'one live offer per maker');
  const seen = (await m1(at)).data;
  assert.equal('quotes' in seen, false);
  assert.equal(seen.myQuote.price, 4500);
  assert.equal((await late(at)).data.myQuote, null);
  assert.equal((await m2('/api/commissions')).data[0].myQuote.price, 9000);
  assert.equal(JSON.stringify((await m2('/api/commissions')).data).includes('4500'), false);
  assert.equal(JSON.stringify((await m1(at)).data).includes('@example.com'), false);

  assert.equal((await stranger(at)).status, 404);
  assert.deepEqual((await stranger('/api/commissions')).data, []);
  assert.equal((await stranger(`${at}/accept`, { quoteId: revised.id })).status, 404);
  assert.equal((await m1(`${at}/accept`, { quoteId: revised.id })).status, 403);
  assert.equal((await client(`${at}/accept`, { quoteId: first.id })).status, 404, 'a replaced offer cannot be accepted');
  const step = `/api/orders/${c.id}/step`;
  assert.equal((await client(step, { done: true })).status, 403);
  assert.equal((await m1(step, { done: true })).status, 403, 'not chosen yet');

  const won = await client(`${at}/accept`, { quoteId: revised.id });
  assert.equal(won.status, 200);
  assert.deepEqual([won.data.status, won.data.acceptedQuoteId], ['awarded', revised.id]);
  assert.equal((await client(`${at}/accept`, { quoteId: other.id })).status, 409);
  assert.equal((await m2(`${at}/quotes`, OFFER)).status, 409);
  assert.equal((await late(at)).status, 404);
  assert.deepEqual((await late('/api/commissions')).data, []);
  assert.equal((await m2(at)).status, 200, 'a maker who quoted still sees it');

  // The stages that follow are the order's own steps: see test/orders.test.js. Here: who may touch them at all.
  assert.equal((await m2(step, { done: true })).status, 403);
  assert.equal((await stranger(`/api/orders/${c.id}/review`, { approve: true })).status, 404);
  assert.equal((await m1(step, { done: true })).status, 409, 'the deposit comes first');
  assert.equal((await m1(`/api/commissions/${c.id}/advance`, { stage: 'delivered' })).status, 404, 'the old way to skip stages is gone');
  assert.equal(won.data.order.step, 'deposit');
  assert.equal((await m2(at)).data.order, null, 'a watchmaker who was not chosen never sees the order');
});

test('private threads, one per commission and maker', async (t) => {
  const { app, browser } = await start();
  t.after(() => app.close());
  const client = await join_(browser, 'client'), stranger = await join_(browser, 'client');
  const m1 = await join_(browser, 'maker'), m2 = await join_(browser, 'maker');
  const { data: c } = await client('/api/commissions', { design: {} });
  const at = `/api/commissions/${c.id}/messages`;

  assert.deepEqual((await m1(at)).data, []);
  assert.equal((await client(at, { text: 'hi', makerId: m1.user.id })).status, 404);
  // Before an offer a watchmaker may ask a few questions, and the client may answer them.
  const { data: q } = await client('/api/commissions', { design: { caseDiameter: 38 } });
  const ask = `/api/commissions/${q.id}/messages`;
  for (let i = 0; i < market.RULES.questions; i += 1) assert.equal((await m1(ask, { text: `Question ${i}` })).status, 201);
  assert.equal((await m1(ask, { text: 'one too many' })).status, 403, 'offer first');
  assert.equal((await client(`/api/commissions/${q.id}`)).data.questions[0].makerId, m1.user.id);
  assert.equal((await client(ask, { text: 'An answer', makerId: m1.user.id })).status, 201);
  assert.equal((await m2(`${ask}?maker=${m1.user.id}`)).status, 403);
  await m1(`/api/commissions/${c.id}/quotes`, OFFER);
  await m2(`/api/commissions/${c.id}/quotes`, OFFER);

  assert.equal((await client(at, { text: 'no maker named' })).status, 400);
  assert.equal((await client(at)).status, 400);
  assert.equal((await client(at, { text: '  ', makerId: m1.user.id })).status, 400);
  const sent = await client(at, { text: '<b>Hello</b>', makerId: m1.user.id });
  assert.equal(sent.status, 201);
  assert.deepEqual(Object.keys(sent.data).sort(), ['createdAt', 'from', 'id', 'text']);
  await m1(at, { text: 'Good day' });

  assert.deepEqual((await client(`${at}?maker=${m1.user.id}`)).data.map((m) => [m.from, m.text]), [['client', '<b>Hello</b>'], ['maker', 'Good day']]);
  assert.equal((await m1(at)).data.length, 2);
  assert.deepEqual((await m2(at)).data, []);
  assert.equal((await m2(`${at}?maker=${m1.user.id}`)).status, 403);
  assert.equal((await m2(at, { text: 'intrude', makerId: m1.user.id })).status, 403);
  assert.equal((await stranger(`${at}?maker=${m1.user.id}`)).status, 404);
  assert.equal((await stranger(at, { text: 'intrude', makerId: m1.user.id })).status, 404);
  assert.equal((await client(`${at}?maker=__proto__`)).status, 404);
});

test('request hygiene: origin, content type, size, method, rate limits', async (t) => {
  const { app, base, browser } = await start({ limits: { auth: 3, design: 2 }, designer: async () => ({ message: 'ok', options: [], suggestions: [] }) });
  t.after(() => app.close());
  const call = browser();
  const body = { email: 'x@example.com', password: 'whatever1' };
  assert.equal((await call('/api/login', body, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('/api/logout', {}, { origin: 'null' })).status, 403);
  assert.equal((await call('/api/logout', {}, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await call('/api/logout', {}, { origin: base })).status, 200);
  assert.equal((await call('/api/logout', 'a=1', { 'content-type': 'application/x-www-form-urlencoded' })).status, 415);
  assert.equal((await call('/api/register', '{nope')).status, 400);
  assert.equal((await call('/api/register', JSON.stringify({ name: 'x'.repeat(70_000) }))).status, 413);
  assert.equal((await fetch(`${base}/api/designs`, { method: 'DELETE' })).status, 405);
  assert.equal((await call('/api/nothing')).status, 404);
  const member = await join_(browser, 'client');
  assert.equal((await call('/api/login', body)).status, 429, 'register and login share one limit per address');
  assert.equal((await call('/api/design', { prompt: 'a' })).status, 401);
  assert.equal((await member('/api/design', { prompt: 'a' })).status, 200);
  assert.equal((await member('/api/design', { prompt: 'a' })).status, 200);
  assert.equal((await member('/api/design', { prompt: 'a' })).status, 429);
});

test('the designer receives checked input, and its failures stay private', async (t) => {
  let got;
  const { app, browser } = await start({
    designer: async (...args) => {
      got = args;
      if (args[0] === 'boom') throw new Error('secret detail');
      return { message: 'ok', options: [], suggestions: [] };
    },
  });
  t.after(() => app.close());
  assert.deepEqual((await browser()('/api/health')).data, { ai: true });
  const call = await join_(browser, 'client');
  assert.equal((await call('/api/design', { prompt: '  ' })).status, 400);
  assert.equal((await call('/api/design', { prompt: 'x', images: 'no' })).status, 400);
  assert.equal((await call('/api/design', { prompt: 'x', images: [PNG, PNG, PNG] })).status, 400);
  assert.equal((await call('/api/design', { prompt: 'x', images: ['https://example.com/a.png'] })).status, 400);
  assert.equal((await call('/api/design', { prompt: 'x', images: [TOO_BIG] })).status, 413);
  assert.equal(got, undefined);

  assert.equal((await call('/api/design', { prompt: 'x'.repeat(900), current: { a: 1 }, history: ['h'], locks: ['Case'], images: [PNG, JPEG] })).status, 200);
  assert.deepEqual(got, ['x'.repeat(600), { a: 1 }, ['h'], ['Case'], [PNG, JPEG]]);

  t.mock.method(console, 'error', () => {});
  const failed = await call('/api/design', { prompt: 'boom' });
  assert.equal(failed.status, 502);
  assert.equal(JSON.stringify(failed.data).includes('secret'), false);
});

test('static files are served and the data folder is not reachable', async (t) => {
  const { app, browser } = await start();
  t.after(() => app.close());
  const call = browser();
  assert.match(String((await call('/')).data), /<title>Trait\b/);
  assert.equal((await call('/js/api.js')).status, 200);
  assert.equal((await call('/..%2fserver.js')).status, 404);
  assert.equal((await call('/..%2fdata/db.json')).status, 404);
  assert.equal((await call('/%E0%A4%A')).status, 400);
  assert.equal((await call('/api/design', { prompt: 'x' })).status, 503);
});

test('AI proposals go through the engine before they reach the client', async (t) => {
  const reply = { message: 'Here.', options: [{ name: 'Pocket', story: 's', design: { caliber: 'eta-6497-1', caseDiameter: 36, dateWindow: true } }], suggestions: [] };
  let params;
  const client = { beta: { messages: { create: async (p) => { params = p; return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(reply) }] }; } } } };
  const { app, browser } = await start({ designer: createDesigner(client) });
  t.after(() => app.close());

  const member = await join_(browser, 'client');
  const { status, data } = await member('/api/design', { prompt: 'a pocket watch for the wrist' });
  assert.equal(status, 200);
  assert.equal(params.output_config.format.type, 'json_schema');
  assert.equal(data.options[0].design.dateWindow, false);
  assert.ok(data.options[0].design.caseDiameter >= 40);
  assert.ok(data.options[0].adjusted.length >= 1);
});

// ---------- api.js: the same story must play out on the server and in the demo ----------
async function story(t, backends) {
  const { client, maker, identity } = backends;
  assert.equal(await client.me(), null);
  await assert.rejects(client.designs.list(), /sign in/);
  await client.register(identity('client', 'Noa', ''));
  await maker.register(identity('maker', 'Avi', 'Avi & Sons'));
  assert.equal((await client.me()).role, 'client');

  const saved = await client.designs.save({ name: 'First', design: {} });
  await client.designs.save({ id: saved.id, name: 'Second', design: saved.design });
  assert.deepEqual((await client.designs.list()).map((d) => d.name), ['Second']);
  await client.designs.remove(saved.id);
  assert.deepEqual(await client.designs.list(), []);

  await assert.rejects(client.upload('data:text/html;base64,PGI+'), /JPEG, PNG or WebP/);
  const up = await client.upload(PNG);
  const c = await client.commissions.create({ title: 'T', notes: '', design: {}, reference: up.url });
  assert.equal(c.reference, up.url);
  await assert.rejects(client.commissions.create({ design: UNBUILDABLE }), /cannot be made/);
  await assert.rejects(maker.commissions.create({ design: {} }), /Only clients/);
  assert.equal((await maker.commissions.list())[0].myQuote, null);
  const quote = await maker.commissions.quote(c.id, OFFER);
  await assert.rejects(client.commissions.quote(c.id, OFFER), /Only watchmakers/);
  await client.commissions.send(c.id, 'Hello', quote.makerId);
  await maker.commissions.send(c.id, 'Welcome');
  assert.deepEqual((await client.commissions.messages(c.id, quote.makerId)).map((m) => m.from), ['client', 'maker']);
  assert.equal((await maker.commissions.messages(c.id)).length, 2);
  const accepted = await client.commissions.accept(c.id, quote.id);
  await assert.rejects(maker.orders.step(c.id, { done: true }), /not your turn/);
  // The whole order, the same calls in both homes: pay, work with a photo, approve, to the end.
  const pay = async (key) => {
    const now = await client.commissions.get(c.id);
    assert.equal((await client.orders.pay(c.id, now.order.money.payments.find((p) => p.key === key).id)).paid, true);
  };
  const work = async (body = {}) => maker.orders.step(c.id, { done: true, ...body });
  const photo = async () => [(await maker.upload(JPEG)).id];
  assert.equal(accepted.order.step, 'deposit');
  await pay('deposit');
  await assert.rejects(work(), /photo/);
  await work({ photos: await photo(), notes: 'Drawing A' });
  await client.orders.review(c.id, { approve: true });
  await work();
  await work();
  await work({ photos: await photo() });
  await client.orders.review(c.id, { approve: true });
  await pay('progress');
  await work();
  await assert.rejects(work(), /accuracy/);
  await work({ readings: { rate: 3, waterBar: 10 } });
  await work({ photos: await photo() });
  await client.orders.review(c.id, { approve: true });
  await pay('final');
  await work({ shipping: { carrier: 'Courier', tracking: 'T1', insuredValue: 5000 } });
  await client.orders.deliver(c.id);
  const final = await client.commissions.get(c.id);
  assert.equal(final.status, 'delivered');
  assert.deepEqual([final.order.step, final.order.money.held, final.order.money.due], ['warranty', 0, 0]);
  assert.deepEqual(final.order, (await maker.commissions.get(c.id)).order, 'both sides read one record');
  assert.equal(final.quotes[0].maker, 'Avi & Sons');
  assert.equal((await maker.commissions.get(c.id)).myQuote.id, quote.id);
  await client.logout();
  assert.equal(await client.me(), null);
  return final;
}

const stubbed = new WeakMap(); // per test: each global as it was before the first stub
const stubGlobals = (t, values) => {
  let before = stubbed.get(t);
  if (!before) {
    stubbed.set(t, before = new Map());
    t.after(() => {
      for (const [k, d] of before) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
    });
  }
  for (const [k, value] of Object.entries(values)) {
    if (!before.has(k)) before.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
    Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  }
};

const fakeStorage = (quota = Infinity) => {
  const data = new Map();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => { if (String(v).length > quota) throw new Error('QuotaExceededError'); data.set(k, String(v)); },
    removeItem: (k) => data.delete(k),
  };
};

test('api.js in server mode', async (t) => {
  const { app, base, browser } = await start();
  t.after(() => app.close());
  const real = globalThis.fetch;
  // Each backend gets its own cookie, as two browsers would.
  let active;
  const jars = new Map();
  stubGlobals(t, {
    fetch: async (path, init = {}) => {
      const who = active;
      const res = await real(`${base}/${path}`, { ...init, headers: { ...init.headers, cookie: jars.get(who) ?? '' } });
      const set = res.headers.get('set-cookie');
      if (set) jars.set(who, set.split(';')[0]);
      return res;
    },
  });
  const as = (who, api) => new Proxy(api, {
    get: (target, key) => {
      const v = target[key];
      if (typeof v === 'function') return (...args) => { active = who; return v(...args); };
      return v && typeof v === 'object' ? as(who, v) : v;
    },
  });
  const client = as('client', await createBackend()), maker = as('maker', await createBackend());
  assert.equal(client.mode, 'server');
  assert.equal(client.ai, false);
  const identity = (role, name, workshop) => ({ role, name, workshop, country: 'CH', email: `${name.toLowerCase()}@example.com`, password: 'correct horse' });
  await story(t, { client, maker, identity });
  assert.equal((await client.login({ email: 'noa@example.com', password: 'correct horse' })).name, 'Noa');
  await assert.rejects(client.login({ email: 'noa@example.com', password: 'bad password' }), /incorrect/);
  assert.ok(browser);
});

test('api.js in demo mode behaves the same and keeps no credentials', async (t) => {
  const local = fakeStorage();
  const offline = async () => { throw new TypeError('offline'); };
  stubGlobals(t, { fetch: offline, localStorage: local, sessionStorage: fakeStorage() });
  const client = await createBackend();
  assert.equal(client.mode, 'demo');
  assert.equal(client.ai, false);
  // Two tabs: the same storage, each with its own session storage.
  const tabs = [fakeStorage(), fakeStorage()];
  const inTab = async (i) => { globalThis.sessionStorage = tabs[i]; return createBackend(); };
  const inOwnTab = async (i) => {
    const api = await inTab(i);
    const wrap = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k,
      typeof v === 'function' ? (...args) => { globalThis.sessionStorage = tabs[i]; return v(...args); } : v && typeof v === 'object' ? wrap(v) : v]));
    return wrap(api);
  };
  const identity = (role, name, workshop) => ({ role, name, workshop, country: 'CH', email: 'secret@example.com', password: 'super secret' });
  const a = await inOwnTab(0), b = await inOwnTab(1);
  tabs[0].setItem('atelier.demo.user', ''); // each tab starts signed out
  await story(t, { client: a, maker: b, identity });
  const kept = local.data.get('atelier.demo');
  assert.equal(/secret|password/.test(kept), false);
  const back = await a.login({ role: 'client', name: 'Noa', workshop: '' });
  assert.equal('email' in back, false);
  assert.equal((await a.commissions.list()).length, 1, 'signing in again finds the same demo identity');
});

test('demo mode reports full storage and works without any', async (t) => {
  const offline = async () => ({ ok: false, json: async () => ({}) });
  stubGlobals(t, { fetch: offline, localStorage: fakeStorage(400), sessionStorage: undefined });
  const small = await createBackend();
  await small.register({ role: 'client', name: 'N' });
  await assert.rejects(small.designs.save({ name: 'x', design: {} }), /storage is full/);
  assert.deepEqual(await small.designs.list(), [], 'a failed write changes nothing');

  Object.defineProperty(globalThis, 'localStorage', { get: () => { throw new Error('SecurityError'); }, configurable: true });
  const none = await createBackend();
  await none.register({ role: 'client', name: 'N' });
  await none.designs.save({ name: 'x', design: {} });
  assert.equal((await none.designs.list()).length, 1);
});

// ---------- security ----------
const MINUTE_AI = async () => ({ message: 'ok', options: [], suggestions: [] });

test('unverified watchmakers see nothing until the CLI approves them', async (t) => {
  const { app, dir, dataFile, browser } = await start({ openMakers: false });
  t.after(() => app.close());
  const client = await join_(browser, 'client'), maker = await join_(browser, 'maker');
  const email = maker.user.email;
  const { data: up } = await client('/api/uploads', { dataUrl: PNG });
  const { data: c } = await client('/api/commissions', { design: {}, reference: up.url });
  const at = `/api/commissions/${c.id}`;
  for (const [path, body] of [['/api/commissions'], [at], [`${at}/quotes`, OFFER], [`${at}/messages`], [`${at}/messages`, { text: 'hi' }]]) {
    const res = await maker(path, body);
    assert.equal(res.status, 403, path);
    assert.match(res.data.error, /waiting to be verified/);
  }
  assert.equal((await maker(`/${up.url}`)).status, 404);

  await assert.rejects(verifyMaker(dir, client.user.email), /not a watchmaker/);
  await assert.rejects(verifyMaker(dir, 'nobody@example.com'), /No account/);
  await verifyMaker(dir, email.toUpperCase());
  assert.equal((await maker(`/${up.url}`)).status, 200);
  const quote = await maker(`${at}/quotes`, OFFER);
  assert.equal(quote.status, 201);
  assert.equal((await maker('/api/me')).data.user.verified, true);
  // The server's own save keeps the mark, and a restart reads it again.
  assert.equal(JSON.parse(await readFile(dataFile, 'utf8')).users.find((u) => u.id === maker.user.id).verified, true);

  await verifyMaker(dir, email, false);
  assert.equal((await maker(at)).status, 403);
  assert.equal((await client(`${at}/accept`, { quoteId: quote.data.id })).status, 409);
  assert.equal(Object.hasOwn(JSON.parse(await readFile(dataFile, 'utf8')), 'openMakers'), false);
});

test('the designer needs a session and keeps within its budgets', async (t) => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const { app, browser } = await start({
    limits: { designPerUser: 2, designGlobal: 3, designConcurrency: 1 },
    designer: async (prompt) => { if (prompt === 'slow') await gate; return MINUTE_AI(); },
  });
  t.after(() => app.close());
  assert.equal((await browser()('/api/design', { prompt: 'a' })).status, 401);
  const a = await join_(browser, 'client'), b = await join_(browser, 'client');
  assert.equal((await a('/api/design', { prompt: { toString: 1 } })).status, 400);
  assert.equal((await a('/api/design', { prompt: 7 })).status, 400);
  const slow = a('/api/design', { prompt: 'slow' });
  await new Promise((r) => setTimeout(r, 100));
  assert.match((await b('/api/design', { prompt: 'a' })).data.error, /busy/);
  release();
  assert.equal((await slow).status, 200);
  assert.equal((await a('/api/design', { prompt: 'a', history: [{ text: { toString: 1 } }], locks: [{ toString: 1 }] })).status, 200);
  assert.match((await a('/api/design', { prompt: 'a' })).data.error, /come back tomorrow/);
  assert.equal((await b('/api/design', { prompt: 'a' })).status, 200);
  assert.match((await b('/api/design', { prompt: 'a' })).data.error, /limit for today/);
});

test('uploads are limited by bytes and unused ones are deleted', async (t) => {
  const { app, dir, browser } = await start({ limits: { userBytes: 36, globalBytes: 46, unusedUploads: 2 } });
  t.after(() => app.close());
  const a = await join_(browser, 'client'), b = await join_(browser, 'client');
  const first = (await a('/api/uploads', { dataUrl: PNG })).data;
  assert.equal((await a('/api/commissions', { design: {}, reference: first.url })).status, 201);
  const spare = [];
  for (let i = 0; i < 3; i++) {
    const res = await a('/api/uploads', { dataUrl: JPEG }); // 8 bytes; the referenced PNG is 12
    if (res.status === 201) spare.push(res.data);
    else assert.match(res.data.error, /storage limit/);
  }
  assert.equal(spare.length, 3, 'unused photos beyond the newest two make room');
  assert.equal((await a(`/${spare[0].url}`)).status, 404);
  assert.equal((await a(`/${first.url}`)).status, 200);
  assert.equal((await readdir(join(dir, 'uploads'))).length, 3);
  assert.equal((await b('/api/uploads', { dataUrl: PNG })).status, 201);
  assert.equal((await b('/api/uploads', { dataUrl: PNG })).status, 507);
});

test('old unused uploads are swept, sessions and registrations are capped', async (t) => {
  const { app, dir, browser } = await start({ limits: { unusedMs: 50, sessions: 2, registrations: 2 } });
  t.after(() => app.close());
  const a = await join_(browser, 'client');
  await a('/api/uploads', { dataUrl: PNG });
  await new Promise((r) => setTimeout(r, 80));
  await a('/api/uploads', { dataUrl: PNG });
  assert.equal((await readdir(join(dir, 'uploads'))).length, 1);

  const oldest = a.cookie(), logins = [];
  for (let i = 0; i < 2; i++) {
    const tab = browser();
    assert.equal((await tab('/api/login', { email: a.user.email, password: 'correct horse' })).status, 200);
    logins.push(tab);
  }
  assert.equal((await browser()('/api/me', undefined, { cookie: oldest })).data.user, null);
  for (const tab of logins) assert.ok((await tab('/api/me')).data.user);

  await join_(browser, 'client');
  const third = await browser()('/api/register', { role: 'client', name: 'x', email: 'third@example.com', password: 'long enough' });
  assert.equal(third.status, 429);
});

test('client address behind a proxy, and a limit per email', async (t) => {
  const attempt = (call, ip, email = 'v@example.com') => call('/api/login', { email, password: 'wrong password' }, { 'x-forwarded-for': `9.9.9.9, ${ip}` });
  const direct = await start({ limits: { auth: 2 } });
  t.after(() => direct.app.close());
  const call = direct.browser();
  for (const [ip, status] of [['1.1.1.1', 401], ['2.2.2.2', 401], ['3.3.3.3', 429]]) assert.equal((await attempt(call, ip)).status, status, 'header ignored');

  const proxied = await start({ trustProxy: 1, limits: { auth: 2, loginPerEmail: 3 } });
  t.after(() => proxied.app.close());
  const p = proxied.browser();
  for (const [ip, status] of [['1.1.1.1', 401], ['1.1.1.1', 401], ['1.1.1.1', 429], ['2.2.2.2', 401], ['3.3.3.3', 429]]) {
    assert.equal((await attempt(p, ip)).status, status, ip);
  }
  assert.equal((await attempt(p, '4.4.4.4', 'other@example.com')).status, 401);
});

test('after the award only the chosen watchmaker keeps the photo and the conversation', async (t) => {
  const { app, browser } = await start();
  t.after(() => app.close());
  const client = await join_(browser, 'client'), won = await join_(browser, 'maker'), lost = await join_(browser, 'maker');
  const { data: up } = await client('/api/uploads', { dataUrl: PNG });
  const { data: c } = await client('/api/commissions', { design: {}, reference: up.url });
  const at = `/api/commissions/${c.id}`;
  const { data: q } = await won(`${at}/quotes`, OFFER);
  await lost(`${at}/quotes`, OFFER);
  await lost(`${at}/messages`, { text: 'before' });
  assert.equal((await lost(`/${up.url}`)).status, 200);
  await client(`${at}/accept`, { quoteId: q.id });
  assert.equal((await lost(`/${up.url}`)).status, 404);
  assert.equal((await lost(at)).data.reference, null);
  assert.equal((await lost(`${at}/messages`, { text: 'after' })).status, 403);
  assert.equal((await client(`${at}/messages`, { text: 'after', makerId: lost.user.id })).status, 403);
  assert.equal((await lost(`${at}/messages`)).data.length, 1, 'their own history stays readable');
  assert.equal((await won(`/${up.url}`)).status, 200);
  assert.equal((await won(at)).data.reference, up.url);
  assert.equal((await won(`${at}/messages`, { text: 'hello' })).status, 201);
  assert.equal((await client(`${at}/messages`, { text: 'hello', makerId: won.user.id })).status, 201);
});

test('only plain values are accepted, and a refused request leaves no record', async (t) => {
  const hostile = { toString: null, valueOf: null };
  const d = normalize({ engraving: hostile, waterResistance: hostile, caseDiameter: hostile, dialColor: ['#000000'], caliber: hostile });
  assert.deepEqual(d, normalize());
  const { app, browser } = await start();
  t.after(() => app.close());
  const client = await join_(browser, 'client'), maker = await join_(browser, 'maker');
  assert.equal((await client('/api/designs', { name: hostile, design: { engraving: hostile, waterResistance: hostile } })).status, 201);
  const { data: c } = await client('/api/commissions', { title: hostile, design: { caseDiameter: hostile } });
  const at = `/api/commissions/${c.id}`;
  assert.equal((await maker(`${at}/quotes`, { ...OFFER, price: hostile })).status, 400);
  assert.equal((await maker(`/api/orders/${c.id}/step`, { notes: hostile, photos: hostile })).status, 403, 'no order yet, and nothing hostile is read');
  assert.equal((await client('/api/designs')).data.length, 1);
});

test('another house’s name is never engraved', async (t) => {
  const { app, browser } = await start();
  t.after(() => app.close());
  const client = await join_(browser, 'client');
  assert.equal((await client('/api/designs', { design: { engraving: 'Rolex Oyster' } })).data.design.engraving, '');
  assert.equal((await client('/api/commissions', { design: { engraving: `${'x'.repeat(36)} hublot` } })).data.design.engraving, '');
  assert.equal(normalize({ engraving: 'For Noa' }).engraving, 'For Noa');
});

test('security headers and allowed hosts', async (t) => {
  const { app, browser } = await start({ allowedHosts: ['127.0.0.1'] });
  t.after(() => app.close());
  const page = await browser()('/');
  const csp = page.headers.get('content-security-policy');
  for (const part of ["script-src 'self'", 'https://fonts.googleapis.com', 'https://fonts.gstatic.com', 'data: blob:', "frame-ancestors 'self'"]) assert.ok(csp.includes(part), part);
  const other = await start({ allowedHosts: ['atelier.example'] });
  t.after(() => other.app.close());
  assert.equal((await other.browser()('/')).status, 421);
});

test('one sender cannot fill a conversation', () => {
  const db = market.prepare({});
  const client = { id: 'c', role: 'client', name: 'C' }, maker = { id: 'm', role: 'maker', name: 'M', verified: true };
  db.users.push(client, maker);
  const c = market.createCommission(db, client, { design: {} });
  market.quoteCommission(db, maker, c.id, OFFER);
  for (let i = 0; i < 250; i++) market.sendMessage(db, client, c.id, 'x', maker.id);
  assert.throws(() => market.sendMessage(db, client, c.id, 'x', maker.id), /message limit/);
  market.sendMessage(db, maker, c.id, 'still room');
});

test('api.js: the Claude designer is offered only to a signed-in user; demo makers are verified', async (t) => {
  const { app, base } = await start({ designer: MINUTE_AI });
  t.after(() => app.close());
  const real = globalThis.fetch;
  let jar = '';
  stubGlobals(t, {
    fetch: async (path, init = {}) => {
      const res = await real(`${base}/${path}`, { ...init, headers: { ...init.headers, cookie: jar } });
      jar = res.headers.get('set-cookie')?.split(';')[0] ?? jar;
      return res;
    },
  });
  const api = await createBackend();
  await api.me();
  assert.deepEqual([api.serverAi, api.ai], [true, false]);
  await api.register({ role: 'client', name: 'N', email: 'ai@example.com', password: 'correct horse' });
  assert.equal(api.ai, true);
  await api.logout();
  assert.equal(api.ai, false);

  stubGlobals(t, { fetch: async () => { throw new TypeError('offline'); }, localStorage: fakeStorage(), sessionStorage: fakeStorage() });
  const demo = await createBackend();
  assert.equal((await demo.register({ role: 'maker', name: 'A', workshop: 'W', country: 'JP' })).verified, true);
  assert.deepEqual(await demo.commissions.list(), []);
});

// ---------- Sign in with Google, with our own key standing in for Google's ----------
const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048 });
const GOOGLE = pair(), IMPOSTOR = pair();
const jwk = { ...GOOGLE.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
function idToken(claims = {}, { key = GOOGLE.privateKey, header = {}, signature } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'RS256', kid: 'k1', typ: 'JWT', ...header })}.${b64({
    iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: '1001', email: 'Gil@Gmail.com', email_verified: true,
    name: 'Gil Google', iat: now, exp: now + 3600, ...claims,
  })}`;
  return `${body}.${signature ?? createSign('RSA-SHA256').update(body).sign(key).toString('base64url')}`;
}

async function withGoogle(t, options = {}) {
  let fetches = 0;
  const server = await start({ googleClientId: CLIENT_ID, fetchJwks: async () => { fetches += 1; return { keys: [jwk], maxAge: 3600 }; }, ...options });
  t.after(() => server.app.close());
  /** One browser: asks for its nonce, then sends a token carrying it. */
  const signIn = async (claims, body = {}, how, call = server.browser()) => {
    const { data } = await call('/api/google/nonce');
    const res = await call('/api/google', { credential: idToken({ nonce: data.nonce, ...claims }, how), ...body });
    return { ...res, call };
  };
  return { ...server, signIn, fetches: () => fetches };
}

test('Google sign-in is off, and the policy unchanged, without a client ID', async (t) => {
  const { app, browser } = await start();
  t.after(() => app.close());
  assert.equal((await browser()('/api/google/nonce')).status, 404);
  assert.equal((await browser()('/api/google', { credential: idToken() })).status, 404);
  const page = await browser()('/');
  assert.doesNotMatch(page.headers.get('content-security-policy'), /accounts\.google\.com|frame-src/);
  assert.equal(page.headers.get('referrer-policy'), 'same-origin');
});

test('Google sign-in: the policy admits Google only when configured', async (t) => {
  const { browser } = await withGoogle(t);
  assert.deepEqual((await browser()('/api/health')).data, { ai: false, google: CLIENT_ID });
  const csp = (await browser()('/')).headers.get('content-security-policy');
  assert.match(csp, /script-src 'self' https:\/\/accounts\.google\.com\/gsi\/client;/);
  assert.match(csp, /frame-src https:\/\/accounts\.google\.com\/gsi\/;/);
  assert.match(csp, /connect-src 'self' https:\/\/accounts\.google\.com\/gsi\/;/);
  assert.match(csp, /https:\/\/accounts\.google\.com\/gsi\/style;/);
});

test('Google sign-in: forged, expired and misdirected tokens are refused', async (t) => {
  const { signIn, browser, dataFile } = await withGoogle(t);
  const past = Math.floor(Date.now() / 1000) - 7200;
  const hmac = (() => {
    const body = `${b64({ alg: 'HS256', kid: 'k1' })}.${b64({ aud: CLIENT_ID })}`;
    return `${body}.${createHmac('sha256', JSON.stringify(jwk)).update(body).digest('base64url')}`;
  })();
  const bad = {
    'another key': [{}, { key: IMPOSTOR.privateKey }],
    'no signature': [{}, { header: { alg: 'none' }, signature: '' }],
    'unknown key id': [{}, { header: { kid: 'k2' } }],
    'RS512': [{}, { header: { alg: 'RS512' } }],
    expired: [{ iat: past - 3600, exp: past }],
    'no expiry': [{ exp: undefined }],
    'wrong audience': [{ aud: 'someone-else.apps.googleusercontent.com' }],
    'audience list': [{ aud: [CLIENT_ID, 'x'] }],
    'wrong issuer': [{ iss: 'https://accounts.google.com.evil.example' }],
    'unverified email': [{ email_verified: false }],
    'no subject': [{ sub: '' }],
  };
  for (const [what, [claims, how]] of Object.entries(bad)) {
    const res = await signIn(claims, { role: 'client' }, how);
    assert.equal(res.status, 401, what);
    assert.equal((await res.call('/api/me')).data.user, null, what);
  }
  const [head, , sig] = idToken().split('.');
  for (const credential of [undefined, 7, '', 'a.b.c', hmac, `${head}.${b64({ aud: CLIENT_ID, sub: 'x' })}.${sig}`, 'x'.repeat(5000)]) {
    assert.equal((await browser()('/api/google', { credential, role: 'client' })).status, 401, String(credential).slice(0, 40));
  }
  await assert.rejects(readFile(dataFile), { code: 'ENOENT' }, 'nothing was stored');
});

test('Google sign-in: the nonce binds a token to one browser and one use', async (t) => {
  const { browser } = await withGoogle(t);
  const call = browser(), thief = browser();
  const { data } = await call('/api/google/nonce');
  assert.equal((await call('/api/google/nonce')).data.nonce, data.nonce, 'two tabs share it');
  const credential = idToken({ nonce: data.nonce });
  assert.equal((await thief('/api/google', { credential, role: 'client' })).status, 401, 'no cookie');
  await thief('/api/google/nonce');
  assert.equal((await thief('/api/google', { credential, role: 'client' })).status, 401, 'another cookie');
  assert.equal((await call('/api/google', { credential: idToken({ nonce: 'made-up' }), role: 'client' })).status, 401);
  assert.equal((await call('/api/google', { credential: idToken(), role: 'client' })).status, 401, 'no nonce');
  const cross = await call('/api/google', { credential, role: 'client' }, { origin: 'https://evil.example' });
  assert.equal(cross.status, 403);
  const cookie = call.cookie();
  assert.equal((await call('/api/google', { credential, role: 'client' })).status, 200);
  const replay = await browser()('/api/google', { credential }, { cookie });
  assert.equal(replay.status, 401, 'a token signs in once');
});

test('Google sign-in: role at first sign-up, matched by sub afterwards, makers unverified', async (t) => {
  const { signIn, browser, dataFile, fetches } = await withGoogle(t, { openMakers: false });
  const call = browser();
  const { data } = await call('/api/google/nonce');
  const credential = idToken({ nonce: data.nonce });
  const ask = await call('/api/google', { credential });
  assert.deepEqual([ask.status, ask.data.code], [409, 'role_required']);
  assert.equal((await call('/api/google', { credential, role: 'admin' })).status, 400);
  const made = await call('/api/google', { credential, role: 'maker', workshop: 'Bench', country: 'Italy', verified: true, email: 'other@example.com' });
  assert.equal(made.status, 200);
  const { user } = made.data;
  assert.deepEqual([user.role, user.name, user.email, user.verified], ['maker', 'Gil Google', 'gil@gmail.com', false]);
  assert.equal('googleSub' in user, false);
  assert.match(made.setCookie, /atelier_session=.*HttpOnly; SameSite=Strict/);
  assert.equal((await call('/api/commissions')).status, 403, 'still needs verification');

  const again = await signIn({ email: 'renamed@gmail.com' }, { role: 'client' });
  assert.deepEqual([again.data.user.id, again.data.user.role], [user.id, 'maker']);
  assert.equal(fetches(), 1, 'keys are cached');

  for (const password of ['', 'anything at all']) {
    assert.equal((await browser()('/api/login', { email: 'gil@gmail.com', password })).status, 401, 'no password sign-in');
  }
  assert.equal((await browser()('/api/register', { role: 'client', name: 'X', email: 'gil@gmail.com', password: 'long enough' })).status, 409);
  assert.equal((await signIn({ sub: '2002' }, { role: 'client', password: 'guess' })).status, 409, 'another Google account, same address');
  assert.equal(JSON.parse(await readFile(dataFile, 'utf8')).users.length, 1);
});

test('Google sign-in: an existing password account is joined only with its password', async (t) => {
  const { signIn, browser, dataFile } = await withGoogle(t);
  // Somebody registers an address they were never asked to prove.
  const first = browser();
  const made = await first('/api/register', { role: 'client', name: 'Squatter', email: 'gil@gmail.com', password: 'squatters own' });

  for (const password of [undefined, 'not this one']) {
    const res = await signIn({}, { role: 'client', password });
    assert.deepEqual([res.status, res.data.code], [409, 'password_required']);
    assert.equal((await res.call('/api/me')).data.user, null);
  }
  assert.equal(JSON.parse(await readFile(dataFile, 'utf8')).users[0].googleSub, undefined);

  const linked = await signIn({}, { password: 'squatters own', role: 'maker' });
  assert.deepEqual([linked.status, linked.data.user.id, linked.data.user.role], [200, made.data.user.id, 'client']);
  assert.equal((await signIn({})).data.user.id, made.data.user.id, 'no password needed once linked');
  assert.equal((await browser()('/api/login', { email: 'gil@gmail.com', password: 'squatters own' })).status, 200);
});

test('Google sign-in: password guesses and new accounts are limited; lost keys fail closed', async (t) => {
  const limited = await withGoogle(t, { limits: { loginPerEmail: 2, registrations: 1 } });
  await limited.browser()('/api/register', { role: 'client', name: 'A', email: 'gil@gmail.com', password: 'long enough' });
  const statuses = [];
  for (let i = 0; i < 3; i++) statuses.push((await limited.signIn({}, { password: 'wrong one' })).status);
  assert.deepEqual(statuses, [409, 409, 429]);
  assert.equal((await limited.signIn({ sub: '9', email: 'new@gmail.com' }, { role: 'client' })).status, 429);

  t.mock.method(console, 'error', () => {});
  const down = await withGoogle(t, { fetchJwks: async () => { throw new Error('offline'); } });
  assert.equal((await down.signIn({}, { role: 'client' })).status, 503);
});

test('profile updates change only one’s own name and workshop details', async (t) => {
  const { app, browser } = await start({ openMakers: false });
  t.after(() => app.close());
  assert.equal((await browser()('/api/profile', { name: 'X' })).status, 401);
  const maker = await join_(browser, 'maker', { country: 'IL' });
  const res = await maker('/api/profile', { workshop: 'New Bench', bio: 'Forty years', role: 'client', verified: true, email: 'x@y.zz' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { ...maker.user, workshop: 'New Bench', bio: 'Forty years' });
  assert.equal((await maker('/api/profile', { name: '  ' })).status, 400);
  // A watchmaker's country is one from the list and cannot be emptied; a name is kept as its code.
  assert.equal((await maker('/api/profile', { country: '' })).status, 400);
  assert.equal((await maker('/api/profile', { country: 'Atlantis' })).status, 400);
  assert.equal((await maker('/api/profile', { country: 'japan' })).data.country, 'JP');
  assert.deepEqual((await maker('/api/me')).data.user, { ...maker.user, workshop: 'New Bench', bio: 'Forty years', country: 'JP' });
});

test('api.js: Google and profile calls, in server and demo mode', async (t) => {
  const { base } = await withGoogle(t);
  const real = globalThis.fetch;
  const jar = new Map();
  stubGlobals(t, {
    fetch: async (path, init = {}) => {
      const cookie = [...jar].map((pair_) => pair_.join('=')).join('; ');
      const res = await real(`${base}/${path}`, { ...init, headers: { ...init.headers, cookie } });
      for (const set of res.headers.getSetCookie()) jar.set(...set.split(';')[0].split('='));
      return res;
    },
  });
  const api = await createBackend();
  assert.equal(api.googleClientId, CLIENT_ID);
  const credential = idToken({ nonce: await api.googleNonce() });
  await assert.rejects(api.loginWithGoogle({ credential }), { code: 'role_required', status: 409 });
  assert.equal((await api.loginWithGoogle({ credential, role: 'client' })).email, 'gil@gmail.com');
  assert.equal((await api.updateProfile({ name: 'Gil B' })).name, 'Gil B');
  assert.equal((await api.me()).name, 'Gil B');

  stubGlobals(t, { fetch: async () => { throw new TypeError('offline'); }, localStorage: fakeStorage(), sessionStorage: fakeStorage() });
  const demo = await createBackend();
  assert.equal(demo.googleClientId, null);
  await assert.rejects(demo.loginWithGoogle({ credential, role: 'client' }), /not available/);
  await assert.rejects(demo.googleNonce(), /not available/);
  assert.equal(await demo.me(), null);
  await assert.rejects(demo.updateProfile({ name: 'X' }), /sign in/);
  await demo.register({ role: 'maker', name: 'A', workshop: 'W', country: 'DE' });
  assert.equal((await demo.updateProfile({ workshop: 'W2' })).workshop, 'W2');
  assert.equal((await demo.me()).workshop, 'W2');
});

test('saved versions are grouped into watches', async (t) => {
  const { app, browser } = await start();
  t.after(() => app.close());
  const a = await join_(browser, 'client'), b = await join_(browser, 'client');

  // Versions of one watch share its id and are numbered in the order they arrive.
  const one = (await a('/api/designs', { name: 'Diver', design: {}, watchId: 'w-1', note: ' Strap colour: oxblood ' })).data;
  assert.equal(one.watchId, 'w-1');
  assert.equal(one.version, 1);
  assert.equal(one.note, 'Strap colour: oxblood');
  assert.ok(one.createdAt);
  const two = (await a('/api/designs', { name: 'Diver', design: { caseDiameter: 40 }, watchId: 'w-1' })).data;
  assert.equal(two.version, 2);
  assert.equal('note' in two, false);
  assert.equal((await a('/api/designs', { name: 'Diver', design: {}, watchId: 'w-1', version: 7 })).data.version, 7);
  assert.equal((await a('/api/designs', { name: 'Diver', design: {}, watchId: 'w-1' })).data.version, 8);
  // Left out, the design is a new watch of its own.
  const lone = (await a('/api/designs', { name: 'Dress', design: {} })).data;
  assert.match(lone.watchId, /^[\w-]{1,40}$/);
  assert.notEqual(lone.watchId, 'w-1');
  assert.equal(lone.version, 1);
  // Changing a saved version keeps it where it is.
  const changed = (await a('/api/designs', { id: one.id, name: 'Diver II', design: {}, watchId: 'elsewhere', version: 3 })).data;
  assert.deepEqual([changed.watchId, changed.version, changed.createdAt, changed.name], ['w-1', 1, one.createdAt, 'Diver II']);

  for (const bad of [{ watchId: '' }, { watchId: 'a b' }, { watchId: '<script>' }, { watchId: 'x'.repeat(41) }, { watchId: 7 }, { watchId: {} }, { watchId: ['w-1'] },
    { version: 0 }, { version: -1 }, { version: 1.5 }, { version: '2' }, { version: 10000 }, { version: {} }]) {
    assert.equal((await a('/api/designs', { name: 'Bad', design: {}, watchId: 'w-1', ...bad })).status, 400, JSON.stringify(bad));
    assert.equal((await a('/api/designs', { id: one.id, name: 'Bad', design: {}, ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await a('/api/designs', { name: 'Long', design: {}, note: 'n'.repeat(500) })).data.note.length, 140);
  assert.equal((await a('/api/designs')).data.length, 6, 'a refused save stores nothing');

  const mine = market.watches((await a('/api/designs')).data);
  const diver = mine.find((w) => w.id === 'w-1');
  assert.equal(mine.length, 3);
  assert.deepEqual(diver.versions.map((v) => v.version), [8, 7, 2, 1], 'newest first');
  assert.equal(diver.name, 'Diver');

  // A watch id means something only among its owner's designs.
  assert.equal((await b('/api/designs', { name: 'Other', design: {}, watchId: 'w-1' })).data.version, 1);
  assert.equal((await b('/api/watches/w-1/rename', { name: 'Theirs' })).status, 200);
  assert.equal((await a('/api/designs')).data.some((d) => d.name === 'Theirs'), false);

  assert.equal((await browser()('/api/watches/w-1/remove', {})).status, 401);
  assert.equal((await a('/api/watches/w-1/rename', { name: '  ' })).status, 400);
  assert.equal((await a('/api/watches/nope/rename', { name: 'x' })).status, 404);
  assert.equal((await a('/api/watches/w-1/rename', { name: 'Sea' })).data.name, 'Sea');
  assert.deepEqual(market.watches((await a('/api/designs')).data).find((w) => w.id === 'w-1').versions.map((v) => v.name), ['Sea', 'Sea', 'Sea', 'Sea']);
  assert.equal((await a('/api/watches/w-1/remove', {})).data.removed, 4);
  assert.equal((await a('/api/watches/w-1/remove', {})).status, 404);
  assert.deepEqual((await a('/api/designs')).data.map((d) => d.name).sort(), ['Dress', 'Long']);
  assert.equal((await b('/api/designs')).data.length, 1, 'another person’s watch of the same id is untouched');
});

test('designs saved before watches existed are still listed, grouped by name and sitting', async (t) => {
  const { app, dataFile, browser } = await start();
  const client = await join_(browser, 'client');
  await new Promise((r) => app.close(r));
  const db = JSON.parse(await readFile(dataFile, 'utf8'));
  const old = (id, name, updatedAt, ownerId = client.user.id) => ({ id, ownerId, name, design: normalize({}), updatedAt });
  db.designs = [
    old('d3', 'Diver', '2026-01-01T10:20:00.000Z'), old('d1', 'Diver', '2026-01-01T10:00:00.000Z'), old('d2', 'diver ', '2026-01-01T10:10:00.000Z'),
    old('d4', 'Diver', '2026-01-03T09:00:00.000Z'), // the same name on another day: a watch of its own
    old('d5', 'Dress', '2026-01-01T10:05:00.000Z'),
    old('d6', 'Diver', '2026-01-01T10:15:00.000Z', 'someone-else'),
    { ...old('d7', 'Kept', '2026-02-01T10:00:00.000Z'), watchId: 'mine', version: 4, createdAt: '2026-02-01T09:00:00.000Z' },
  ];
  await writeFile(dataFile, JSON.stringify(db));

  const again = await createApp({ dataFile, limits: { write: 1000 } });
  await new Promise((r) => again.listen(0, '127.0.0.1', r));
  t.after(() => again.close());
  const call = (path, body) => fetch(`http://127.0.0.1:${again.address().port}${path}`, {
    method: body ? 'POST' : 'GET', headers: { cookie: client.cookie(), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body),
  }).then((r) => r.json());

  const list = await call('/api/designs');
  assert.deepEqual(list.map((d) => d.id).sort(), ['d1', 'd2', 'd3', 'd4', 'd5', 'd7'], 'nothing is lost');
  const cards = market.watches(list);
  assert.deepEqual(cards.map((w) => w.versions.map((v) => v.id).join()).sort(), ['d3,d2,d1', 'd4', 'd5', 'd7']);
  assert.ok(list.every((d) => /^[\w-]{1,40}$/.test(d.watchId) && Number.isInteger(d.version) && d.createdAt));
  assert.deepEqual(list.find((d) => d.id === 'd7').watchId, 'mine');
  assert.equal(list.find((d) => d.id === 'd7').version, 4);

  // A new version joins the old watch, and the grouping survives being stored and loaded again.
  const watchId = list.find((d) => d.id === 'd1').watchId;
  assert.equal((await call('/api/designs', { name: 'Diver', design: {}, watchId })).version, 4);
  const stored = JSON.parse(await readFile(dataFile, 'utf8')).designs;
  assert.equal(stored.length, 8);
  assert.deepEqual(stored.filter((d) => d.watchId === watchId).map((d) => d.version).sort(), [1, 2, 3, 4]);
  assert.equal(market.watches(market.listDesigns(market.prepare({ designs: stored }), { id: client.user.id })).length, 4);
  // Lists that never met prepare() (an older copy of the page) still make one card each.
  assert.deepEqual(market.watches([{ id: 'x', name: 'A', updatedAt: '1' }, { id: 'y', name: 'A', updatedAt: '2' }]).map((w) => [w.id, w.versions.length]), [['x', 1], ['y', 1]]);
});

// ---------- watchmakers: country, verified, and where the client asks for offers from ----------
test('a watchmaker’s country is required and comes from the list; clients may leave it out', async (t) => {
  const { app, browser } = await start();
  t.after(() => app.close());
  const base = { role: 'maker', name: 'M', workshop: 'W', password: 'correct horse' };
  for (const country of [undefined, '', 'Atlantis', 'XX', 42, ['CH']]) {
    const res = await browser()('/api/register', { ...base, email: `no${String(country)}@example.com`, country });
    assert.equal(res.status, 400, String(country));
    assert.match(res.data.error, /country/i);
  }
  assert.equal((await join_(browser, 'maker', { country: 'ch' })).user.country, 'CH');
  assert.equal((await join_(browser, 'maker', { country: ' United Kingdom ' })).user.country, 'GB');
  assert.equal((await join_(browser, 'client')).user.country, '');
  assert.equal((await join_(browser, 'client', { country: 'Atlantis' })).user.country, '', 'a client’s unknown country is dropped, not refused');

  assert.equal(COUNTRIES.length, new Set(COUNTRIES.map(([code]) => code)).size);
  assert.ok(COUNTRIES.every(([code, name]) => /^[A-Z]{2}$/.test(code) && name && countryCode(name) === code));
  assert.ok(REGIONS.every((code) => countryCode(code) === code));
  assert.deepEqual([countryCode('usa'), countryCode('Mars'), countryCode(null)], ['US', '', '']);
});

test('offers come only from the countries the client chose; widening opens it at once', async (t) => {
  const { app, dir, browser } = await start({ openMakers: false });
  t.after(() => app.close());
  const client = await join_(browser, 'client');
  const swiss = await join_(browser, 'maker', { country: 'CH' }), japanese = await join_(browser, 'maker', { country: 'JP' });
  const waiting = await join_(browser, 'maker', { country: 'CH' }); // never approved
  await verifyMaker(dir, swiss.user.email);
  await verifyMaker(dir, japanese.user.email);
  // Counts are of approved watchmakers only, and never name anyone.
  assert.deepEqual((await browser()('/api/makers')).data, { total: 2, countries: { CH: 1, JP: 1 } });

  for (const offersFrom of ['CH', ['Atlantis'], [null], { CH: true }, Array.from({ length: 13 }, (_, i) => COUNTRIES[i][0])]) {
    assert.equal((await client('/api/commissions', { design: {}, offersFrom })).status, 400, JSON.stringify(offersFrom));
  }
  const { data: c } = await client('/api/commissions', { design: {}, offersFrom: ['CH', 'switzerland'] });
  assert.deepEqual(c.offersFrom, ['CH']);
  const at = `/api/commissions/${c.id}`;

  // The Swiss watchmaker sees it and quotes. The Japanese one cannot see, open or quote it.
  assert.deepEqual((await swiss('/api/commissions')).data.map((x) => x.id), [c.id]);
  assert.deepEqual((await swiss(at)).data.offersFrom, ['CH']);
  assert.deepEqual((await japanese('/api/commissions')).data, []);
  assert.equal((await japanese(at)).status, 404);
  assert.equal((await japanese(`${at}/quotes`, OFFER)).status, 404);
  assert.equal((await japanese(`${at}/messages`, { text: 'hello' })).status, 404);
  assert.equal((await swiss(`${at}/quotes`, OFFER)).status, 201);
  // An unapproved watchmaker in the right country still cannot quote.
  const refused = await waiting(`${at}/quotes`, OFFER);
  assert.equal(refused.status, 403);
  assert.match(refused.data.error, /waiting to be verified/);

  // The client is told who made the offer: name, country, verified.
  const [offer] = (await client(at)).data.quotes;
  assert.deepEqual([offer.maker, offer.makerCountry, offer.makerVerified], [swiss.user.workshop, 'CH', true]);
  assert.equal('openMakers' in (await client(at)).data, false);

  // Only the client changes the choice, and only with countries from the list.
  assert.equal((await swiss(`${at}/region`, { offersFrom: [] })).status, 403);
  assert.equal((await client(`${at}/region`, { offersFrom: ['Atlantis'] })).status, 400);
  assert.deepEqual((await client(at)).data.offersFrom, ['CH']);
  const wide = await client(`${at}/region`, { offersFrom: [] });
  assert.deepEqual([wide.status, wide.data.offersFrom], [200, []]);
  assert.deepEqual((await japanese('/api/commissions')).data.map((x) => x.id), [c.id]);
  assert.equal((await japanese(`${at}/quotes`, OFFER)).status, 201);

  // Narrowing keeps the offers already made; a watchmaker now outside cannot revise theirs.
  assert.deepEqual((await client(`${at}/region`, { offersFrom: ['JP', 'IT'] })).data.offersFrom, ['JP', 'IT']);
  assert.equal((await client(at)).data.quotes.length, 2);
  assert.equal((await swiss(at)).status, 200);
  const late = await swiss(`${at}/quotes`, OFFER);
  assert.equal(late.status, 403);
  assert.match(late.data.error, /other countries/);
  assert.equal((await japanese(`${at}/quotes`, { ...OFFER, price: 4000 })).status, 201);

  // Withdrawn approval shows at once; once an offer is accepted the choice is fixed.
  await verifyMaker(dir, swiss.user.email, false);
  const quotes = (await client(at)).data.quotes;
  assert.equal(quotes.find((q) => q.makerId === swiss.user.id).makerVerified, false);
  assert.equal((await client(`${at}/accept`, { quoteId: quotes.find((q) => q.makerId === japanese.user.id).id })).status, 200);
  assert.equal((await client(`${at}/region`, { offersFrom: [] })).status, 409);
});

test('with the testing switch on, nobody is shown as verified', () => {
  const db = market.prepare({});
  Object.defineProperty(db, 'openMakers', { value: true });
  const client = { id: 'c', role: 'client', name: 'C' }, maker = { id: 'm', role: 'maker', name: 'M', country: 'DE', verified: true, bio: 'Enamel dials' };
  db.users.push(client, maker);
  const c = market.createCommission(db, client, { design: {}, offersFrom: ['DE'] });
  market.quoteCommission(db, maker, c.id, OFFER);
  const seen = market.getCommission(db, client, c.id);
  assert.deepEqual([seen.openMakers, seen.quotes[0].makerVerified, seen.quotes[0].makerCountry, seen.quotes[0].makerAbout], [true, false, 'DE', 'Enamel dials']);
  assert.deepEqual(market.makerCounts(db), { total: 1, countries: { DE: 1 }, open: true });
});

test('data from before countries and regions still loads', () => {
  const db = market.prepare({
    users: [{ id: 'c', role: 'client', name: 'C', country: 'somewhere' }, { id: 'old', role: 'maker', name: 'Old', verified: true },
      { id: 'typed', role: 'maker', name: 'Typed', country: 'Switzerland', verified: true }, { id: 'odd', role: 'maker', name: 'Odd', country: 'Jura mountains', verified: true }],
    commissions: [{ id: 'k1', clientId: 'c', createdAt: '2026-01-01T00:00:00.000Z', status: 'open', title: 'Old order', notes: '', design: {}, referenceId: null, acceptedQuoteId: null, threads: {},
      quotes: [{ id: 'q1', makerId: 'old', maker: 'Old', price: 1, weeks: 1, currency: 'USD', quality: 'fine', notes: '', createdAt: '2026-01-02T00:00:00.000Z' }] }],
  });
  const [client, old, typed, odd] = db.users;
  // No choice was stored: the commission is open to every verified watchmaker, with or without a country.
  for (const maker of [old, typed, odd]) assert.equal(market.listCommissions(db, maker).length, 1);
  const seen = market.getCommission(db, client, 'k1');
  assert.deepEqual([seen.offersFrom, seen.quotes[0].makerCountry, seen.quotes[0].makerVerified], [[], '', true]);
  assert.deepEqual([market.publicUser(old).country, market.publicUser(typed).country, market.publicUser(odd).country, market.publicUser(client).country], ['', 'CH', '', '']);
  assert.deepEqual(market.makerCounts(db), { total: 3, countries: { CH: 1 } });
  // A country typed by hand before the list counts; no country means only "anywhere" commissions are shown.
  market.setOffersFrom(db, client, 'k1', ['CH']);
  assert.equal(market.listCommissions(db, typed).length, 1);
  assert.equal(market.listCommissions(db, odd).length, 0);
  assert.equal(market.listCommissions(db, old).length, 1, 'their earlier offer keeps the commission in their list');
  assert.throws(() => market.quoteCommission(db, old, 'k1', OFFER), /other countries/);
  // A legacy watchmaker is asked for a country when they next save their details.
  assert.throws(() => market.updateProfile(db, old, { name: 'Old B' }), /country/i);
  assert.equal(market.updateProfile(db, old, { name: 'Old B', country: 'CH' }).country, 'CH');
  assert.equal(market.quoteCommission(db, old, 'k1', OFFER).makerId, 'old');
  assert.equal(market.updateProfile(db, client, { name: 'C2' }).country, '');
});
