// One order, drawn the same for the client, the watchmaker and Trait, from the one record market.js hands them all.
// Only two things differ by reader: whose turn it says it is, and which single action is offered.
import { RULES } from '../market.js';
import { el, statusLine, busyWhile, confirmButton, date } from './dom.js';
import { backend } from './session.js';
import { preparePhoto, imageFiles, PHOTO_TYPES } from './photos.js';

/** Minor units as money: 150000, 'EUR' -> €1,500. */
export const cash = (amount, currency) => {
  const value = (amount ?? 0) / 100;
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: amount % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(value); } catch { return `${value} ${currency ?? ''}`; }
};

export const DEMO_PAYMENT = 'Demo payment: no money moves. No card is asked for or charged, and nobody is paid: the amounts only show how a real order would run.';
export const demoNote = (provider) => (provider === 'demo' ? el('p', { class: 'ord-demo', role: 'note' }, DEMO_PAYMENT) : '');

const PAYMENT_STATE = { not_due: 'Not due yet', due: 'Due now', held: 'Paid. Held by Trait', released: 'Released to the watchmaker', paid_out: 'Paid out to the watchmaker', refunded: 'Refunded to the client', void: 'Not taken' };

/** A row of small pictures; one opens large in place. */
export function photoRow(photos) {
  if (!photos?.length) return '';
  return el('div', { class: 'ord-photos' }, photos.map((p) => {
    const button = el('button', { type: 'button', class: 'ord-photo', 'aria-label': 'Show this photo larger', onclick: () => button.classList.toggle('ord-photo--open') },
      el('img', { src: p.url, alt: 'Photo', loading: 'lazy' }));
    return button;
  }));
}

/**
 * Choose up to `max` photos. Each is prepared in the browser, checked and stored as soon as it is chosen.
 * @returns {{node:HTMLElement, ids:() => string[], busy:() => boolean, clear:() => void}}
 */
export function photoPicker(max = RULES.maxPhotos, label = 'Add photos') {
  let items = [], working = 0;
  const status = statusLine();
  const list = el('div', { class: 'ord-photos' });
  const input = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif', multiple: true, hidden: true, onchange: () => { add(imageFiles(input.files)); input.value = ''; } });
  const button = el('button', { type: 'button', class: 'btn small ord-add-photo', onclick: () => input.click() }, label);
  const draw = () => {
    list.replaceChildren(...items.map((item) => el('span', { class: 'ord-photo ord-photo--picked' }, el('img', { src: item.thumb, alt: item.name }),
      el('button', { type: 'button', class: 'ord-photo-remove', 'aria-label': `Remove ${item.name}`, onclick: () => { items = items.filter((x) => x !== item); draw(); } }, '×'))));
    button.disabled = items.length >= max;
  };
  async function add(files) {
    status.classList.remove('form-status--error');
    status.textContent = '';
    if (!files.length) { status.textContent = `Please use ${PHOTO_TYPES} photos.`; status.classList.add('form-status--error'); return; }
    for (const file of files.slice(0, max - items.length)) {
      working += 1;
      status.textContent = 'Adding the photo…';
      try {
        const photo = await preparePhoto(file);
        const stored = await (await backend()).upload(photo.full);
        items.push({ id: stored.id, thumb: photo.thumb, name: photo.name });
        status.textContent = '';
      } catch (e) {
        status.textContent = e.message || 'That photo could not be added.';
        status.classList.add('form-status--error');
      }
      working -= 1;
      draw();
    }
  }
  draw();
  return { node: el('div', { class: 'ord-picker' }, list, button, input, status), ids: () => items.map((item) => item.id), busy: () => working > 0, clear: () => { items = []; draw(); } };
}

/** A link to the carrier's own tracking page, when the carrier is one Trait knows. Opens outside Trait. */
const trackLink = (shipping) => (shipping?.trackUrl ? [' ', el('a', { class: 'ord-doc', href: shipping.trackUrl, target: '_blank', rel: 'noopener noreferrer' }, `Track on ${shipping.carrier}’s site`)] : '');

/** Hand the reader a text document to keep. */
async function saveText({ filename, text }) {
  const { saveBlob } = await import('../photokit.js'); // the one way a file is saved: it also works inside a preview frame, where plain downloads are blocked
  await saveBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), filename);
}

/** What a watchmaker posted on a step: notes, photos, the test readings, the shipping details. */
function updateView(u, currency) {
  return el('div', { class: 'ord-update' },
    u.notes && el('p', { class: 'ord-update-notes' }, u.notes),
    u.readings && el('p', { class: 'ord-facts' }, `Accuracy ${u.readings.rate >= 0 ? '+' : ''}${u.readings.rate} s/day`, ' · ', u.readings.waterBar ? `Water tested to ${u.readings.waterBar} bar` : 'Water not tested', u.readings.reserve != null ? ` · Power reserve ${u.readings.reserve} h` : ''),
    u.shipping && el('p', { class: 'ord-facts' }, `${u.shipping.carrier} · tracking ${u.shipping.tracking}`, trackLink(u.shipping), ` · insured for ${cash(u.shipping.insuredValue, currency)}${u.shipping.signature ? ' · signature on delivery' : ''}`),
    photoRow(u.photos), el('p', { class: 'meta' }, date(u.at, true)));
}

const when = (iso) => (iso ? date(iso) : '');
/** A rule about the client, said to the client. */
const yours = (text) => text.replace('the client approves', 'you approve').replace('after you approve', 'after you approve').replace('the client confirms', 'you confirm').replace('the client approved', 'you approved');
// A work step as a task: [what the watchmaker is asked to do, what the client is told].
const TASK = {
  drawing: ['Send the technical drawing', 'the technical drawing'], parts: ['Order the parts', 'ordering the parts'], case_dial: ['Make the case and dial', 'the case and dial'],
  movement: ['Fit and regulate the movement', 'fitting and regulating the movement'], assembly: ['Assemble the watch', 'assembly'], testing: ['Test the watch and give the readings', 'testing'],
  final_photos: ['Send the final photos', 'the final photos'], shipped: ['Ship the watch, insured', 'shipping the watch'],
};

/** The sentence under "Your turn" or "Waiting": what happens next, in the reader's own terms. */
function nextWords(o, role) {
  const n = o.next, step = o.steps.find((s) => s.key === n.key), m = o.money;
  const pay = step?.payment && m.payments.find((p) => p.key === step.payment);
  const mine = n.actor === role;
  if (n.key === 'cancelled') return 'This order was cancelled.';
  if (n.key === 'dispute') return role === 'owner' ? 'Read the record below, then decide. Held payments stay frozen until you do.' : 'Trait is looking into this order. Payments that are held stay frozen until it decides.';
  if (n.kind === 'pay') return mine ? `Pay the ${pay.name.toLowerCase()}: ${cash(pay.amount, m.currency)}. Trait holds it; it is released ${yours(pay.releases)}.`
    : `The client pays the ${pay.name.toLowerCase()}: ${cash(pay.amount, m.currency)}. ${pay.key === 'progress' ? 'It is released to you as soon as it is paid.' : 'Wait until Trait holds it before you go on.'}`;
  if (n.kind === 'approve') { const of = { drawing: 'technical drawing', movement: 'movement and case', final_photos: 'final photos' }[step.of] ?? 'work'; return mine ? `Check the ${of} below, then approve ${step.of === 'final_photos' ? 'them' : 'it'} or ask for a change.` : `The client is checking the ${of}.`; }
  if (n.kind === 'confirm') return mine ? `Tell us when the watch arrives. Without an answer it is confirmed on ${when(n.due)}.` : `The client confirms the watch has arrived. Without an answer it is confirmed on ${when(n.due)}.`;
  if (n.kind === 'work') {
    const [task, doing] = TASK[n.key] ?? [step.label, step.label.toLowerCase()];
    if (mine) return `${task}.${step.shipping ? '' : step.photo ? ' Add photos, then mark it done.' : ' Photos and a note help the client follow.'}`;
    return role === 'owner' ? `The watchmaker is on: ${doing}.` : `Your watchmaker is on: ${doing}.`;
  }
  return o.warrantyUntil ? `Delivered. Under warranty until ${when(o.warrantyUntil)}.` : 'Delivered.';
}
const whose = (o, role) => (o.cancelled ? 'Cancelled' : !o.next.actor ? 'Done' : o.next.actor === role ? 'Your turn' : o.next.actor === 'owner' ? 'Trait decides' : role === 'owner' ? `Waiting for the ${o.next.actor === 'maker' ? 'watchmaker' : 'client'}` : `Waiting for ${role === 'maker' ? 'the client' : 'your watchmaker'}`);
function byWhen(o) {
  const n = o.next;
  if (!n.due || n.key === 'dispute') return '';
  if (n.kind === 'work') return `Watch due to ship by ${when(n.due)}${n.late ? ' (late)' : ''}`;
  return n.late ? `Was due by ${when(n.due)}. Trait has been told.` : `By ${when(n.due)}`;
}

/** Held, released, paid out: the same three figures for both sides. */
export function moneyStrip(m) {
  const figure = (label, amount, cls = '') => el('div', { class: `ord-figure ${cls}` }, el('dt', {}, label), el('dd', {}, cash(amount, m.currency)));
  return el('dl', { class: 'ord-money' },
    figure('Order total', m.total), figure('Held by Trait', m.held, m.frozen ? 'ord-figure--frozen' : ''), figure('Released to the watchmaker', m.released), figure('Paid out', m.paidOut),
    m.refunded ? figure('Refunded', m.refunded) : '', figure('Still to pay', m.payments.filter((p) => p.state === 'due' || p.state === 'not_due').reduce((t, p) => t + p.amount, 0)));
}
/** Gross, fee and net in one line, so the order page and the watchmaker's money page never seem to disagree. */
export const feeLine = (m) => (m.fees ? `Of ${cash(m.released + m.paidOut, m.currency)} released, Trait keeps its ${m.feePercent}% fee (${cash(m.fees, m.currency)}) and the watchmaker receives ${cash(m.toMaker, m.currency)}.` : '');

function paymentList(m, role, receipt) {
  if (!m.payments.length) return el('p', { class: 'meta' }, 'This order began before payments were handled here. No payment is taken for it on Trait.');
  return el('ul', { class: 'ord-payments' }, m.payments.map((p) => el('li', { class: `ord-payment ord-payment--${p.state}` },
    el('span', { class: 'ord-payment-name' }, p.name), el('span', { class: 'ord-payment-amount' }, cash(p.amount, m.currency)),
    receipt && p.paidAt && el('button', { type: 'button', class: 'btn small ord-doc', 'data-doc': 'receipt', onclick: (e) => receipt(e.target, p) }, 'Receipt'),
    el('span', { class: 'ord-payment-state' }, `${PAYMENT_STATE[p.state] ?? p.state}${p.frozen ? ' · frozen' : ''}${p.refunded && p.state !== 'refunded' ? ` · ${cash(p.refunded, m.currency)} refunded` : ''}`),
    el('span', { class: 'meta ord-payment-rule' }, p.state === 'held' && p.frozen ? 'Frozen until Trait decides.'
      : p.state === 'held' || p.state === 'due' || p.state === 'not_due' ? `Released ${role === 'client' ? yours(p.releases) : p.releases}.`
        : p.state === 'released' || p.state === 'paid_out' ? `${cash(p.amount - p.refunded, m.currency)}${p.fee ? ` less Trait’s ${m.feePercent}% fee (${cash(p.fee, m.currency)}): the watchmaker receives ${cash(p.net, m.currency)}` : ''}. ${p.state === 'paid_out' ? `Paid out on ${when(p.paidOutAt)}` : `Goes to the watchmaker’s bank ${RULES.payoutHoldDays} days after release`}.` : ''))));
}

/** One plain paragraph on what protects the reader. */
const protectedNote = (role) => role !== 'owner' && el('p', { class: 'ord-protect', role: 'note' }, el('strong', {}, 'How you are protected. '),
  role === 'client' ? 'Trait holds your money and passes it on only when you approve a step. If something goes wrong before that, Trait can send it back to you.'
    : `You are paid for each step the client approves. If the client goes silent after you ship, the final payment is released to you ${RULES.autoConfirmDays} days later.`);

/** A short, plain account of how the money moves, for the reader's side. `terms` come from the offer. */
export function howPaymentWorks({ terms, currency, total, feePercent, provider, role }) {
  const part = (percent) => (total ? `${percent}% (${cash(Math.round(total * percent / 100), currency)})` : `${percent}%`);
  const you = role === 'client';
  const lines = [
    you ? 'You pay Trait, never the watchmaker directly. Trait holds each payment.' : 'The client pays Trait. Trait holds each payment and releases it to you.',
    `Deposit ${part(terms.deposit)}: paid on acceptance, released when ${you ? 'you approve' : 'the client approves'} the drawing.`,
    terms.progress ? `Second payment ${part(terms.progress)}: asked for after ${you ? 'you approve' : 'the client approves'} the movement and case. It goes to ${you ? 'the watchmaker' : 'you'} as soon as it is paid.` : null,
    `Final payment ${part(terms.final)}: paid when ${you ? 'you approve' : 'the client approves'} the final photos, released when ${you ? 'you confirm' : 'the client confirms'} delivery, or ${RULES.autoConfirmDays} days after shipping.`,
    `Cancelling before the drawing is approved: the deposit is refunded${terms.designFee ? `, less a drawing fee of ${cash(terms.designFee, currency)} if a drawing was already sent` : ' in full'}.`,
    `Cancelling later: Trait decides, by the watchmaker’s terms${terms.cancelTerms ? `: “${terms.cancelTerms}”` : '. Money already released for parts and work is normally not returned'}.`,
    'If something goes wrong, either side can open a dispute. Money Trait holds, and released money not yet paid out, freezes until Trait decides.',
    !you && feePercent ? `Trait keeps ${feePercent}% of each payment released to you.` : null,
    !you ? `A released payment is sent to your bank ${RULES.payoutHoldDays} days later.` : null,
    provider === 'demo' ? DEMO_PAYMENT : 'Card payments are taken on the payment provider’s own page. Trait never sees card numbers.',
  ];
  return el('details', { class: 'ord-how' }, el('summary', {}, 'How payment works'), el('ul', {}, lines.filter(Boolean).map((line) => el('li', {}, line))));
}

const field = (label, node, hint) => el('label', { class: 'ord-field' }, el('span', { class: 'eyebrow' }, label), node, hint && el('span', { class: 'field-hint' }, hint));

/**
 * @param {{r:object, role:'client'|'maker'|'owner', reload:(message?:string) => Promise<void>}} options `r` is the commission as the reader may see it.
 * @returns {HTMLElement} the whole order: what is next, the money, every step with its photos, changes, and what to do if something goes wrong.
 */
export function orderPanel({ r, role, reload }) {
  const o = r.order, m = o.money, status = statusLine();
  const mine = o.next.actor === role;
  const current = o.steps.find((s) => s.state === 'current') ?? null;
  const call = (control, action) => busyWhile(control, status, async () => {
    const api = await backend();
    await action(api.orders, api);
    await reload();
  });

  // ---------- documents to keep: a receipt per payment (client), one payout statement (watchmaker) ----------
  const keep = (control, fetchDoc) => busyWhile(control, status, async () => { await saveText(await fetchDoc((await backend()).orders)); status.textContent = 'Saved to your downloads.'; });
  const receipt = (control, p) => keep(control, (orders) => orders.receipt(r.id, p.id));
  const docs = role === 'maker' && m.payments.some((p) => p.paidAt) ? el('p', { class: 'ord-docs' },
    el('button', { type: 'button', class: 'btn small', 'data-doc': 'statement', onclick: (e) => keep(e.target, (orders) => orders.statement(r.id)) }, 'Download the payout statement'),
    o.payments === 'demo' && el('span', { class: 'meta' }, 'A demo document: no money was paid out.')) : '';
  const suspended = o.makerSuspended && !o.cancelled && o.step !== 'warranty' ? el('p', { class: 'ord-suspended', role: 'note' }, el('strong', {}, role === 'maker' ? 'Trait has suspended your workshop. ' : 'Trait has suspended this watchmaker. '),
    role === 'maker' ? 'You get no new requests, but you can finish this order: keep posting your work here.'
      : role === 'client' ? 'The payments Trait holds stay protected, and the watchmaker can still finish this order. If the work stops, open a dispute below and Trait will decide.' : 'They can still finish this order. Watch it.') : '';

  // ---------- the one action ----------
  let action = '';
  if (mine && o.next.kind === 'pay') {
    const p = m.payments.find((x) => x.key === current.payment);
    const go = async (orders) => { const out = await orders.pay(r.id, p.id); if (out?.url) { location.assign(out.url); await new Promise(() => {}); } };
    action = el('div', { class: 'ord-act' },
      o.payments === 'demo' ? confirmButton(`Pay ${cash(p.amount, m.currency)}`, 'Confirm the demo payment', () => call(null, go), 'btn primary')
        : el('button', { type: 'button', class: 'btn primary', onclick: (e) => call(e.target, go) }, `Pay ${cash(p.amount, m.currency)}`),
      demoNote(o.payments));
  } else if (mine && o.next.kind === 'approve') {
    const note = el('textarea', { class: 'plain-text', rows: 3, maxlength: 600, 'aria-label': 'What should change', placeholder: 'What should change?' });
    const ask = el('div', { class: 'ord-ask', hidden: true }, note,
      el('button', { type: 'button', class: 'btn small', onclick: (e) => call(e.target, (orders) => orders.review(r.id, { note: note.value })) }, 'Send the request'));
    const of = o.steps.find((s) => s.key === current.of);
    action = el('div', { class: 'ord-act' },
      el('div', { class: 'ord-review' }, (of?.updates ?? []).slice(-3).map((u) => updateView(u, m.currency))),
      el('div', { class: 'ord-buttons' },
        confirmButton('Approve', 'Confirm approval', () => call(null, (orders) => orders.review(r.id, { approve: true })), 'btn primary'),
        el('button', { type: 'button', class: 'btn', 'aria-expanded': 'false', onclick: (e) => { ask.hidden = !ask.hidden; e.target.setAttribute('aria-expanded', String(!ask.hidden)); if (!ask.hidden) note.focus(); } }, 'Ask for a change')),
      ask);
  } else if (mine && o.next.kind === 'confirm') {
    action = el('div', { class: 'ord-act' }, confirmButton('The watch has arrived', 'Confirm: it arrived', () => call(null, (orders) => orders.deliver(r.id)), 'btn primary'));
  } else if (mine && o.next.kind === 'work') {
    const notes = el('textarea', { class: 'plain-text', rows: 3, maxlength: 1000, 'aria-label': 'Note for the client', placeholder: 'A short note for the client' });
    const photos = photoPicker(RULES.maxPhotos, current.photo ? 'Add photos (at least one)' : 'Add photos');
    const input = (attrs) => el('input', attrs);
    const readings = current.readings && { rate: input({ type: 'number', step: 'any', min: -120, max: 120, required: true }), waterBar: input({ type: 'number', step: 'any', min: 0, max: 300, required: true }), reserve: input({ type: 'number', step: 'any', min: 0, max: 1000 }) };
    const shipping = current.shipping && { carrier: input({ type: 'text', maxlength: 60, required: true }), tracking: input({ type: 'text', maxlength: 80, required: true }), insuredValue: input({ type: 'number', min: 1, step: 'any', required: true, value: m.total / 100 }) };
    const values = (group) => Object.fromEntries(Object.entries(group).map(([key, node]) => [key, node.value]));
    const post = (done) => (orders) => {
      if (photos.busy()) throw new Error('A photo is still being added. Please wait a moment.');
      return orders.step(r.id, { notes: notes.value, photos: photos.ids(), done, ...(done && readings && { readings: values(readings) }), ...(done && shipping && { shipping: values(shipping) }) });
    };
    action = el('form', { class: 'ord-act ord-work', onsubmit: (e) => { e.preventDefault(); call(e.submitter, post(true)); } },
      notes, photos.node,
      readings && el('div', { class: 'ord-fields' }, field('Accuracy, seconds a day', readings.rate), field('Water test, bar (0 if none)', readings.waterBar), field('Power reserve, hours (optional)', readings.reserve)),
      shipping && el('div', { class: 'ord-fields' }, field('Carrier', shipping.carrier), field('Tracking number', shipping.tracking), field(`Insured value, ${m.currency}`, shipping.insuredValue, 'Send insured for the full value, with a signature on delivery.')),
      el('div', { class: 'ord-buttons' }, el('button', { class: 'btn primary' }, shipping ? 'Mark as shipped' : 'Mark this step done'),
        !shipping && el('button', { type: 'button', class: 'btn', onclick: (e) => call(e.target, post(false)) }, 'Post as an update')));
  }

  // ---------- every step ----------
  const stepRow = (s) => {
    const body = [s.updates.map((u) => updateView(u, m.currency)), s.asks.map((a) => el('p', { class: 'ord-asked' }, el('span', { class: 'eyebrow' }, `The client asked for a change · ${date(a.at)}`), a.note))].flat().filter(Boolean);
    const stateWords = s.state === 'done' ? `Done${s.doneAt ? ` · ${date(s.doneAt)}` : ''}${s.auto ? ' · confirmed automatically' : ''}` : s.state === 'current' ? (o.cancelled ? 'Stopped here' : 'Now') : o.cancelled ? 'Not reached' : 'To come';
    const head = [el('span', { class: 'ord-step-mark', 'aria-hidden': 'true' }), el('span', { class: 'ord-step-label' }, s.label), el('span', { class: 'ord-step-state' }, stateWords)];
    return el('li', { class: `ord-step ord-step--${s.state}`, 'data-step': s.key, 'aria-current': s.state === 'current' ? 'step' : false },
      body.length ? el('details', { open: s.state === 'current' }, el('summary', { class: 'ord-step-head' }, head, el('span', { class: 'ord-step-more' }, `${s.updates.length ? `${s.updates.length} update${s.updates.length === 1 ? '' : 's'}` : 'Note'}`)), el('div', { class: 'ord-step-body' }, body))
        : el('div', { class: 'ord-step-head' }, head));
  };

  // ---------- change orders ----------
  const open = !o.cancelled && o.dispute?.status !== 'open' && role !== 'owner';
  const afterDrawing = o.steps.findIndex((s) => s.key === 'drawing_ok' && s.state === 'done') >= 0;
  const canChange = open && afterDrawing && m.payments.some((p) => p.key === 'final' && p.state === 'not_due') && !o.changes.some((ch) => ch.status === 'asked' || ch.status === 'priced');
  const CHANGE_STATE = { asked: 'Waiting for the watchmaker’s price', priced: 'Waiting for the client’s answer', accepted: 'Accepted by both', declined: 'Declined', withdrawn: 'Withdrawn' };
  const changeRow = (ch) => {
    const price = el('input', { type: 'number', min: 0, step: 'any', required: true, 'aria-label': `Extra cost, ${m.currency}` });
    const weeks = el('input', { type: 'number', min: 0, max: 52, step: 1, value: 0, required: true, 'aria-label': 'Extra weeks' });
    const answer = (body) => (orders) => orders.answer(r.id, ch.id, body);
    const act = !open ? '' : ch.status === 'asked' && role === 'maker' ? el('form', { class: 'ord-fields', onsubmit: (e) => { e.preventDefault(); call(e.submitter, answer({ price: price.value, weeks: weeks.value })); } },
      field(`Extra cost, ${m.currency}`, price), field('Extra weeks', weeks), el('div', { class: 'ord-buttons' }, el('button', { class: 'btn small primary' }, 'Send the price'), el('button', { type: 'button', class: 'btn small', onclick: (e) => call(e.target, answer({ decline: true })) }, 'Cannot be done')))
      : ch.status === 'priced' && role === 'client' ? el('div', { class: 'ord-buttons' }, confirmButton(`Accept: ${cash(ch.price, m.currency)} more`, 'Confirm the change', () => call(null, answer({ accept: true })), 'btn small primary'), el('button', { type: 'button', class: 'btn small', onclick: (e) => call(e.target, answer({ accept: false })) }, 'Decline'))
        : (ch.status === 'asked' || ch.status === 'priced') && ch.by === role ? el('button', { type: 'button', class: 'quiet', onclick: (e) => call(e.target, answer({ withdraw: true })) }, 'Withdraw') : '';
    return el('li', { class: `ord-change ord-change--${ch.status}` }, el('p', { class: 'ord-change-text' }, ch.text),
      el('p', { class: 'meta' }, `${ch.by === 'maker' ? 'Proposed by the watchmaker' : 'Asked by the client'} · ${date(ch.createdAt)}${ch.price != null ? ` · ${cash(ch.price, m.currency)}, ${ch.weeks} extra week${ch.weeks === 1 ? '' : 's'}` : ''} · ${CHANGE_STATE[ch.status]}`), act);
  };
  const changeText = el('textarea', { class: 'plain-text', rows: 2, maxlength: 600, required: true, 'aria-label': 'The change', placeholder: role === 'maker' ? 'The change you propose' : 'What would you like changed?' });
  const changePrice = el('input', { type: 'number', min: 0, step: 'any', required: true }), changeWeeks = el('input', { type: 'number', min: 0, max: 52, step: 1, value: 0, required: true });
  const changes = (o.changes.length || canChange) && el('section', { class: 'ord-block' }, el('h3', {}, 'Changes'),
    el('p', { class: 'meta' }, 'After the drawing is approved, a change to the watch is priced by the watchmaker and must be accepted by both. It is added to the final payment.'),
    o.changes.length ? el('ul', { class: 'ord-changes' }, o.changes.map(changeRow)) : '',
    canChange && el('details', { class: 'ord-more' }, el('summary', {}, role === 'maker' ? 'Propose a change' : 'Ask for a change to the watch'),
      el('form', { class: 'ord-form', onsubmit: (e) => { e.preventDefault(); call(e.submitter, (orders) => orders.change(r.id, { text: changeText.value, ...(role === 'maker' && { price: changePrice.value, weeks: changeWeeks.value }) })); } },
        changeText, role === 'maker' && el('div', { class: 'ord-fields' }, field(`Extra cost, ${m.currency}`, changePrice), field('Extra weeks', changeWeeks)),
        el('button', { class: 'btn small' }, role === 'maker' ? 'Send to the client' : 'Send to the watchmaker'))));

  // ---------- when something goes wrong ----------
  const shipped = ['delivered', 'warranty'].includes(o.step);
  const reason = (label) => el('textarea', { class: 'plain-text', rows: 2, maxlength: 600, required: true, 'aria-label': label, placeholder: label });
  const cancelWhy = reason('Why are you cancelling?'), disputeWhy = reason('What went wrong?');
  const cancelRule = afterDrawing ? 'The drawing is approved, so Trait decides what is refunded, by the watchmaker’s terms. Held payments freeze until then.'
    : role === 'maker' ? 'The client is refunded everything that is held.'
      : `What is held is refunded to you${o.terms.designFee ? `, less the drawing fee of ${cash(o.terms.designFee, m.currency)} if a drawing was already sent` : ' in full'}.`;
  const trouble = open && el('details', { class: 'ord-more ord-trouble' }, el('summary', {}, 'A problem with this order?'),
    el('form', { class: 'ord-form', onsubmit: (e) => { e.preventDefault(); call(e.submitter, (orders) => orders.dispute(r.id, disputeWhy.value)); } },
      el('h4', {}, 'Ask Trait to step in'), el('p', { class: 'meta' }, 'Trait reads the whole record: messages, photos, approvals and payments. Money Trait holds, and money released but not yet paid out, is frozen until it decides. Trait answers within two working days.'),
      disputeWhy, el('button', { class: 'btn small' }, 'Open a dispute')),
    !shipped && el('form', { class: 'ord-form', onsubmit: (e) => { e.preventDefault(); call(e.submitter, (orders) => orders.cancel(r.id, cancelWhy.value)); } },
      el('h4', {}, 'Cancel the order'), el('p', { class: 'meta' }, cancelRule), cancelWhy, el('button', { class: 'btn small' }, afterDrawing ? 'Ask to cancel' : 'Cancel the order')));

  const dispute = o.dispute && el('section', { class: `ord-block ord-dispute ord-dispute--${o.dispute.status}`, role: 'note' },
    el('h3', {}, o.dispute.status === 'open' ? (o.dispute.kind === 'cancel' ? 'Cancellation with Trait' : o.dispute.kind === 'chargeback' ? 'Payment disputed at the bank' : 'Dispute with Trait') : 'Trait’s decision'),
    el('p', {}, `${o.dispute.by === 'maker' ? 'The watchmaker' : o.dispute.by === 'client' ? 'The client' : 'The payment provider'}, ${date(o.dispute.at)}: ${o.dispute.reason}`),
    o.dispute.status === 'open' ? el('p', { class: 'meta' }, `${o.dispute.frozen ? `${cash(o.dispute.frozen, m.currency)} is frozen.` : 'No money is held right now.'} Client and watchmaker can keep writing to each other.`)
      : el('p', {}, `${{ continue: 'The order goes on as agreed.', release: 'The held payments went to the watchmaker.', refund: 'The held payments went back to the client.', split: `${cash(o.dispute.refunded, m.currency)} went back to the client, the rest to the watchmaker.`, close: 'The order ends here.' }[o.dispute.decision]} ${o.dispute.note}`));

  // ---------- the client's review, once the watch is delivered ----------
  const starRow = (n) => el('span', { class: 'mp-stars', role: 'img', 'aria-label': `${n} of 5` }, '★'.repeat(n), el('span', { class: 'mp-stars-off' }, '★'.repeat(5 - n)));
  let review = '';
  if (o.step === 'warranty' && !o.cancelled) {
    const words = el('textarea', { class: 'plain-text', rows: 3, maxlength: 600, required: true, 'aria-label': role === 'maker' ? 'Your answer' : 'Your review', placeholder: role === 'maker' ? 'Your answer. You can answer once.' : 'How was working with your watchmaker, and how is the watch?' });
    let rating = 0;
    const pickStars = el('div', { class: 'ord-rate', role: 'radiogroup', 'aria-label': 'Your rating' });
    const drawStars = () => pickStars.replaceChildren(...[1, 2, 3, 4, 5].map((n) => el('button', { type: 'button', class: `ord-star${n <= rating ? ' ord-star--on' : ''}`, role: 'radio', 'aria-checked': String(n === rating), 'aria-label': `${n} of 5`, onclick: () => { rating = n; drawStars(); } }, '★')));
    drawStars();
    review = el('section', { class: 'ord-block ord-review-block' }, el('h3', {}, 'Review'),
      o.review ? [el('p', {}, starRow(o.review.rating), el('span', { class: 'meta' }, ` ${date(o.review.at)}`)), el('p', { class: 'ord-update-notes' }, o.review.text),
        o.review.hidden && el('p', { class: 'meta' }, 'Trait has hidden this review from the watchmaker’s page.'),
        o.review.reply ? el('p', { class: 'ord-asked' }, el('span', { class: 'eyebrow' }, 'The watchmaker’s answer'), o.review.reply.text)
          : role === 'maker' ? el('form', { class: 'ord-form', onsubmit: (e) => { e.preventDefault(); call(e.submitter, (orders, api) => api.makers.reply(r.id, words.value)); } }, words, el('button', { class: 'btn small' }, 'Post my answer')) : '']
        : role === 'client' ? el('form', { class: 'ord-form', onsubmit: (e) => { e.preventDefault(); call(e.submitter, (orders, api) => { if (!rating) throw new Error('Choose 1 to 5 stars.'); return api.makers.review(r.id, { rating, text: words.value }); }); } },
          el('p', { class: 'meta' }, 'Your review is shown on your watchmaker’s page with your first name. You can leave one review, and they can answer once.'), pickStars, words, el('button', { class: 'btn small primary' }, 'Post my review'))
          : el('p', { class: 'meta' }, 'The client has not left a review yet. It will appear on your page.'));
  }

  return el('section', { class: 'ord', 'data-step': o.step, 'data-actor': o.next.actor ?? '' },
    el('div', { class: `ord-next${mine ? ' ord-next--mine' : ''}${o.next.late ? ' ord-next--late' : ''}`, role: 'status' },
      el('p', { class: 'ord-next-who' }, whose(o, role)), el('p', { class: 'ord-next-text' }, nextWords(o, role)),
      byWhen(o) && el('p', { class: 'meta ord-next-when' }, byWhen(o)), action, status),
    dispute || '', suspended,
    o.shipping && el('p', { class: 'ord-facts ord-shipping' }, `Sent with ${o.shipping.carrier} · tracking ${o.shipping.tracking}`, trackLink(o.shipping)),
    el('section', { class: 'ord-block' }, el('h3', {}, 'Money'), !mine || o.next.kind !== 'pay' ? demoNote(o.payments) : '', moneyStrip(m), feeLine(m) && el('p', { class: 'meta ord-fee-line' }, feeLine(m)), paymentList(m, role, role === 'client' && receipt), docs, protectedNote(role),
      howPaymentWorks({ terms: o.terms, currency: m.currency, total: m.total, feePercent: m.feePercent, provider: o.payments, role: role === 'owner' ? 'maker' : role })),
    el('section', { class: 'ord-block' }, el('h3', {}, 'Steps'), el('ol', { class: 'ord-steps' }, o.steps.map(stepRow))),
    review, changes || '', trouble || '');
}
