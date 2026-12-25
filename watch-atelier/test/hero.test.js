// The photo the boldest idea of a round gets by itself: one per round at most, inside the same daily
// budgets as a photo that is asked for, free when the picture already exists, and silent when it cannot
// be made. Google is never called: every request goes to a stand-in fetch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { createVisualiser } from '../server/imagegen.js';
import { normalize } from '../public/js/engine.js';
import { localIdeas } from '../public/js/designer.js';

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x0b, 0xb8, 0, 0, 0x07, 0x92, 8, 6, 0, 0, 0]);
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const good = () => reply({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: PNG_BYTES.toString('base64') } }] } }] });

async function start({ answer = good, limits = {}, visualise = true } = {}) {
  const calls = [];
  let respond = answer;
  const visualiser = visualise ? createVisualiser({ apiKey: 'test-key-789', log: () => {}, fetch: async (url, init) => { calls.push(JSON.parse(init.body)); return respond(init); } }) : null;
  // the designer: a round of three ideas made by the engine, the boldest named in `hero`, exactly as the real one answers
  let round = 0;
  const designer = async (prompt, current) => (/ideas/.test(prompt) ? localIdeas(normalize(current ?? {}), 'bolder', { state: { ideas: { round: round++, start: 3, shown: [] } }, words: prompt }) : { message: 'Done.', options: [{ name: 'Your watch, revised', design: normalize(current ?? {}) }], suggestions: [], inPlace: true, applied: 'Nothing had to change.' });
  const dir = await mkdtemp(join(tmpdir(), 'atelier-hero-'));
  const app = await createApp({ dataFile: join(dir, 'db.json'), visualiser, designer, limits: { auth: 1000, design: 1000, ...limits } });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  let n = 0;
  const browser = () => {
    let cookie = '';
    return async (path, body) => {
      const res = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }) }, ...(body !== undefined && { body: JSON.stringify(body) }) });
      cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      return { status: res.status, data: res.headers.get('content-type')?.includes('json') ? await res.json() : null };
    };
  };
  const client = async () => { const call = browser(); assert.equal((await call('/api/register', { role: 'client', name: 'Private Person', email: `hero${++n}@example.com`, password: 'correct horse' })).status, 201); return call; };
  const ideas = async (who, current = {}) => { const r = await who('/api/design', { prompt: 'bolder ideas', current }); assert.equal(r.status, 200); return r.data; };
  return { app, calls, client, browser, ideas, answerWith: (f) => { respond = f; } };
}

test('a round of ideas carries one ticket, for its boldest idea, and the ticket makes one photo', async (t) => {
  const { app, calls, client, ideas } = await start();
  t.after(() => app.close());
  const a = await client();
  const round = await ideas(a);
  assert.equal(round.options.length, 3);
  assert.ok(Number.isInteger(round.hero) && round.heroPhoto.ticket, 'the reply names the boldest idea and offers its photo');
  assert.equal(round.options[round.hero].wow, Math.max(...round.options.map((o) => o.wow)), 'the photo goes to the idea with the highest wow score');
  const hero = round.options[round.hero].design, other = round.options[(round.hero + 1) % 3].design;

  // the ticket is for that idea alone: another idea of the round gets nothing, and nothing is spent
  const wrong = await a('/api/visualise', { design: other, auto: round.heroPhoto.ticket });
  assert.deepEqual([wrong.status, wrong.data.made, wrong.data.why, calls.length], [200, false, 'ticket', 0]);
  const made = await a('/api/visualise', { design: hero, auto: round.heroPhoto.ticket });
  assert.deepEqual([made.status, made.data.made, made.data.cached, calls.length], [200, true, false, 1]);
  assert.match(made.data.url, /^api\/visualise\/[\w-]+$/);
  assert.equal(made.data.left, 19, 'it counts against the same daily photos as one that is asked for');
  // once: the same ticket again makes nothing, even for another idea
  const again = await a('/api/visualise', { design: other, auto: round.heroPhoto.ticket });
  assert.deepEqual([again.data.made, again.data.why, calls.length], [false, 'ticket', 1]);
  // a made-up ticket, and somebody else's, are worth nothing
  assert.equal((await a('/api/visualise', { design: other, auto: 'nope' })).data.made, false);
  const b = await client();
  const theirs = await ideas(b);
  assert.equal((await a('/api/visualise', { design: theirs.options[theirs.hero].design, auto: theirs.heroPhoto.ticket })).data.why, 'ticket');
  assert.equal(calls.length, 1, 'one photo per round at most');

  // a change to the watch is not a round of ideas: no ticket
  const change = await a('/api/design', { prompt: 'make it blue', current: {} });
  assert.equal(change.data.heroPhoto, undefined);
});

test('the same idea is never paid for twice: a picture that exists is found, free', async (t) => {
  const { app, calls, client, ideas } = await start();
  t.after(() => app.close());
  const a = await client();
  const first = await ideas(a);
  const hero = first.options[first.hero].design;
  assert.equal((await a('/api/visualise', { design: hero, auto: first.heroPhoto.ticket })).data.made, true);
  const left = (await a('/api/visualise/find', { design: hero })).data.left;
  // the client asks for the photo of that idea by hand, and a later ticket for the same design arrives: both are the stored picture
  const byHand = await a('/api/visualise', { design: hero });
  assert.deepEqual([byHand.data.cached, calls.length], [true, 1]);
  const found = await a('/api/visualise/find', { design: hero });
  assert.deepEqual([found.data.photos.length, found.data.left], [1, left]);
  assert.equal(calls.length, 1);
});

test('the daily limits hold, and the automatic photo never takes the last ones', async (t) => {
  const { app, calls, client, ideas } = await start({ limits: { imagePerUser: 3, imageGlobal: 40, heroKeepUser: 2, heroKeepGlobal: 0 } });
  t.after(() => app.close());
  const a = await client();
  const one = await ideas(a);
  assert.equal((await a('/api/visualise', { design: one.options[one.hero].design, auto: one.heroPhoto.ticket })).data.made, true); // 3 left -> 2
  const two = await ideas(a);
  assert.notDeepEqual(two.options[two.hero].design, one.options[one.hero].design, 'a new round brings a new idea');
  const held = await a('/api/visualise', { design: two.options[two.hero].design, auto: two.heroPhoto.ticket });
  assert.deepEqual([held.status, held.data.made, held.data.why, held.data.left, calls.length], [200, false, 'limit', 2, 1]);
  // the two that were kept are the client's own to spend, and then the day is over
  assert.equal((await a('/api/visualise', { design: { caseDiameter: 39 } })).status, 200);
  assert.equal((await a('/api/visualise', { design: { caseDiameter: 38 } })).status, 200);
  assert.equal((await a('/api/visualise', { design: { caseDiameter: 37 } })).status, 429);
  assert.equal(calls.length, 3);

  // the whole site's budget is kept the same way
  const site = await start({ limits: { imageGlobal: 5, heroKeepGlobal: 5 } });
  t.after(() => site.app.close());
  const b = await site.client();
  const r = await site.ideas(b);
  assert.deepEqual([(await b('/api/visualise', { design: r.options[r.hero].design, auto: r.heroPhoto.ticket })).data.why, site.calls.length], ['limit', 0]);
  // and it can be switched off altogether
  const off = await start({ limits: { heroPhotos: 0 } });
  t.after(() => off.app.close());
  assert.equal((await off.ideas(await off.client())).heroPhoto, undefined);
});

test('a failure is silent and costs nothing; without a picture service or a sign-in there is no offer at all', async (t) => {
  const { app, calls, client, browser, ideas, answerWith } = await start();
  t.after(() => app.close());
  const a = await client();
  answerWith(() => reply({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Your project has exceeded its monthly spending cap.' } }, 429));
  const round = await ideas(a);
  const failed = await a('/api/visualise', { design: round.options[round.hero].design, auto: round.heroPhoto.ticket });
  assert.deepEqual([failed.status, failed.data.made, failed.data.why], [200, false, 'failed']);
  assert.equal(failed.data.error, undefined, 'nothing for the page to show as an error');
  assert.equal(failed.data.left, 20, 'a picture that was not made is not counted');
  assert.ok(calls.length >= 1);

  // signed out: the designer and the photo both ask for a sign-in, so no ticket can exist
  const stranger = browser();
  assert.equal((await stranger('/api/design', { prompt: 'bolder ideas', current: {} })).status, 401);
  assert.equal((await stranger('/api/visualise', { design: {}, auto: round.heroPhoto.ticket })).status, 401);

  // no picture service: the round still names its boldest idea, and offers no photo
  const plain = await start({ visualise: false });
  t.after(() => plain.app.close());
  const p = await plain.client();
  const dry = await plain.ideas(p);
  assert.ok(Number.isInteger(dry.hero));
  assert.equal(dry.heroPhoto, undefined);
});
