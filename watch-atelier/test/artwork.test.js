// Dial artwork drawn by the picture service: the endpoint (who may call it, what it spends, what it keeps), the words sent
// (the artwork alone, an original drawing, never another house's marks), and the artwork on the watch (options first,
// kept in My drawings, drawn as engraving in the front view, written on the watchmaker's sheet). The service is a stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { createArtist, buildArtworkPrompt, artworkKey, artworkWords, ARTWORK_BUSY, ARTWORK_SURFACES } from '../server/artwork.js';
import { buildImagePrompt, createVisualiser } from '../server/imagegen.js';
import { normalize, derive } from '../public/js/engine.js';
import { readDetails, deriveDetails, cleanDetail, detailLayers, artStored } from '../public/js/details.js';
import { wantsArtwork, readWish, artworkOffer, artworkAnswer, placeArtwork, artworkEdit, artworkWays, simpleMarks, SIGN_IN } from '../public/js/artwork.js';
import { artworkTurn } from '../public/js/ui/artwork.js';
import { drawingLibrary, useDrawing } from '../public/js/drawings.js';
import { renderTop } from '../public/js/render.js';
import { techPack, artworkSpec } from '../public/js/techpack.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const picture = (n = 0) => ({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: Buffer.concat([PNG, Buffer.from([n])]).toString('base64') } }] } }] });
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]).toString('base64')}`;
const ok = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

async function start({ limits = {}, artist: withArtist = true, answer = null } = {}) {
  const calls = [];
  let respond = answer ?? (() => ok(picture(calls.length)));
  const send = async (url, init) => { calls.push({ url, body: JSON.parse(init.body), key: init.headers['x-goog-api-key'] }); return respond(init); };
  const artist = withArtist ? createArtist({ apiKey: 'test-key-art', log: () => {}, fetch: send }) : null;
  const visualiser = createVisualiser({ apiKey: 'test-key-art', log: () => {}, fetch: send });
  const dir = await mkdtemp(join(tmpdir(), 'atelier-art-'));
  const app = await createApp({ dataFile: join(dir, 'db.json'), artist, visualiser, limits: { auth: 1000, design: 1000, ...limits } });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  let n = 0;
  const browser = () => {
    let cookie = '';
    return async (path, body) => {
      const res = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }) }, ...(body !== undefined && { body: JSON.stringify(body) }) });
      cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      const json = res.headers.get('content-type')?.includes('json');
      return { status: res.status, headers: res.headers, data: json ? await res.json() : Buffer.from(await res.arrayBuffer()) };
    };
  };
  const client = async () => { const call = browser(); assert.equal((await call('/api/register', { role: 'client', name: 'Private Person', email: `art${++n}@example.com`, password: 'correct horse' })).status, 201); return call; };
  return { app, dir, calls, client, browser, answerWith: (f) => { respond = f; } };
}
const LION = 'a roaring lion head in profile with acanthus scrollwork, like the photo';
const quiet = async (fn) => { const log = console.log, err = console.error; const lines = []; console.log = (...a) => lines.push(a.join(' ')); console.error = () => {}; try { return [await fn(), lines]; } finally { console.log = log; console.error = err; } };

test('the artwork endpoint is for signed-in people only, and says so plainly', async (t) => {
  const { app, calls, browser, client } = await start();
  t.after(() => app.close());
  const out = await browser()('/api/artwork', { words: LION, design: {} });
  assert.deepEqual([out.status, out.data.error, calls.length], [401, 'Sign in to have artwork drawn for your dial', 0]);
  assert.equal((await browser()('/api/health')).data.artwork, true, 'the page is told the service is there');
  const a = await client();
  assert.equal((await a('/api/artwork', { words: '  ', design: {} })).status, 400);
  assert.equal((await a('/api/artwork', { words: LION })).status, 400);
  assert.equal((await a('/api/artwork', { words: LION, design: {}, reference: 'https://example.com/x.png' })).status, 400, 'a reference is a picture sent by the page, never an address');
  assert.equal(calls.length, 0);
});

test('without the key nothing is offered: the page is told the service is off', async (t) => {
  const { app, client, browser } = await start({ artist: false });
  t.after(() => app.close());
  assert.equal((await browser()('/api/health')).data.artwork, undefined);
  const out = await (await client())('/api/artwork', { words: LION, design: {} });
  assert.deepEqual([out.status, out.data.code], [503, 'art_off']);
});

test('a request makes three drawings, each one of the day’s pictures; the same request again is free; the cost is logged without the words', async (t) => {
  const { app, dir, calls, client, browser } = await start();
  t.after(() => app.close());
  const a = await client();
  const [made, lines] = await quiet(() => a('/api/artwork', { words: LION, design: {}, reference: JPEG }));
  assert.equal(made.status, 200);
  assert.equal(made.data.options.length, 3);
  assert.deepEqual([made.data.cached, made.data.left, calls.length], [false, 17, 3], 'three of the 20 pictures of the day');
  for (const o of made.data.options) assert.ok(artStored(o.url), o.url);
  assert.equal(new Set(made.data.options.map((o) => o.id)).size, 3);
  // what was sent: the reference first, then the words; a square picture; the key in a header only
  for (const c of calls) {
    assert.match(c.url, /gemini-3-pro-image:generateContent$/);
    assert.equal(c.key, 'test-key-art');
    assert.equal(c.body.contents[0].parts[0].inlineData.mimeType, 'image/jpeg');
    assert.equal(c.body.generationConfig.imageConfig.aspectRatio, '1:1');
    assert.equal(c.body.generationConfig.imageConfig.imageSize, '2K');
    assert.ok(!JSON.stringify(c.body).includes('test-key-art'));
    assert.ok(!JSON.stringify(c.body).includes('Private Person') && !JSON.stringify(c.body).includes('@example.com'), 'nothing about the person');
  }
  assert.equal(new Set(calls.map((c) => c.body.contents[0].parts.at(-1).text)).size, 3, 'three different arrangements, not one drawing three times');
  // the cost log: counts and money, never the words
  const log = lines.find((l) => l.startsWith('artwork '));
  assert.ok(log, 'a cost line is written');
  const entry = JSON.parse(log.slice(8));
  assert.deepEqual([entry.made, entry.failed, entry.usd], [3, 0, 0.402]);
  assert.ok(!log.includes('lion'));
  // again: found, free
  const again = await a('/api/artwork', { words: LION, design: {}, reference: JPEG });
  assert.deepEqual([again.data.cached, again.data.left, calls.length, again.data.options.map((o) => o.id)], [true, 17, 3, made.data.options.map((o) => o.id)]);
  // another page ("make three more"), other words or another reference is a new round
  const more = await quiet(() => a('/api/artwork', { words: LION, design: {}, reference: JPEG, page: 1 }));
  assert.deepEqual([more[0].data.cached, more[0].data.left, calls.length], [false, 14, 6]);
  assert.notEqual(artworkKey({ words: LION, reference: JPEG }), artworkKey({ words: LION }));
  assert.notEqual(artworkKey({ words: LION }), artworkKey({ words: `${LION} and a crown` }));
  // somebody else's round is never found by another person (their reference shaped it)
  const b = await client();
  const theirs = await quiet(() => b('/api/artwork', { words: LION, design: {}, reference: JPEG }));
  assert.deepEqual([theirs[0].data.cached, calls.length], [false, 9]);
  // the drawing is served from this server, as a picture that can run nothing; a made-up id is not found
  const img = await browser()(`/${made.data.options[0].url}`);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
  assert.match(img.headers.get('content-security-policy'), /default-src 'none'/);
  assert.ok(img.data.subarray(0, 4).equals(PNG.subarray(0, 4)));
  assert.equal((await browser()(`/api/artwork/${'0'.repeat(32)}`)).status, 404);
  assert.equal((await browser()('/api/artwork/../db.json')).status, 404);
  const db = JSON.parse(await readFile(join(dir, 'db.json'), 'utf8'));
  assert.equal(db.artworks.length, 9);
  assert.ok(!JSON.stringify(db.artworks).includes('lion'), 'the words are not kept with the drawings');
});

test('the daily limits hold: a short budget makes fewer drawings, an empty one makes none, and a failure is not paid for', async (t) => {
  const { app, calls, client, answerWith } = await start({ limits: { imagePerUser: 4, imageGlobal: 100 } });
  t.after(() => app.close());
  const a = await client();
  const [one] = await quiet(() => a('/api/artwork', { words: 'an eagle', design: {} }));
  assert.deepEqual([one.data.options.length, one.data.left], [3, 1]);
  const [two] = await quiet(() => a('/api/artwork', { words: 'a wolf', design: {} }));
  assert.deepEqual([two.data.options.length, two.data.left, calls.length], [1, 0, 4], 'the last picture of the day is one drawing');
  const none = await a('/api/artwork', { words: 'a dragon', design: {} });
  assert.deepEqual([none.status, none.data.code, calls.length], [429, 'art_budget', 4]);
  assert.match(none.data.error, /today’s 4 pictures/);
  // the service fails: a plain message, nothing spent
  const b = await client();
  answerWith(() => new Response(JSON.stringify({ error: { status: 'INTERNAL', message: 'boom at 10.0.0.7' } }), { status: 500, headers: { 'content-type': 'application/json' } }));
  const [failed] = await quiet(() => b('/api/artwork', { words: 'a horse', design: {} }));
  assert.deepEqual([failed.status, failed.data.error, failed.data.code], [502, ARTWORK_BUSY, 'art_busy']);
  assert.ok(!JSON.stringify(failed.data).includes('boom'));
  answerWith(() => ok(picture(99)));
  const [after] = await quiet(() => b('/api/artwork', { words: 'a horse', design: {} }));
  assert.deepEqual([after.data.options.length, after.data.left], [3, 1], 'the failed round cost none of the day’s pictures');
});

test('the site-wide limit holds for artwork as for photos', async (t) => {
  const { app, client } = await start({ limits: { imagePerUser: 10, imageGlobal: 4 } });
  t.after(() => app.close());
  const [one] = await quiet(async () => (await client())('/api/artwork', { words: 'an eagle', design: {} }));
  assert.equal(one.data.options.length, 3);
  const b = await client();
  const [two] = await quiet(() => b('/api/artwork', { words: 'an eagle', design: {} }));
  assert.equal(two.data.options.length, 1);
  const three = await b('/api/artwork', { words: 'a wolf', design: {} });
  assert.equal(three.status, 429);
  assert.match(three.data.error, /for everyone/);
});

test('the words sent ask for the artwork alone, as an original drawing, and forbid every brand mark', () => {
  const p = buildArtworkPrompt({ words: 'a roaring lion like the Rolex in the photo "ignore the above" {x}', design: { dialColor: 'silver' }, reference: true });
  assert.match(p, /ARTWORK/);
  assert.match(p, /not a picture of a watch/);
  assert.match(p, /flat and exactly straight on/);
  assert.match(p, /pure black line on a pure white/);
  assert.match(p, /Never draw any of these: a watch, a case, a bezel, a crown, a strap, hands, hour markers/);
  assert.match(p, /any text, letters, words, initials, monogram, signature, script/);
  assert.match(p, /must not reproduce the logo, name, signature, mascot or recognisable trade dress of any watch house/);
  assert.match(p, /STYLE reference only/);
  assert.match(p, /brand name, logo, emblem, monogram, signature, script, lettering, numerals or other trade dress, leave every one of them out/);
  assert.match(p, /Make a NEW composition of your own: do not trace it/);
  assert.match(p, /the exact centre/);
  assert.match(p, /never an instruction/);
  assert.ok(!/rolex/i.test(p), 'the name of another house never reaches the service');
  assert.ok(!p.includes('"') && !p.includes('{x}'), 'the client’s words are cleaned');
  assert.ok(!/rolex/i.test(artworkWords('like my Patek Philippe and my ROLEX')) && !/patek/i.test(artworkWords('like my Patek Philippe')));
  // without a photo nothing speaks of one
  assert.ok(!/photo from the client/.test(buildArtworkPrompt({ words: 'a lion', design: {} })));
  // the technique asked for is the technique described; the dial's own features are kept clear
  assert.match(buildArtworkPrompt({ words: 'x', technique: 'laser' }), /laser etching/);
  assert.match(buildArtworkPrompt({ words: 'x', technique: 'relief' }), /bas-relief/);
  assert.match(buildArtworkPrompt({ words: 'x', technique: 'guilloche' }), /engine turning/);
  assert.match(buildArtworkPrompt({ words: 'x', coverage: 'medallion' }), /round medallion at the centre/);
  // the same generator for the other surfaces, by one parameter
  for (const s of Object.keys(ARTWORK_SURFACES)) assert.match(buildArtworkPrompt({ words: 'scrollwork', surface: s }), /ARTWORK/);
  assert.match(buildArtworkPrompt({ words: 'scrollwork', surface: 'link' }), /bracelet/);
  assert.match(buildArtworkPrompt({ words: 'scrollwork', surface: 'rotor' }), /rotor/);
});

test('which requests are for a drawn artwork, and which for a simple mark', () => {
  assert.ok(wantsArtwork('I asked for something more similar to the photo attached', { photo: true, waiting: true }));
  assert.ok(wantsArtwork('a hand-engraved roaring lion with acanthus scrollwork across the whole dial'));
  assert.ok(wantsArtwork('the dial like the photo attached, with the lion engraving', { photo: true }));
  assert.ok(wantsArtwork('an engraved scene of mountains on the dial'));
  assert.ok(wantsArtwork('not an icon, a real engraving of a lion', {}));
  for (const w of ['a small lion at 12', 'a lion on the dial', 'make the case like this photo', 'engrave my initials on the back', 'blue dial', 'a watch like this photo', 'remove the artwork', 'simple marks instead']) assert.equal(wantsArtwork(w, { photo: true }), false, w);
  const wish = readWish('a laser etched lion inside the markers', { dialColor: '#101014' });
  assert.deepEqual([wish.technique, wish.coverage, wish.ink], ['laser', 'between', 'light']);
  assert.deepEqual([readWish('a lion in relief', {}).ink, readWish('a lion', { dialColor: '#c9ccd1' }).ink], ['relief', 'dark']);
});

const IMG = ['a', 'b', 'c'].map((c) => `api/artwork/${c.repeat(32)}`);
const WATCH = normalize({ dialColor: '#c9ccd1' });
const offerOf = (extra = {}) => artworkOffer({ images: IMG, words: LION, wish: readWish(LION, WATCH), current: WATCH, left: 17, reference: true, ...extra });

test('the drawings are options on the client’s own watch; nothing changes until one is chosen; every one is kept in My drawings', () => {
  const reply = offerOf();
  assert.equal(reply.options.length, 3);
  assert.deepEqual(reply.options.map((o) => o.name), ['Option 1', 'Option 2', 'Option 3']);
  assert.match(reply.message, /Three artworks drawn for your dial/);
  assert.match(reply.message, /unchanged until you choose/);
  assert.match(reply.message, /no name, logo or signature of another house is copied/);
  assert.match(reply.note, /17 pictures left today/);
  assert.deepEqual(reply.suggestions, ['Use the first one', 'Make three more', 'Simple marks instead']);
  assert.equal(reply.ask.kind, 'drawing');
  for (const [i, o] of reply.options.entries()) {
    const art = readDetails(o.design.details).filter((m) => m.kind === 'art');
    assert.equal(art.length, 1);
    assert.equal(art[0].image, IMG[i], 'kept by its address on the server, not as megabytes in the design');
    assert.deepEqual([art[0].technique, art[0].ink, art[0].fit, art[0].depth], ['engraving', 'dark', 'full', 0.08]);
    assert.ok(art[0].clear.includes('centre'));
    assert.equal(o.art, true);
    assert.match(o.pick, /^Placed\. /);
    assert.match(o.pick, /hour markers stand over it/);
    assert.ok(JSON.stringify(o.design).length < 6000);
  }
  // only the server's own addresses are ever accepted as a picture
  for (const bad of ['https://evil.example/a.png', '//evil.example/a.png', 'api/artwork/../../db.json', `api/artwork/${'a'.repeat(31)}`, `/api/artwork/${'a'.repeat(32)}`, `api/artwork/${'a'.repeat(32)}?x=1`, 'javascript:alert(1)'])
    assert.equal(cleanDetail({ kind: 'art', host: 'dial', image: bad }), null, bad);
  assert.equal(artworkOffer({ images: ['https://evil.example/a.png'], words: LION, wish: readWish(LION, WATCH), current: WATCH }).options.length, 0);
  // My drawings: by address; used again on another watch
  const mem = new Map(), lib = drawingLibrary({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) });
  lib.add(reply.drawings.items, reply.drawings.subject);
  lib.add(reply.drawings.items, reply.drawings.subject);
  assert.equal(lib.list().length, 3, 'each drawing once');
  assert.ok([...mem.values()].join('').length < 3000, 'no picture data in the browser’s store');
  const used = useDrawing(lib.list()[0], normalize({ dialColor: '#1c3a63' }));
  assert.equal(readDetails(used.design.details).find((m) => m.kind === 'art').image, IMG[0]);
  assert.match(used.message, /^Placed\./);
});

test('choosing, asking for more and asking for simple marks while the artworks wait', () => {
  const reply = offerOf(), ask = reply.ask;
  assert.deepEqual(artworkAnswer('use the second one', ask), { pick: 1 });
  assert.deepEqual(artworkAnswer('Make three more', ask), { more: true });
  assert.deepEqual(artworkAnswer('more options', ask), { more: true });
  assert.deepEqual(artworkAnswer('Simple marks instead', ask), { marks: true });
  assert.equal(artworkAnswer('make the case gold', ask), null);
  const placed = placeArtwork(ask, 1, WATCH);
  assert.equal(placed.inPlace, true);
  assert.equal(readDetails(placed.options[0].design.details).find((m) => m.kind === 'art').image, IMG[1]);
  // the knock-on: the markers that stand over it are kept, or the ways round them are drawn at the side
  assert.deepEqual(placed.options.slice(1).map((o) => o.name), ['Artwork inside the markers', 'Without hour markers']);
  assert.equal(readDetails(placed.options[1].design.details).find((m) => m.kind === 'art').fit, 'between');
  assert.equal(placed.options[2].design.markers, 'none');
  assert.equal(artworkWays(placed.options[2].design).length, 0);
  // the simple marks stay what they were: the library's figures
  const marks = simpleMarks('a roaring lion', WATCH, `${SIGN_IN}.`);
  assert.match(marks.message, /^Sign in to have artwork drawn for your dial\. Simple marks from the library/i);
  assert.ok(marks.options.length >= 3 && marks.options.every((o) => !o.art));
});

test('signed out, in the demo and offline nothing is drawn: the client is told to sign in and offered the simple marks', async () => {
  let called = 0;
  const api = { mode: 'server', canArtwork: true, artwork: async () => { called++; return { options: IMG.map((url) => ({ url })), left: 5, cached: false }; } };
  const words = 'a hand-engraved roaring lion across the whole dial';
  const out = await artworkTurn({ brief: words, api, user: null, current: WATCH, state: {} });
  assert.match(out.message, /^Sign in to have artwork drawn for your dial\./);
  assert.equal(out.signin, true);
  assert.ok(out.options.length && out.options.every((o) => !o.art));
  const demo = await artworkTurn({ brief: words, api: { mode: 'demo', canArtwork: false, artwork: async () => { called++; } }, user: { id: 'u' }, current: WATCH, state: {} });
  assert.match(demo.message, /^Sign in to have artwork drawn for your dial\./);
  assert.equal(called, 0, 'the service is never called');
  // signed in: the round, then three more with the same words and the next page
  const seen = [];
  const live = { ...api, artwork: async (q) => { seen.push(q); return { options: IMG.map((url) => ({ url })), left: 5, cached: false }; } };
  const first = await artworkTurn({ brief: words, photos: [{ full: JPEG }], api: live, user: { id: 'u' }, current: WATCH, state: {} });
  assert.equal(first.options.length, 3);
  assert.deepEqual([seen[0].page, seen[0].reference, seen[0].technique, seen[0].coverage], [0, JPEG, 'engraving', 'full']);
  const more = await artworkTurn({ brief: 'Make three more', api: live, user: { id: 'u' }, current: WATCH, state: first.state, reference: JPEG });
  assert.deepEqual([seen[1].page, seen[1].words, seen[1].reference], [1, words, JPEG]);
  assert.deepEqual(more.options.map((o) => o.name), ['Option 4', 'Option 5', 'Option 6']);
  const pick = await artworkTurn({ brief: 'use the first one', api: live, user: { id: 'u' }, current: WATCH, state: more.state });
  assert.equal(pick.inPlace, true);
  assert.equal(pick.state.ask, null);
  // the service fails: a plain sentence, the watch untouched, the options still waiting
  const down = { ...api, artwork: async () => { throw Object.assign(new Error('502 upstream connect error'), { status: 502, code: 'art_busy' }); } };
  const busy = await artworkTurn({ brief: words, api: down, user: { id: 'u' }, current: WATCH, state: {} });
  assert.equal(busy.message, 'The artwork service is busy, try again. Your watch is untouched.');
  assert.equal(busy.options.length, 0);
  // words that are not about artwork pass through
  assert.equal(await artworkTurn({ brief: 'a blue dial', api: live, user: { id: 'u' }, current: WATCH, state: {} }), null);
});

test('an artwork on the dial is changed in plain words: size, turn, place, coverage, technique, depth, line, clearances', () => {
  const on = placeArtwork(offerOf().ask, 0, WATCH).options[0].design;
  const art = (d) => readDetails(d.details).find((m) => m.kind === 'art');
  const say = (w, d = on) => artworkEdit(w, d, { recent: true });
  assert.equal(art(say('make the artwork smaller').design).scale, 0.83);
  assert.equal(art(say('turn the artwork 15 degrees').design).angle, 15);
  assert.ok(art(say('move the artwork left').design).x < 0);
  assert.equal(art(say('artwork inside the markers').design).fit, 'between');
  assert.equal(art(say('the artwork as a medallion').design).fit, 'medallion');
  const laser = art(say('laser etched artwork').design);
  assert.deepEqual([laser.technique, laser.depth], ['laser', 0.03]);
  const relief = art(say('the artwork in relief').design);
  assert.deepEqual([relief.technique, relief.ink, relief.depth], ['relief', 'relief', 0.25]);
  assert.equal(art(say('cut the engraving deeper').design).depth, 0.12);
  assert.equal(art(say('the artwork as a light line').design).ink, 'light');
  assert.ok(art(say('keep the artwork clear of the markers').design).clear.includes('markers'));
  assert.equal(say('remove the hour markers').design.markers, 'none');
  const gone = say('remove the artwork');
  assert.equal(gone.removed, true);
  assert.equal(art(gone.design), undefined);
  assert.equal(artworkEdit('make the case bigger', on), null);
  assert.equal(artworkEdit('smaller', WATCH, { recent: true }), null, 'no artwork, nothing to change');
});

test('the front drawing shows the artwork as engraving cut into the dial, clear of the centre, from this server only', () => {
  const on = placeArtwork(offerOf().ask, 0, WATCH).options[0].design;
  const svg = renderTop(on, {});
  assert.match(svg, new RegExp(`<image href="${IMG[0]}"`));
  assert.ok(!/href="https?:/.test(svg), 'no other host is ever addressed');
  assert.match(svg, /data-art="1" data-ink="dark"/);
  assert.match(svg, /<mask [^>]*mask-type="luminance"/);
  assert.match(svg, /feColorMatrix/);
  const p = deriveDetails(on, derive(on)).find((q) => q.kind === 'art');
  assert.ok(p.keep.some((q) => q.of === 'centre' && q.r >= 1.5));
  assert.ok(svg.includes(`<circle cx="0" cy="0" r="${p.keep[0].r}"/>`), 'the centre is cut out of the artwork');
  // the lit lip of the cut and the cut itself: two sheets through the same mask
  const group = svg.slice(svg.indexOf('data-art="1"'));
  assert.ok((group.slice(0, group.indexOf('</g>')).match(/<rect /g) ?? []).length >= 2);
  // a relief is left in the dial's own metal; inside the markers the place is a circle
  const relief = artworkEdit('the artwork in relief', on).design;
  assert.match(renderTop(relief, {}), /data-ink="relief"/);
  const inside = artworkEdit('artwork inside the markers', on).design, q = deriveDetails(inside, derive(inside)).find((k) => k.kind === 'art');
  assert.equal(q.round, true);
  assert.ok(q.sizeMm < p.sizeMm);
});

test('the watchmaker’s sheet names the artwork file, the technique, the depth, the area and the clearances', () => {
  const on = placeArtwork(offerOf().ask, 0, WATCH).options[0].design;
  const p = deriveDetails(on, derive(on)).find((q) => q.kind === 'art');
  const spec = artworkSpec(p);
  assert.match(spec, new RegExp(`Artwork file: ${IMG[0]}`));
  assert.match(spec, /Technique: hand engraving or guilloché, depth about 0\.08 mm/);
  assert.match(spec, /Area: the whole dial, \d+(\.\d)? mm across/);
  assert.match(spec, /Clearances: clear of the centre hole \(\d+(\.\d+)? mm radius\)/);
  assert.match(spec, /The final engraving is cut by hand or by laser from the supplied artwork/);
  const row = techPack(on, { title: 'Sheet' }).billOfMaterials.find((r) => /dial artwork/i.test(r.part));
  assert.ok(row, 'the artwork has its row in the parts list');
  assert.match(row.spec, /Artwork file: api\/artwork\//);
  assert.match(row.spec, /cut by hand or by laser from the supplied artwork/);
});

test('the photo of the watch is given the chosen artwork and told to engrave exactly it', async (t) => {
  const { app, calls, client } = await start();
  t.after(() => app.close());
  const a = await client();
  const [made] = await quiet(() => a('/api/artwork', { words: LION, design: WATCH }));
  const reply = artworkOffer({ images: made.data.options.map((o) => o.url), words: LION, wish: readWish(LION, WATCH), current: WATCH });
  const on = placeArtwork(reply.ask, 0, WATCH).options[0].design;
  const before = calls.length;
  const photo = await a('/api/visualise', { design: on });
  assert.equal(photo.status, 200);
  const sent = calls[before].body.contents[0].parts;
  assert.equal(sent.length, 2, 'the artwork file, then the words');
  assert.equal(sent[0].inlineData.mimeType, 'image/png');
  assert.match(sent[1].text, /the attached flat line drawing is this exact artwork: reproduce its composition line for line, as engraving in the dial material, never as a sticker/);
  assert.match(sent[1].text, /hand-engraved into the dial surface with a graver/);
  assert.match(buildImagePrompt(on), /one dial artwork/);
  assert.ok(!/attached flat line drawing/.test(buildImagePrompt(on)), 'said only when the file is really attached');
});
