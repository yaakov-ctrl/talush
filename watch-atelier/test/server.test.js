import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { createDesigner } from '../server/ai.js';

async function start(options = {}) {
  const dataFile = join(await mkdtemp(join(tmpdir(), 'atelier-')), 'db.json');
  const app = await createApp({ dataFile, ...options });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const call = async (path, body, token) => {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { 'x-owner-token': token }) },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, data: res.headers.get('content-type').includes('json') ? await res.json() : await res.text() };
  };
  return { app, base, call };
}

test('request, sealed quote, accept', async (t) => {
  const { app, call } = await start();
  t.after(() => app.close());

  const bad = await call('/api/requests', { design: { waterResistance: 200, crown: 'push-pull' } });
  assert.equal(bad.status, 422);

  const { data: created } = await call('/api/requests', { title: 'בדיקה', design: {} });
  const path = `/api/requests/${created.id}`;
  const quote = { maker: 'סדנה', price: 5000, weeks: 10, currency: 'ILS', quality: 'fine', confirmed: true };
  assert.equal((await call(`${path}/quotes`, { ...quote, confirmed: false })).status, 400);
  const { data: q } = await call(`${path}/quotes`, quote);

  const list = (await call('/api/requests')).data;
  assert.equal(list[0].quoteCount, 1);
  assert.equal('quotes' in list[0], false);
  assert.equal('ownerToken' in list[0], false);
  assert.equal((await call(path)).status, 403);
  assert.equal((await call(path, null, created.ownerToken)).data.quotes.length, 1);

  assert.equal((await call(`${path}/accept`, { quoteId: q.id }, 'wrong')).status, 403);
  assert.equal((await call(`${path}/accept`, { quoteId: q.id }, created.ownerToken)).status, 201);
  assert.equal((await call(`${path}/quotes`, quote)).status, 409);
});

test('static files are served and the data folder is not reachable', async (t) => {
  const { app, call } = await start();
  t.after(() => app.close());
  assert.match((await call('/')).data, /אטלייה/);
  assert.equal((await call('/..%2fserver.js')).status, 404);
  assert.equal((await call('/%E0%A4%A')).status, 400);
  assert.equal((await call('/api/design', { prompt: 'x' })).status, 503);
});

test('AI output goes through the engine: repair round, then autofix', async (t) => {
  const requests = [];
  const impossible = { caliber: 'eta-6497-1', caseDiameter: 36, dateWindow: true };
  const client = { beta: { messages: { create: async (params) => {
    requests.push(structuredClone(params));
    return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ design: impossible, explanation: 'הסבר' }) }] };
  } } } };
  const { app, call } = await start({ designer: createDesigner(client) });
  t.after(() => app.close());

  const { status, data } = await call('/api/design', { prompt: 'שעון כיס על היד', current: {} });
  assert.equal(status, 200);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].messages.length, 3);
  assert.equal(data.design.dateWindow, false);
  assert.ok(data.design.caseDiameter >= 40);
  assert.ok(data.corrections.length >= 1);
});
