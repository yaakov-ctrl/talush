// Pages and accounts: forgotten and changed passwords, the page furniture every route needs, and files saved from the sheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';

const read = (file) => readFile(new URL(`../public/${file}`, import.meta.url), 'utf8');

async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'trait-pages-'));
  const app = await createApp({ dataFile: join(dir, 'db.json'), openMakers: true, limits: { auth: 1000, write: 1000, registrationsPerIp: 1000 } });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const browser = () => {
    let cookie = '';
    const call = async (path, body) => {
      const res = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: res.status, data: (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : await res.text() };
    };
    call.cookie = () => cookie;
    return call;
  };
  const mail = async () => (existsSync(join(dir, 'mail.log')) ? (await readFile(join(dir, 'mail.log'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line)) : []);
  return { app, dir, base, browser, mail };
}

test('forgot password: the link is mailed, works once, signs in and ends every other sign-in', async (t) => {
  const { app, dir, base, browser, mail } = await start();
  t.after(() => app.close());
  const phone = browser(), laptop = browser(), stranger = browser();
  assert.equal((await phone('/api/register', { role: 'client', name: 'Dana', email: 'dana@example.com', password: 'first password' })).status, 201);
  assert.equal((await laptop('/api/login', { email: 'dana@example.com', password: 'first password' })).status, 200);

  // The answer never says whether the address has an account, and no mail is written for one that has none.
  assert.equal((await stranger('/api/password/forgot', { email: 'not-an-address' })).status, 400);
  const unknown = await stranger('/api/password/forgot', { email: 'nobody@example.com' });
  const known = await stranger('/api/password/forgot', { email: ' Dana@Example.com ' });
  assert.deepEqual([unknown.status, unknown.data], [200, { ok: true }]);
  assert.deepEqual([known.status, known.data], [200, { ok: true }]);
  const sent = await mail();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'dana@example.com');
  assert.match(sent[0].subject, /password/i);
  assert.ok(sent[0].link.startsWith(`${base}/?reset=`) && sent[0].link.endsWith('#reset'), sent[0].link);
  const token = new URL(sent[0].link).searchParams.get('reset');
  assert.equal((await readFile(join(dir, 'db.json'), 'utf8')).includes(token), false, 'only a hash of the link is stored');

  assert.equal((await stranger('/api/password/reset', { token: 'wrong', password: 'second password' })).status, 400);
  assert.equal((await stranger('/api/password/reset', { token, password: 'short' })).status, 400);
  const done = await stranger('/api/password/reset', { token, password: 'second password' });
  assert.equal(done.status, 200);
  assert.equal(done.data.user.email, 'dana@example.com');
  assert.equal('hash' in done.data.user || 'salt' in done.data.user, false);
  assert.equal((await stranger('/api/me')).data.user.name, 'Dana', 'the reset signs in');
  assert.equal((await phone('/api/me')).data.user, null, 'earlier sign-ins end');
  assert.equal((await laptop('/api/me')).data.user, null);
  assert.equal((await browser()('/api/password/reset', { token, password: 'third password' })).status, 400, 'the link works once');
  assert.equal((await browser()('/api/login', { email: 'dana@example.com', password: 'first password' })).status, 401);
  assert.equal((await browser()('/api/login', { email: 'dana@example.com', password: 'second password' })).status, 200);

  // A newer link replaces an older one; three requests for one address in a quarter of an hour, then no more.
  await stranger('/api/password/forgot', { email: 'dana@example.com' });
  await stranger('/api/password/forgot', { email: 'dana@example.com' });
  const [, older, newer] = (await mail()).map((m) => new URL(m.link).searchParams.get('reset'));
  assert.equal((await browser()('/api/password/reset', { token: older, password: 'fourth password' })).status, 400);
  assert.equal((await browser()('/api/password/reset', { token: newer, password: 'fourth password' })).status, 200);
  assert.equal((await stranger('/api/password/forgot', { email: 'dana@example.com' })).status, 429);
});

test('change password: needs the current one, keeps this device in and signs the others out', async (t) => {
  const { app, browser } = await start();
  t.after(() => app.close());
  const here = browser(), there = browser();
  await here('/api/register', { role: 'client', name: 'Noa', email: 'noa@example.com', password: 'first password' });
  await there('/api/login', { email: 'noa@example.com', password: 'first password' });
  assert.equal((await browser()('/api/password', { current: 'first password', next: 'second password' })).status, 401, 'signed out');
  assert.equal((await here('/api/password', { current: 'not this one', next: 'second password' })).status, 403);
  assert.equal((await here('/api/password', { current: 'first password', next: 'short' })).status, 400);
  const before = here.cookie();
  const changed = await here('/api/password', { current: 'first password', next: 'second password' });
  assert.equal(changed.status, 200);
  assert.notEqual(here.cookie(), before, 'a fresh sign-in for this device');
  assert.equal((await here('/api/me')).data.user.name, 'Noa');
  assert.equal((await there('/api/me')).data.user, null);
  assert.equal((await browser()('/api/login', { email: 'noa@example.com', password: 'first password' })).status, 401);
  assert.equal((await browser()('/api/login', { email: 'noa@example.com', password: 'second password' })).status, 200);
});

test('every page has its furniture: an icon, one h1, the other names of a page, a demo answer for plain files', async () => {
  const [html, app, dom, api] = await Promise.all([read('index.html'), read('js/app.js'), read('js/ui/dom.js'), read('js/api.js')]);
  const icon = html.match(/<link rel="icon" href="([^"]+)"/)?.[1];
  assert.ok(icon && existsSync(new URL(`../public/${icon}`, import.meta.url)), 'the page names an icon that exists, so no browser asks for a missing /favicon.ico');
  assert.match(html, /id="view-studio"[^>]*>\s*<h1 class="sr-only">/, 'the studio has a heading for screen readers');
  assert.match(dom, /pageHead = [^\n]*el\('h1', \{ class: 'page-title' \}/, 'every inner page opens with an h1');
  assert.match(app, /ALIAS = \{[^}]*gallery: 'inspiration'/, '#gallery opens the gallery');
  assert.match(app, /reset: \{ draw:/, 'the forgot-password page is a route');
  // Plain files (the demo) answer the server probe with something that is not a server, instead of a 404 in the console.
  const health = JSON.parse(await read('api/health'));
  assert.notEqual(typeof health.ai, 'boolean');
  assert.match(api, /typeof data\?\.ai === 'boolean' \? data : null/);
});

test('files are saved one way: awaited, and never by a link the preview frame would block', async () => {
  const [spec, order, kit, studio] = await Promise.all([read('js/ui/spec.js'), read('js/ui/order.js'), read('js/photokit.js'), read('js/ui/studio.js')]);
  assert.match(spec, /await saveBlob\(await sheetHtmlBlob\(sheet, title\), fileName\(title, 'sheet', 'html'\)\)/);
  assert.match(spec, /!inPreview\(\) && el\('button', \{[^}]*techsheet-print/, 'Print is not offered where printing is blocked');
  assert.match(spec, /status\.textContent = e\?\.message/, 'a failed save says why');
  assert.match(order, /await saveBlob\(new Blob\(\[text\]/);
  assert.equal(/download: filename/.test(order), false, 'receipts no longer use a download link of their own');
  assert.match(kit, /if \(window\.claude\?\.use\) \{ await saveBlob\(blob, name\); return 'saved'; \}/, 'Share falls back to saving in the preview');
  assert.match(studio, /finally \{\s*drawKept\(\);/, 'after sign-in the line under the name says the watch is kept');
});

test('on the real site looking is open and changing asks for an account; the demo stays open', async () => {
  const [studio, auth, app] = await Promise.all([read('js/ui/studio.js'), read('js/ui/auth.js'), read('js/app.js')]);
  assert.match(studio, /mustSignIn = \(\) => !session\.user && session\.api\?\.mode === 'server'/, 'only the real server asks; plain files never do');
  // every way a watch is changed passes the gate first
  const gated = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{\\n(?:  [^\\n]*\\n){0,3}?  if \\(askToSignIn\\(`).test(studio);
  for (const name of ['ask', 'openPersonalise', 'openPart', 'moreIdeas', 'choose', 'show', 'applyPart']) assert.ok(gated(name), `${name} asks for sign-in first`);
  assert.match(studio, /if \(askToSignIn\(\{ brief, fresh: true \}\)\) return;/, 'the sentence on the home page is kept, not thrown away');
  assert.match(studio, /if \(askToSignIn\(\{ brief, [^\n]*\n    \$\('brief'\)\.value = '';/, 'the chat box is cleared only after the gate, so the words stay');
  // looking stays open: the views, zoom, full screen and picking a watch from the gallery never ask
  for (const name of ['setFull', 'seeIn3d', 'keep', 'goTo']) assert.equal(gated(name), false, `${name} stays open`);
  assert.match(studio, /export function drawStudio\(\) \{\n  if \(\$\('view-studio'\)\.hidden\) return;\n  resumeAfterSignIn\(\);/, 'what was started carries on right after sign-in');
  assert.match(studio, /Date\.now\(\) - then\.at < 30 \* 60_000/, 'an old intention is not acted on');
  assert.match(app, /forgetIntent\(\);/, 'signing out forgets it');
  assert.match(auth, /const changing = Boolean\(after\?\.change\) && !demo/);
  assert.match(auth, /Looking around stays free/);
});
