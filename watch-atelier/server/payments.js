// Payment providers. The ledger and its rules live in public/js/market.js; a provider only moves the money the ledger
// has already decided on. Every provider has the same seven methods:
//
//   createCheckout({orderId, paymentId, name, title, amount, currency, successUrl, cancelUrl, email})
//       -> {paid:true, ref}   the money is in (demo), or
//       -> {url, ref}         send the client's browser there; the provider reports back through the webhook
//   verifyWebhook(rawBody, headers) -> null | {type:'paid', orderId, paymentId, amount, currency, ref}
//                                           | {type:'chargeback', ref} | {type:'ignored'}
//   release({amount, currency, destination, chargeRef, orderId, idempotencyKey}) -> {ref}   to the watchmaker
//   refund({amount, chargeRef, idempotencyKey}) -> {ref}                                     to the client
//   onboard({maker, accountId, returnUrl, refreshUrl}) -> {accountId, url}                   the provider's own KYC pages
//   accountStatus(accountId) -> {ready, due:[]}
//   payoutStatus({transferRef, destination, releasedAt}) -> 'pending' | 'paid'
//
// Amounts are whole numbers of minor units (cents). No card number ever reaches this server: the client pays on the
// provider's own page.
import { createHmac, timingSafeEqual } from 'node:crypto';

export class PaymentError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

/** Simulated payments for demonstrations and tests. No money moves, and every screen says so. */
export function demoPayments() {
  let n = 0;
  const ref = (kind) => `demo_${kind}_${Date.now().toString(36)}_${++n}`;
  return {
    name: 'demo',
    live: false,
    createCheckout: async () => ({ paid: true, ref: ref('pay') }),
    verifyWebhook: () => null,
    release: async () => ({ ref: ref('transfer') }),
    refund: async () => ({ ref: ref('refund') }),
    onboard: async ({ accountId }) => ({ accountId: accountId || ref('acct'), url: null }),
    accountStatus: async () => ({ ready: true, due: [] }),
    payoutStatus: async () => 'paid',
  };
}

const STRIPE = 'https://api.stripe.com/v1';
const TOLERANCE_S = 300;

/** Stripe wants nested fields as form pairs: a[b][c]=1. */
export function formEncode(value, prefix = '', out = new URLSearchParams()) {
  for (const [key, v] of Object.entries(value)) {
    if (v === undefined || v === null) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (typeof v === 'object') formEncode(v, name, out);
    else out.append(name, String(v));
  }
  return out;
}

/** Check Stripe's signature header (t=…,v1=…) over the exact bytes received. Returns the event, or throws. */
export function verifyStripeSignature(rawBody, header, secret, nowMs = Date.now()) {
  const parts = String(header ?? '').split(',').map((part) => part.trim().split('='));
  const stamp = parts.find(([k]) => k === 't')?.[1];
  const given = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!secret || !stamp || !/^\d+$/.test(stamp) || !given.length) throw new PaymentError('Signature missing', 400);
  if (Math.abs(nowMs / 1000 - Number(stamp)) > TOLERANCE_S) throw new PaymentError('Signature too old', 400);
  const expected = createHmac('sha256', secret).update(`${stamp}.`).update(rawBody).digest();
  const matches = given.some((hex) => {
    const got = /^[0-9a-f]{64}$/i.test(hex) ? Buffer.from(hex, 'hex') : null;
    return got !== null && got.length === expected.length && timingSafeEqual(got, expected);
  });
  if (!matches) throw new PaymentError('Signature does not match', 400);
  try { return JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody)); } catch { throw new PaymentError('Invalid event', 400); }
}

/**
 * Stripe Connect, "separate charges and transfers": the client pays the platform through Stripe Checkout, the money
 * stays in the platform's Stripe balance, and each release is a Transfer to the watchmaker's connected account.
 *
 * WRITTEN FROM STRIPE'S DOCUMENTATION. IT HAS NEVER RUN AGAINST STRIPE. Before real money: test every call in Stripe's
 * test mode, confirm the countries of your watchmakers can receive transfers from your platform's country, and have
 * the flow of funds reviewed (holding clients' money for weeks may need Stripe's agreement and legal advice).
 */
export function stripePayments({ secretKey, webhookSecret, fetch: send = globalThis.fetch, now = () => Date.now() } = {}) {
  if (!secretKey || !webhookSecret) throw new Error('Stripe needs STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET');

  async function call(method, path, body, { idempotencyKey, account } = {}) {
    let res, data;
    try {
      res = await send(`${STRIPE}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${secretKey}`,
          ...(body && { 'content-type': 'application/x-www-form-urlencoded' }),
          ...(idempotencyKey && { 'idempotency-key': idempotencyKey }),
          ...(account && { 'stripe-account': account }),
        },
        ...(body && { body: formEncode(body).toString() }),
        signal: AbortSignal.timeout(20_000),
      });
      data = await res.json();
    } catch (err) {
      throw new PaymentError(`The payment provider could not be reached (${err.name})`);
    }
    // Stripe's message can name internal ids; callers log it and show the client something plain.
    if (!res.ok) throw Object.assign(new PaymentError(data?.error?.message || `Stripe answered ${res.status}`), { code: data?.error?.code });
    return data;
  }
  const id = (value) => (typeof value === 'string' ? value : value?.id ?? '');

  return {
    name: 'stripe',
    live: true,

    async createCheckout({ orderId, paymentId, name, title, amount, currency, successUrl, cancelUrl, email }) {
      const meta = { order: orderId, payment: paymentId };
      const session = await call('POST', '/checkout/sessions', {
        mode: 'payment', success_url: successUrl, cancel_url: cancelUrl, client_reference_id: `${orderId}:${paymentId}`,
        ...(email && { customer_email: email }),
        line_items: { 0: { quantity: 1, price_data: { currency: currency.toLowerCase(), unit_amount: amount, product_data: { name: `${name}: ${title}`.slice(0, 120) } } } },
        metadata: meta,
        payment_intent_data: { transfer_group: `order_${orderId}`, metadata: meta },
      }, { idempotencyKey: `${paymentId}:checkout:${amount}` });
      return { url: session.url, ref: session.id };
    },

    verifyWebhook(rawBody, headers) {
      const event = verifyStripeSignature(rawBody, headers['stripe-signature'], webhookSecret, now());
      const object = event?.data?.object ?? {};
      if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
        if (object.payment_status !== 'paid') return { type: 'ignored' };
        return {
          type: 'paid', orderId: String(object.metadata?.order ?? ''), paymentId: String(object.metadata?.payment ?? ''),
          amount: object.amount_total, currency: String(object.currency ?? '').toUpperCase(), ref: id(object.payment_intent),
        };
      }
      // A chargeback: the client's bank is taking the money back. The order is frozen for the owner.
      if (event.type === 'charge.dispute.created') return { type: 'chargeback', ref: id(object.payment_intent) };
      return { type: 'ignored' };
    },

    async release({ amount, currency, destination, chargeRef, orderId, idempotencyKey }) {
      if (!destination) throw new PaymentError('The watchmaker has no payout account yet');
      // Tying the transfer to the charge lets it wait until that charge's money has actually settled.
      const intent = await call('GET', `/payment_intents/${encodeURIComponent(chargeRef)}`);
      const transfer = await call('POST', '/transfers', {
        amount, currency: currency.toLowerCase(), destination, transfer_group: `order_${orderId}`,
        ...(id(intent.latest_charge) && { source_transaction: id(intent.latest_charge) }),
      }, { idempotencyKey });
      return { ref: transfer.id };
    },

    async refund({ amount, chargeRef, idempotencyKey }) {
      const refund = await call('POST', '/refunds', { payment_intent: chargeRef, amount }, { idempotencyKey });
      return { ref: refund.id };
    },

    async onboard({ maker, accountId, returnUrl, refreshUrl }) {
      const account = accountId || (await call('POST', '/accounts', {
        type: 'express', ...(maker.country && { country: maker.country }), ...(maker.email && { email: maker.email }),
        capabilities: { transfers: { requested: true } }, metadata: { maker: maker.id },
      }, { idempotencyKey: `${maker.id}:account` })).id;
      const link = await call('POST', '/account_links', { account, type: 'account_onboarding', return_url: returnUrl, refresh_url: refreshUrl });
      return { accountId: account, url: link.url };
    },

    async accountStatus(accountId) {
      const account = await call('GET', `/accounts/${encodeURIComponent(accountId)}`);
      return { ready: account.payouts_enabled === true && account.details_submitted === true, due: account.requirements?.currently_due ?? [] };
    },

    /** Stripe pays a connected account out on that account's own schedule. "Paid" here: a payout made after the transfer has arrived. */
    async payoutStatus({ destination, releasedAt }) {
      if (!destination) return 'pending';
      const since = Math.floor((Date.parse(releasedAt) || 0) / 1000);
      const list = await call('GET', `/payouts?limit=10&status=paid&created[gte]=${since}`, null, { account: destination });
      return Array.isArray(list.data) && list.data.length ? 'paid' : 'pending';
    },
  };
}

/**
 * The provider named by the environment. Stripe only with both keys; anything else is the demo.
 * @returns {{provider:object, note:string}}
 */
export function paymentsFromEnv(env = process.env) {
  if (env.PAYMENT_PROVIDER === 'stripe') {
    if (env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET) {
      return { provider: stripePayments({ secretKey: env.STRIPE_SECRET_KEY, webhookSecret: env.STRIPE_WEBHOOK_SECRET }), note: 'stripe' };
    }
    return { provider: demoPayments(), note: 'demo (PAYMENT_PROVIDER=stripe but STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET is missing)' };
  }
  return { provider: demoPayments(), note: 'demo' };
}
