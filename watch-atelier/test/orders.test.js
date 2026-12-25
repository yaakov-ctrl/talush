// The order after acceptance: steps, the ledger, disputes, and that both sides read one record.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';
import { createApp } from '../server.js';
import { demoPayments, stripePayments, verifyStripeSignature, formEncode, paymentsFromEnv } from '../server/payments.js';
import { AUDIT_FILE, MAIL_FILE } from '../server/orders.js';
import * as market from '../public/js/market.js';

const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')}`;
const OFFER = { price: 5000, weeks: 10, currency: 'EUR', quality: 'fine', notes: '', confirmed: true };
const DAY = 864e5;

// ---------- straight on the rules ----------
function world({ feePercent = 10, payoutHoldDays = 0 } = {}) {
  const db = market.prepare({});
  Object.defineProperty(db, 'config', { value: { feePercent, payoutHoldDays, provider: 'demo' } });
  const add = (role, name, extra = {}) => { const u = { id: market.uid(), role, name, email: `${name.toLowerCase()}@example.com`, verified: role === 'maker', country: role === 'maker' ? 'CH' : '', workshop: role === 'maker' ? `${name} & Co` : '', ...extra }; db.users.push(u); return u; };
  const client = add('client', 'Noa'), maker = add('maker', 'Avi'), other = add('maker', 'Ben'), stranger = add('client', 'Eve'), owner = add('owner', 'Trait');
  let n = 0;
  const photo = (user) => market.addUpload(db, user, { id: `up${++n}`, mime: 'image/jpeg', size: 8 }).id;
  return { db, client, maker, other, stranger, owner, photo };
}
let pieces = 0;
function accepted(w, terms, offer = OFFER) {
  // Each order is for a design of its own: the same design cannot be sent for offers twice.
  const c = market.createCommission(w.db, w.client, { title: 'Piece', design: { caseDiameter: 36 + (pieces++ % 8) } });
  const quote = market.quoteCommission(w.db, w.maker, c.id, { ...offer, ...(terms && { terms }) });
  market.acceptQuote(w.db, w.client, c.id, quote.id);
  return c.id;
}
const order = (w, id, who = w.client) => market.getCommission(w.db, who, id).order;
const pay = (w, id, key) => {
  const due = market.checkout(w.db, w.client, id, order(w, id).money.payments.find((p) => p.key === key).id);
  return market.recordPaid(w.db, due.orderId, due.paymentId, { amount: due.amount, currency: due.currency, ref: `ref_${key}` });
};
const work = (w, id, body = {}) => market.postStep(w.db, w.maker, id, { done: true, ...body });
const approve = (w, id) => market.reviewStep(w.db, w.client, id, { approve: true });
/** Walk an order up to (not through) the named step. */
function upTo(w, id, key) {
  const walk = {
    deposit: () => pay(w, id, 'deposit'), drawing: () => work(w, id, { photos: [w.photo(w.maker)] }), drawing_ok: () => approve(w, id),
    parts: () => work(w, id), case_dial: () => work(w, id), movement: () => work(w, id, { photos: [w.photo(w.maker)] }), movement_ok: () => approve(w, id),
    progress: () => pay(w, id, 'progress'), assembly: () => work(w, id), testing: () => work(w, id, { readings: { rate: -2, waterBar: 10, reserve: 42 } }),
    final_photos: () => work(w, id, { photos: [w.photo(w.maker)] }), final_ok: () => approve(w, id), final: () => pay(w, id, 'final'),
    shipped: () => work(w, id, { shipping: { carrier: 'Courier', tracking: 'TR-1', insuredValue: 5000 } }), delivered: () => market.confirmDelivery(w.db, w.client, id),
  };
  while (order(w, id).step !== key) walk[order(w, id).step]();
}
/** The payment provider has sent on everything released so far: that money is with the watchmaker and out of reach. */
const sent = (w) => { for (const op of market.moneyOps(w.db)) if (op.kind === 'release') market.confirmOp(w.db, op, 'tr_sent'); };
const status = (fn) => { try { fn(); return 200; } catch (e) { if (!(e instanceof market.MarketError)) throw e; return e.status; } };

test('an offer carries its payment schedule, within the platform’s bounds', () => {
  const w = world();
  const c = market.createCommission(w.db, w.client, { design: {} });
  const bad = [{ deposit: 5 }, { deposit: 60 }, { deposit: 50, progress: 40 }, { deposit: 30.5 }, { progress: -1 }, { revisions: 21 }, { warranty: 121 },
    { validUntil: '2000-01-01' }, { validUntil: 'soon' }, { validUntil: new Date(Date.now() + 400 * DAY).toISOString().slice(0, 10) }, { designFee: 501 }, { designFee: -1 }];
  for (const terms of bad) assert.equal(status(() => market.quoteCommission(w.db, w.maker, c.id, { ...OFFER, terms })), 400, JSON.stringify(terms));
  const usual = market.quoteCommission(w.db, w.maker, c.id, OFFER).terms;
  assert.deepEqual([usual.deposit, usual.progress, usual.final, usual.revisions, usual.warranty, usual.designFee], [30, 40, 30, 2, 24, 0]);
  const q = market.quoteCommission(w.db, w.maker, c.id, { ...OFFER, terms: { deposit: 20, progress: 0, warranty: 12, designFee: 250, included: 'Box and papers', shipping: 'Insured courier', cancelTerms: 'Parts are not refundable' } });
  assert.deepEqual([q.terms.deposit, q.terms.progress, q.terms.final, q.terms.designFee, q.expired], [20, 0, 80, 25000, false]);
  // The client compares the same fields; a watchmaker never sees another's.
  const seen = market.getCommission(w.db, w.client, c.id).quotes[0];
  assert.deepEqual(seen.terms, q.terms);
  assert.equal(market.getCommission(w.db, w.other, c.id).myQuote, null);
  // An offer past its date cannot be accepted until the watchmaker confirms it by sending it again.
  market.setClock(() => Date.now() + 40 * DAY);
  try {
    assert.equal(market.getCommission(w.db, w.client, c.id).quotes[0].expired, true);
    assert.equal(status(() => market.acceptQuote(w.db, w.client, c.id, q.id)), 409);
  } finally { market.setClock(); }
});

test('offers made before terms had fields keep their meaning, and old accepted orders keep their place', () => {
  const old = { id: 'q1', makerId: 'm', maker: 'Old', price: 1000, weeks: 4, currency: 'USD', quality: 'fine', createdAt: '2026-01-02T00:00:00.000Z',
    notes: 'Terms: deposit 50% · 1 drawing revision · 12-month warranty · valid until 2026-03-01\nBring the strap.' };
  assert.deepEqual((({ deposit, progress, final, revisions, warranty, validUntil }) => [deposit, progress, final, revisions, warranty, validUntil])(market.quoteTerms(old)), [50, 0, 50, 1, 12, '2026-03-01']);
  const db = market.prepare({
    users: [{ id: 'c', role: 'client', name: 'C' }, { id: 'm', role: 'maker', name: 'M', verified: true }],
    commissions: [{ id: 'k', clientId: 'c', createdAt: '2026-01-01T00:00:00.000Z', status: 'drawing_sent', title: 'Old', notes: '', design: {}, referenceId: null, acceptedQuoteId: 'q1', threads: {}, quotes: [old] }],
  });
  const [client, maker] = db.users;
  const seen = market.getCommission(db, client, 'k');
  assert.deepEqual([seen.order.step, seen.order.legacy, seen.order.money.payments.length, seen.order.next.actor, seen.order.next.late], ['drawing_ok', true, 0, 'client', false]);
  assert.equal(seen.quotes[0].notes, 'Bring the strap.');
  assert.deepEqual(market.getCommission(db, maker, 'k').order, seen.order);
  // It goes on to the end with no payment step: none was ever taken here.
  market.reviewStep(db, client, 'k', { approve: true });
  for (const body of [{}, {}, { photos: [] }]) { if (market.getCommission(db, maker, 'k').order.step === 'movement') { market.addUpload(db, maker, { id: 'p', mime: 'image/jpeg', size: 1 }); body.photos = ['p']; } market.postStep(db, maker, 'k', { done: true, ...body }); }
  assert.equal(market.getCommission(db, maker, 'k').order.step, 'assembly', 'no second payment, so no approval that exists only to trigger it');
});

test('money: paid to Trait, held, released only on the client’s approval, less the fee', () => {
  const w = world({ feePercent: 10 });
  const id = accepted(w);
  const money = () => order(w, id).money;
  assert.deepEqual(money().payments.map((p) => [p.key, p.amount, p.state]), [['deposit', 150000, 'due'], ['progress', 200000, 'not_due'], ['final', 150000, 'not_due']]);
  assert.deepEqual([money().total, money().due, money().held, money().feePercent], [500000, 150000, 0, 10]);

  // Only the client can start a payment, only for what is due, and the amount must be exactly what is due.
  const deposit = money().payments[0], second = money().payments[1];
  assert.equal(status(() => market.checkout(w.db, w.maker, id, deposit.id)), 403);
  assert.equal(status(() => market.checkout(w.db, w.stranger, id, deposit.id)), 404);
  assert.equal(status(() => market.checkout(w.db, w.client, id, second.id)), 409);
  assert.equal(status(() => market.recordPaid(w.db, id, deposit.id, { amount: 1, currency: 'EUR', ref: 'x' })), 409);
  assert.equal(status(() => market.recordPaid(w.db, id, deposit.id, { amount: 150000, currency: 'USD', ref: 'x' })), 409);
  assert.equal(status(() => market.recordPaid(w.db, id, 'nope', { amount: 150000, currency: 'EUR', ref: 'x' })), 404);
  assert.equal(money().held, 0);
  pay(w, id, 'deposit');
  assert.deepEqual(market.recordPaid(w.db, id, deposit.id, { amount: 150000, currency: 'EUR', ref: 'ref_deposit' }), { ok: true, repeated: true });
  assert.deepEqual([money().held, money().released, money().due, order(w, id).step], [150000, 0, 0, 'drawing']);
  assert.ok(order(w, id).shipBy, 'the lead time starts when the deposit is paid');

  // The watchmaker's work does not release anything; the client's approval does.
  work(w, id, { photos: [w.photo(w.maker)] });
  assert.equal(money().held, 150000);
  assert.equal(status(() => market.reviewStep(w.db, w.maker, id, { approve: true })), 403);
  approve(w, id);
  assert.deepEqual([money().held, money().released, money().fees, money().toMaker], [0, 150000, 15000, 135000]);

  // The provider is told once; then the payout.
  const ops = market.moneyOps(w.db);
  assert.deepEqual(ops.map((op) => [op.kind, op.amount, op.currency, op.chargeRef]), [['release', 135000, 'EUR', 'ref_deposit']]);
  market.confirmOp(w.db, ops[0], 'tr_1');
  assert.deepEqual(market.moneyOps(w.db).map((op) => op.kind), ['payout']);
  market.confirmOp(w.db, market.moneyOps(w.db)[0], 'tr_1');
  assert.deepEqual([money().payments[0].state, money().paidOut, money().released, market.moneyOps(w.db).length], ['paid_out', 150000, 0, 0]);

  // The second payment is asked for only after the client approves the movement; it is released as it is paid.
  upTo(w, id, 'movement_ok');
  assert.equal(money().payments[1].state, 'not_due');
  approve(w, id);
  assert.deepEqual([order(w, id).step, money().due], ['progress', 200000]);
  assert.equal(status(() => work(w, id)), 409, 'the watchmaker waits for the payment');
  pay(w, id, 'progress');
  assert.deepEqual([money().payments[1].state, order(w, id).step], ['released', 'assembly']);

  // The final payment is held through shipping, until delivery is confirmed.
  upTo(w, id, 'delivered');
  assert.deepEqual([money().payments[2].state, money().held], ['held', 150000]);
  assert.equal(status(() => market.confirmDelivery(w.db, w.maker, id)), 403);
  market.confirmDelivery(w.db, w.client, id);
  assert.deepEqual([money().held, money().fees, money().toMaker, order(w, id).step], [0, 50000, 450000, 'warranty']);
  assert.ok(order(w, id).warrantyUntil > new Date().toISOString());
  assert.deepEqual(money().ledger.map((l) => l.type), ['charge', 'release', 'fee', 'payout', 'charge', 'release', 'fee', 'charge', 'release', 'fee']);
});

test('steps: each needs its proof, only in turn, only by the right person', () => {
  const w = world();
  const id = accepted(w);
  assert.equal(status(() => work(w, id)), 409, 'nothing before the deposit');
  pay(w, id, 'deposit');
  assert.equal(status(() => market.postStep(w.db, w.other, id, { done: true })), 404);
  assert.equal(status(() => market.postStep(w.db, w.client, id, { done: true })), 403);
  assert.equal(status(() => market.postStep(w.db, w.maker, id, {})), 400, 'a note or a photo');
  assert.equal(status(() => work(w, id)), 400, 'the drawing needs a photo');
  assert.equal(status(() => market.postStep(w.db, w.maker, id, { photos: ['nope'] })), 400);
  assert.equal(status(() => market.postStep(w.db, w.maker, id, { photos: [w.photo(w.client)] })), 400, 'not someone else’s photo');
  assert.equal(status(() => market.postStep(w.db, w.maker, id, { photos: [1, 2, 3, 4, 5].map(() => w.photo(w.maker)) })), 400, 'four at most');
  // Work in progress, then done.
  market.postStep(w.db, w.maker, id, { notes: 'First sketch', photos: [w.photo(w.maker)] });
  assert.equal(order(w, id).step, 'drawing');
  work(w, id, { notes: 'Final drawing' });
  assert.deepEqual(order(w, id).steps.find((s) => s.key === 'drawing').updates.map((u) => [u.notes, u.photos.length]), [['First sketch', 1], ['Final drawing', 0]]);

  // The client asks for a change: back to the watchmaker, who must show something new.
  assert.equal(status(() => market.reviewStep(w.db, w.client, id, {})), 400, 'a note is needed');
  market.reviewStep(w.db, w.client, id, { note: 'Longer lugs please' });
  assert.deepEqual([order(w, id).step, order(w, id).revision, order(w, id).next.actor, order(w, id).money.held], ['drawing', 1, 'maker', 150000]);
  assert.equal(status(() => work(w, id)), 400, 'a new photo');
  work(w, id, { photos: [w.photo(w.maker)] });
  assert.equal(order(w, id).steps.find((s) => s.key === 'drawing_ok').asks[0].note, 'Longer lugs please');
  assert.equal(status(() => market.reviewStep(w.db, w.stranger, id, { approve: true })), 404);
  approve(w, id);
  assert.equal(status(() => approve(w, id)), 409, 'nothing to approve twice');

  upTo(w, id, 'testing');
  for (const readings of [undefined, {}, { rate: 500, waterBar: 5 }, { rate: 2, waterBar: -1 }, { rate: 2, waterBar: 5, reserve: 5000 }]) assert.equal(status(() => work(w, id, { readings })), 400, JSON.stringify(readings));
  work(w, id, { readings: { rate: 2, waterBar: 5 } });
  assert.deepEqual(order(w, id).steps.find((s) => s.key === 'testing').updates.at(-1).readings, { rate: 2, waterBar: 5 });
  upTo(w, id, 'final');
  assert.equal(status(() => work(w, id, { shipping: { carrier: 'C', tracking: 'T', insuredValue: 5000 } })), 409, 'nothing ships before the final payment');
  pay(w, id, 'final');
  for (const shipping of [undefined, { carrier: 'C' }, { carrier: 'C', tracking: 'T' }, { carrier: 'C', tracking: 'T', insuredValue: 0 }]) assert.equal(status(() => work(w, id, { shipping })), 400, JSON.stringify(shipping));
  work(w, id, { shipping: { carrier: 'Courier', tracking: 'TR-9', insuredValue: 5000 } });
  assert.deepEqual([order(w, id).shipping.carrier, order(w, id).shipping.insuredValue, order(w, id).next.auto], ['Courier', 500000, true]);
});

test('time: late steps alert Trait once; delivery confirms itself after the stated days; nothing else releases by itself', () => {
  const w = world();
  const id = accepted(w);
  pay(w, id, 'deposit');
  work(w, id, { photos: [w.photo(w.maker)] });
  const start = Date.now();
  try {
    market.setClock(() => start + (market.RULES.reviewDays + 1) * DAY);
    assert.equal(order(w, id).next.late, true);
    w.db.audit.length = 0;
    assert.equal(market.sweep(w.db), true);
    assert.equal(market.sweep(w.db), false, 'one alert');
    assert.deepEqual(w.db.audit.map((e) => [e.type, e.notify]), [['step.late', ['owner', 'client']]]);
    assert.deepEqual([order(w, id).step, order(w, id).money.held], ['drawing_ok', 150000], 'a late approval never approves itself');
    assert.equal(market.ownerOverview(w.db, w.owner).late[0].id, id);

    upTo(w, id, 'delivered');
    const shipped = start + (market.RULES.reviewDays + 1) * DAY;
    market.setClock(() => shipped + (market.RULES.autoConfirmDays - 1) * DAY);
    market.sweep(w.db);
    assert.equal(order(w, id).step, 'delivered');
    market.setClock(() => shipped + (market.RULES.autoConfirmDays + 1) * DAY);
    assert.equal(market.sweep(w.db), true);
    const o = order(w, id);
    assert.deepEqual([o.step, o.money.held, o.steps.find((s) => s.key === 'delivered').auto], ['warranty', 0, true]);
  } finally { market.setClock(); }
});

test('change orders: after the drawing is approved a change is priced, and both must accept', () => {
  const w = world();
  const id = accepted(w);
  pay(w, id, 'deposit');
  assert.equal(status(() => market.proposeChange(w.db, w.client, id, { text: 'Blue hands' })), 409, 'before approval, changes go on the drawing');
  upTo(w, id, 'parts');
  assert.equal(status(() => market.proposeChange(w.db, w.stranger, id, { text: 'x' })), 404);
  assert.equal(status(() => market.proposeChange(w.db, w.other, id, { text: 'x' })), 404);
  assert.equal(status(() => market.proposeChange(w.db, w.client, id, { text: ' ' })), 400);
  const asked = market.proposeChange(w.db, w.client, id, { text: 'Blue hands', price: 1 }).order.changes[0];
  assert.deepEqual([asked.status, asked.by, 'price' in asked], ['asked', 'client', false], 'a client cannot set the price');
  assert.equal(status(() => market.proposeChange(w.db, w.client, id, { text: 'And a second' })), 409, 'one at a time');
  assert.equal(status(() => market.answerChange(w.db, w.client, id, asked.id, { accept: true })), 403, 'not priced yet');
  assert.equal(status(() => market.answerChange(w.db, w.maker, id, asked.id, { price: -5 })), 400);
  market.answerChange(w.db, w.maker, id, asked.id, { price: 120, weeks: 1 });
  assert.equal(status(() => market.answerChange(w.db, w.maker, id, asked.id, { accept: true })), 403, 'the watchmaker cannot accept for the client');
  const before = order(w, id);
  const after = market.answerChange(w.db, w.client, id, asked.id, { accept: true }).order;
  assert.deepEqual([after.changes[0].status, after.money.total, after.money.payments.at(-1).amount, after.weeks], ['accepted', 512000, 162000, 11]);
  assert.equal(Date.parse(after.shipBy) - Date.parse(before.shipBy), 7 * DAY);
  assert.equal(status(() => market.answerChange(w.db, w.client, id, asked.id, { accept: true })), 409);
  // A watchmaker's own proposal arrives priced; the client may decline; whoever asked may withdraw.
  const own = market.proposeChange(w.db, w.maker, id, { text: 'Sapphire back', price: 300, weeks: 0 }).order.changes[1];
  market.answerChange(w.db, w.client, id, own.id, { accept: false });
  const third = market.proposeChange(w.db, w.client, id, { text: 'Gold crown' }).order.changes[2];
  market.answerChange(w.db, w.client, id, third.id, { withdraw: true });
  assert.deepEqual(order(w, id).changes.map((ch) => ch.status), ['accepted', 'declined', 'withdrawn']);
  assert.equal(order(w, id).money.total, 512000);
  upTo(w, id, 'final');
  assert.equal(status(() => market.proposeChange(w.db, w.client, id, { text: 'Too late' })), 409);
});

test('cancelling: settled at once before the drawing is approved; Trait decides after', () => {
  // Before the deposit: nothing to move.
  let w = world(), id = accepted(w);
  assert.equal(status(() => market.cancelOrder(w.db, w.stranger, id, 'x')), 404);
  assert.equal(status(() => market.cancelOrder(w.db, w.client, id, ' ')), 400);
  market.cancelOrder(w.db, w.client, id, 'Changed my mind');
  assert.deepEqual([order(w, id).cancelled.by, order(w, id).money.payments.map((p) => p.state).join(), order(w, id).next.actor], ['client', 'void,void,void', null]);
  assert.equal(status(() => market.checkout(w.db, w.client, id, order(w, id).money.payments[0].id)), 409);
  assert.equal(status(() => work(w, id)), 409);

  // Deposit held, no drawing yet: all of it goes back.
  w = world(); id = accepted(w, { designFee: 200 });
  pay(w, id, 'deposit');
  market.cancelOrder(w.db, w.client, id, 'Changed my mind');
  assert.deepEqual([order(w, id).money.refunded, order(w, id).money.toMaker, order(w, id).money.held], [150000, 0, 0]);
  assert.deepEqual(market.moneyOps(w.db).map((op) => [op.kind, op.amount]), [['refund', 150000]]);
  market.confirmOp(w.db, market.moneyOps(w.db)[0], 're_1');
  assert.equal(market.moneyOps(w.db).length, 0);

  // A drawing was sent and the client cancels: the stated drawing fee stays with the watchmaker, less Trait's fee.
  w = world(); id = accepted(w, { designFee: 200 });
  pay(w, id, 'deposit');
  work(w, id, { photos: [w.photo(w.maker)] });
  market.cancelOrder(w.db, w.client, id, 'Not for me');
  assert.deepEqual([order(w, id).money.refunded, order(w, id).money.fees, order(w, id).money.toMaker, order(w, id).money.held], [130000, 2000, 18000, 0]);
  assert.deepEqual(market.moneyOps(w.db).map((op) => [op.kind, op.amount]).sort(), [['refund', 130000], ['release', 18000]]);

  // The watchmaker withdraws: the client gets everything back, whatever the fee.
  w = world(); id = accepted(w, { designFee: 200 });
  pay(w, id, 'deposit');
  work(w, id, { photos: [w.photo(w.maker)] });
  market.cancelOrder(w.db, w.maker, id, 'I cannot take this on');
  assert.deepEqual([order(w, id).money.refunded, order(w, id).money.toMaker], [150000, 0]);

  // After the drawing is approved nothing is settled automatically: it becomes a case for Trait.
  w = world(); id = accepted(w);
  upTo(w, id, 'case_dial');
  market.cancelOrder(w.db, w.client, id, 'I need the money');
  assert.deepEqual([order(w, id).dispute.kind, order(w, id).dispute.status, order(w, id).cancelled, order(w, id).next.actor], ['cancel', 'open', null, 'owner']);
  upTo(w = world(), id = accepted(w), 'delivered');
  assert.equal(status(() => market.cancelOrder(w.db, w.client, id, 'Too late')), 409);
});

test('disputes: held money freezes, the order pauses, and only Trait decides', () => {
  const ready = () => { const w = world(); const id = accepted(w); upTo(w, id, 'shipped'); sent(w); return { w, id }; }; // the final payment is held; the earlier ones are with the watchmaker
  let { w, id } = ready();
  assert.equal(status(() => market.openDispute(w.db, w.stranger, id, 'x')), 404);
  assert.equal(status(() => market.openDispute(w.db, w.other, id, 'x')), 404);
  assert.equal(status(() => market.openDispute(w.db, w.client, id, '')), 400);
  market.openDispute(w.db, w.client, id, 'The photos show the wrong dial');
  const o = order(w, id);
  assert.deepEqual([o.dispute.status, o.dispute.frozen, o.money.frozen, o.money.payments.at(-1).frozen, o.next.actor], ['open', 150000, true, true, 'owner']);
  assert.deepEqual(order(w, id, w.maker), o);
  // Everything is paused for both sides, but they can still write to each other.
  for (const blocked of [() => work(w, id, { shipping: { carrier: 'C', tracking: 'T', insuredValue: 1 } }), () => market.openDispute(w.db, w.maker, id, 'again'),
    () => market.cancelOrder(w.db, w.client, id, 'x'), () => market.proposeChange(w.db, w.client, id, { text: 'x' })]) assert.equal(status(blocked), 409);
  market.sendMessage(w.db, w.maker, id, 'Let us sort this out');
  // Only Trait may read the case and decide, and it must say why.
  for (const who of [w.client, w.maker, w.stranger]) {
    assert.equal(status(() => market.ownerOverview(w.db, who)), 403);
    assert.equal(status(() => market.ownerOrder(w.db, who, id)), 403);
    assert.equal(status(() => market.resolveDispute(w.db, who, id, { decision: 'release', note: 'mine' })), 403);
  }
  assert.equal(status(() => market.ownerOverview(w.db, null)), 401);
  const record = market.ownerOrder(w.db, w.owner, id);
  assert.deepEqual([record.client.email, record.maker.email, record.order.dispute.reason], ['noa@example.com', 'avi@example.com', 'The photos show the wrong dial']);
  assert.ok(record.messages.some((m) => m.from === 'maker') && record.messages.some((m) => m.from === 'system'));
  assert.ok(record.order.steps.find((s) => s.key === 'final_photos').updates[0].photos.length, 'the record includes the photos');
  assert.equal(market.ownerOverview(w.db, w.owner).disputes[0].id, id);
  for (const bad of [{ decision: 'burn', note: 'x' }, { decision: 'release' }, { decision: 'split', note: 'x' }, { decision: 'split', refund: 150000, note: 'x' }, { decision: 'split', refund: 1.5, note: 'x' }]) {
    assert.equal(status(() => market.resolveDispute(w.db, w.owner, id, bad)), 400, JSON.stringify(bad));
  }
  // Refund: what is held goes back; what was already released is not touched; the order ends.
  market.resolveDispute(w.db, w.owner, id, { decision: 'refund', note: 'The dial is not the one in the drawing.' });
  let m = order(w, id).money;
  assert.deepEqual([m.refunded, m.held, m.frozen, m.toMaker, order(w, id).cancelled.by, order(w, id).dispute.status], [150000, 0, false, 315000, 'owner', 'resolved']);
  assert.equal(status(() => market.resolveDispute(w.db, w.owner, id, { decision: 'release', note: 'again' })), 409);

  // Split: part back, the rest (less the fee) to the watchmaker.
  ({ w, id } = ready());
  market.openDispute(w.db, w.maker, id, 'The client will not answer');
  market.resolveDispute(w.db, w.owner, id, { decision: 'split', refund: 50000, note: 'Shared.' });
  m = order(w, id).money;
  assert.deepEqual([m.refunded, m.held, m.payments.at(-1).fee, m.payments.at(-1).state], [50000, 0, 10000, 'released']);
  assert.deepEqual(market.moneyOps(w.db).filter((op) => op.key === 'final').map((op) => [op.kind, op.amount]).sort(), [['refund', 50000], ['release', 90000]]);

  // Continue: nothing moves, and the order picks up where it was.
  ({ w, id } = ready());
  market.openDispute(w.db, w.client, id, 'A question about insurance');
  market.resolveDispute(w.db, w.owner, id, { decision: 'continue', note: 'Answered.' });
  assert.deepEqual([order(w, id).money.held, order(w, id).money.frozen, order(w, id).step, order(w, id).cancelled], [150000, false, 'shipped', null]);
  upTo(w, id, 'warranty');
  assert.equal(order(w, id).money.held, 0);

  // A chargeback from the client's bank freezes the order too.
  ({ w, id } = ready());
  market.chargeback(w.db, 'ref_final');
  assert.deepEqual([order(w, id).dispute.kind, order(w, id).dispute.by, order(w, id).money.frozen], ['chargeback', 'system', true]);
  assert.deepEqual(market.chargeback(w.db, 'unknown'), { ok: false });

  // A payment that lands while the order is frozen is held and frozen; "continue" then lets the order go on.
  w = world(); id = accepted(w);
  const due = market.checkout(w.db, w.client, id, order(w, id).money.payments[0].id);
  market.openDispute(w.db, w.maker, id, 'Before anything was paid');
  assert.equal(status(() => market.checkout(w.db, w.client, id, due.paymentId)), 409);
  market.recordPaid(w.db, due.orderId, due.paymentId, { amount: due.amount, currency: due.currency, ref: 'late' });
  assert.deepEqual([order(w, id).money.held, order(w, id).money.frozen, order(w, id).step], [150000, true, 'deposit']);
  market.resolveDispute(w.db, w.owner, id, { decision: 'continue', note: 'Go on.' });
  assert.deepEqual([order(w, id).step, order(w, id).money.frozen], ['drawing', false]);
});

test('conversation: photos, unread counts, system lines, and a warning about paying elsewhere', () => {
  const w = world();
  const c = market.createCommission(w.db, w.client, { design: {} });
  const quote = market.quoteCommission(w.db, w.maker, c.id, OFFER);
  const id = c.id;
  const p1 = w.photo(w.maker);
  const sent = market.sendMessage(w.db, w.maker, id, '', undefined, [p1]);
  assert.deepEqual([sent.text, sent.photos.length, sent.photos[0].id], ['', 1, p1]);
  assert.equal(status(() => market.sendMessage(w.db, w.maker, id, '', undefined, [])), 400);
  assert.equal(status(() => market.sendMessage(w.db, w.maker, id, 'x', undefined, [w.photo(w.client)])), 400, 'only one’s own photos');
  assert.equal(status(() => market.sendMessage(w.db, w.other, id, 'x', undefined, [p1])), 400);
  // Who can open the photo: the two in the conversation and Trait. Nobody else.
  for (const [who, ok] of [[w.maker, true], [w.client, true], [w.owner, true], [w.other, false], [w.stranger, false]]) assert.equal(status(() => market.getUpload(w.db, who, p1)), ok ? 200 : 404, who.name);
  assert.equal(market.usedUploads(w.db).has(p1), true, 'it is not swept away');
  // Unread: counted for the other side, cleared by reading or replying.
  assert.equal(market.getCommission(w.db, w.client, id).quotes[0].unread, 1);
  assert.equal(market.getCommission(w.db, w.maker, id).unread, 0);
  market.markRead(w.db, w.client, id, w.maker.id);
  assert.equal(market.getCommission(w.db, w.client, id).quotes[0].unread, 0);
  assert.equal(status(() => market.markRead(w.db, w.stranger, id, w.maker.id)), 404);
  assert.equal(status(() => market.markRead(w.db, w.other, id, w.maker.id)), 403);
  market.sendMessage(w.db, w.client, id, 'Thank you', w.maker.id);
  assert.equal(market.getCommission(w.db, w.maker, id).unread, 1);
  // Paying outside is warned about, never blocked; ordinary words are left alone.
  for (const words of ['Send it by PayPal and I take 10% off', 'my IBAN is CH93 0076 2011 6238 5295 7', 'pay me directly', 'wire transfer is easier', 'USDT works too']) assert.equal(market.mentionsOutsidePayment(words), true, words);
  for (const words of ['The crown is wise and the wire is gold', 'A transfer of the dial print', 'I bank on your taste', 'Paying the deposit here now']) assert.equal(market.mentionsOutsidePayment(words), false, words);
  const flagged = market.sendMessage(w.db, w.maker, id, 'Cheaper by bank transfer, write to me');
  assert.equal(flagged.flag, 'outside-payment');
  assert.ok(w.db.audit.some((e) => e.type === 'message.flagged' && e.notify.includes('owner')));
  // After acceptance every change of state leaves a line that both read.
  market.acceptQuote(w.db, w.client, id, quote.id);
  pay(w, id, 'deposit');
  const lines = market.listMessages(w.db, w.client, id, w.maker.id);
  assert.deepEqual(lines.filter((m) => m.from === 'system').map((m) => m.text.split(':')[0]), ['Offer accepted', 'Deposit paid']);
  assert.deepEqual(market.listMessages(w.db, w.maker, id), lines);
  assert.equal(order(w, id).messages, lines.length);
});

test('a watchmaker’s profile: details, availability and past work, shown to their clients only', () => {
  const w = world();
  assert.equal(status(() => market.updateProfile(w.db, w.maker, { years: 200 })), 400);
  assert.equal(status(() => market.updateProfile(w.db, w.maker, { availability: { state: 'busy', until: '2001-01-01' } })), 400);
  const until = new Date(Date.now() + 30 * DAY).toISOString().slice(0, 10);
  const me = market.updateProfile(w.db, w.maker, { years: 12, specialities: 'Enamel dials, Skeleton work, Enamel dials', availability: { state: 'busy', until } });
  assert.deepEqual([me.years, me.specialities, me.availability, me.payoutReady], [12, ['Enamel dials', 'Skeleton work'], { state: 'busy', until }, false]);
  assert.equal('specialities' in market.publicUser(w.client), false);
  const up = w.photo(w.maker);
  assert.equal(status(() => market.addPortfolio(w.db, w.client, { upload: up })), 403);
  assert.equal(status(() => market.addPortfolio(w.db, w.other, { upload: up })), 400);
  assert.deepEqual(market.addPortfolio(w.db, w.maker, { upload: up, caption: 'Grand feu, 2024' }).map((x) => x.caption), ['Grand feu, 2024']);
  assert.equal(status(() => market.addPortfolio(w.db, w.maker, { upload: up })), 400, 'not twice');
  // Seen by a client only once that watchmaker has made them an offer.
  assert.equal(status(() => market.getUpload(w.db, w.client, up)), 404);
  const c = market.createCommission(w.db, w.client, { design: {} });
  market.quoteCommission(w.db, w.maker, c.id, OFFER);
  const offer = market.getCommission(w.db, w.client, c.id).quotes[0];
  assert.deepEqual([offer.makerYears, offer.makerSpecialities, offer.makerAvailability.state, offer.makerWork[0].caption], [12, ['Enamel dials', 'Skeleton work'], 'busy', 'Grand feu, 2024']);
  assert.equal(status(() => market.getUpload(w.db, w.client, up)), 200);
  assert.equal(status(() => market.getUpload(w.db, w.stranger, up)), 404);
  assert.equal(status(() => market.getUpload(w.db, w.other, up)), 404);
  // Busy ends by itself on the date.
  market.setClock(() => Date.now() + 40 * DAY);
  try { assert.equal(market.publicUser(w.maker).availability.state, 'open'); } finally { market.setClock(); }
  market.removePortfolio(w.db, w.maker, up);
  assert.equal(market.getCommission(w.db, w.client, c.id).quotes[0].makerWork.length, 0);
});

// ---------- H. alignment: one walk, three people, and after every step the two sides agree ----------
test('alignment: a whole order, and after each step the client and the watchmaker read the same record', () => {
  const w = world();
  const c = market.createCommission(w.db, w.client, { title: 'The Walk', design: {} });
  const id = c.id;
  const quote = market.quoteCommission(w.db, w.maker, id, { ...OFFER, terms: { deposit: 30, progress: 40, designFee: 100 } });
  let steps = 0;
  /** Both views come from one record: the same order, state, next action, money and number of messages. */
  const agree = (label, expect = {}) => {
    const mine = market.getCommission(w.db, w.client, id), theirs = market.getCommission(w.db, w.maker, id);
    assert.deepEqual(mine.order, theirs.order, `${label}: the order is the same for both`);
    assert.equal(mine.status, theirs.status, `${label}: status`);
    assert.deepEqual(mine.order.next, theirs.order.next, `${label}: next action`);
    assert.deepEqual([mine.order.money.held, mine.order.money.released, mine.order.money.paidOut, mine.order.money.due], [theirs.order.money.held, theirs.order.money.released, theirs.order.money.paidOut, theirs.order.money.due], `${label}: money`);
    const said = [market.listMessages(w.db, w.client, id, w.maker.id), market.listMessages(w.db, w.maker, id)];
    assert.deepEqual(said[0], said[1], `${label}: messages`);
    assert.equal(mine.order.messages, said[0].length, `${label}: message count`);
    // What the ledger says equals what the payments say.
    const m = mine.order.money, sum = (type) => m.ledger.filter((l) => l.type === type).reduce((t, l) => t + l.amount, 0);
    assert.equal(sum('charge') - sum('refund') - sum('release') - sum('fee') + sum('recall') + sum('fee_back'), m.held, `${label}: the ledger adds up to what is held`);
    for (const [key, value] of Object.entries(expect)) assert.deepEqual(key in m ? m[key] : mine.order[key] ?? mine.order.next[key], value, `${label}: ${key}`);
    // The watchmaker who was not chosen, a stranger, and nobody at all see none of it.
    assert.equal(status(() => market.getCommission(w.db, w.stranger, id)), 404);
    assert.equal(status(() => market.getCommission(w.db, null, id)), 401);
    steps += 1;
    return mine.order;
  };
  market.acceptQuote(w.db, w.client, id, quote.id);
  agree('accepted', { step: 'deposit', actor: 'client', due: 150000, held: 0 });
  pay(w, id, 'deposit');
  agree('deposit paid', { step: 'drawing', actor: 'maker', held: 150000, released: 0 });
  market.sendMessage(w.db, w.client, id, 'Looking forward to the drawing', w.maker.id, [w.photo(w.client)]);
  market.sendMessage(w.db, w.maker, id, 'Here is the first sketch', undefined, [w.photo(w.maker)]);
  agree('a message with a photo from each side');
  market.postStep(w.db, w.maker, id, { notes: 'Work in progress', photos: [w.photo(w.maker)] });
  agree('work in progress', { step: 'drawing' });
  work(w, id, { notes: 'Drawing rev A' });
  agree('drawing sent', { step: 'drawing_ok', actor: 'client', held: 150000 });
  market.reviewStep(w.db, w.client, id, { note: 'Thinner bezel' });
  agree('change asked on the drawing', { step: 'drawing', actor: 'maker', revision: 1, held: 150000 });
  work(w, id, { photos: [w.photo(w.maker)], notes: 'Drawing rev B' });
  approve(w, id);
  agree('drawing approved', { step: 'parts', actor: 'maker', held: 0, released: 150000, fees: 15000 });
  market.confirmOp(w.db, market.moneyOps(w.db)[0], 'tr_dep');
  market.confirmOp(w.db, market.moneyOps(w.db)[0], 'tr_dep');
  agree('deposit paid out', { released: 0, paidOut: 150000 });
  work(w, id, { notes: 'Ordered' });
  agree('parts ordered', { step: 'case_dial' });
  const change = market.proposeChange(w.db, w.client, id, { text: 'Blued hands' }).order.changes[0];
  agree('change asked');
  market.answerChange(w.db, w.maker, id, change.id, { price: 200, weeks: 1 });
  agree('change priced');
  market.answerChange(w.db, w.client, id, change.id, { accept: true });
  agree('change accepted', { total: 520000 });
  work(w, id, { photos: [w.photo(w.maker)] });
  agree('case and dial', { step: 'movement' });
  work(w, id, { photos: [w.photo(w.maker)] });
  agree('movement done', { step: 'movement_ok', actor: 'client' });
  approve(w, id);
  agree('movement approved', { step: 'progress', actor: 'client', due: 200000 });
  pay(w, id, 'progress');
  agree('second payment', { step: 'assembly', held: 0, released: 200000 });
  work(w, id);
  work(w, id, { readings: { rate: 1, waterBar: 10, reserve: 48 } });
  agree('tested', { step: 'final_photos' });
  work(w, id, { photos: [w.photo(w.maker)] });
  approve(w, id);
  agree('final photos approved', { step: 'final', actor: 'client', due: 170000 });
  pay(w, id, 'final');
  agree('final payment held', { step: 'shipped', actor: 'maker', held: 170000 });
  work(w, id, { shipping: { carrier: 'Courier', tracking: 'TR-7', insuredValue: 5200 } });
  agree('shipped', { step: 'delivered', actor: 'client', held: 170000 });
  // The client says the parcel arrived damaged: the owner is brought in and sees what both see.
  sent(w); // the second payment has gone on to the watchmaker: only the final payment is still within reach
  market.openDispute(w.db, w.client, id, 'The crystal is cracked');
  const frozen = agree('dispute', { actor: 'owner', held: 170000, frozen: true });
  const record = market.ownerOrder(w.db, w.owner, id);
  assert.deepEqual(record.order, frozen, 'Trait reads the same record');
  assert.deepEqual(record.messages, market.listMessages(w.db, w.client, id, w.maker.id));
  market.resolveDispute(w.db, w.owner, id, { decision: 'split', refund: 20000, note: 'A new crystal is paid from the final payment.', close: false });
  const end = agree('decided', { held: 0, refunded: 20000, frozen: false });
  assert.deepEqual([end.cancelled.by, end.dispute.decision, end.money.toMaker], ['owner', 'split', 135000 + 180000 + 135000]);
  assert.ok(steps >= 20);
});

// ---------- over HTTP ----------
async function start(options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'atelier-orders-'));
  const app = await createApp({ dataFile: join(dir, 'db.json'), openMakers: true, payoutHoldDays: 0, ...options, limits: { auth: 1000, write: 1000, registrationsPerIp: 1000, pay: 1000, ...options.limits } });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const browser = () => {
    let cookie = '';
    const call = async (path, body, headers = {}) => {
      const res = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...headers }, body: typeof body === 'string' || body === undefined ? body : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const data = (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
      return { status: res.status, data };
    };
    return call;
  };
  let n = 0;
  const join_ = async (role, extra = {}) => {
    const call = browser();
    const res = await call('/api/register', { role, name: `${role} ${++n}`, email: `o${n}@example.com`, password: 'correct horse', workshop: role === 'maker' ? `Workshop ${n}` : '', ...(role === 'maker' && { country: 'CH' }), ...extra });
    assert.equal(res.status, 201);
    call.user = res.data.user;
    return call;
  };
  return { app, base, dir, browser, join: join_ };
}
const lines = async (file) => (await readFile(file, 'utf8').catch(() => '')).split('\n').filter(Boolean).map((l) => JSON.parse(l));

test('HTTP: every order route refuses a stranger, the watchmaker who lost, and the signed-out', async (t) => {
  const { app, dir, browser, join: join_ } = await start({ ownerEmail: 'owner@example.com', ownerPassword: 'a long owner password' });
  t.after(() => app.close());
  const client = await join_('client'), stranger = await join_('client'), maker = await join_('maker'), lost = await join_('maker'), anon = browser();
  const owner = browser();
  assert.equal((await owner('/api/login', { email: 'owner@example.com', password: 'a long owner password' })).data.user.role, 'owner');
  // Nobody can register Trait's address, or make themselves an owner.
  assert.equal((await anon('/api/register', { role: 'client', name: 'x', email: 'owner@example.com', password: 'whatever long' })).status, 409);
  assert.equal((await anon('/api/register', { role: 'owner', name: 'x', email: 'me@example.com', password: 'whatever long' })).status, 400);

  const { data: c } = await client('/api/commissions', { title: 'Guarded', design: {} });
  const quote = (await maker(`/api/commissions/${c.id}/quotes`, OFFER)).data;
  await lost(`/api/commissions/${c.id}/quotes`, OFFER);
  const at = `/api/orders/${c.id}`;
  assert.equal((await client(`${at}/pay`, { paymentId: 'x' })).status, 409, 'no order before acceptance');
  const accepted = (await client(`/api/commissions/${c.id}/accept`, { quoteId: quote.id })).data;
  const deposit = accepted.order.money.payments[0];
  const photo = async (who) => (await who('/api/uploads', { dataUrl: JPEG })).data.id;

  const routes = [['step', { done: true }], ['review', { approve: true }], ['deliver', {}], ['pay', { paymentId: deposit.id }], ['change', { text: 'x' }],
    ['answer', { changeId: 'x', accept: true }], ['cancel', { reason: 'x' }], ['dispute', { reason: 'x' }], ['read', { makerId: maker.user.id }]];
  for (const [action, body] of routes) {
    assert.equal((await anon(`${at}/${action}`, body)).status, 401, `${action}: signed out`);
    assert.ok([403, 404].includes((await stranger(`${at}/${action}`, body)).status), `${action}: another client`);
    assert.ok([403, 404].includes((await lost(`${at}/${action}`, body)).status), `${action}: the watchmaker who was not chosen`);
    assert.ok([403, 404].includes((await owner(`${at}/${action}`, body)).status), `${action}: Trait acts only through its own routes`);
    assert.equal((await client(`${at}/${action}`, body, { origin: 'https://evil.example' })).status, 403, `${action}: cross-site`);
    assert.equal((await fetch(`${app.address().port ? `http://127.0.0.1:${app.address().port}` : ''}${at}/${action}`)).status, 404, `${action}: not readable by GET`);
  }
  assert.equal((await client(`${at}/nothing`, {})).status, 404);
  // Nothing above changed the order.
  assert.deepEqual((await client(`/api/commissions/${c.id}`)).data.order, accepted.order);

  // The owner's routes: only the owner.
  for (const who of [anon, client, maker, stranger]) {
    const refused = who === anon ? 401 : 403;
    assert.equal((await who('/api/owner')).status, refused);
    assert.equal((await who(`/api/owner/orders/${c.id}`)).status, refused);
    assert.equal((await who(`/api/owner/orders/${c.id}/resolve`, { decision: 'refund', note: 'x' })).status, refused);
    assert.equal((await who(`/api/owner/makers/${maker.user.id}/verify`, { approve: true })).status, refused);
  }
  assert.equal((await owner('/api/commissions')).data.length, 0, 'Trait sees orders only through its own page');
  assert.equal((await owner(`/api/commissions/${c.id}`)).status, 404);

  // Payment, then photos on a step and in the conversation: served to the two parties and Trait only.
  const paid = await client(`${at}/pay`, { paymentId: deposit.id });
  assert.deepEqual([paid.status, paid.data.paid, paid.data.commission.order.money.held], [200, true, 150000]);
  assert.equal((await client(`${at}/pay`, { paymentId: deposit.id })).status, 409, 'not twice');
  const p1 = await photo(maker), p2 = await photo(client);
  assert.equal((await maker(`${at}/step`, { notes: 'Drawing', photos: [p1], done: true })).status, 200);
  assert.equal((await client(`/api/commissions/${c.id}/messages`, { text: 'See this', makerId: maker.user.id, photos: [p2] })).status, 201);
  assert.equal((await client(`/api/commissions/${c.id}/messages`, { text: 'Not mine', makerId: maker.user.id, photos: [p1] })).status, 400);
  for (const id of [p1, p2]) {
    for (const [who, ok] of [[client, 200], [maker, 200], [owner, 200], [stranger, 404], [lost, 404], [anon, 401]]) assert.equal((await who(`/api/uploads/${id}`)).status, ok);
  }
  const seen = (await maker(`/api/commissions/${c.id}`)).data;
  assert.equal(seen.order.steps.find((s) => s.key === 'drawing').updates[0].photos[0].url, `api/uploads/${p1}`);
  assert.equal(seen.unread, 1);
  assert.equal((await maker(`${at}/read`, {})).status, 200);
  assert.equal((await maker(`/api/commissions/${c.id}`)).data.unread, 0);

  // A dispute: Trait reads the record and decides; the money follows.
  assert.equal((await maker(`${at}/dispute`, { reason: 'The client changed the brief' })).status, 200);
  const overview = (await owner('/api/owner')).data;
  assert.deepEqual([overview.disputes.length, overview.disputes[0].id, overview.payments, overview.mail], [1, c.id, 'demo', false]);
  const record = (await owner(`/api/owner/orders/${c.id}`)).data;
  assert.deepEqual(record.order, (await client(`/api/commissions/${c.id}`)).data.order);
  assert.ok(record.messages.length >= 4);
  const decided = await owner(`/api/owner/orders/${c.id}/resolve`, { decision: 'refund', note: 'Refunded in full.' });
  assert.deepEqual([decided.status, decided.data.order.money.refunded, decided.data.order.cancelled.by], [200, 150000, 'owner']);

  // The audit trail is a file of its own, append-only, and never in the data file; the mail that would be sent is only written down.
  const audit = await lines(join(dir, AUDIT_FILE));
  for (const type of ['offer.sent', 'offer.accepted', 'money.paid', 'step.done', 'dispute.opened', 'dispute.resolved', 'money.refunded', 'provider.refund', 'order.cancelled']) assert.ok(audit.some((e) => e.type === type && e.at), type);
  const stored = await readFile(join(dir, 'db.json'), 'utf8');
  assert.equal(stored.includes('"audit"'), false);
  assert.equal(stored.includes('a long owner password'), false);
  const mail = await lines(join(dir, MAIL_FILE));
  assert.ok(mail.length > 0 && mail.every((line) => line.sent === false && line.to.includes('@')));
  assert.ok(mail.some((line) => line.to === 'owner@example.com' && /dispute/i.test(line.subject)));
  assert.equal(JSON.stringify(mail).includes('changed the brief'), false, 'what people wrote is never put in a mail log');
});

test('HTTP: the owner approves watchmakers; unverified ones cannot be chosen; limits on messages', async (t) => {
  const { app, browser, join: join_ } = await start({ openMakers: false, ownerEmail: 'owner@example.com', ownerPassword: 'a long owner password', limits: { messages: 3 } });
  t.after(() => app.close());
  const client = await join_('client'), maker = await join_('maker');
  const owner = browser();
  await owner('/api/login', { email: 'owner@example.com', password: 'a long owner password' });
  assert.equal((await maker('/api/commissions')).status, 403);
  const waiting = (await owner('/api/owner')).data.waiting;
  assert.deepEqual(waiting.map((m) => [m.id, m.country]), [[maker.user.id, 'CH']]);
  assert.equal((await owner('/api/owner/makers/nobody/verify', { approve: true })).status, 404);
  assert.equal((await owner(`/api/owner/makers/${client.user.id}/verify`, { approve: true })).status, 404);
  assert.equal((await owner(`/api/owner/makers/${maker.user.id}/verify`, { approve: true })).status, 400, 'not without the checklist');
  assert.equal((await owner(`/api/owner/makers/${maker.user.id}/verify`, { approve: true, checks: { identity: true, workshop: true } })).data.waiting.length, 0);
  assert.equal((await maker('/api/commissions')).status, 200);
  const { data: c } = await client('/api/commissions', { design: {} });
  const quote = (await maker(`/api/commissions/${c.id}/quotes`, OFFER)).data;
  for (let i = 0; i < 3; i += 1) assert.equal((await client(`/api/commissions/${c.id}/messages`, { text: `m${i}`, makerId: maker.user.id })).status, 201);
  assert.equal((await client(`/api/commissions/${c.id}/messages`, { text: 'too fast', makerId: maker.user.id })).status, 429);
  // Approval withdrawn: the offer can no longer be accepted.
  assert.equal((await owner(`/api/owner/makers/${maker.user.id}/verify`, { approve: false })).status, 400, 'a reason is needed');
  assert.equal((await owner(`/api/owner/makers/${maker.user.id}/verify`, { approve: false, reason: 'Complaints.' })).status, 200);
  assert.equal((await client(`/api/commissions/${c.id}/accept`, { quoteId: quote.id })).status, 409);
});

test('HTTP: the timer confirms a delivery after the stated days and pays out; photos are kept', async (t) => {
  const { app, dir, join: join_ } = await start();
  t.after(() => { market.setClock(); return app.close(); });
  const client = await join_('client'), maker = await join_('maker');
  const { data: c } = await client('/api/commissions', { design: {} });
  const quote = (await maker(`/api/commissions/${c.id}/quotes`, OFFER)).data;
  await client(`/api/commissions/${c.id}/accept`, { quoteId: quote.id });
  const at = `/api/orders/${c.id}`;
  const get = async () => (await client(`/api/commissions/${c.id}`)).data.order;
  const pay_ = async (key) => assert.equal((await client(`${at}/pay`, { paymentId: (await get()).money.payments.find((p) => p.key === key).id })).status, 200);
  const step = async (body = {}) => assert.equal((await maker(`${at}/step`, { done: true, ...body })).status, 200);
  const photo = async () => [(await maker('/api/uploads', { dataUrl: JPEG })).data.id];
  const ok = async () => assert.equal((await client(`${at}/review`, { approve: true })).status, 200);
  await pay_('deposit'); await step({ photos: await photo() }); await ok();
  await step(); await step(); await step({ photos: await photo() }); await ok(); await pay_('progress');
  await step(); await step({ readings: { rate: 0, waterBar: 5 } }); await step({ photos: await photo() }); await ok(); await pay_('final');
  await step({ shipping: { carrier: 'C', tracking: 'T', insuredValue: 5000 } });
  assert.deepEqual([(await get()).step, (await get()).money.held], ['delivered', 150000]);
  assert.equal((await readdir(join(dir, 'uploads'))).length, 3, 'photos on steps are never swept');
  await app.tick();
  assert.equal((await get()).step, 'delivered');
  market.setClock(() => Date.now() + (market.RULES.autoConfirmDays + 1) * DAY);
  await app.tick(); // confirmed, and the release sent to the provider
  await app.tick(); // the provider reports the payout
  const o = await get();
  assert.deepEqual([o.step, o.money.held, o.money.paidOut, o.money.payments.map((p) => p.state).join()], ['warranty', 0, 500000, 'paid_out,paid_out,paid_out']);
  assert.ok((await lines(join(dir, AUDIT_FILE))).some((e) => e.type === 'delivery.auto_confirmed'));
});

// ---------- payment providers ----------
test('the demo provider moves nothing, and the environment chooses Stripe only with both keys', async () => {
  const demo = demoPayments();
  assert.deepEqual([demo.name, demo.live, (await demo.createCheckout({})).paid, demo.verifyWebhook('x', {})], ['demo', false, true, null]);
  assert.equal(paymentsFromEnv({}).provider.name, 'demo');
  assert.equal(paymentsFromEnv({ PAYMENT_PROVIDER: 'stripe' }).provider.name, 'demo');
  assert.equal(paymentsFromEnv({ PAYMENT_PROVIDER: 'stripe', STRIPE_SECRET_KEY: 'sk_test_x' }).provider.name, 'demo');
  assert.equal(paymentsFromEnv({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x' }).provider.name, 'demo', 'keys alone do not switch it on');
  assert.equal(paymentsFromEnv({ PAYMENT_PROVIDER: 'stripe', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x' }).provider.name, 'stripe');
  assert.throws(() => stripePayments({}), /STRIPE_SECRET_KEY/);
});

const sign = (body, secret, at = Math.floor(Date.now() / 1000)) => `t=${at},v1=${createHmac('sha256', secret).update(`${at}.${body}`).digest('hex')}`;

test('Stripe (mocked, never called for real): requests, idempotency keys and the webhook signature', async () => {
  const sent = [];
  const answers = { '/checkout/sessions': { id: 'cs_1', url: 'https://checkout.stripe.test/cs_1' }, '/payment_intents/pi_1': { id: 'pi_1', latest_charge: 'ch_1' }, '/transfers': { id: 'tr_1' }, '/refunds': { id: 're_1' },
    '/accounts': { id: 'acct_1' }, '/account_links': { url: 'https://connect.stripe.test/onboard' }, '/accounts/acct_1': { payouts_enabled: true, details_submitted: true, requirements: { currently_due: [] } } };
  const fake = async (url, init) => {
    const path = url.replace('https://api.stripe.com/v1', '').split('?')[0];
    sent.push({ path, method: init.method, headers: init.headers, body: Object.fromEntries(new URLSearchParams(init.body ?? '')) });
    if (path === '/payouts') return { ok: true, status: 200, json: async () => ({ data: [{ id: 'po_1' }] }) };
    if (!answers[path]) return { ok: false, status: 400, json: async () => ({ error: { message: 'No such thing', code: 'missing' } }) };
    return { ok: true, status: 200, json: async () => answers[path] };
  };
  const stripe = stripePayments({ secretKey: 'sk_test_never_real', webhookSecret: 'whsec_test', fetch: fake });
  assert.deepEqual([...formEncode({ a: { b: { c: 1 } }, d: 'x', e: undefined }).entries()], [['a[b][c]', '1'], ['d', 'x']]);

  const out = await stripe.createCheckout({ orderId: 'o1', paymentId: 'p1', name: 'Deposit', title: 'Piece', amount: 150000, currency: 'EUR', successUrl: 'https://trait.test/#order', cancelUrl: 'https://trait.test/#order', email: 'c@example.com' });
  assert.deepEqual(out, { url: 'https://checkout.stripe.test/cs_1', ref: 'cs_1' });
  const checkout = sent[0];
  assert.deepEqual([checkout.method, checkout.headers.authorization, checkout.headers['idempotency-key']], ['POST', 'Bearer sk_test_never_real', 'p1:checkout:150000']);
  assert.deepEqual([checkout.body.mode, checkout.body['line_items[0][price_data][unit_amount]'], checkout.body['line_items[0][price_data][currency]'], checkout.body['payment_intent_data[transfer_group]'], checkout.body['metadata[order]'], checkout.body['metadata[payment]']],
    ['payment', '150000', 'eur', 'order_o1', 'o1', 'p1']);
  assert.equal(JSON.stringify(checkout.body).includes('card'), false, 'no card data is ever sent from here');

  assert.deepEqual(await stripe.release({ amount: 135000, currency: 'EUR', destination: 'acct_1', chargeRef: 'pi_1', orderId: 'o1', idempotencyKey: 'p1:release' }), { ref: 'tr_1' });
  const transfer = sent.at(-1);
  assert.deepEqual([transfer.path, transfer.body.amount, transfer.body.destination, transfer.body.source_transaction, transfer.body.transfer_group, transfer.headers['idempotency-key']], ['/transfers', '135000', 'acct_1', 'ch_1', 'order_o1', 'p1:release']);
  await assert.rejects(stripe.release({ amount: 1, currency: 'EUR', destination: null, chargeRef: 'pi_1', orderId: 'o1', idempotencyKey: 'k' }), /payout account/);
  assert.deepEqual(await stripe.refund({ amount: 5000, chargeRef: 'pi_1', idempotencyKey: 'p1:refund:0' }), { ref: 're_1' });
  assert.deepEqual([sent.at(-1).body.payment_intent, sent.at(-1).body.amount], ['pi_1', '5000']);
  assert.deepEqual(await stripe.onboard({ maker: { id: 'm1', email: 'm@example.com', country: 'CH' }, returnUrl: 'https://trait.test/#money', refreshUrl: 'https://trait.test/#money' }), { accountId: 'acct_1', url: 'https://connect.stripe.test/onboard' });
  assert.deepEqual(await stripe.accountStatus('acct_1'), { ready: true, due: [] });
  assert.equal(await stripe.payoutStatus({ destination: 'acct_1', releasedAt: new Date().toISOString() }), 'paid');
  assert.equal(sent.at(-1).headers['stripe-account'], 'acct_1');
  await assert.rejects(stripe.refund({ amount: 1, chargeRef: 'pi_1', idempotencyKey: 'k' }).then(() => stripe.accountStatus('acct_nope')), /No such thing/);

  // The webhook: only Stripe's signature over the exact bytes, within five minutes.
  const paid = JSON.stringify({ type: 'checkout.session.completed', data: { object: { payment_status: 'paid', amount_total: 150000, currency: 'eur', payment_intent: 'pi_1', metadata: { order: 'o1', payment: 'p1' } } } });
  assert.deepEqual(stripe.verifyWebhook(Buffer.from(paid), { 'stripe-signature': sign(paid, 'whsec_test') }), { type: 'paid', orderId: 'o1', paymentId: 'p1', amount: 150000, currency: 'EUR', ref: 'pi_1' });
  for (const header of [undefined, '', 't=1,v1=zz', sign(paid, 'whsec_wrong'), sign(`${paid} `, 'whsec_test'), sign(paid, 'whsec_test', Math.floor(Date.now() / 1000) - 3600), `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}`]) {
    assert.throws(() => stripe.verifyWebhook(Buffer.from(paid), { 'stripe-signature': header }), /Signature/, String(header));
  }
  assert.throws(() => verifyStripeSignature(paid, sign(paid, ''), ''), /Signature/);
  const unpaid = JSON.stringify({ type: 'checkout.session.completed', data: { object: { payment_status: 'unpaid', metadata: {} } } });
  assert.deepEqual(stripe.verifyWebhook(unpaid, { 'stripe-signature': sign(unpaid, 'whsec_test') }), { type: 'ignored' });
  const dispute = JSON.stringify({ type: 'charge.dispute.created', data: { object: { payment_intent: 'pi_1' } } });
  assert.deepEqual(stripe.verifyWebhook(dispute, { 'stripe-signature': sign(dispute, 'whsec_test') }), { type: 'chargeback', ref: 'pi_1' });
});

test('HTTP with a redirecting provider: the client is sent away to pay, and only a signed webhook marks it paid', async (t) => {
  const secret = 'whsec_local';
  const calls = [];
  // A stand-in shaped like Stripe: checkout answers with a URL; the webhook is verified with the real signature code.
  const provider = {
    ...demoPayments(), name: 'stripe', live: false,
    createCheckout: async (due) => { calls.push(due); return { url: 'https://pay.example/session', ref: 'cs_x' }; },
    verifyWebhook: (raw, headers) => {
      const event = verifyStripeSignature(raw, headers['stripe-signature'], secret);
      return event.kind === 'chargeback' ? { type: 'chargeback', ref: event.ref } : { type: 'paid', ...event };
    },
  };
  const { app, base, join: join_ } = await start({ payments: provider, publicUrl: 'https://trait.example/' });
  t.after(() => app.close());
  const client = await join_('client'), maker = await join_('maker');
  const { data: c } = await client('/api/commissions', { design: {} });
  const quote = (await maker(`/api/commissions/${c.id}/quotes`, OFFER)).data;
  const accepted = (await client(`/api/commissions/${c.id}/accept`, { quoteId: quote.id })).data;
  assert.equal(accepted.order.payments, 'stripe');
  const deposit = accepted.order.money.payments[0];
  // The browser cannot choose the amount: whatever it sends, the provider is given the ledger's figure.
  const started = await client(`/api/orders/${c.id}/pay`, { paymentId: deposit.id, amount: 1, currency: 'USD' });
  assert.deepEqual(started.data, { url: 'https://pay.example/session' });
  assert.deepEqual([calls[0].amount, calls[0].currency, calls[0].successUrl, calls[0].cancelUrl], [150000, 'EUR', `https://trait.example/?paid=${c.id}#order`, 'https://trait.example/#order']);
  assert.equal((await client(`/api/commissions/${c.id}`)).data.order.money.held, 0, 'being sent to pay is not paying');

  const hook = (body, signature) => fetch(`${base}/api/payments/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', ...(signature && { 'stripe-signature': signature }) }, body });
  const event = (extra = {}) => JSON.stringify({ orderId: c.id, paymentId: deposit.id, amount: 150000, currency: 'EUR', ref: 'pi_9', ...extra });
  assert.equal((await hook(event())).status, 400, 'unsigned');
  assert.equal((await hook(event(), sign(event(), 'whsec_other'))).status, 400, 'signed by someone else');
  assert.equal((await hook(event(), sign(event({ amount: 1 }), secret))).status, 400, 'signed for other bytes');
  assert.equal((await client('/api/payments/webhook', event())).status, 400, 'a signed-in browser is nobody here');
  assert.equal((await client(`/api/commissions/${c.id}`)).data.order.money.held, 0);
  // Signed, but the wrong amount: answered, never applied.
  assert.equal((await hook(event({ amount: 100 }), sign(event({ amount: 100 }), secret))).status, 200);
  assert.equal((await client(`/api/commissions/${c.id}`)).data.order.money.held, 0);
  assert.equal((await hook(event(), sign(event(), secret))).status, 200);
  assert.equal((await hook(event(), sign(event(), secret))).status, 200, 'delivered twice, applied once');
  const o = (await maker(`/api/commissions/${c.id}`)).data.order;
  assert.deepEqual([o.money.held, o.step, o.money.ledger.filter((l) => l.type === 'charge').length], [150000, 'drawing', 1]);
  // A chargeback freezes the order.
  const back = JSON.stringify({ kind: 'chargeback', ref: 'pi_9' });
  assert.equal((await hook(back, sign(back, secret))).status, 200);
  assert.deepEqual([(await client(`/api/commissions/${c.id}`)).data.order.dispute.kind, (await client(`/api/commissions/${c.id}`)).data.order.money.frozen], ['chargeback', true]);
  // The demo provider has no webhook at all.
  const plain = await start();
  t.after(() => plain.app.close());
  assert.equal((await fetch(`${plain.base}/api/payments/webhook`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 404);
});

test('a released payment waits before it is paid out, and a dispute in that time takes it back', () => {
  const w = world({ payoutHoldDays: 3 });
  const id = accepted(w);
  upTo(w, id, 'parts'); // the deposit is released: 1,500 less 10%
  const start = Date.now();
  try {
    assert.equal(order(w, id).money.payments[0].state, 'released');
    assert.equal(market.moneyOps(w.db).length, 0, 'nothing is sent to the bank during the hold');
    market.setClock(() => start + 2 * DAY);
    market.openDispute(w.db, w.client, id, 'The watchmaker stopped answering');
    let o = order(w, id);
    assert.deepEqual([o.dispute.frozen, o.money.held, o.money.released, o.money.fees, o.money.payments[0].state, o.money.payments[0].frozen], [150000, 150000, 0, 0, 'held', true]);
    assert.deepEqual(order(w, id, w.maker).money, o.money, 'both sides read the same money');
    assert.ok(o.money.ledger.some((l) => l.type === 'recall' && l.amount === 135000));
    market.setClock(() => start + 10 * DAY);
    assert.equal(market.moneyOps(w.db).length, 0, 'nothing is paid out while the dispute is open');
    // The order goes on: what had been released goes back to the watchmaker, and waits again.
    market.resolveDispute(w.db, w.owner, id, { decision: 'continue', note: 'The watchmaker was ill and is back.' });
    o = order(w, id);
    assert.deepEqual([o.money.held, o.money.released, o.money.fees, o.money.payments[0].state, o.step], [0, 150000, 15000, 'released', 'parts']);
    assert.equal(market.moneyOps(w.db).length, 0);
    market.setClock(() => start + 14 * DAY);
    assert.deepEqual(market.moneyOps(w.db).map((op) => [op.kind, op.amount]), [['release', 135000]]);

    // Refund instead: the recalled deposit goes back to the client in full.
    const id2 = accepted(w);
    upTo(w, id2, 'parts');
    market.openDispute(w.db, w.client, id2, 'Nothing has happened');
    market.resolveDispute(w.db, w.owner, id2, { decision: 'refund', note: 'No work was shown.' });
    const m = order(w, id2).money;
    assert.deepEqual([m.refunded, m.toMaker, m.fees, order(w, id2).cancelled.by], [150000, 0, 0, 'owner']);
  } finally { market.setClock(); }
});

test('a dispute with nothing held offers no money decision', () => {
  const w = world();
  const id = accepted(w);
  upTo(w, id, 'parts');
  sent(w); // the deposit is already with the watchmaker
  market.openDispute(w.db, w.client, id, 'I changed my mind about the maker');
  assert.equal(order(w, id).dispute.frozen, 0);
  assert.match(market.listMessages(w.db, w.maker, id).at(-1).text, /No money is held right now/);
  for (const decision of ['release', 'refund', 'split']) assert.equal(status(() => market.resolveDispute(w.db, w.owner, id, { decision, refund: 100, note: 'x' })), 409, decision);
  market.resolveDispute(w.db, w.owner, id, { decision: 'close', note: 'Both agreed to stop.' });
  assert.equal(order(w, id).cancelled.by, 'owner');
  // With money held, "close" is refused: Trait must say where it goes.
  const id2 = accepted(w);
  upTo(w, id2, 'drawing');
  market.openDispute(w.db, w.client, id2, 'x');
  assert.equal(status(() => market.resolveDispute(w.db, w.owner, id2, { decision: 'close', note: 'x' })), 409);
});

test('the conversation’s own lines are whole sentences, with money written as on the pages', () => {
  const w = world();
  const id = accepted(w, null, { ...OFFER, currency: 'CHF' });
  upTo(w, id, 'assembly');
  market.proposeChange(w.db, w.client, id, { text: 'A blue seconds hand' });
  const change = order(w, id).changes[0];
  market.answerChange(w.db, w.maker, id, change.id, { price: 180, weeks: 1 });
  market.answerChange(w.db, w.client, id, change.id, { accept: true });
  const lines = market.listMessages(w.db, w.maker, id).filter((m) => m.from === 'system').map((m) => m.text);
  assert.ok(lines.includes('The case and dial are finished.') && lines.includes('The parts are ordered.') && lines.includes('The client approved the drawing.'));
  assert.ok(lines.includes('The watchmaker priced the change: CHF 180 and 1 week more.'), lines.join('\n'));
  assert.ok(lines.some((l) => l === 'Change accepted by both: CHF 180 added to the final payment, 1 week more.'));
  assert.ok(lines.some((l) => l === 'Deposit paid: CHF 1,500. Held by Trait. (Demo payment: no money moved.)'), 'and says plainly that the demo moved no money');
  for (const l of lines) assert.ok(!/\d (CHF|EUR)\b|1 (extra|more) weeks|^(Case and dial|Assembly|Final photos)\.$/.test(l), l);
});
