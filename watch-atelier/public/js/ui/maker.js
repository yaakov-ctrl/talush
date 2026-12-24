// The watchmaker portal: open commissions, one job (spec sheet, offer, conversation, stages), orders and profile.
import { CASE_MATERIALS, OPTIONS } from '../catalog.js';
import { normalize, validate } from '../engine.js';
import { renderTop } from '../render.js';
import { productionRoute } from '../designer.js';
import { el, svg, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, money, date } from './dom.js';
import { backend, session, selection, signIn } from './session.js';
import { specList, specLine, checks, referenceFigure, sectionView } from './spec.js';
import { timeline, stageName } from './timeline.js';
import { thread } from './thread.js';

export function drawMakerWelcome(ctx) {
  ctx.root.replaceChildren(...pageHead('For watchmakers', 'Commissions, ready to quote', 'Clients arrive with a buildable specification. Send a sealed offer, talk privately, and move the piece through production.').filter(Boolean),
    el('div', { class: 'actions' },
      el('button', { type: 'button', class: 'btn gold', onclick: () => signIn('makers', 'maker') }, 'Watchmaker sign in'),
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
  return el('article', { class: 'order-row' }, svg(renderTop(design), 'order-row-art'),
    el('div', { class: 'order-row-body' }, el('h3', {}, r.title), el('p', { class: 'spec-line' }, specLine(design)),
      el('p', { class: 'route' }, productionRoute(design).name),
      el('p', { class: 'meta' }, `${r.client?.name ?? 'Client'} · ${date(r.createdAt)}${r.reference ? ' · reference photo' : ''}`),
      extra, el('button', { type: 'button', class: 'btn small', onclick: () => openJob(ctx, r.id) }, 'View specification')));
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
  const head = pageHead('Watchmaker portal', 'Open commissions', 'Your offers are sealed. Confirm every dimension against your own drawings before committing.').filter(Boolean);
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
      el('input', { type: 'search', class: 'filter-search', 'aria-label': 'Search commissions', placeholder: 'Search', value: filters.text, oninput: (e) => { filters.text = e.target.value; apply(); } }),
      select('metal', 'Material', Object.entries(METALS).map(([k, v]) => [k, v[0]])),
      select('route', 'Production route', [['', 'Any route'], ...ROUTES.map((r) => [r, r])]),
      select('shape', 'Case shape', [['', 'Any shape'], ...Object.entries(OPTIONS.caseShape)]),
      el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: filters.unquoted, onchange: (e) => { filters.unquoted = e.target.checked; apply(); } }), 'Not yet quoted'));
    ctx.root.replaceChildren(...head, bar, count, results);
    apply();
  });
}

export function drawOrders(ctx) {
  const head = pageHead('Watchmaker portal', 'My orders', 'Commissions you won, and offers awaiting a decision.').filter(Boolean);
  return withList(ctx, head, () => drawOrders(ctx), (list) => {
    const won = list.filter((r) => r.status !== 'open' && r.myQuote && r.myQuote.id === r.acceptedQuoteId);
    const waiting = list.filter((r) => r.status === 'open' && r.myQuote);
    const lost = list.filter((r) => r.status !== 'open' && r.myQuote && r.myQuote.id !== r.acceptedQuoteId);
    const group = (title, items, none, extra) => el('section', { class: 'order-group' }, el('h3', {}, title),
      items.length ? el('div', { class: 'order-list' }, items.map((r) => jobRow(ctx, r, extra(r)))) : empty(none));
    ctx.root.replaceChildren(...head,
      group('Won', won, 'No won orders yet.', (r) => el('p', {}, el('span', { class: `badge badge--${r.status}` }, stageName(r.status)))),
      group('Awaiting the client', waiting, 'No offers awaiting a decision.', offerNote),
      lost.length ? group('Not selected', lost, '', offerNote) : '');
  });
}

// The next step a maker may take from each stage.
const ADVANCE = {
  awarded: ['drawing_sent', 'Mark drawing as sent'],
  drawing_approved: ['in_production', 'Start production'],
  in_production: ['testing', 'Move to testing'],
  testing: ['delivered', 'Mark as delivered'],
};

function quoteForm(r, done) {
  const q = r.myQuote, status = statusLine();
  const field = (label, node, wide) => el('label', { class: wide ? 'wide' : '' }, el('span', { class: 'eyebrow' }, label), node);
  const options = (name, map, value) => { const n = el('select', { name }, Object.entries(map).map(([v, t]) => el('option', { value: v }, t))); n.value = value; return n; };
  const submit = el('button', { class: 'btn gold wide' }, q ? 'Replace offer' : 'Send offer');
  return el('form', {
    class: 'form quote-form', onsubmit: (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target));
      busyWhile(submit, status, async () => {
        await (await backend()).commissions.quote(r.id, { ...data, price: Number(data.price), weeks: Number(data.weeks), confirmed: data.confirmed === 'on' });
        await done();
      });
    },
  },
  field('Price', el('input', { name: 'price', type: 'number', min: 1, required: true, value: q?.price })),
  field('Currency', options('currency', { USD: 'USD', EUR: 'EUR', CHF: 'CHF', ILS: 'ILS' }, q?.currency ?? 'USD')),
  field('Lead time, weeks', el('input', { name: 'weeks', type: 'number', min: 1, max: 156, step: 1, required: true, value: q?.weeks })),
  field('Finishing grade', options('quality', OPTIONS.quality, q?.quality ?? r.design.quality ?? 'fine')),
  field('Reservations and confirmations', el('input', { name: 'notes', maxlength: 500, value: q?.notes }), true),
  el('label', { class: 'check wide' }, el('input', { type: 'checkbox', name: 'confirmed', required: true }), 'I have reviewed the specification and can make it, or have noted my reservations'),
  el('p', { class: 'wide meta no-payment' }, 'No payment is taken here.'),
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
    // A watchmaker may write only after making an offer.
    talk = r.myQuote ? thread(ctx, { id: r.id, role: 'maker', title: `Conversation with ${r.client?.name ?? 'the client'}` }) : null;
    const design = normalize(r.design), status = statusLine();
    status.textContent = message;
    const won = r.status !== 'open' && r.myQuote && r.myQuote.id === r.acceptedQuoteId;
    const next = won && ADVANCE[r.status];
    let work;
    if (r.status === 'open') work = el('section', { class: 'job-quote' }, el('h3', {}, r.myQuote ? 'Your offer' : 'Make an offer'),
      r.myQuote ? el('p', { class: 'meta' }, `Sent: ${money(r.myQuote.price, r.myQuote.currency)}, ${r.myQuote.weeks} weeks. Sending again replaces it.`) : '',
      quoteForm(r, () => load('Your offer has been sent.')));
    else if (won) work = el('section', { class: 'job-stage' }, el('h3', {}, 'Your order'),
      el('p', {}, `Accepted at ${money(r.myQuote.price, r.myQuote.currency)}, ${r.myQuote.weeks} weeks.`),
      r.status === 'drawing_sent' ? el('p', { role: 'status' }, 'Waiting for the client to approve the drawing.') : '',
      r.status === 'awarded' ? el('p', {}, 'Send the technical drawing and agree it in the conversation, then mark it as sent.') : '',
      next ? confirmButton(next[1], 'Confirm', () => busyWhile(null, status, async () => { await (await backend()).commissions.advance(r.id, next[0]); await load(); }), 'btn gold') : '');
    else work = el('p', { class: 'state state--empty' }, 'This commission went to another maker.');

    ctx.root.replaceChildren(back(),
      ...pageHead(`${r.client?.name ?? 'Client'} · ${date(r.createdAt)}`, r.title, r.notes || null).filter(Boolean),
      won ? timeline(r.status) : '',
      status,
      el('div', { class: 'sheet job-sheet' },
        el('div', { class: 'sheet-art' }, svg(renderTop(design), 'portrait'), referenceFigure(r.reference)),
        el('div', {}, specList(design), checks(design),
          el('p', { class: 'eyebrow' }, `Route to production: ${productionRoute(design).name}`), el('p', { class: 'sub' }, productionRoute(design).note),
          el('details', {}, el('summary', {}, 'Manufacturing notes'), validate(design).filter((i) => i.level === 'info').map((i) => el('p', {}, i.message))),
          work)),
      sectionView(design),
      talk?.node ?? el('p', { class: 'state state--empty thread-locked' }, 'Send your offer first, then you can write to the client.'));
  }
  await load();
}

export function drawWorkshop(ctx) {
  const u = session.user;
  ctx.root.replaceChildren(...pageHead('Workshop profile', u.workshop || u.name, null).filter(Boolean),
    el('p', {}, el('span', { class: `badge badge--${u.verified ? 'verified' : 'unverified'}` }, u.verified ? 'Verified workshop' : 'Not yet verified')),
    el('dl', { class: 'spec profile' }, [['Name', u.name], ['Workshop', u.workshop], ['Country', u.country], ['About', u.bio], ['Email', u.email]]
      .filter(([k, v]) => v || k !== 'Email').flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v || 'Not given')])),
    el('button', { type: 'button', class: 'btn small', onclick: () => ctx.signOut() }, 'Sign out'));
}
