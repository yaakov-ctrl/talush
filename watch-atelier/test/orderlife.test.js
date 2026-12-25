// The life of an order around the edges: who Trait verifies and how, offers declined and withdrawn, a watchmaker
// suspended in the middle of an order, the same design sent twice, documents to keep, the tracking link, and what the
// contact filter must leave alone. Each test is a finding from the deep walk of the watchmaker side.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { AUDIT_FILE } from '../server/orders.js';
import * as market from '../public/js/market.js';

const OFFER = { price: 4333.33, weeks: 20, currency: 'CHF', quality: 'fine', notes: '', confirmed: true, terms: { deposit: 30, progress: 40, shipping: 'DHL Express, insured' } };
const TICKS = { identity: true, workshop: true, work: true, references: false };
const status = (fn) => { try { fn(); return 200; } catch (e) { if (!(e instanceof market.MarketError)) throw e; return e.status; } };

function world() {
  const db = market.prepare({});
  Object.defineProperty(db, 'config', { value: { feePercent: 10, payoutHoldDays: 0, provider: 'demo' } });
  const add = (role, name, extra = {}) => { const u = { id: market.uid(), role, name, email: `${name.toLowerCase()}@example.com`, verified: role === 'maker', country: role === 'maker' ? 'CH' : '', workshop: role === 'maker' ? `${name} & Co` : '', ...extra }; db.users.push(u); return u; };
  const w = { db, client: add('client', 'Noa'), maker: add('maker', 'Avi'), other: add('maker', 'Ben'), fresh: add('maker', 'Gil', { verified: false }), stranger: add('client', 'Eve'), owner: add('owner', 'Trait') };
  let n = 0, d = 0;
  w.photo = (user) => market.addUpload(db, user, { id: `up${++n}`, mime: 'image/jpeg', size: 8 }).id;
  w.open = (title = 'Piece') => market.createCommission(db, w.client, { title, design: { caseDiameter: 36 + (d++ % 8) } });
  w.order = (id, who = w.client) => market.getCommission(db, who, id).order;
  w.pay = (id, key) => { const due = market.checkout(db, w.client, id, w.order(id).money.payments.find((p) => p.key === key).id); return market.recordPaid(db, due.orderId, due.paymentId, { amount: due.amount, currency: due.currency, ref: `ref_${key}` }); };
  w.award = (maker = w.maker) => { const c = w.open(); const q = market.quoteCommission(db, maker, c.id, OFFER); market.acceptQuote(db, w.client, c.id, q.id); return c.id; };
  // The payment provider has done everything asked of it so far: released money is with the watchmaker.
  w.settle = () => { for (let i = 0; i < 5; i += 1) for (const op of market.moneyOps(db)) market.confirmOp(db, op, 'tr_sent'); };
  w.upTo = (id, key, maker = w.maker) => {
    const work = (body = {}) => market.postStep(db, maker, id, { done: true, ...body }), ok = () => market.reviewStep(db, w.client, id, { approve: true });
    const walk = { deposit: () => w.pay(id, 'deposit'), drawing: () => work({ photos: [w.photo(maker)] }), drawing_ok: ok, parts: work, case_dial: work, movement: () => work({ photos: [w.photo(maker)] }), movement_ok: ok,
      progress: () => w.pay(id, 'progress'), assembly: work, testing: () => work({ readings: { rate: -2, waterBar: 10, reserve: 42 } }), final_photos: () => work({ photos: [w.photo(maker)] }), final_ok: ok, final: () => w.pay(id, 'final'),
      shipped: () => work({ shipping: { carrier: 'DHL Express', tracking: '12 3456 7890', insuredValue: 5000 } }), delivered: () => market.confirmDelivery(db, w.client, id) };
    while (w.order(id).step !== key) walk[w.order(id).step]();
  };
  return w;
}

/** The identities every order's money must satisfy, to the cent. */
function ledgerAddsUp(m) {
  const sum = (type) => m.ledger.filter((e) => e.type === type).reduce((t, e) => t + e.amount, 0);
  assert.equal(sum('charge') - sum('refund') - sum('release') - sum('fee') + sum('recall') + sum('fee_back'), m.held, 'the ledger explains what is held');
  assert.equal(sum('charge'), m.held + m.released + m.paidOut + m.refunded, 'every cent charged is held, released, paid out or refunded');
  assert.equal(sum('fee') - sum('fee_back'), m.fees);
  assert.equal(m.toMaker, m.released + m.paidOut - m.fees);
  assert.equal(m.payments.reduce((t, p) => t + p.amount, 0), m.total);
}

test('verified is a checklist the owner ticks: identity and workshop are needed, and clients read what was ticked as facts', () => {
  const w = world();
  assert.deepEqual(market.CHECKS.map(([key]) => key), ['identity', 'workshop', 'work', 'references']);
  for (const who of [w.client, w.maker]) assert.equal(status(() => market.reviewMaker(w.db, who, w.fresh.id, { approve: true, checks: TICKS })), 403);
  assert.equal(status(() => market.reviewMaker(w.db, w.owner, w.client.id, { approve: true, checks: TICKS })), 404, 'only a watchmaker');
  for (const checks of [undefined, {}, { identity: true }, { workshop: true, work: true, references: true }, { identity: 'yes', workshop: 1 }]) {
    assert.equal(status(() => market.reviewMaker(w.db, w.owner, w.fresh.id, { approve: true, checks })), 400, JSON.stringify(checks));
  }
  assert.equal(w.fresh.checks, undefined, 'a refused approval records nothing');
  assert.deepEqual(market.reviewMaker(w.db, w.owner, w.fresh.id, { approve: true, checks: TICKS }), { approve: true, state: 'verified' });
  assert.deepEqual(Object.keys(w.fresh.checks), ['identity', 'workshop', 'work']);
  w.fresh.verified = true; // the server sets the mark itself, from its own file
  const o = market.ownerOverview(w.db, w.owner);
  assert.deepEqual(o.checklist.map((c) => [c.key, c.required]), [['identity', true], ['workshop', true], ['work', false], ['references', false]]);
  assert.deepEqual(o.verified.find((m) => m.id === w.fresh.id).checks, ['identity', 'workshop', 'work']);
  // The client reads the ticked ones, each with the day it was checked, on the offer and on the page.
  const c = w.open();
  market.quoteCommission(w.db, w.fresh, c.id, OFFER);
  const seen = market.getCommission(w.db, w.client, c.id).quotes[0].makerChecks;
  assert.deepEqual(seen.map((x) => [x.key, x.ok]), [['identity', true], ['workshop', true], ['work', true], ['references', false]]);
  assert.ok(seen[0].at && /official document/.test(seen[0].fact));
  // A watchmaker who is not verified shows no checks at all, whatever was ticked before.
  w.fresh.verified = false;
  assert.deepEqual(market.publicUser(w.fresh).review, null);
  w.fresh.verified = true;
  // Ticks can be changed later without losing the first date; the needed ones cannot be dropped silently.
  const first = w.fresh.checks.identity;
  market.reviewMaker(w.db, w.owner, w.fresh.id, { approve: true, checks: { identity: true, workshop: true, work: false, references: true } });
  assert.deepEqual([Object.keys(w.fresh.checks), w.fresh.checks.identity], [['identity', 'workshop', 'references'], first]);
});

test('the owner can turn an application down or suspend a workshop, always with a reason the watchmaker reads', () => {
  const w = world();
  assert.equal(status(() => market.reviewMaker(w.db, w.owner, w.fresh.id, { approve: false })), 400, 'a reason is needed');
  assert.equal(status(() => market.reviewMaker(w.db, w.owner, w.fresh.id, { approve: false, reason: '   ' })), 400);
  assert.equal(market.reviewMaker(w.db, w.owner, w.fresh.id, { approve: false, reason: 'No proof of a workshop.' }).state, 'rejected');
  let o = market.ownerOverview(w.db, w.owner);
  assert.deepEqual([o.waiting.length, o.rejected.map((m) => m.id), o.rejected[0].review.reason], [0, [w.fresh.id], 'No proof of a workshop.'], 'it leaves the waiting list');
  assert.equal(market.publicUser(w.fresh).review.state, 'rejected');
  try { market.listCommissions(w.db, w.fresh); assert.fail('refused'); } catch (e) { assert.equal(e.status, 403); assert.match(e.message, /did not approve your workshop: No proof of a workshop\./); }
  // Looked at again and approved: the refusal is forgotten.
  market.reviewMaker(w.db, w.owner, w.fresh.id, { approve: true, checks: TICKS });
  w.fresh.verified = true;
  assert.equal(w.fresh.review, undefined);
  // A verified workshop is suspended, not "rejected".
  assert.equal(market.reviewMaker(w.db, w.owner, w.maker.id, { approve: false, reason: 'Three late orders.' }).state, 'suspended');
  w.maker.verified = false;
  o = market.ownerOverview(w.db, w.owner);
  assert.deepEqual([o.suspended.map((m) => m.id), o.waiting.length], [[w.maker.id], 0]);
  assert.deepEqual(w.db.audit.filter((e) => e.type.startsWith('maker.')).map((e) => e.type), ['maker.rejected', 'maker.checked', 'maker.suspended']);
});

test('a watchmaker suspended in the middle of an order can finish it, gets nothing new, and the client is told', () => {
  const w = world();
  const id = w.award();
  w.upTo(id, 'drawing');
  const elsewhere = w.open('Another');
  market.quoteCommission(w.db, w.maker, elsewhere.id, OFFER);
  market.reviewMaker(w.db, w.owner, w.maker.id, { approve: false, reason: 'Complaints.' });
  w.maker.verified = false;
  // Their own order stays open to them: read, write, post work, be paid.
  assert.deepEqual(market.listCommissions(w.db, w.maker).map((c) => c.id), [id], 'only the order that is theirs');
  assert.equal(market.getCommission(w.db, w.maker, id).order.step, 'drawing');
  market.sendMessage(w.db, w.maker, id, 'I am still working on it.');
  w.upTo(id, 'parts');
  assert.ok(['released', 'paid_out'].includes(w.order(id).money.payments[0].state), 'work the client approves is still paid for');
  // Nothing new: no open requests, no offers, and the offer they had elsewhere cannot be accepted.
  assert.equal(status(() => market.getCommission(w.db, w.maker, elsewhere.id)), 403);
  assert.equal(status(() => market.quoteCommission(w.db, w.maker, w.open('Third').id, OFFER)), 403);
  assert.equal(status(() => market.acceptQuote(w.db, w.client, elsewhere.id, market.getCommission(w.db, w.client, elsewhere.id).quotes[0]?.id ?? 'x')), market.getCommission(w.db, w.client, elsewhere.id).quotes.length ? 409 : 404);
  // The client and Trait both see it, on the order itself.
  const seen = w.order(id);
  assert.equal(seen.makerSuspended, true);
  assert.ok(market.listMessages(w.db, w.client, id, w.maker.id).some((m) => m.from === 'system' && /Trait has suspended this watchmaker/.test(m.text)));
  assert.equal(market.ownerOverview(w.db, w.owner).suspended[0].activeOrders, 1);
  assert.equal(w.order(id, w.maker).makerSuspended, true, 'both sides read the same record');
  // Another watchmaker's order never carries the flag, and a watchmaker with no order of their own sees nothing.
  assert.equal(w.order(w.award(w.other)).makerSuspended, undefined);
  market.reviewMaker(w.db, w.owner, w.other.id, { approve: false, reason: 'x' });
});

test('a client can decline one offer and a watchmaker can withdraw theirs; neither can be accepted afterwards', () => {
  const w = world();
  const c = w.open();
  const q1 = market.quoteCommission(w.db, w.maker, c.id, OFFER), q2 = market.quoteCommission(w.db, w.other, c.id, { ...OFFER, price: 3900 });
  // Decline: only the client, only their own commission, once.
  assert.equal(status(() => market.declineQuote(w.db, w.maker, c.id, q2.id)), 403);
  assert.equal(status(() => market.declineQuote(w.db, w.stranger, c.id, q2.id)), 404);
  assert.equal(status(() => market.declineQuote(w.db, w.client, c.id, 'nope')), 404);
  const after = market.declineQuote(w.db, w.client, c.id, q2.id, 'Too long. Call me on +41 79 555 12 34');
  assert.equal(after.quotes.length, 2, 'the declined offer stays in view, marked');
  assert.ok(after.quotes.find((q) => q.id === q2.id).declined.at);
  assert.equal(status(() => market.declineQuote(w.db, w.client, c.id, q2.id)), 409);
  assert.equal(status(() => market.acceptQuote(w.db, w.client, c.id, q2.id)), 409);
  const theirs = market.getCommission(w.db, w.other, c.id);
  assert.match(theirs.myQuote.declined.reason, /^Too long\. Call me on \[hidden by Trait\]$/, 'the reason is filtered like any message');
  assert.ok(market.listMessages(w.db, w.other, c.id).some((m) => m.from === 'system' && /declined this offer/.test(m.text)));
  assert.equal(market.listMessages(w.db, w.maker, c.id).length, 0, 'the other watchmaker learns nothing');
  // A new offer from the same watchmaker replaces the declined one and can be accepted.
  const again = market.quoteCommission(w.db, w.other, c.id, { ...OFFER, price: 3700 });
  assert.equal(market.getCommission(w.db, w.client, c.id).quotes.find((q) => q.id === again.id).declined, undefined);
  // Withdraw: only one's own, only while the commission is open.
  assert.equal(status(() => market.withdrawQuote(w.db, w.client, c.id)), 403);
  assert.equal(status(() => market.withdrawQuote(w.db, w.fresh, c.id)), 403);
  const gone = market.withdrawQuote(w.db, w.maker, c.id);
  assert.equal(gone.myQuote, null);
  assert.deepEqual(market.getCommission(w.db, w.client, c.id).quotes.map((q) => q.id), [again.id]);
  assert.equal(status(() => market.acceptQuote(w.db, w.client, c.id, q1.id)), 404);
  assert.deepEqual(market.getCommission(w.db, w.client, c.id).questions, [], 'a withdrawn offer does not come back as “asked a question”');
  assert.equal(status(() => market.withdrawQuote(w.db, w.maker, c.id)), 404, 'nothing left to withdraw');
  assert.ok(market.listMessages(w.db, w.client, c.id, w.maker.id).some((m) => /withdrew their offer/.test(m.text)), 'the client is told in that conversation');
  market.acceptQuote(w.db, w.client, c.id, again.id);
  assert.equal(status(() => market.withdrawQuote(w.db, w.other, c.id)), 409, 'an accepted offer is cancelled, not withdrawn');
  assert.equal(status(() => market.declineQuote(w.db, w.client, c.id, again.id)), 409);
});

test('the same design cannot be sent for offers twice, until that commission is cancelled or the watch is delivered', () => {
  const w = world();
  const design = { caseDiameter: 40, lugWidth: 20 };
  const first = market.createCommission(w.db, w.client, { title: 'Blue hour', design });
  try { market.createCommission(w.db, w.client, { title: 'Blue hour again', design: { lugWidth: 20, caseDiameter: 40 } }); assert.fail('refused'); } catch (e) {
    assert.deepEqual([e.status, e.code], [409, 'duplicate']);
    assert.match(e.message, /already sent this design for offers, as “Blue hour”/);
  }
  assert.equal(w.db.commissions.length, 1);
  assert.equal(market.createCommission(w.db, w.client, { title: 'Green hour', design: { ...design, caseDiameter: 41 } }).title, 'Green hour', 'a changed design is a new one');
  assert.equal(market.createCommission(w.db, w.stranger, { title: 'Mine too', design }).title, 'Mine too', 'another client may send the same watch');
  // Awarded and in progress: still refused. Cancelled: allowed again.
  const q = market.quoteCommission(w.db, w.maker, first.id, OFFER);
  market.acceptQuote(w.db, w.client, first.id, q.id);
  assert.equal(status(() => market.createCommission(w.db, w.client, { title: 'Once more', design })), 409);
  market.cancelOrder(w.db, w.client, first.id, 'Changed my mind');
  assert.equal(market.createCommission(w.db, w.client, { title: 'Once more', design }).title, 'Once more');
});

test('a receipt for each payment and a payout statement for the watchmaker: right amounts, right reader, honest about the demo', () => {
  const w = world();
  const id = w.award();
  const deposit = w.order(id).money.payments[0];
  assert.equal(status(() => market.receipt(w.db, w.client, id, deposit.id)), 409, 'no receipt before the payment');
  w.upTo(id, 'delivered');
  market.confirmDelivery(w.db, w.client, id);
  const r = market.receipt(w.db, w.client, id, deposit.id);
  assert.match(r.filename, /^trait-receipt-R-[A-Z0-9]+\.txt$/);
  for (const part of ['Payment receipt', 'DEMO PAYMENT: no money moved.', 'Amount paid:      CHF 1,300.00', 'Order total:      CHF 4,333.33', 'Deposit (1 of 3)', 'Paid by:          Noa', 'Watchmaker:       Avi & Co', 'not a tax invoice']) assert.ok(r.text.includes(part), part);
  for (const who of [w.maker, w.owner]) assert.equal(status(() => market.receipt(w.db, who, id, deposit.id)), 403);
  assert.equal(status(() => market.receipt(w.db, w.stranger, id, deposit.id)), 404);
  assert.equal(status(() => market.receipt(w.db, w.client, id, 'nope')), 404);
  const s = market.statement(w.db, w.maker, id);
  // 4,333.33 = 1,300.00 + 1,733.33 + 1,300.00; fees 130.00 + 173.33 + 130.00 = 433.33; the watchmaker receives 3,900.00
  for (const part of ['Payout statement', 'DEMO PAYMENT: no money moved.', 'Order total:      CHF 4,333.33', 'CHF 1,733.33', '- CHF 173.33', 'CHF 1,560.00', '- CHF 433.33', 'CHF 3,900.00']) assert.ok(s.text.includes(part), part);
  assert.ok(!s.text.includes('noa@example.com'), 'the client’s address is not the watchmaker’s to keep');
  for (const who of [w.client, w.owner]) assert.equal(status(() => market.statement(w.db, who, id)), 403);
  assert.equal(status(() => market.statement(w.db, w.other, id)), 404);
  // With a real provider the demo line is gone.
  w.db.config.provider = 'stripe';
  assert.ok(!market.receipt(w.db, w.client, id, deposit.id).text.includes('DEMO') && !market.statement(w.db, w.maker, id).text.includes('DEMO'));
});

test('the carrier’s tracking page is linked for carriers Trait knows, and never built from odd input', () => {
  assert.equal(market.trackingUrl('DHL Express', '12 3456-7890'), 'https://www.dhl.com/global-en/home/tracking.html?tracking-id=1234567890');
  assert.match(market.trackingUrl('FedEx', '794644790132'), /^https:\/\/www\.fedex\.com\/fedextrack\/\?trknbr=794644790132$/);
  assert.match(market.trackingUrl('ups', '1Z999AA10123456784'), /^https:\/\/www\.ups\.com\//);
  assert.match(market.trackingUrl('Swiss Post', '99.00.123456.12345678'.replace(/\./g, '')), /^https:\/\/service\.post\.ch\//);
  for (const [carrier, number] of [['A friend', '1234567890'], ['DHL', 'javascript:alert(1)'], ['DHL', '"><script>'], ['DHL', '12'], ['DHL', ''], [null, null], ['Upstairs neighbour', '1234567890']]) assert.equal(market.trackingUrl(carrier, number), null, `${carrier} ${number}`);
  const w = world();
  const id = w.award();
  w.upTo(id, 'delivered');
  for (const who of [w.client, w.maker]) assert.equal(w.order(id, who).shipping.trackUrl, 'https://www.dhl.com/global-en/home/tracking.html?tracking-id=1234567890');
  assert.equal(w.db.commissions.find((c) => c.id === id).order.shipping.trackUrl, undefined, 'worked out when read, never stored');
});

test('the contact filter hides phone numbers and addresses, and leaves reference numbers, sizes, prices and dates alone', () => {
  const keep = ['My reference is 311.30.42.30.01.005 and the lug width 20 mm.', 'Case 38.5 x 46.2 x 11.4 mm, 100 200 300 mm', 'Ref. 5711/1A-010, serial 123456789, cal. 3235', 'Budget 12000 to 15000 CHF, delivered 2026-03-15',
    'Tracking 1234567890 with DHL', 'frequency 28800 vph, 21600 28800 36000', 'From 1998 to 2012 I made 120 watches, priced 4500 to 12000.', 'Please polish it.It will look better', 'order 4f3c2a1b-9d8e-4a6b-8c7d-123456789012',
    'wrist 17 cm, 1234 5678 9012', 'weight 123456789 g', 'Rolex 126610LN-0001 or 116500LN', 'water resistance 300 m / 1000 ft, 21 jewels'];
  for (const words of keep) { assert.equal(market.maskContacts(words), words); assert.equal(market.contactIn(words), null, words); }
  const hide = ['call +41 79 555 12 34', '0041 79 555 12 34', 'phone 079 555 12 34 5', '06.12.34.56.78', '(555) 123-4567 now', '555.123.4567', 'mail a.b@c.io', 'see www.vallier.ch or vallier.com', '+972-54-1234567', 'my number is 0541234567', 'http://x.y/z', '07700 900123'];
  for (const words of hide) { assert.ok(market.maskContacts(words).includes(market.HIDDEN), words); assert.ok(!/\d{4}|@|www|vallier\.c/.test(market.maskContacts(words)), market.maskContacts(words)); assert.ok(market.contactIn(words), words); }
  assert.equal(market.maskContacts('see www.vallier.ch now'), `see ${market.HIDDEN} now`, 'one address is hidden once');
  // In a real conversation: the reference survives, the phone number does not, and Trait keeps the original.
  const w = world();
  const c = w.open();
  market.quoteCommission(w.db, w.maker, c.id, OFFER);
  const sent = market.sendMessage(w.db, w.client, c.id, 'Like the 311.30.42.30.01.005. Ring me: +41 79 555 12 34', w.maker.id);
  assert.equal(sent.text, `Like the 311.30.42.30.01.005. Ring me: ${market.HIDDEN}`);
});

test('the money adds up to the cent on a price that does not divide: every path', () => {
  // Happy path with a change order: 4,333.33 + 180.50
  let w = world(), id = w.award();
  assert.deepEqual(w.order(id).money.payments.map((p) => p.amount), [130000, 173333, 130000], '30 / 40 / what remains');
  w.upTo(id, 'movement_ok');
  market.proposeChange(w.db, w.client, id, { text: 'Engrave the back' });
  const change = w.order(id).changes[0];
  market.answerChange(w.db, w.maker, id, change.id, { price: 180.5, weeks: 1 });
  market.answerChange(w.db, w.client, id, change.id, { accept: true });
  w.upTo(id, 'delivered');
  market.confirmDelivery(w.db, w.client, id);
  let m = w.order(id).money;
  assert.deepEqual([m.total, m.payments.map((p) => p.fee), m.fees, m.toMaker, m.held], [451383, [13000, 17333, 14805], 45138, 406245, 0]);
  ledgerAddsUp(m);
  assert.deepEqual(w.order(id, w.maker).money, m, 'both sides read the same money');
  // Cancel after the deposit, before any drawing: all of it back.
  w = world(); id = w.award(); w.upTo(id, 'drawing');
  market.cancelOrder(w.db, w.client, id, 'Changed my mind');
  m = w.order(id).money;
  assert.deepEqual([m.refunded, m.held, m.toMaker, m.fees], [130000, 0, 0, 0]);
  ledgerAddsUp(m);
  // A dispute with the final payment held, split at an odd amount.
  w = world(); id = w.award(); w.upTo(id, 'delivered'); w.settle();
  market.openDispute(w.db, w.maker, id, 'The client says the parcel was empty');
  assert.deepEqual([w.order(id).dispute.frozen, status(() => market.confirmDelivery(w.db, w.client, id))], [130000, 409], 'frozen: nothing moves');
  market.resolveDispute(w.db, w.owner, id, { decision: 'split', refund: 50001, note: 'Shared' });
  m = w.order(id).money;
  assert.deepEqual([m.refunded, m.payments[2].fee, m.payments[2].net, m.held], [50001, 8000, 71999, 0]);
  ledgerAddsUp(m);
  // The same dispute, refunded in full, and released in full.
  for (const [decision, refunded, fee] of [['refund', 130000, 0], ['release', 0, 13000]]) {
    w = world(); id = w.award(); w.upTo(id, 'delivered'); w.settle();
    market.openDispute(w.db, w.client, id, 'Scratched glass');
    market.resolveDispute(w.db, w.owner, id, { decision, note: 'Decided on the photos' });
    m = w.order(id).money;
    assert.deepEqual([m.refunded, m.payments[2].fee, m.held], [refunded, fee, 0], decision);
    ledgerAddsUp(m);
  }
  // Paying twice is refused, and the first payment is the only charge.
  w = world(); id = w.award(); w.pay(id, 'deposit');
  assert.equal(status(() => w.pay(id, 'deposit')), 409);
  assert.equal(w.order(id).money.ledger.filter((e) => e.type === 'charge').length, 1);
  assert.match(market.listMessages(w.db, w.client, id, w.maker.id).find((x) => /Deposit paid/.test(x.text)).text, /\(Demo payment: no money moved\.\)$/, 'the demo says so in the conversation too');
});

// ---------- over HTTP ----------
async function start(options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'atelier-life-'));
  const app = await createApp({ dataFile: join(dir, 'db.json'), openMakers: false, payoutHoldDays: 0, ownerEmail: 'owner@example.com', ownerPassword: 'a long owner password', ...options, limits: { auth: 1000, write: 1000, registrationsPerIp: 1000, pay: 1000, ...options.limits } });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const browser = () => {
    let cookie = '';
    const call = async (path, body, headers = {}) => {
      const res = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...headers }, body: body === undefined ? body : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: res.status, headers: res.headers, data: (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : await res.text() };
    };
    return call;
  };
  let n = 0;
  const join_ = async (role) => { const call = browser(); const res = await call('/api/register', { role, name: `${role} ${++n}`, email: `l${n}@example.com`, password: 'correct horse', workshop: role === 'maker' ? `Workshop ${n}` : '', ...(role === 'maker' && { country: 'CH' }) }); call.user = res.data.user; return call; };
  const owner = browser();
  await owner('/api/login', { email: 'owner@example.com', password: 'a long owner password' });
  return { app, dir, base, browser, join: join_, owner };
}

test('HTTP: checklist, turning down, suspending, declining, withdrawing and the documents, each only for who may', async (t) => {
  const { app, dir, browser, join: join_, owner } = await start();
  t.after(() => app.close());
  const client = await join_('client'), stranger = await join_('client'), maker = await join_('maker'), second = await join_('maker'), third = await join_('maker');
  const anon = browser();
  // Nothing new answers without a session, or to the wrong role.
  for (const path of ['/api/orders/x/receipt/y', '/api/orders/x/statement']) assert.equal((await anon(path)).status, 401, path);
  for (const path of ['/api/commissions/x/decline', '/api/commissions/x/withdraw', `/api/owner/makers/${maker.user.id}/verify`]) assert.equal((await anon(path, {})).status, 401, path);
  for (const who of [client, maker]) assert.equal((await who(`/api/owner/makers/${maker.user.id}/verify`, { approve: true, checks: TICKS })).status, 403);
  // The owner: no approval without the checklist, no refusal without a reason.
  assert.equal((await owner(`/api/owner/makers/${maker.user.id}/verify`, { approve: true })).status, 400);
  assert.equal((await owner(`/api/owner/makers/${third.user.id}/verify`, { approve: false })).status, 400);
  assert.equal((await maker('/api/me')).data.user.verified, false, 'a refused approval verifies nobody');
  for (const m of [maker, second]) assert.equal((await owner(`/api/owner/makers/${m.user.id}/verify`, { approve: true, checks: TICKS })).status, 200);
  const turned = await owner(`/api/owner/makers/${third.user.id}/verify`, { approve: false, reason: 'No workshop photographs.' });
  assert.deepEqual([turned.data.waiting.length, turned.data.rejected.length, turned.data.verified.length], [0, 1, 2]);
  assert.deepEqual((await third('/api/me')).data.user.review.reason, 'No workshop photographs.');
  const refused = await third('/api/commissions');
  assert.equal(refused.status, 403);
  assert.match(refused.data.error, /did not approve your workshop: No workshop photographs\./);
  // Offers: decline one, withdraw another, the same design twice.
  const { data: c } = await client('/api/commissions', { title: 'Blue hour', design: { caseDiameter: 40 } });
  assert.equal((await client('/api/commissions', { title: 'Blue hour two', design: { caseDiameter: 40 } })).status, 409);
  const q1 = (await maker(`/api/commissions/${c.id}/quotes`, OFFER)).data, q2 = (await second(`/api/commissions/${c.id}/quotes`, OFFER)).data;
  assert.equal(q1.makerChecks, undefined, 'a watchmaker’s own offer view is unchanged');
  assert.deepEqual((await client(`/api/commissions/${c.id}`)).data.quotes[0].makerChecks.filter((x) => x.ok).map((x) => x.key), ['identity', 'workshop', 'work']);
  assert.equal((await stranger(`/api/commissions/${c.id}/decline`, { quoteId: q2.id })).status, 404);
  assert.equal((await maker(`/api/commissions/${c.id}/decline`, { quoteId: q2.id })).status, 403);
  assert.equal((await client(`/api/commissions/${c.id}/decline`, { quoteId: q2.id })).status, 200);
  assert.equal((await client(`/api/commissions/${c.id}/accept`, { quoteId: q2.id })).status, 409);
  assert.equal((await client(`/api/commissions/${c.id}/withdraw`, {})).status, 403);
  assert.equal((await second(`/api/commissions/${c.id}/withdraw`, {})).status, 200);
  assert.equal((await client(`/api/commissions/${c.id}`)).data.quotes.length, 1);
  const accepted = (await client(`/api/commissions/${c.id}/accept`, { quoteId: q1.id })).data;
  const deposit = accepted.order.money.payments[0];
  // Documents.
  assert.equal((await client(`/api/orders/${c.id}/receipt/${deposit.id}`)).status, 409, 'not paid yet');
  assert.equal((await client(`/api/orders/${c.id}/pay`, { paymentId: deposit.id })).status, 200);
  const asJson = await client(`/api/orders/${c.id}/receipt/${deposit.id}`);
  assert.deepEqual([asJson.status, Object.keys(asJson.data).sort()], [200, ['filename', 'text']]);
  const file = await client(`/api/orders/${c.id}/receipt/${deposit.id}?as=file`);
  assert.deepEqual([file.status, file.headers.get('content-type'), file.headers.get('x-content-type-options'), file.headers.get('cache-control')], [200, 'text/plain; charset=utf-8', 'nosniff', 'private, no-store']);
  assert.match(file.headers.get('content-disposition'), /^attachment; filename="trait-receipt-R-[A-Z0-9]+\.txt"$/);
  assert.ok(file.data.includes('CHF 1,300.00') && file.data.includes('DEMO PAYMENT: no money moved.'));
  for (const who of [stranger, maker, owner]) assert.ok([403, 404].includes((await who(`/api/orders/${c.id}/receipt/${deposit.id}`)).status));
  assert.equal((await maker(`/api/orders/${c.id}/statement?as=file`)).status, 200);
  for (const who of [client, stranger, second, owner]) assert.ok([403, 404].includes((await who(`/api/orders/${c.id}/statement`)).status));
  // Suspended in the middle of the order: still theirs, nothing new, the page hidden, the client told.
  const suspended = await owner(`/api/owner/makers/${maker.user.id}/verify`, { approve: false, reason: 'Complaints about late work.' });
  assert.deepEqual([suspended.status, suspended.data.suspended.map((m) => [m.id, m.activeOrders])], [200, [[maker.user.id, 1]]]);
  assert.deepEqual((await maker('/api/me')).data.user.review.state, 'suspended');
  assert.deepEqual((await maker('/api/commissions')).data.map((x) => x.id), [c.id]);
  assert.equal((await maker(`/api/commissions/${c.id}`)).data.order.makerSuspended, true);
  assert.equal((await client(`/api/commissions/${c.id}`)).data.order.makerSuspended, true);
  const { data: fresh } = await client('/api/commissions', { title: 'Green hour', design: { caseDiameter: 41 } });
  assert.equal((await maker(`/api/commissions/${fresh.id}/quotes`, OFFER)).status, 403);
  // Every decision about a watchmaker is in the audit log, with who made it.
  const audit = (await readFile(join(dir, AUDIT_FILE), 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
  const about = audit.filter((e) => e.type.startsWith('maker.')).map((e) => e.type);
  for (const type of ['maker.checked', 'maker.verified', 'maker.rejected', 'maker.suspended', 'maker.unverified']) assert.ok(about.includes(type), type);
  assert.ok(audit.some((e) => e.type === 'offer.declined') && audit.some((e) => e.type === 'offer.withdrawn') && audit.some((e) => e.type === 'money.paid'));
});

test('HTTP: answers carry the security headers a browser needs, on pages, on errors and behind HTTPS', async (t) => {
  const { app, base } = await start();
  t.after(() => app.close());
  const page = await fetch(`${base}/`);
  assert.match(page.headers.get('permissions-policy'), /camera=\(\).*payment=\(\)/);
  assert.equal(page.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(page.headers.get('strict-transport-security'), null, 'never over plain http');
  const secure = await fetch(`${base}/`, { headers: { 'x-forwarded-proto': 'https' } });
  assert.match(secure.headers.get('strict-transport-security'), /^max-age=31536000/);
  for (const path of ['/api/nope', '/api/designs', '/api/me']) assert.equal((await fetch(base + path)).headers.get('x-content-type-options'), 'nosniff', path);
  assert.match((await fetch(`${base}/api/me`, { headers: { 'x-forwarded-proto': 'https' } })).headers.get('strict-transport-security'), /max-age/);
});

test('HTTP: changing OWNER_PASSWORD and restarting changes the owner’s password and signs the old sessions out', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'atelier-owner-'));
  const boot = async (ownerPassword) => {
    const app = await createApp({ dataFile: join(dir, 'db.json'), ownerEmail: 'Owner@Example.com', ownerPassword, limits: { auth: 1000, write: 1000 } });
    await new Promise((r) => app.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${app.address().port}`;
    const post = (path, body, cookie = '') => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: JSON.stringify(body) });
    return { app, base, login: (password) => post('/api/login', { email: 'owner@example.com', password }) };
  };
  let s = await boot('the first owner password');
  const first = await s.login('the first owner password');
  assert.equal(first.status, 200);
  const cookie = first.headers.get('set-cookie').split(';')[0];
  await new Promise((r) => s.app.close(r));
  // Restarted with the same password: the session made before still works.
  s = await boot('the first owner password');
  assert.equal((await fetch(`${s.base}/api/owner`, { headers: { cookie } })).status, 200);
  await new Promise((r) => s.app.close(r));
  // Restarted with a new one: the new works, the old does not, and the old session is gone.
  s = await boot('a second, different password');
  assert.equal((await s.login('a second, different password')).status, 200);
  assert.equal((await s.login('the first owner password')).status, 401);
  assert.equal((await fetch(`${s.base}/api/owner`, { headers: { cookie } })).status, 401);
  await new Promise((r) => s.app.close(r));
  // A password that is too short changes nothing: the last good one still signs in.
  s = await boot('short');
  t.after(() => s.app.close());
  assert.equal((await s.login('a second, different password')).status, 200);
  assert.equal((await s.login('short')).status, 401);
  const stored = JSON.parse(await readFile(join(dir, 'db.json'), 'utf8'));
  assert.equal(stored.users.filter((u) => u.role === 'owner').length, 1);
});
