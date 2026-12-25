// Real e-mail: off without a key, sent through the provider with one, and a failure never breaks the request.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { createMailer } from '../server/mail.js';

test('the mailer is off without both values and reports a failure in a word', async () => {
  assert.equal(createMailer().live, false);
  assert.equal(createMailer({ apiKey: 'k' }).live, false);
  assert.equal(await createMailer().send({ to: 'a@example.com', subject: 's', text: 't' }), false);
  const refused = createMailer({ apiKey: 'k', from: 'Trait <hello@example.com>', fetcher: async () => ({ ok: false, status: 403 }), log: () => {} });
  assert.equal(await refused.send({ to: 'a@example.com', subject: 's', text: 't' }), false);
  assert.equal(refused.issue(), 'sender-not-verified');
  const down = createMailer({ apiKey: 'k', from: 'x@example.com', fetcher: async () => { throw new Error('offline'); }, log: () => {} });
  assert.equal(await down.send({ to: 'a@example.com', subject: 's', text: 't' }), false);
  assert.equal(down.issue(), 'no-answer');
});

test('forgot password sends the link through the mail provider when one is configured', async (t) => {
  const sent = [];
  const mailer = createMailer({ apiKey: 'test-key', from: 'Trait <hello@example.com>', fetcher: async (url, init) => { sent.push({ url, auth: init.headers.authorization, ...JSON.parse(init.body) }); return { ok: true, status: 200 }; } });
  const dir = await mkdtemp(join(tmpdir(), 'trait-mail-'));
  const app = await createApp({ dataFile: join(dir, 'db.json'), mailer, limits: { auth: 1000, write: 1000, registrationsPerIp: 1000 } });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.address().port}`;
  const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await post('/api/register', { role: 'client', name: 'Dana', email: 'dana@example.com', password: 'first password' })).status, 201);
  assert.equal((await post('/api/password/forgot', { email: 'nobody@example.com' })).status, 200);
  assert.equal(sent.length, 0, 'nothing is sent for an address with no account');
  assert.equal((await post('/api/password/forgot', { email: 'dana@example.com' })).status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://api.resend.com/emails');
  assert.equal(sent[0].auth, 'Bearer test-key');
  assert.deepEqual(sent[0].to, ['dana@example.com']);
  assert.match(sent[0].text, /\?reset=[\w-]+#reset/);
  const [line] = (await readFile(join(dir, 'mail.log'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(line.sent, true);
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.mail, true);
});
