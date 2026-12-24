// The client journey: blank page or signature, words, three proposals, choose, refine, finalise.
import { CASE_MATERIALS, BEZELS, GEMS, OPTIONS, PRESETS, DEFAULT_DESIGN } from './catalog.js';
import { normalize, derive, validate, autofix } from './engine.js';
import { renderTop, renderSide } from './render.js';
import { createRequest, listRequests, addQuote, ownerView, acceptQuote } from './market.js';
import { buildPrompt, readReply, sketch, alternatives, applyLocks, productionRoute, PARTS, LOCKS } from './designer.js';

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false && c !== ''));
  return node;
};
const svg = (markup, cls) => { const n = el('div', { class: cls }); n.innerHTML = markup; return cls ? n : n.firstElementChild; };
const storage = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
};

// ---------- backend and designer: server, Claude in the page, or this browser alone ----------
let server = false, serverAI = false, sample = null;
const memory = storage.get('atelier.db', { requests: [] });
const local = (fn) => { const out = fn(memory); storage.set('atelier.db', memory); return out; };
async function http(path, { body, token, signal } = {}) {
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET', signal,
    headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { 'x-owner-token': token }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}
const market = {
  create: async (body) => (server ? http('api/requests', { body }) : local((db) => createRequest(db, body))),
  list: async () => (server ? http('api/requests') : listRequests(memory)),
  quote: async (id, body) => (server ? http(`api/requests/${id}/quotes`, { body }) : local((db) => addQuote(db, id, body))),
  mine: async (id, token) => (server ? http(`api/requests/${id}`, { token }) : ownerView(memory, id, token)),
  accept: async (id, token, quoteId) => (server ? http(`api/requests/${id}/accept`, { token, body: { quoteId } }) : local((db) => acceptQuote(db, id, token, quoteId))),
};

const ready = (async () => {
  const claude = window.claude?.use?.('sample').then((fn) => { sample = fn; }).catch(() => {});
  try {
    const health = await http('api/health');
    server = true;
    serverAI = health.ai;
  } catch { /* shared page or plain files: no server */ }
  if (!serverAI && claude) await Promise.race([claude, new Promise((r) => setTimeout(r, 4000))]);
})();

async function compose(brief, current, history, locks, signal) {
  await ready;
  if (serverAI) return http('api/design', { body: { prompt: brief, current, history, locks }, signal });
  if (sample) {
    try {
      const reply = await sample.json(buildPrompt({ brief, current, history, locks }), { cache: false, signal });
      return applyLocks(readReply(reply, current ?? normalize()), current, locks);
    } catch (e) {
      if (e.code === 'cancelled') throw e;
      if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(e.code)) sample = null;
      const why = e.code === 'rate_limited' ? 'Claude is at its usage limit' : 'Claude is unavailable';
      return { ...applyLocks(sketch({ brief, current }), current, locks), note: `${why}, so these come from the simple offline sketch reader.` };
    }
  }
  return { ...applyLocks(sketch({ brief, current }), current, locks), note: 'Offline sketch mode: this reader picks up materials, shapes, colours and styles only, not full sentences.' };
}

// ---------- journey state ----------
const fresh = () => ({ log: [], history: [], versions: [], at: -1, options: null, suggestions: [], locks: [] });
let journey = { ...fresh(), ...storage.get('atelier.journey', {}) };
const save = () => storage.set('atelier.journey', journey);
const current = () => journey.versions[journey.at]?.design ?? null;
let busy = null;

const PROMPTS = ['A thin rose gold dress watch with a midnight blue dial', 'A rectangular art-deco piece in yellow gold, hand-wound', 'A bronze diver with a green dial for weekends at sea'];

function say(who, text) { journey.log.push({ who, text }); journey.log = journey.log.slice(-40); }

function present(reply) {
  journey.options = reply.options.length ? reply.options : null;
  journey.suggestions = reply.suggestions;
  say('house', [reply.message, reply.note].filter(Boolean).join('\n\n'));
}

async function ask(brief) {
  if (busy) return;
  const mine = (busy = new AbortController());
  say('me', brief);
  drawStudio();
  try {
    const reply = await compose(brief, current(), journey.history, journey.locks, busy.signal);
    if (busy !== mine) return; // the client started over while we were drawing
    journey.history.push(brief);
    present(reply);
  } catch (e) {
    if (busy !== mine) return;
    say('house', e.code === 'cancelled' || e.name === 'AbortError' ? 'Stopped. Tell me when you are ready.' : 'I could not complete that. Your design is untouched; please try again.');
  }
  busy = null;
  save();
  drawStudio();
}

function keep(name, design) {
  journey.versions = [...journey.versions.slice(-19), { name, design }];
  journey.at = journey.versions.length - 1;
  journey.options = null;
  say('house', `${name} it is. Tell me what to change, reconsider a single detail, or finalise it.`);
  save();
  drawStudio();
}

const specLine = (d) => {
  const x = derive(d);
  return `${CASE_MATERIALS[d.caseMaterial].name} · ${OPTIONS.caseShape[d.caseShape]} ${d.caseDiameter} mm · ${x.caliber.name}`;
};

function proposals() {
  return el('div', {},
    el('div', { class: 'head' }, el('h2', {}, 'Choose a direction'), current() && el('button', { class: 'quiet', onclick: () => { journey.options = null; save(); drawStudio(); } }, 'Keep what I had')),
    el('div', { class: 'proposals' }, journey.options.map((o) => el('article', { class: 'proposal' },
      svg(renderTop(o.design)), el('h3', {}, o.name), el('p', {}, o.story), el('p', { class: 'spec-line' }, specLine(o.design)),
      el('p', { class: 'route' }, productionRoute(o.design).name),
      o.adjusted.length > 0 && el('details', { class: 'adjusted' }, el('summary', {}, 'Adjusted to be buildable'), o.adjusted.map((t) => el('p', {}, t))),
      el('button', { class: 'btn small', onclick: () => keep(o.name, o.design) }, 'Continue with this')))));
}

const facts = (d) => {
  const x = derive(d);
  return el('dl', { class: 'facts' }, [['Width', `${d.caseDiameter} mm`], ['Thickness', `${x.thickness} mm`], ['Lug to lug', `${x.lugToLug} mm`], ['Weight, est.', `${x.weight} g`], ['Jewels', x.caliber.jewels], ['Water', `${d.waterResistance} m`]]
    .map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, String(v)))));
};

function checks(d, onFix) {
  const issues = validate(d).filter((i) => i.level !== 'info');
  return el('ul', { class: 'issues' },
    !issues.some((i) => i.level === 'error') && el('li', { class: 'ok' }, '✓ No physical contradictions. Your maker confirms the final drawing.'),
    issues.map((i) => el('li', { class: i.level }, el('span', {}, i.message), i.fix && el('button', { class: 'chip', onclick: () => onFix(autofix({ ...d, ...i.fix }).design) }, i.fixLabel))));
}

function piece() {
  const version = journey.versions[journey.at], d = version.design;
  const reconsider = (part) => { present(applyLocks(alternatives(part, d), d, journey.locks)); save(); drawStudio(); };
  const lock = (part) => { journey.locks = journey.locks.includes(part) ? journey.locks.filter((l) => l !== part) : [...journey.locks, part]; save(); drawStudio(); };
  return el('div', {},
    el('div', { class: 'head' }, el('div', {}, el('p', { class: 'eyebrow' }, `Version ${journey.at + 1}`), el('h2', {}, version.name)),
      el('a', { class: 'btn gold', href: '#dossier' }, 'Finalise')),
    el('div', { class: 'piece' }, svg(renderTop(d), 'portrait'), el('div', {}, facts(d), checks(d, (next) => keep(version.name, next)))),
    el('div', { class: 'refine' }, el('p', { class: 'eyebrow' }, 'Reconsider a detail'), el('div', { class: 'chips' }, Object.keys(PARTS).map((p) => el('button', { class: 'chip', disabled: journey.locks.includes(p), onclick: () => reconsider(p) }, p))),
      el('div', { class: 'chips more' },
        el('button', { class: 'btn small', onclick: () => ask('Three subtle variations of this watch, keeping its character.') }, 'Subtle variations'),
        el('button', { class: 'btn small', onclick: () => ask('A bolder, more daring take on this watch.') }, 'Bolder take'))),
    el('div', { class: 'refine' }, el('p', { class: 'eyebrow' }, 'Lock what you love'), el('div', { class: 'chips' }, Object.keys(LOCKS).map((p) =>
      el('button', { class: 'chip lock', 'aria-pressed': String(journey.locks.includes(p)), onclick: () => lock(p) }, `${journey.locks.includes(p) ? '◆' : '◇'} ${p}`)))),
    journey.versions.length > 1 && el('div', { class: 'refine' }, el('p', { class: 'eyebrow' }, 'Your versions'), el('div', { class: 'versions' }, journey.versions.map((v, i) =>
      el('button', { 'aria-label': `Version ${i + 1}: ${v.name}`, 'aria-pressed': String(i === journey.at), onclick: () => { journey.at = i; save(); drawStudio(); } }, svg(renderTop(v.design, { crop: true })))))));
}

const blankMark = '<svg viewBox="-60 -60 120 120" aria-hidden="true" fill="none" stroke="#c8a96a" stroke-width=".5"><circle r="55"/><circle r="49" stroke-dasharray="1 4"/><circle r="34" opacity=".5"/><path d="M-60 0H60M0 -60V60" opacity=".35"/></svg>';

function drawStudio() {
  $('log').replaceChildren(...(journey.log.length ? journey.log : [{ who: 'house', text: 'Welcome. Tell me about the watch you have in mind: how it should feel, when you will wear it, a metal, a colour, a memory.' }])
    .map((m) => el('p', { class: `say ${m.who}` }, m.text)));
  $('log').scrollTop = $('log').scrollHeight;

  const chips = busy ? [] : journey.suggestions.length ? journey.suggestions : current() ? ['Make the case slimmer', 'A warmer metal', 'Something more vintage'] : PROMPTS;
  $('suggestions').replaceChildren(...chips.map((t) => el('button', { class: 'chip', type: 'button', onclick: () => ask(t) }, t)));
  $('send').disabled = Boolean(busy);
  $('stop').hidden = !busy;

  let body;
  if (busy) body = el('div', { class: 'blank thinking', role: 'status' }, svg(blankMark), el('p', {}, 'Drawing three directions…'));
  else if (journey.options) body = proposals();
  else if (current()) body = piece();
  else body = el('div', { class: 'blank' }, svg(blankMark), el('p', {}, 'A blank page. Your first words draw the first lines.'),
    journey.versions.length > 0 && el('button', { class: 'quiet', onclick: () => { journey.at = journey.versions.length - 1; save(); drawStudio(); } }, 'Return to your last design'));
  $('canvas').replaceChildren(body);
  $('canvas').scrollTop = 0;
}

// ---------- dossier, commissions, makers ----------
function specList(d) {
  const x = derive(d);
  const rows = [
    ['Movement', `${x.caliber.name}, ${x.caliber.type}, ${x.caliber.jewels} jewels${x.caliber.reserve ? `, ${x.caliber.reserve} h reserve` : ''}`],
    ['Case', `${OPTIONS.caseShape[d.caseShape]}, ${CASE_MATERIALS[d.caseMaterial].name}, ${d.caseDiameter} × ${x.caseLength} × ${x.thickness} mm`],
    ['Finish', `${OPTIONS.caseFinish[d.caseFinish]}, ${OPTIONS.coating[d.coating]}`],
    ['Sealing', `${d.waterResistance} m, ${OPTIONS.crown[d.crown]}, ${OPTIONS.caseback[d.caseback]}`],
    ['Crystal', `${OPTIONS.crystalShape[d.crystalShape]} ${OPTIONS.crystal[d.crystal].toLowerCase()}, ${x.crystalT} mm, ${OPTIONS.arCoating[d.arCoating]}`],
    ['Bezel', `${BEZELS[d.bezel].name}, ${OPTIONS.bezelColor[d.bezelColor]}${x.gemCount ? `, about ${x.gemCount} × ${d.gemSize} mm ${GEMS[d.gem].name.toLowerCase()}` : ''}`],
    ['Dial', `${OPTIONS.dialFinish[d.dialFinish]} ${d.dialColor}, ${OPTIONS.markers[d.markers]}, ${d.dateWindow ? 'date window' : 'no date window'}`],
    ['Hands', `${OPTIONS.handStyle[d.handStyle]}, ${OPTIONS.handColor[d.handColor]}, pinions ${x.caliber.hands}; ${OPTIONS.lume[d.lume]}`],
    ['Strap', `${OPTIONS.strap[d.strap]}, ${d.lugWidth} mm, ${d.strapColor}, for a ${d.wrist} cm wrist`],
    ['Grade', OPTIONS.quality[d.quality]],
    ...(d.engraving ? [['Engraving', d.engraving]] : []),
  ];
  return el('dl', { class: 'spec' }, rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
}

function drawDossier() {
  const version = journey.versions[journey.at];
  if (!version) { location.hash = 'studio'; return; }
  const d = version.design;
  const set = (patch) => { version.design = normalize({ ...d, ...patch }); save(); drawDossier(); };
  const status = el('p', { role: 'status', class: 'wide' });
  const field = (label, node, wide) => el('label', { class: wide ? 'wide' : '' }, el('span', { class: 'eyebrow' }, label), node);
  const pick = (key, map) => { const n = el('select', { onchange: (e) => set({ [key]: e.target.value }) }, Object.entries(map).map(([v, t]) => el('option', { value: v }, t))); n.value = d[key]; return n; };
  const form = el('form', {
    class: 'form', onsubmit: async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target));
      try {
        await ready;
        const made = await market.create({ design: version.design, title: version.name, notes: data.notes });
        storage.set('atelier.mine', [made, ...storage.get('atelier.mine', [])]);
        location.hash = 'commissions';
      } catch (err) { status.textContent = err.message; }
    },
  },
  field('Your wrist, cm', el('input', { type: 'number', min: 13, max: 23, step: 0.5, value: d.wrist, onchange: (e) => set({ wrist: e.target.value }) })),
  field('Finishing grade', pick('quality', OPTIONS.quality)),
  field('Caseback engraving', el('input', { maxlength: 40, value: d.engraving, onchange: (e) => set({ engraving: e.target.value }) }), true),
  field('Note to the maker (no personal details)', el('input', { name: 'notes', maxlength: 500 }), true),
  el('button', { class: 'btn gold wide', disabled: validate(d).some((i) => i.level === 'error') }, 'Invite makers to quote'), status);

  $('view-dossier').replaceChildren(
    el('p', { class: 'eyebrow' }, 'The dossier'), el('h2', {}, version.name), el('p', {}, el('a', { href: '#studio' }, '← Return to the studio')),
    el('div', { class: 'sheet' },
      el('div', {}, svg(renderTop(d), 'portrait'), svg(renderSide(d), 'section-view')),
      el('div', {}, specList(d), checks(d, set),
        el('p', { class: 'eyebrow' }, `Route to production: ${productionRoute(d).name}`), el('p', { class: 'sub' }, productionRoute(d).note),
        el('ol', { class: 'steps' }, ['Makers send sealed offers', 'You choose and place a deposit', 'You approve the technical drawing', 'Your watch is made', 'Pressure test and delivery'].map((t) => el('li', {}, t))),
        el('details', {}, el('summary', {}, 'Manufacturing notes'), validate(d).filter((i) => i.level === 'info').map((i) => el('p', {}, i.message)),
          el('p', {}, 'Dimensions are compiled from catalogue and secondary sources; the maker verifies them against current drawings before production.')),
        form)));
}

function quoteForm(request) {
  const status = el('p', { role: 'status', class: 'wide' });
  const input = (name, attrs) => el('input', { name, 'aria-label': attrs.placeholder, ...attrs });
  const options = (name, label, map) => el('select', { name, 'aria-label': label }, Object.entries(map).map(([v, t]) => el('option', { value: v }, t)));
  return el('form', {
    class: 'form', onsubmit: async (e) => {
      e.preventDefault();
      const form = e.target, data = Object.fromEntries(new FormData(form));
      try {
        await market.quote(request.id, { ...data, confirmed: data.confirmed === 'on' });
        form.reset();
        status.textContent = 'Your offer has been sent.';
      } catch (err) { status.textContent = err.message; }
    },
  },
  input('maker', { placeholder: 'Workshop name', maxlength: 60, required: true }),
  input('price', { placeholder: 'Price', type: 'number', min: 1, required: true }),
  input('weeks', { placeholder: 'Lead time in weeks', type: 'number', min: 1, max: 156, step: 1, required: true }),
  options('currency', 'Currency', { USD: 'USD', EUR: 'EUR', CHF: 'CHF', ILS: 'ILS' }),
  options('quality', 'Finishing grade', OPTIONS.quality),
  input('notes', { placeholder: 'Reservations and confirmations', maxlength: 500 }),
  el('label', { class: 'check wide' }, el('input', { type: 'checkbox', name: 'confirmed', required: true }), 'I have reviewed the specification and can make it, or have noted my reservations'),
  el('button', { class: 'btn wide' }, 'Send offer'), status);
}

const card = (request, ...extra) => el('article', { class: 'card' }, svg(renderTop(request.design)),
  el('div', {}, el('h3', {}, request.title), request.notes && el('p', {}, request.notes), specList(request.design), ...extra));

async function drawMarket(view) {
  const target = $(`view-${view}`);
  const title = view === 'makers'
    ? [el('p', { class: 'eyebrow' }, 'For makers'), el('h2', {}, 'Open commissions'), el('p', { class: 'sub' }, 'Prototype: maker accounts and verification are not built yet.')]
    : [el('p', { class: 'eyebrow' }, 'Your commissions'), el('h2', {}, 'Offers from makers'), el('p', { class: 'sub' }, 'Offers are sealed: only you see them.')];
  try {
    await ready;
    let cards = [];
    if (view === 'makers') cards = (await market.list()).filter((r) => r.status === 'open').map((r) => card(r, quoteForm(r)));
    else for (const { id, ownerToken } of storage.get('atelier.mine', [])) {
      const r = await market.mine(id, ownerToken).catch(() => null);
      if (!r) continue;
      const money = (q) => new Intl.NumberFormat('en-US', { style: 'currency', currency: q.currency, maximumFractionDigits: 0 }).format(q.price);
      cards.push(card(r, el('h3', {}, r.quotes.length ? 'Offers' : 'Awaiting offers'), ...[...r.quotes].sort((a, b) => a.currency.localeCompare(b.currency) || a.price - b.price).map((q) =>
        el('div', { class: 'offer' }, el('div', {}, el('strong', {}, `${q.maker} · ${money(q)}`), el('div', {}, `${q.weeks} weeks · ${OPTIONS.quality[q.quality]} grade`), q.notes && el('small', {}, q.notes)),
          r.status === 'open' ? el('button', { class: 'btn small', onclick: async () => { await market.accept(id, ownerToken, q.id); drawMarket(view); } }, 'Accept') : r.acceptedQuoteId === q.id && el('strong', {}, '✓ Accepted')))));
    }
    target.replaceChildren(...title, ...(cards.length ? cards : [el('p', {}, view === 'makers' ? 'No open commissions yet.' : 'No commissions yet. Finalise a design to invite offers.')]));
  } catch (err) {
    target.replaceChildren(...title, el('p', {}, err.message));
  }
}

// ---------- routing and events ----------
const VIEWS = ['home', 'studio', 'dossier', 'commissions', 'makers'];
function route() {
  const view = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
  for (const v of VIEWS) $(`view-${v}`).hidden = v !== view;
  document.querySelectorAll('nav a').forEach((a) => a.toggleAttribute('aria-current', a.hash === `#${view}`));
  if (view === 'studio') drawStudio();
  else if (view === 'dossier') drawDossier();
  else if (view !== 'home') drawMarket(view);
  scrollTo(0, 0);
}
const open = () => { if (location.hash === '#studio') route(); else location.hash = 'studio'; };
// A new journey clears the conversation; kept versions are never thrown away.
const reset = () => { busy?.abort(); busy = null; journey = { ...fresh(), versions: journey.versions }; save(); };

$('blank').addEventListener('click', () => { reset(); open(); });
$('to-signatures').addEventListener('click', (e) => { e.preventDefault(); $('signatures').scrollIntoView({ behavior: 'smooth' }); });
$('templates').replaceChildren(...Object.values(PRESETS).map((p) => {
  const design = autofix({ ...DEFAULT_DESIGN, ...p.patch }).design;
  return el('button', { class: 'tile', onclick: () => { reset(); keep(p.label, design); open(); } }, svg(renderTop(design)), el('strong', {}, p.label), el('span', {}, p.line));
}));
$('restart').addEventListener('click', () => { reset(); drawStudio(); });
$('stop').addEventListener('click', () => busy?.abort());
$('brief-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const brief = $('brief').value.trim();
  if (!brief || busy) return;
  $('brief').value = '';
  ask(brief);
});
$('brief').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('brief-form').requestSubmit(); } });

addEventListener('hashchange', route);
route();
ready.then(() => {
  if (server) return;
  $('notice').hidden = false;
  $('notice').textContent = 'Preview: commissions and offers stay in this browser and do not reach real makers yet.';
});
