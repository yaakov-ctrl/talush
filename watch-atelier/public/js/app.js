import { CALIBERS, CASE_MATERIALS, WR, BEZELS, GEMS, OPTIONS, LUG_WIDTHS, GEM_SIZES, DIAL_COLORS, STRAP_COLORS, RANGES, PRESETS, DEFAULT_DESIGN } from './catalog.js';
import { normalize, derive, validate, autofix } from './engine.js';
import { renderTop, renderSide } from './render.js';
import { createRequest, listRequests, addQuote, ownerView, acceptQuote } from './market.js';

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
};
const storage = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
};

// ---------- backend: real server when present, otherwise this browser only ----------
let server = false;
const memory = storage.get('atelier.db', { requests: [] });
const local = (fn) => { const out = fn(memory); storage.set('atelier.db', memory); return out; };
async function http(path, { body, token } = {}) {
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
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

// ---------- designer ----------
let design = normalize(storage.get('atelier.design', DEFAULT_DESIGN));
let tab = 'movement';

const names = (map) => Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v.name ?? v.label ?? v]));
const select = (key, label, map, hint) => ({ key, label, type: 'select', map, hint });
const TABS = {
  movement: ['מנגנון', () => {
    const c = CALIBERS[design.caliber];
    const type = { quartz: 'קוורץ', automatic: 'אוטומטי', manual: 'ידני' }[c.type];
    return [
      { ...select('purpose', 'ייעוד', OPTIONS.purpose), wide: true },
      { ...select('caliber', 'קליבר', names(CALIBERS), `${c.note}. ${type}, ${c.jewels} ג׳ולס${c.vph ? `, ${c.vph.toLocaleString('he')} תנודות לשעה` : ''}${c.reserve ? `, רזרבה ${c.reserve} שעות` : ''}. ${c.movementD}×${c.height} מ״מ. מחוגים: ${c.hands}`), wide: true },
      select('quality', 'רמת גימור מבוקשת', OPTIONS.quality),
    ];
  }],
  case: ['קייס', () => [
    select('caseMaterial', 'חומר', names(CASE_MATERIALS)),
    { key: 'caseDiameter', label: `קוטר: ${design.caseDiameter} מ״מ`, type: 'range', range: RANGES.caseDiameter, hint: `מינימום למנגנון הזה: ${derive(design).minCaseD} מ״מ` },
    select('waterResistance', 'עמידות מים', Object.fromEntries(Object.entries(WR).map(([k, v]) => [k, v.label]))),
    select('lugLength', 'אוזניים', OPTIONS.lugLength),
    select('caseFinish', 'גימור', OPTIONS.caseFinish),
    select('coating', 'ציפוי', OPTIONS.coating),
    select('crown', 'כתר', OPTIONS.crown),
    select('caseback', 'גב', OPTIONS.caseback),
    select('crystal', 'זכוכית', OPTIONS.crystal),
    select('crystalShape', 'צורת זכוכית', OPTIONS.crystalShape),
    select('arCoating', 'ציפוי זכוכית', OPTIONS.arCoating),
    select('bezel', 'בזל', names(BEZELS)),
    select('bezelColor', 'צבע בזל', OPTIONS.bezelColor),
    select('gem', 'אבנים', names(GEMS)),
    ...(design.gem !== 'none' || design.bezel === 'gemset' ? [select('gemSize', 'קוטר אבן (מ״מ)', Object.fromEntries(GEM_SIZES.map((s) => [s, `${s}`])), `${derive(design).gemCount} אבנים בהיקף`)] : []),
    { key: 'engraving', label: 'חריטה בגב', type: 'text', wide: true },
  ]],
  dial: ['לוח ומחוגים', () => [
    { key: 'dialColor', label: 'צבע לוח', type: 'swatch', colors: DIAL_COLORS },
    select('dialFinish', 'גימור לוח', OPTIONS.dialFinish),
    select('markers', 'סמנים', OPTIONS.markers),
    select('lume', 'לום', OPTIONS.lume),
    select('handStyle', 'מחוגים', OPTIONS.handStyle),
    select('handColor', 'צבע מחוגים', OPTIONS.handColor),
    { key: 'dateWindow', label: 'חלון תאריך', type: 'check' },
  ]],
  strap: ['רצועה', () => [
    select('strap', 'סוג', OPTIONS.strap),
    select('lugWidth', 'רוחב (מ״מ)', Object.fromEntries(LUG_WIDTHS.map((w) => [w, `${w}`]))),
    { key: 'strapColor', label: 'צבע', type: 'swatch', colors: STRAP_COLORS },
    { key: 'wrist', label: `היקף פרק היד: ${design.wrist} ס״מ`, type: 'range', range: RANGES.wrist },
  ]],
  send: ['הזמנה', () => [
    { key: 'title', label: 'שם לשעון', type: 'free', wide: true },
    { key: 'notes', label: 'הערות ליצרן (בלי פרטים אישיים)', type: 'free', wide: true },
    { type: 'submit', wide: true },
  ]],
};
const free = { title: '', notes: '' };

function update(patch, rebuild = true) {
  design = normalize({ ...design, ...patch });
  storage.set('atelier.design', design);
  drawPreview();
  if (rebuild) drawControls();
}

function drawPreview() {
  const x = derive(design);
  $('top-view').innerHTML = renderTop(design); // renderer emits only catalog values
  $('side-view').innerHTML = renderSide(design);
  $('facts').replaceChildren(...[['עובי', `${x.thickness} מ״מ`], ['אוזן לאוזן', `${x.lugToLug} מ״מ`], ['משקל משוער', `${x.weight} ג׳`], ['ג׳ולס', `${x.caliber.jewels}`]]
    .map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v))));

  const issues = validate(design);
  const serious = issues.filter((i) => i.level !== 'info');
  const errors = issues.filter((i) => i.level === 'error');
  const row = (i) => el('div', { class: `issue ${i.level}` },
    el('span', {}, `${i.level === 'error' ? '✕' : '!'} ${i.message}`),
    i.fix && el('button', { class: 'chip', type: 'button', onclick: () => update(i.fix) }, i.fixLabel));
  $('health').replaceChildren(
    ...(errors.length ? [el('button', { class: 'btn', type: 'button', onclick: () => update(autofix(design).design) }, `לתקן את כל מה שבלתי אפשרי (${errors.length})`)]
      : [el('div', { class: 'issue ok' }, '✓ אין סתירות הנדסיות. היצרן מאשר את המפרט בהצעה.')]),
    ...serious.map(row),
    el('details', {}, el('summary', {}, 'הערות לייצור'), ...issues.filter((i) => i.level === 'info').map((i) => el('p', {}, i.message))),
  );
}

function control(f) {
  const id = `f-${f.key ?? f.type}`;
  const cls = `field${f.wide ? ' wide' : ''}`;
  if (f.type === 'submit') {
    const status = el('p', { role: 'status' });
    return el('div', { class: cls },
      el('button', {
        class: 'btn', type: 'button', onclick: async (e) => {
          e.target.disabled = true;
          try {
            const { id: requestId, ownerToken } = await market.create({ design, ...free });
            storage.set('atelier.mine', [{ id: requestId, ownerToken }, ...storage.get('atelier.mine', [])]);
            location.hash = 'mine';
          } catch (err) { status.textContent = err.message; }
          e.target.disabled = false;
        },
      }, 'לקבל הצעות מיצרנים'), status);
  }
  if (f.type === 'swatch') {
    return el('fieldset', { class: `${cls} wide` }, el('legend', {}, f.label), el('div', { class: 'swatches' }, ...f.colors.map((color) =>
      el('button', { type: 'button', style: `background:${color}`, 'aria-label': `${f.label} ${color}`, 'aria-pressed': String(design[f.key] === color), onclick: () => update({ [f.key]: color }) }))));
  }
  if (f.type === 'check') {
    return el('label', { class: `${cls} check` }, el('input', { id, type: 'checkbox', checked: design[f.key], onchange: (e) => update({ [f.key]: e.target.checked }) }), f.label);
  }
  let input;
  if (f.type === 'select') {
    input = el('select', { id, onchange: (e) => update({ [f.key]: e.target.value }) }, ...Object.entries(f.map).map(([v, label]) => el('option', { value: v }, label)));
    input.value = String(design[f.key]);
  } else if (f.type === 'range') {
    const [min, max, step] = f.range;
    input = el('input', {
      id, type: 'range', min, max, step, value: design[f.key],
      oninput: (e) => { update({ [f.key]: e.target.value }, false); e.target.previousElementSibling.textContent = f.label.replace(/[\d.]+/, design[f.key]); },
      onchange: () => drawControls(),
    });
  } else if (f.type === 'text') {
    input = el('input', { id, maxlength: 40, value: design[f.key], oninput: (e) => update({ [f.key]: e.target.value }, false) });
  } else {
    input = el('input', { id, maxlength: f.key === 'notes' ? 500 : 60, value: free[f.key], oninput: (e) => { free[f.key] = e.target.value; } });
  }
  return el('label', { class: cls, for: id }, el('span', {}, f.label), input, f.hint && el('small', {}, f.hint));
}

function drawControls() {
  const focused = document.activeElement?.id;
  $('tabs').replaceChildren(...Object.entries(TABS).map(([key, [label]]) =>
    el('button', { type: 'button', role: 'tab', 'aria-selected': String(key === tab), onclick: () => { tab = key; drawControls(); } }, label)));
  $('controls').replaceChildren(...TABS[tab][1]().map(control));
  if (focused) $(focused)?.focus();
}

// ---------- marketplace views ----------
const money = (q) => new Intl.NumberFormat('he-IL', { style: 'currency', currency: q.currency, maximumFractionDigits: 0 }).format(q.price);

function specList(d) {
  const x = derive(d);
  const rows = [
    ['מנגנון', `${x.caliber.name} (${x.caliber.jewels} ג׳ולס)`],
    ['קייס', `${CASE_MATERIALS[d.caseMaterial].name}, ${d.caseDiameter}×${x.thickness} מ״מ, אוזן לאוזן ${x.lugToLug}`],
    ['גימור קייס', `${OPTIONS.caseFinish[d.caseFinish]}, ${OPTIONS.coating[d.coating]}`],
    ['עמידות מים', `${d.waterResistance} מ׳, כתר ${OPTIONS.crown[d.crown]}, גב ${OPTIONS.caseback[d.caseback]}`],
    ['זכוכית', `${OPTIONS.crystal[d.crystal]} ${OPTIONS.crystalShape[d.crystalShape]} ${x.crystalT} מ״מ, ${OPTIONS.arCoating[d.arCoating]}`],
    ['בזל', `${BEZELS[d.bezel].name}, ${OPTIONS.bezelColor[d.bezelColor]}${x.gemCount ? `, ${x.gemCount}× ${GEMS[d.gem].name} ${d.gemSize} מ״מ` : ''}`],
    ['לוח', `${x.dialD} מ״מ, ${OPTIONS.dialFinish[d.dialFinish]}, ${d.dialColor}, ${OPTIONS.markers[d.markers]}, תאריך: ${d.dateWindow ? 'כן' : 'לא'}`],
    ['מחוגים ולום', `${OPTIONS.handStyle[d.handStyle]} ${OPTIONS.handColor[d.handColor]} (${x.caliber.hands}), ${OPTIONS.lume[d.lume]}`],
    ['רצועה', `${OPTIONS.strap[d.strap]} ${d.lugWidth} מ״מ, ${d.strapColor}, פרק יד ${d.wrist} ס״מ`],
    ['גימור מבוקש', OPTIONS.quality[d.quality]],
    ...(d.engraving ? [['חריטה', d.engraving]] : []),
  ];
  return el('dl', { class: 'spec' }, ...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
}

function card(request, ...extra) {
  const thumb = el('div', { class: 'thumb' });
  thumb.innerHTML = renderTop(request.design);
  return el('article', { class: 'card' }, thumb,
    el('div', {}, el('h3', {}, request.title), request.notes && el('p', {}, request.notes), specList(request.design), ...extra));
}

function quoteForm(request) {
  const status = el('p', { role: 'status', class: 'wide' });
  const field = (name, attrs) => el('input', { name, 'aria-label': attrs.placeholder, required: true, ...attrs });
  const options = (name, label, map) => el('select', { name, 'aria-label': label }, ...Object.entries(map).map(([v, t]) => el('option', { value: v }, t)));
  return el('form', {
    class: 'quote-form', onsubmit: async (e) => {
      e.preventDefault();
      const form = e.target;
      const data = Object.fromEntries(new FormData(form));
      try {
        await market.quote(request.id, { ...data, confirmed: data.confirmed === 'on' });
        form.reset();
        status.textContent = 'ההצעה נשלחה.';
      } catch (err) { status.textContent = err.message; }
    },
  },
  field('maker', { placeholder: 'שם הסדנה', maxlength: 60 }),
  field('price', { placeholder: 'מחיר', type: 'number', min: 1 }),
  field('weeks', { placeholder: 'שבועות ייצור', type: 'number', min: 1, max: 156, step: 1 }),
  options('currency', 'מטבע', { ILS: '₪', USD: '$', EUR: '€', CHF: 'CHF' }),
  options('quality', 'רמת גימור', OPTIONS.quality),
  el('input', { name: 'notes', placeholder: 'הסתייגויות ואישורים', 'aria-label': 'הסתייגויות ואישורים', maxlength: 500 }),
  el('label', { class: 'check wide' }, el('input', { type: 'checkbox', name: 'confirmed', required: true }), 'בדקתי את המפרט ואני יכול לייצר אותו (או פירטתי הסתייגויות)'),
  el('button', { class: 'btn wide' }, 'שליחת הצעה'),
  status);
}

async function drawMarket(view) {
  const target = $(view === 'mine' ? 'mine' : 'open');
  try {
    if (view === 'makers') {
      const open = (await market.list()).filter((r) => r.status === 'open');
      target.replaceChildren(...(open.length ? open.map((r) => card(r, quoteForm(r))) : [el('p', {}, 'אין כרגע בקשות פתוחות.')]));
      return;
    }
    const cards = [];
    for (const { id, ownerToken } of storage.get('atelier.mine', [])) {
      const r = await market.mine(id, ownerToken).catch(() => null);
      if (!r) continue;
      const quotes = [...r.quotes].sort((a, b) => a.currency.localeCompare(b.currency) || a.price - b.price);
      cards.push(card(r, el('h3', {}, `הצעות (${quotes.length})`), ...quotes.map((q) => el('div', { class: `quote${r.acceptedQuoteId === q.id ? ' chosen' : ''}` },
        el('div', {}, el('strong', {}, `${q.maker} · ${money(q)}`), el('div', {}, `${q.weeks} שבועות · גימור ${OPTIONS.quality[q.quality]}`), q.notes && el('small', {}, q.notes)),
        r.status === 'open' ? el('button', { class: 'btn', type: 'button', onclick: async () => { await market.accept(id, ownerToken, q.id); drawMarket('mine'); } }, 'בחירה') : r.acceptedQuoteId === q.id && el('strong', {}, '✓ נבחרה')))));
    }
    target.replaceChildren(...(cards.length ? cards : [el('p', {}, 'עדיין לא שלחתם בקשה. ', el('a', { href: '#design' }, 'לעיצוב'))]));
  } catch (err) {
    target.replaceChildren(el('p', {}, err.message));
  }
}

function route() {
  const view = ['mine', 'makers'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'design';
  for (const v of ['design', 'mine', 'makers']) $(`view-${v}`).hidden = v !== view;
  document.querySelectorAll('nav a').forEach((a) => a.toggleAttribute('aria-current', a.dataset.view === view));
  if (view !== 'design') drawMarket(view);
}

$('presets').replaceChildren(...Object.values(PRESETS).map((p) => el('button', { type: 'button', onclick: () => update(autofix({ ...design, ...p.patch }).design) }, p.label)));

$('ai').addEventListener('submit', async (e) => {
  e.preventDefault();
  const prompt = $('ai-prompt').value.trim();
  if (!prompt) return;
  const button = e.target.querySelector('button');
  button.disabled = true;
  $('ai-out').textContent = 'מעצב…';
  try {
    const out = await http('api/design', { body: { prompt, current: design } });
    update(out.design);
    $('ai-out').textContent = [out.explanation, ...out.corrections.map((c) => `תוקן: ${c}`)].join('\n');
  } catch (err) { $('ai-out').textContent = err.message; }
  button.disabled = false;
});

addEventListener('hashchange', route);
drawPreview();
drawControls();
try {
  const health = await http('api/health');
  server = true;
  $('ai').hidden = !health.ai;
} catch {
  $('mode').hidden = false;
  $('mode').textContent = 'מצב הדגמה: בלי שרת. בקשות והצעות נשמרות בדפדפן הזה בלבד ולא מגיעות ליצרנים, ועוזר ה-AI כבוי.';
}
route();
