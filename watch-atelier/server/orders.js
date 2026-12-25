// The server's side of an order: its routes, the payment provider, the audit file, and Trait's own account.
// Every rule is in public/js/market.js; this file only carries requests to it and money instructions out of it.
import { appendFile, mkdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import * as market from '../public/js/market.js';
import { PaymentError } from './payments.js';
import { verifyMaker } from './verify-maker.js';

const { MarketError } = market;
export const AUDIT_FILE = 'audit.log';
export const MAIL_FILE = 'mail.log';
const WEBHOOK_BODY = 256_000;

// What each event would say in an e-mail. Words typed by people are never put in a subject.
const SUBJECTS = {
  'offer.declined': 'The client declined your offer', 'offer.withdrawn': 'A watchmaker withdrew their offer',
  'offer.sent': 'A watchmaker sent you an offer', 'offer.revised': 'A watchmaker revised their offer', 'offer.accepted': 'Your offer was accepted',
  'step.current': 'Your order is waiting for you', 'step.approved': 'The client approved your work', 'step.change_asked': 'The client asked for a change',
  'step.late': 'A step on an order is late', 'money.paid': 'A payment was received and is held', 'money.released': 'A payment was released to you',
  'money.refunded': 'A refund is on its way', 'money.mismatch': 'A payment did not match what was due', 'change.proposed': 'A change to your order was proposed',
  'change.priced': 'A change to your order was priced', 'change.accepted': 'A change to your order was accepted', 'change.declined': 'A change to your order was declined',
  'change.withdrawn': 'A change request was withdrawn', 'dispute.opened': 'A dispute was opened', 'dispute.resolved': 'Trait decided on a dispute',
  'order.cancelled': 'An order was cancelled', 'delivery.confirmed': 'Delivery was confirmed', 'delivery.auto_confirmed': 'Delivery was confirmed automatically',
  'message.sent': 'You have a new message', 'message.flagged': 'A message mentions paying outside Trait', 'provider.payout': 'A payment was paid out to you',
};

/**
 * @param {{db:object, save:() => Promise<void>, dataDir:string, payments:object, limiter:Function, limits:object,
 *   ownerEmail?:string, ownerPassword?:string, hashPassword:Function, publicUrl?:string, syncVerified:() => Promise<void>}} deps
 */
export function createOrders({ db, save, dataDir, payments, limiter, limits, ownerEmail = '', ownerPassword = '', hashPassword, publicUrl = '', syncVerified, mailer = null }) {
  const owner = String(ownerEmail ?? '').trim().toLowerCase();
  const messageLimit = limiter(limits.messages);
  const uploadLimit = limiter(limits.uploads);
  const payLimit = limiter(limits.pay);
  let work = Promise.resolve(); // one at a time: a money instruction is never sent twice

  const append = async (file, lines) => {
    if (!lines.length) return;
    await mkdir(dataDir, { recursive: true });
    await appendFile(join(dataDir, file), lines.map((line) => `${JSON.stringify(line)}\n`).join(''), { mode: 0o600 });
  };

  /** Who an event would be e-mailed to. No mail provider is configured, so the intended mail is only written down. */
  function intendedMail(event) {
    const c = db.commissions.find((x) => x.id === event.order);
    const address = (id) => db.users.find((u) => u.id === id)?.email;
    const to = { client: address(c?.clientId), maker: address(c?.order?.makerId ?? event.data?.thread), owner: owner || null };
    return (event.notify ?? []).map((role) => to[role]).filter(Boolean)
      .map((email) => ({ at: event.at, sent: false, to: email, subject: SUBJECTS[event.type] ?? 'News about your order', order: event.order }));
  }

  /** Move what market.js recorded out of the data and into the append-only files. */
  async function drain() {
    const events = Array.isArray(db.audit) ? db.audit.splice(0) : [];
    if (!events.length) return;
    await append(AUDIT_FILE, events);
    const mails = events.flatMap(intendedMail);
    // Sent when a mail provider is configured; written down either way.
    const site = publicUrl.replace(/\/+$/, '');
    if (mailer?.live) for (const mail of mails) mail.sent = await mailer.send({ to: mail.to, subject: mail.subject, text: `${mail.subject}.${site ? `\n\nSee it on Trait: ${site}/` : ''}` });
    await append(MAIL_FILE, mails);
  }

  /** Tell the payment provider about releases and refunds the ledger has made. A failure is logged and tried again later. */
  async function settle({ payouts = false } = {}) {
    let moved = false;
    for (const op of market.moneyOps(db)) {
      try {
        if (op.kind === 'payout') {
          if (!payouts || await payments.payoutStatus(op) !== 'paid') continue;
          market.confirmOp(db, op, op.transferRef);
        } else {
          const { ref } = op.kind === 'release' ? await payments.release(op) : await payments.refund(op);
          market.confirmOp(db, op, ref);
        }
        moved = true;
      } catch (err) {
        console.error(`Payment provider: ${op.kind} for order ${op.orderId} failed:`, err.message);
        await append(AUDIT_FILE, [{ at: new Date().toISOString(), type: 'provider.failed', order: op.orderId, by: 'system', role: 'system', data: { kind: op.kind, payment: op.paymentId, amount: op.amount, error: String(err.message).slice(0, 200) } }]);
      }
    }
    return moved;
  }

  /** After every change: money instructions, then the audit trail. */
  function after(options) {
    work = work.catch(() => {}).then(async () => {
      if (await settle(options)) await save();
      await drain();
    });
    return work;
  }

  /** On a timer: the delivery auto-confirm, late alerts, and payouts the provider has completed. */
  async function tick() {
    if (market.sweep(db)) await save();
    await after({ payouts: true });
  }

  /** Trait's own account exists only when the server is given its address and a password; nobody can register it. */
  /** In a word, for the health check: whether Trait's own account can sign in, and if not, why. Never the address or the password. */
  let ownerState = 'no-email';
  async function ensureOwner() {
    if (!owner) return;
    const existing = db.users.find((u) => u.email === owner);
    if (existing && existing.role !== 'owner') {
      console.error(`OWNER_EMAIL ${owner} already belongs to a ${existing.role} account, so the owner page stays off. Remove that account first.`);
      ownerState = 'address-taken';
      return;
    }
    if (typeof ownerPassword !== 'string' || ownerPassword.length < 12) {
      console.error(existing ? 'OWNER_PASSWORD is missing or shorter than 12 characters: the owner keeps the password set before.' : 'Set OWNER_PASSWORD (12 characters or more) to create the owner account.');
      ownerState = existing ? 'ready-old-password' : 'password-too-short';
      return;
    }
    ownerState = 'ready';
    // The password in the environment is the owner's password, every time the server starts. Unchanged, nothing is touched.
    // Changed, the new one replaces the old and every device signed in with the old one is signed out.
    if (existing?.salt && existing.hash === await hashPassword(ownerPassword, existing.salt)) return;
    const salt = randomBytes(16).toString('hex');
    const fields = { role: 'owner', name: 'Trait', email: owner, salt, hash: await hashPassword(ownerPassword, salt), verified: false };
    if (existing) { Object.assign(existing, fields); db.sessions = db.sessions.filter((x) => x.userId !== existing.id); }
    else db.users.push({ id: market.uid(), ...fields, createdAt: new Date().toISOString() });
    await save();
  }

  const origin = (req) => publicUrl.replace(/\/+$/, '')
    || `${req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}`;

  /** The client pays on the provider's page; in the demo the payment is simply recorded. */
  async function pay(req, user, id, paymentId) {
    const due = market.checkout(db, user, id, paymentId);
    payLimit(user.id);
    let out;
    try {
      out = await payments.createCheckout({ ...due, email: user.email, successUrl: `${origin(req)}/?paid=${encodeURIComponent(id)}#order`, cancelUrl: `${origin(req)}/#order` });
    } catch (err) {
      console.error('Checkout failed:', err.message);
      throw new MarketError(err instanceof PaymentError && err.status < 500 ? 400 : 502, 'The payment could not be started. Please try again.');
    }
    if (!out.paid) return { url: out.url };
    // Amount and currency come from the ledger, never from the browser.
    market.recordPaid(db, due.orderId, due.paymentId, { amount: due.amount, currency: due.currency, ref: out.ref });
    await save();
    await after();
    return { paid: true, commission: market.getCommission(db, user, id) };
  }

  /** The provider calls this itself: no cookie, no same-origin rule; its signature over the exact bytes is the proof. */
  async function webhook(req, res) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > WEBHOOK_BODY) throw new MarketError(413, 'Request too large');
      chunks.push(chunk);
    }
    let event;
    try { event = payments.verifyWebhook(Buffer.concat(chunks), req.headers); } catch (err) {
      throw new MarketError(err instanceof PaymentError ? err.status : 400, 'Webhook refused');
    }
    if (!event) throw new MarketError(404, 'Not found');
    if (event.type === 'paid') {
      try { market.recordPaid(db, event.orderId, event.paymentId, event); } catch (err) {
        if (!(err instanceof MarketError)) throw err;
        console.error(`Payment webhook for order ${event.orderId} was not applied: ${err.message}`); // answered 200 so it is not retried for ever
      }
    } else if (event.type === 'chargeback') market.chargeback(db, event.ref);
    await save();
    await after();
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end('{"received":true}');
  }

  /** A watchmaker's payout account with the provider: its own pages check who they are (KYC). */
  async function payoutLink(req, user) {
    if (user?.role !== 'maker') throw new MarketError(403, 'Only watchmakers can do this');
    payLimit(user.id);
    try {
      const out = await payments.onboard({ maker: { id: user.id, email: user.email, country: user.country }, accountId: user.payout?.accountId, returnUrl: `${origin(req)}/#money`, refreshUrl: `${origin(req)}/#money` });
      const status = await payments.accountStatus(out.accountId);
      user.payout = { provider: payments.name, accountId: out.accountId, ready: status.ready === true };
      await save();
      return { url: out.url ?? null, ready: user.payout.ready, due: status.due ?? [] };
    } catch (err) {
      console.error('Payout set-up failed:', err.message);
      throw new MarketError(502, 'Payout set-up could not be started. Please try again.');
    }
  }

  /**
   * @returns {Promise<boolean>} true when the request was one of ours and has been answered
   */
  async function handle({ req, res, path, m, user, send, body, change }) {
    let match;
    if (path === '/api/owner' && m === 'GET') return send(200, market.ownerOverview(db, user)), true;
    if ((match = path.match(/^\/api\/owner\/orders\/([\w-]+)$/)) && m === 'GET') return send(200, market.ownerOrder(db, user, match[1])), true;
    if ((match = path.match(/^\/api\/owner\/orders\/([\w-]+)\/note$/)) && m === 'POST') return await change(200, market.ownerNote, match[1], await body()), true;
    if ((match = path.match(/^\/api\/owner\/orders\/([\w-]+)\/resolve$/)) && m === 'POST') return await change(200, market.resolveDispute, match[1], await body()), true;
    if ((match = path.match(/^\/api\/owner\/makers\/([\w-]+)\/verify$/)) && m === 'POST') {
      if (user?.role !== 'owner') throw new MarketError(user ? 403 : 401, user ? 'Only Trait can do this' : 'Please sign in');
      const maker = db.users.find((u) => u.id === match[1] && u.role === 'maker' && u.email) ?? (() => { throw new MarketError(404, 'Watchmaker not found'); })();
      // The checklist (approve) or the reason (turn down, suspend) is recorded first; without it nothing changes.
      const { approve, state } = market.reviewMaker(db, user, maker.id, await body());
      await save(); // the approval is read from the data file
      await verifyMaker(dataDir, maker.email, approve);
      await syncVerified();
      await after();
      await append(AUDIT_FILE, [{ at: new Date().toISOString(), type: approve ? 'maker.verified' : 'maker.unverified', order: null, by: user.id, role: 'owner', data: { maker: maker.id, state } }]);
      return send(200, market.ownerOverview(db, user)), true;
    }
    // ---- the gallery of watchmakers' own designs. Reading it needs no session; everything else checks who asks.
    if (path === '/api/gallery' && m === 'GET') return send(200, market.publicGallery(db)), true;
    if ((match = path.match(/^\/api\/gallery\/([\w-]+)$/)) && m === 'GET') return send(200, market.galleryPiece(db, match[1])), true;
    if (path === '/api/profile/gallery' && m === 'GET') return send(200, market.myGallery(db, user ?? (() => { throw new MarketError(401, 'Please sign in'); })())), true;
    if (path === '/api/profile/gallery' && m === 'POST') return await change(201, market.saveGalleryPiece, await body()), true;
    if ((match = path.match(/^\/api\/profile\/gallery\/([\w-]+)\/(publish|unpublish|remove)$/)) && m === 'POST') return await change(200, market.setGalleryPiece, match[1], match[2]), true;
    if (path === '/api/owner/gallery' && m === 'GET') return send(200, market.ownerGallery(db, user ?? (() => { throw new MarketError(401, 'Please sign in'); })())), true;
    if ((match = path.match(/^\/api\/owner\/gallery\/([\w-]+)\/review$/)) && m === 'POST') return await change(200, market.reviewGalleryPiece, match[1], await body()), true;
    // A receipt (client) and a payout statement (watchmaker): JSON for the page, or the file itself with ?as=file.
    if ((match = path.match(/^\/api\/orders\/([\w-]+)\/(?:receipt\/([\w-]+)|statement)$/)) && m === 'GET') {
      const doc = match[2] ? market.receipt(db, user, match[1], match[2]) : market.statement(db, user, match[1]);
      if (new URL(req.url, 'http://localhost').searchParams.get('as') !== 'file') return send(200, doc), true;
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'content-disposition': `attachment; filename="${doc.filename.replace(/[^\w.-]/g, '')}"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });
      res.end(doc.text);
      return true;
    }
    if ((match = path.match(/^\/api\/orders\/([\w-]+)\/(step|review|deliver|pay|change|answer|cancel|dispute|read)$/)) && m === 'POST') {
      const [, id, action] = match;
      const data = await body();
      if (action === 'pay') {
        if (!user) throw new MarketError(401, 'Please sign in');
        return send(200, await pay(req, user, id, data.paymentId)), true;
      }
      if (action === 'step') await change(200, market.postStep, id, data);
      else if (action === 'review') await change(200, market.reviewStep, id, data);
      else if (action === 'deliver') await change(200, market.confirmDelivery, id);
      else if (action === 'change') await change(200, market.proposeChange, id, data);
      else if (action === 'answer') await change(200, market.answerChange, id, data.changeId, data);
      else if (action === 'cancel') await change(200, market.cancelOrder, id, data.reason);
      else if (action === 'dispute') await change(200, market.openDispute, id, data.reason);
      else await change(200, market.markRead, id, data.makerId || undefined);
      return true;
    }
    // Watchmaker pages, the directory and reviews. Every rule (who may read what) is in market.js.
    if (path === '/api/watchmakers' && m === 'GET') {
      const query = new URL(req.url, 'http://localhost').searchParams;
      return send(200, market.listMakers(db, user, { country: query.get('country') ?? '', technique: query.get('technique') ?? '' })), true;
    }
    if ((match = path.match(/^\/api\/watchmakers\/([\w-]+)$/)) && m === 'GET') return send(200, market.makerPage(db, user, match[1])), true;
    if (path === '/api/profile/page') {
      if (m === 'GET') return send(200, market.myPage(db, user)), true;
      return await change(200, market.savePage, await body()), true;
    }
    if ((match = path.match(/^\/api\/orders\/([\w-]+)\/rate$/)) && m === 'POST') return await change(201, market.leaveReview, match[1], await body()), true;
    if ((match = path.match(/^\/api\/orders\/([\w-]+)\/rate\/reply$/)) && m === 'POST') return await change(200, market.replyReview, match[1], await body()), true;
    if (path === '/api/owner/pages' && m === 'GET') return send(200, market.ownerPages(db, user)), true;
    if ((match = path.match(/^\/api\/owner\/reviews\/([\w-]+)\/hide$/)) && m === 'POST') return await change(200, market.hideReview, match[1], (await body()).hidden !== false), true;
    if ((match = path.match(/^\/api\/owner\/makers\/([\w-]+)\/page$/)) && m === 'POST') return await change(200, market.blockPage, match[1], await body()), true;
    if (path === '/api/profile/portfolio') {
      if (m === 'GET') return send(200, market.listPortfolio(db, user)), true;
      return await change(201, market.addPortfolio, await body()), true;
    }
    if (path === '/api/profile/portfolio/remove' && m === 'POST') return await change(200, market.removePortfolio, (await body()).id), true;
    if (path === '/api/payouts/link' && m === 'POST') {
      if (!user) throw new MarketError(401, 'Please sign in');
      return send(200, await payoutLink(req, user)), true;
    }
    return false;
  }

  return { handle, webhook, after, tick, ensureOwner, ownerState: () => ownerState, messageLimit, uploadLimit, isOwnerEmail: (email) => Boolean(owner) && email === owner };
}
