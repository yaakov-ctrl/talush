import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { createDesigner } from '../server/ai.js';
import { createBackend } from '../public/js/api.js';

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
  const app = await createApp({ dataFile, limits: { auth: 1000, design: 1000, write: 1000 }, ...options });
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
  const res = await call('/api/register', { role, name: `${role} ${n}`, email: `p${n}@example.com`, password: 'correct horse', workshop: role === 'maker' ? `Workshop ${n}` : '', ...extra });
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

  for (const [path, body] of [['', undefined], ['', { design: {} }], ['/x', undefined], ['/x/quotes', OFFER], ['/x/accept', {}], ['/x/advance', {}], ['/x/messages', undefined], ['/x/messages', { text: 'hi' }]]) {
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
  assert.equal((await client(`${at}/advance`, { stage: 'drawing_sent' })).status, 403);
  assert.equal((await m1(`${at}/advance`, { stage: 'drawing_sent' })).status, 403, 'not chosen yet');

  const won = await client(`${at}/accept`, { quoteId: revised.id });
  assert.equal(won.status, 200);
  assert.deepEqual([won.data.status, won.data.acceptedQuoteId], ['awarded', revised.id]);
  assert.equal((await client(`${at}/accept`, { quoteId: other.id })).status, 409);
  assert.equal((await m2(`${at}/quotes`, OFFER)).status, 409);
  assert.equal((await late(at)).status, 404);
  assert.deepEqual((await late('/api/commissions')).data, []);
  assert.equal((await m2(at)).status, 200, 'a maker who quoted still sees it');

  assert.equal((await m2(`${at}/advance`, { stage: 'drawing_sent' })).status, 403);
  assert.equal((await stranger(`${at}/advance`, { stage: 'drawing_sent' })).status, 404);
  assert.equal((await m1(`${at}/advance`, { stage: 'testing' })).status, 409);
  assert.equal((await m1(`${at}/advance`, { stage: 'open' })).status, 400);
  assert.equal((await m1(`${at}/advance`, { stage: 'toString' })).status, 400);

  const steps = [[m1, 'drawing_sent', client], [client, 'drawing_approved', m1], [m1, 'in_production', client], [m1, 'testing', client], [m1, 'delivered', client]];
  for (const [who, stage, wrong] of steps) {
    assert.equal((await wrong(`${at}/advance`, { stage })).status, 403, `wrong role for ${stage}`);
    const res = await who(`${at}/advance`, { stage });
    assert.equal(res.status, 200, stage);
    assert.equal(res.data.status, stage);
  }
  assert.equal((await m1(`${at}/advance`, { stage: 'delivered' })).status, 409);
});

test('private threads, one per commission and maker', async (t) => {
  const { app, browser } = await start();
  t.after(() => app.close());
  const client = await join_(browser, 'client'), stranger = await join_(browser, 'client');
  const m1 = await join_(browser, 'maker'), m2 = await join_(browser, 'maker');
  const { data: c } = await client('/api/commissions', { design: {} });
  const at = `/api/commissions/${c.id}/messages`;

  assert.equal((await m1(at, { text: 'early' })).status, 403, 'offer first');
  assert.deepEqual((await m1(at)).data, []);
  assert.equal((await client(at, { text: 'hi', makerId: m1.user.id })).status, 404);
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
  const { app, base, browser } = await start({ limits: { auth: 3, design: 2, write: 1000 }, designer: async () => ({ message: 'ok', options: [], suggestions: [] }) });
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
  assert.equal((await call('/api/login', body)).status, 401);
  assert.equal((await call('/api/login', body)).status, 429);
  assert.equal((await call('/api/design', { prompt: 'a' })).status, 200);
  assert.equal((await call('/api/design', { prompt: 'a' })).status, 200);
  assert.equal((await call('/api/design', { prompt: 'a' })).status, 429);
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
  const call = browser();
  assert.deepEqual((await call('/api/health')).data, { ai: true });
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
  assert.match(String((await call('/')).data), /Atelier/);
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

  const { status, data } = await browser()('/api/design', { prompt: 'a pocket watch for the wrist' });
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
  await assert.rejects(maker.commissions.send(c.id, 'early'), /offer first/);
  const quote = await maker.commissions.quote(c.id, OFFER);
  await assert.rejects(client.commissions.quote(c.id, OFFER), /Only watchmakers/);
  await client.commissions.send(c.id, 'Hello', quote.makerId);
  await maker.commissions.send(c.id, 'Welcome');
  assert.deepEqual((await client.commissions.messages(c.id, quote.makerId)).map((m) => m.from), ['client', 'maker']);
  assert.equal((await maker.commissions.messages(c.id)).length, 2);
  await client.commissions.accept(c.id, quote.id);
  await assert.rejects(maker.commissions.advance(c.id, 'testing'), /not next/);
  await maker.commissions.advance(c.id, 'drawing_sent');
  await client.commissions.advance(c.id, 'drawing_approved');
  for (const stage of ['in_production', 'testing', 'delivered']) await maker.commissions.advance(c.id, stage);
  const final = await client.commissions.get(c.id);
  assert.equal(final.status, 'delivered');
  assert.equal(final.quotes[0].maker, 'Avi & Sons');
  assert.equal((await maker.commissions.get(c.id)).myQuote.id, quote.id);
  await client.logout();
  assert.equal(await client.me(), null);
  return final;
}

const stubGlobals = (t, values) => {
  const before = Object.fromEntries(Object.keys(values).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  for (const [k, value] of Object.entries(values)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  t.after(() => {
    for (const [k, d] of Object.entries(before)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
  });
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
  const identity = (role, name, workshop) => ({ role, name, workshop, email: `${name.toLowerCase()}@example.com`, password: 'correct horse' });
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
  const identity = (role, name, workshop) => ({ role, name, workshop, email: 'secret@example.com', password: 'super secret' });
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
