// The watchmaker portal: open commissions, one job (spec sheet, offer, conversation, stages), orders and profile.
import { CASE_MATERIALS, OPTIONS } from '../catalog.js';
import { normalize, validate } from '../engine.js';
import { renderTop } from '../render.js';
import { productionRoute } from '../designer.js';
import { el, svg, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, money, date } from './dom.js';
import { backend, session, selection, signIn } from './session.js';
import { specList, specLine, checks, referenceFigure, sectionView, techSheet } from './spec.js';
import { milestones, stageName } from './timeline.js';
import { thread } from './thread.js';
import { writeTerms, readTerms, offerFacts } from './orders.js';
import { profileForm } from './auth.js';
import { countryName, countryList } from '../countries.js';

export function drawMakerWelcome(ctx) {
  ctx.root.replaceChildren(...pageHead('For watchmakers', 'Commissions, ready to quote', 'Clients arrive with a checked, buildable specification. Send a sealed offer, talk privately, and move the piece through production. No payment is taken here.').filter(Boolean),
    el('div', { class: 'actions' },
      el('button', { type: 'button', class: 'btn primary', onclick: () => signIn('makers', 'maker') }, 'Watchmaker sign in'),
      el('button', { type: 'button', class: 'btn line', onclick: () => signIn('makers', 'maker', 'join') }, 'Join as a watchmaker')),
    session.user ? el('p', { class: 'sub' }, 'You are signed in as a client. Sign out to use a watchmaker account.') : '');
}

const METALS = {
  '': ['Any material', () => true],
  accessible: ['Steel or titanium', (k) => /^(steel|titanium)/.test(k)],
  precious: ['Precious metal', (k) => CASE_MATERIALS[k].precious],
  other: ['Bronze, ceramic, carbon', (k) => ['bronze', 'ceramic', 'forged-carbon'].includes(k)],
};
const ROUTES = ['Existing case, bespoke face', 'Made-to-order case', 'Specialist crafts'];
const filters = { text: '', metal: '', route: '', shape: '', unquoted: false };

const openJob = (ctx, id) => { selection.set({ job: id }); ctx.go('job'); };
const jobRow = (ctx, r, extra) => {
  const design = normalize(r.design);
  return el('article', { class: 'order-row' }, svg(renderTop(design, { crop: true, detail: 'thumb' }), 'order-row-art'),
    el('div', { class: 'order-row-body' }, el('h3', {}, r.title), el('p', { class: 'spec-line' }, specLine(design)),
      el('p', { class: 'route' }, productionRoute(design).name),
      el('p', { class: 'meta' }, `${r.client?.name ?? 'Client'} · ${date(r.createdAt)}${r.reference ? ' · reference photo' : ''}${r.offersFrom?.length ? ` · offers asked from ${countryList(r.offersFrom)}` : ''}`),
      extra, el('button', { type: 'button', class: 'btn small', onclick: () => openJob(ctx, r.id) }, 'Open the sheet')));
};
const offerNote = (r) => r.myQuote && el('p', {}, el('span', { class: 'badge badge--quoted' }, `Your offer: ${money(r.myQuote.price, r.myQuote.currency)}, ${r.myQuote.weeks} weeks`));

async function withList(ctx, head, retry, show) {
  ctx.root.replaceChildren(...head, loading('Fetching commissions…'));
  try {
    const list = await (await backend()).commissions.list();
    if (ctx.alive()) show(list);
  } catch (e) {
    if (ctx.alive()) ctx.root.replaceChildren(...head, failure(e, retry));
  }
}

export function drawOpen(ctx) {
  const head = pageHead('Watchmaker portal', 'Open commissions', 'Designs waiting for offers. Only the client sees yours.').filter(Boolean);
  return withList(ctx, head, () => drawOpen(ctx), (list) => {
    const all = list.filter((r) => r.status === 'open');
    const results = el('div', { class: 'order-list' });
    const count = el('p', { class: 'meta filter-count', role: 'status' });
    const apply = () => {
      const q = filters.text.toLowerCase();
      const shown = all.filter((r) => {
        const d = normalize(r.design);
        return METALS[filters.metal][1](d.caseMaterial) && (!filters.route || productionRoute(d).name === filters.route)
          && (!filters.shape || d.caseShape === filters.shape) && !(filters.unquoted && r.myQuote)
          && (!q || `${r.title} ${r.notes} ${specLine(d)}`.toLowerCase().includes(q));
      });
      count.textContent = `${shown.length} of ${all.length} open`;
      results.replaceChildren(...(shown.length ? shown.map((r) => jobRow(ctx, r, offerNote(r)))
        : [empty(all.length ? 'No commission matches these filters.' : 'No open commissions yet. New ones appear here.')]));
    };
    const select = (key, label, options) => {
      const node = el('select', { 'aria-label': label, onchange: (e) => { filters[key] = e.target.value; apply(); } }, options.map(([v, t]) => el('option', { value: v }, t)));
      node.value = filters[key];
      return node;
    };
    const bar = el('form', { class: 'filters', onsubmit: (e) => e.preventDefault() },
      el('input', { type: 'search', class: 'filter-search', 'aria-label': 'Search commissions', placeholder: 'Search by name, material or movement', value: filters.text, oninput: (e) => { filters.text = e.target.value; apply(); } }),
      select('metal', 'Material', Object.entries(METALS).map(([k, v]) => [k, v[0]])),
      select('route', 'Production route', [['', 'Any route'], ...ROUTES.map((r) => [r, r])]),
      select('shape', 'Case shape', [['', 'Any shape'], ...Object.entries(OPTIONS.caseShape)]),
      el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: filters.unquoted, onchange: (e) => { filters.unquoted = e.target.checked; apply(); } }), 'Not yet quoted'));
    // A watchmaker from before countries were asked for: clients who choose a country cannot find them yet.
    const where = !session.user?.country && el('p', { class: 'country-ask', role: 'note' }, 'Your country is not given. Clients who choose a country will not see you. ', el('a', { href: '#workshop' }, 'Add your country'));
    ctx.root.replaceChildren(...head, where || '', bar, count, results);
    apply();
  });
}

export function drawOrders(ctx) {
  const head = pageHead('Watchmaker portal', 'My orders', 'Commissions you won, and offers still waiting.').filter(Boolean);
  return withList(ctx, head, () => drawOrders(ctx), (list) => {
    const won = list.filter((r) => r.status !== 'open' && r.myQuote && r.myQuote.id === r.acceptedQuoteId);
    const waiting = list.filter((r) => r.status === 'open' && r.myQuote);
    const lost = list.filter((r) => r.status !== 'open' && r.myQuote && r.myQuote.id !== r.acceptedQuoteId);
    const group = (title, items, none, extra) => el('section', { class: 'order-group' }, el('h3', {}, title),
      items.length ? el('div', { class: 'order-list' }, items.map((r) => jobRow(ctx, r, extra(r)))) : empty(none));
    ctx.root.replaceChildren(...head,
      group('Won', won, 'No won orders yet.', (r) => el('p', {}, el('span', { class: `badge badge--${r.status}` }, stageName(r.status)))),
      group('Awaiting the client’s decision', waiting, 'No offers awaiting a decision.', offerNote),
      lost.length ? group('Went to another watchmaker', lost, '', offerNote) : '');
  });
}

// The next step a maker may take from each stage.
const ADVANCE = {
  awarded: ['drawing_sent', 'Mark the drawing as sent', 'Send the technical drawing to the client in the conversation and agree it there. Then mark it as sent, so the client can approve it.'],
  drawing_approved: ['in_production', 'Start production', 'The client has approved the drawing. Mark the start of production when you begin cutting.'],
  in_production: ['testing', 'Move to testing', 'When the watch is assembled, move it to testing.'],
  testing: ['delivered', 'Mark as delivered', 'When every test on the sheet has passed and the watch has been handed over, mark it as delivered.'],
};

const day = (offset) => { const d = new Date(Date.now() + offset * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function quoteForm(r, done) {
  const q = r.myQuote, status = statusLine();
  const terms = readTerms(q?.notes);
  const field = (label, node, wide, hint) => el('label', { class: wide ? 'wide' : '' }, el('span', { class: 'eyebrow' }, label), node, hint && el('span', { class: 'field-hint' }, hint));
  const options = (name, map, value) => { const n = el('select', { name }, Object.entries(map).map(([v, t]) => el('option', { value: v }, t))); n.value = value; return n; };
  const submit = el('button', { class: 'btn primary wide' }, q ? 'Replace my offer' : 'Send sealed offer');
  return el('form', {
    class: 'form quote-form', onsubmit: (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target));
      busyWhile(submit, status, async () => {
        const notes = writeTerms({ deposit: Number(data.deposit), revisions: Number(data.revisions), warranty: Number(data.warranty), validUntil: data.validUntil, notes: data.notes });
        await (await backend()).commissions.quote(r.id, { price: Number(data.price), currency: data.currency, weeks: Number(data.weeks), quality: data.quality, notes, confirmed: data.confirmed === 'on' });
        await done();
      });
    },
  },
  field('Price, all inclusive', el('input', { name: 'price', type: 'number', min: 1, max: 9999999, required: true, value: q?.price })),
  field('Currency', options('currency', { USD: 'USD', EUR: 'EUR', CHF: 'CHF', ILS: 'ILS' }, q?.currency ?? 'USD')),
  field('Lead time, weeks', el('input', { name: 'weeks', type: 'number', min: 1, max: 156, step: 1, required: true, value: q?.weeks })),
  field('Finishing grade you offer', options('quality', OPTIONS.quality, q?.quality ?? r.design.quality ?? 'fine')),
  field('Deposit you ask, %', el('input', { name: 'deposit', type: 'number', min: 0, max: 100, step: 1, required: true, value: terms.deposit ?? 30 })),
  field('Drawing revisions included', el('input', { name: 'revisions', type: 'number', min: 0, max: 20, step: 1, required: true, value: terms.revisions ?? 2 })),
  field('Warranty, months', el('input', { name: 'warranty', type: 'number', min: 0, max: 120, step: 1, required: true, value: terms.warranty ?? 24 })),
  field('Offer valid until', el('input', { name: 'validUntil', type: 'date', min: day(0), required: true, value: terms.validUntil && terms.validUntil >= day(0) ? terms.validUntil : day(30) })),
  field('Reservations and confirmations', el('textarea', { name: 'notes', class: 'plain-text', rows: 3, maxlength: 400 }, terms.notes ?? ''), true, 'Say what you would change, what you must verify first, and how you handle the open points on the sheet.'),
  el('label', { class: 'check wide' }, el('input', { type: 'checkbox', name: 'confirmed', required: true }), 'I have read the watchmaker’s sheet and can make this watch, or have written my reservations above'),
  el('p', { class: 'wide meta no-payment' }, 'No payment is taken here. The deposit and balance are agreed in writing with the client.'),
  submit, status);
}

export async function drawJob(ctx) {
  const id = selection.get().job;
  if (!id) return ctx.go('makers');
  const back = () => el('p', { class: 'back-links' }, el('a', { href: '#makers' }, '← Open commissions'), ' · ', el('a', { href: '#orders' }, 'My orders'));
  ctx.root.replaceChildren(back(), loading('Opening the specification…'));
  let talk = null;
  async function load(message = '') {
    try {
      const r = await (await backend()).commissions.get(id);
      if (ctx.alive()) show(r, message);
    } catch (e) {
      if (ctx.alive()) ctx.root.replaceChildren(back(), failure(e, () => load()));
    }
  }
  function show(r, message) {
    talk?.stop();
    const client = r.client?.name ?? 'the client';
    const won = r.status !== 'open' && r.myQuote && r.myQuote.id === r.acceptedQuoteId;
    const lost = r.status !== 'open' && !won;
    // A watchmaker may write only after making an offer, and not at all once the work went to someone else.
    talk = r.myQuote ? thread(ctx, {
      id: r.id, role: 'maker', title: `Conversation with ${client}`,
      closed: lost ? 'This commission went to another watchmaker, so this conversation is closed. Earlier messages stay readable.' : undefined,
    }) : null;
    const design = normalize(r.design), status = statusLine();
    status.textContent = message;
    const next = won && ADVANCE[r.status];
    let work;
    if (r.status === 'open') work = el('section', { class: 'job-quote' }, el('h3', {}, r.myQuote ? 'Your sealed offer' : 'Make a sealed offer'),
      r.myQuote ? [el('p', { class: 'meta' }, 'This is what the client sees. Sending the form again replaces it.'), offerFacts(r.myQuote)] : el('p', { class: 'meta' }, 'Only the client sees your offer. Other watchmakers never do.'),
      quoteForm(r, () => load('Your offer has been sent to the client.')));
    else if (won) work = el('section', { class: 'job-stage' }, el('h3', {}, 'Your order'),
      el('p', { class: 'meta' }, 'The client accepted this offer. No payment is taken here: agree payment in writing with the client.'),
      offerFacts(r.myQuote),
      next ? [el('p', { class: 'job-next' }, next[2]), confirmButton(next[1], 'Confirm', () => busyWhile(null, status, async () => { await (await backend()).commissions.advance(r.id, next[0]); await load(); }), 'btn primary')] : '');
    else work = el('section', { class: 'job-stage job-stage--lost' }, el('h3', {}, 'Not selected'),
      el('p', {}, 'The client chose another watchmaker for this commission. Your offer and the conversation are closed, and the client’s reference photo is no longer shown.'));

    ctx.root.replaceChildren(back(),
      ...pageHead('', r.title, `${r.client?.name ?? 'Client'} · commissioned ${date(r.createdAt)}${r.notes ? `. Client’s note: ${r.notes}` : ''}`).filter(Boolean),
      won ? milestones(r.status, 'maker') : '',
      status,
      el('div', { class: 'sheet job-sheet' },
        el('div', { class: 'sheet-art' }, svg(renderTop(design), 'portrait'), referenceFigure(r.reference)),
        el('div', {}, specList(design), checks(design),
          el('p', { class: 'eyebrow' }, `Route to production: ${productionRoute(design).name}`), el('p', { class: 'sub' }, productionRoute(design).note),
          el('details', {}, el('summary', {}, 'Manufacturing notes'), validate(design).filter((i) => i.level === 'info').map((i) => el('p', {}, i.message))),
          work)),
      sectionView(design),
      techSheet(design, { title: r.title, notes: r.notes, issued: r.createdAt, expanded: true, intro: 'The full build document for this commission, frozen when the client sent it out. Read it before you quote; print it for the bench.' }),
      talk?.node ?? el('p', { class: 'state state--empty thread-locked' }, lost ? 'This commission went to another watchmaker.' : 'Send your offer first, then you can write to the client.'));
  }
  await load();
}

export function drawWorkshop(ctx) {
  const u = session.user, demo = session.api?.mode === 'demo';
  ctx.root.replaceChildren(...pageHead('Workshop profile', u.workshop || u.name, 'Clients see your workshop name, your country and whether you are verified on every offer you send.').filter(Boolean),
    el('p', { class: 'workshop-id' }, el('span', { class: 'maker-country' }, countryName(u.country) || 'Country not given'),
      el('span', { class: `badge badge--${demo ? 'demo' : u.verified ? 'verified' : 'unverified'}` }, demo ? 'Demo watchmaker' : u.verified ? '✓ Verified' : 'Waiting to be verified')),
    u.country ? '' : el('p', { class: 'country-ask', role: 'note' }, 'Please add your country below. Clients choose where their offers come from.'),
    el('p', { class: 'sub verify-note' }, demo ? 'Demo only. Nobody checks watchmakers here, and clients are told so.' : u.verified
      ? 'Verified means Trait approved your workshop by hand before you could see designs or send offers. It is not a guarantee of any single piece of work.'
      : 'Trait approves each workshop by hand. Until yours is approved you cannot see commissions or client photos. Fill in your details below to help.'),
    el('section', { class: 'profile-card' }, el('h3', {}, 'Your details'),
      u.email && el('p', { class: 'meta' }, `Signed in as ${u.email}. The address cannot be changed here.`),
      profileForm(u, () => ctx.go('workshop'))),
    el('button', { type: 'button', class: 'btn small profile-signout', onclick: () => ctx.signOut() }, 'Sign out'));
}
