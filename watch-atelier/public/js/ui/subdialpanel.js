// Small dials in the Dial panel: each one listed with what it shows, where it is and how large; opened (by a click on
// it in the drawing, or here) it offers what it shows, its place, its size, its colour, its ring, its hand, and Remove.
// "Add a small dial" and the classic layouts sit under the list. Every change goes through the engine: the movement
// that really drives the layout is chosen, the date window moves if it must, and what cannot fit is said, not drawn.
import { derive, normalize, autofix, validate } from '../engine.js';
import { SHOWS, SUBDIAL_FINISH, SUBDIAL_HANDS, SUBDIALS_MAX, ownList, writeSubdials, whereOf, listSay } from '../subdials.js';
import { settleSubdials } from '../subdialchat.js';
import { CALIBERS } from '../catalog.js';
import { el } from './dom.js';

const COLOURS = [['', 'As the dial'], ['#101114', 'Black'], ['#f3efe4', 'White'], ['#c8cacd', 'Silver'], ['#e8dcc0', 'Cream'], ['#1f3a6e', 'Blue'], ['#7a1f24', 'Burgundy'], ['#1f4a38', 'Green']];
const RINGS = [['', 'Polished metal'], ['none', 'None'], ['#d9b565', 'Gold'], ['#101114', 'Black'], ['#2456c8', 'Blue'], ['#d2232a', 'Red']];
const HANDS = [['', 'As the main hands'], ['#101114', 'Black'], ['#f3efe4', 'White'], ['#d2232a', 'Red'], ['#e8792b', 'Orange'], ['#2456c8', 'Blue'], ['#d9b565', 'Gold']];
const SPARE = [6, 9, 3, 12, 2, 4, 8, 10, 1, 5, 7, 11];

/** The change to the design that puts this list on the watch: the list, the movement that drives it, and what the engine had to move. */
export function subdialPatch(d, list) {
  const base = normalize(d), was = CALIBERS[base.caliber];
  const wish = settleSubdials({ ...base, subdials: list.length || was.subdials.length || was.moon || was.gauge ? writeSubdials(list) : '' });
  const plain = !list.length && !CALIBERS[wish.caliber].subdials.length ? normalize({ ...wish, subdials: '' }) : wish;
  const fixed = autofix(plain), made = fixed.design;
  const left = validate(made).filter((i) => i.level === 'error');
  const patch = Object.fromEntries(Object.keys(made).filter((k) => made[k] !== base[k]).map((k) => [k, made[k]]));
  const moved = [];
  if (made.caliber !== base.caliber) moved.push(`The movement becomes the ${CALIBERS[made.caliber].name}.`);
  if (derive(made).subdials.custom && !derive(base).subdials.custom) moved.push('No ready movement gives this layout: your watchmaker builds the gearing under the dial (thicker and dearer).');
  if (base.dateWindow && !made.dateWindow) moved.push('The date window goes.'); else if (made.datePosition !== base.datePosition && made.dateWindow) moved.push('The date window moves clear of it.');
  for (const i of fixed.applied) if (/^subdial-/.test(i.id) && i.id !== 'subdial-date') moved.push(i.message.split(/(?<=[.])\s/)[0]);
  return { patch, moved, refused: left.length > 0, reason: left[0]?.message ?? '', design: made };
}

export function subdialEntries(key, d, ctx) {
  if (key !== 'dial' || !ctx.onApply || ctx.walk || d.dialFinish === 'skeleton') return null;
  const x = derive(d), shown = x.subdials.list, list = ownList(d);
  const note = el('p', { class: 'panel-note', role: 'status' });
  const apply = (next, what) => {
    const c = subdialPatch(d, next);
    if (c.refused) { note.textContent = c.reason; note.classList.add('panel-note--no'); return; }
    if (!Object.keys(c.patch).length) { note.textContent = 'That is how it already is.'; return; }
    ctx.onApply(c.patch, what, c.moved);
  };
  const change = (i, patch, what) => apply(list.map((s, j) => (j === i ? { ...s, ...patch } : s)), what);
  const openId = [...(ctx.open ?? [])].find((o) => String(o).startsWith('sd:'));
  const openAt = openId ? Number(String(openId).slice(3)) : -1;
  const toggle = (i) => { for (const o of [...ctx.open]) if (String(o).startsWith('sd:')) ctx.open.delete(o); ctx.onOpen(`sd:${i}`, openAt !== i); };
  const pills = (label, options, now, pick, dots = false) => el('div', { class: 'free-row' }, el('p', { class: 'pick-sub' }, label),
    el('div', { class: 'pick-options', role: 'group', 'aria-label': label }, options.map(([value, name]) => {
      const b = el('button', { type: 'button', class: dots && /^#/.test(value) ? 'opt' : 'pill', 'aria-pressed': String(String(now) === String(value)), title: name, onclick: () => pick(value, name) },
        dots && /^#/.test(value) ? [el('span', { class: 'opt-dot', 'aria-hidden': 'true' }), el('span', {}, name)] : name);
      if (dots && /^#/.test(value)) b.querySelector('.opt-dot').style.setProperty('--c', value);
      return b;
    })));
  const one = (s, i) => {
    const open = openAt === i, p = shown[i] ?? s, name = `${SHOWS[s.shows].name} ${whereOf(s)}`;
    const free = (h) => !list.some((q, j) => j !== i && q.at === h);
    return el('div', { class: `ask-fold${open ? ' ask-fold--open' : ''}`, 'data-subdial': String(i) },
      el('button', { type: 'button', class: 'ask-head', 'aria-expanded': String(open), 'data-focus': `sd:${i}`, onclick: () => toggle(i) }, el('span', { class: 'ask-q' }, name), el('span', { class: 'ask-now' }, `${p.mm ?? ''} mm`)),
      open && el('div', { class: 'ask-body' },
        el('p', { class: 'panel-fact' }, `It ${SHOWS[s.shows].does}. ${p.driven === false ? 'No ready movement drives it here: your watchmaker builds the gearing.' : `Driven by the ${x.caliber.name}.`}`),
        pills('What it shows', Object.entries(SHOWS).map(([k, v]) => [k, v.name]), s.shows, (v, n) => change(i, { shows: v }, `Small dial ${whereOf(s)}: ${n.toLowerCase()}`)),
        pills('Where it sits', [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter((h) => free(h)).map((h) => [h, `At ${h}`]), s.at, (v) => change(i, { at: Number(v), x: 0, y: 0 }, `Small dial moved to ${v}`)),
        pills('Size', [['-', 'Smaller'], ['+', 'Bigger'], ['0', 'As large as fits']], '', (v) => change(i, { size: v === '0' ? 0 : Math.max(4, Math.round(((p.mm ?? 8) * (v === '+' ? 1.12 : 0.89)) * 10) / 10) }, `Small dial ${whereOf(s)}: ${v === '+' ? 'bigger' : v === '-' ? 'smaller' : 'as large as fits'}`)),
        pills('Colour', COLOURS, s.colour, (v, n) => change(i, { colour: v }, `Small dial ${whereOf(s)}: ${n.toLowerCase()}`), true),
        pills('Surface', Object.entries(SUBDIAL_FINISH), s.finish, (v, n) => change(i, { finish: v }, `Small dial ${whereOf(s)}: ${String(n).toLowerCase()}`)),
        pills('Ring round it', RINGS, s.ring, (v, n) => change(i, { ring: v }, `Small dial ring: ${n.toLowerCase()}`), true),
        pills('Hand colour', HANDS, s.hand, (v, n) => change(i, { hand: v }, `Small dial hand: ${n.toLowerCase()}`), true),
        pills('Hand shape', Object.entries(SUBDIAL_HANDS), s.handStyle, (v, n) => change(i, { handStyle: v }, `Small dial hand: ${String(n).toLowerCase()}`)),
        list.length > 1 && el('div', { class: 'free-row' }, el('button', { type: 'button', class: 'quiet', 'data-focus': `sd-all:${i}`, onclick: () => apply(list.map((q) => ({ ...q, colour: s.colour, finish: s.finish, ring: s.ring, print: s.print, hand: s.hand, handStyle: s.handStyle })), 'All small dials given the same look') }, 'Give the others the same look')),
        el('div', { class: 'free-row' }, el('button', { type: 'button', class: 'btn small', 'data-focus': `sd-off:${i}`, onclick: () => { ctx.open.delete(`sd:${i}`); apply(list.filter((_, j) => j !== i), `Small dial ${whereOf(s)} removed`); } }, 'Remove this small dial'))));
  };
  const add = () => {
    const at = SPARE.find((h) => !list.some((q) => q.at === h));
    const shows = ['seconds', 'minutes30', 'hours12', 'hours24', 'day', 'date'].find((k) => !list.some((q) => q.shows === k)) ?? 'decor';
    apply([...list, { ...(list[0] ? { colour: list[0].colour, finish: list[0].finish, ring: list[0].ring, hand: list[0].hand, handStyle: list[0].handStyle } : {}), shows, at }], `A small dial at ${at}: ${SHOWS[shows].name.toLowerCase()}`);
  };
  const layout = (entries, what) => apply(entries.map(([shows, at]) => ({ ...(list[0] ? { colour: list[0].colour, finish: list[0].finish, ring: list[0].ring, hand: list[0].hand, handStyle: list[0].handStyle } : {}), shows, at })), what);
  return el('div', { class: 'pick subdials', 'data-field': 'subdials' },
    el('p', { class: 'pick-head' }, el('b', {}, 'Small dials'), el('span', { class: 'pick-now' }, list.length ? listSay(list).split(':')[0] : 'None')),
    note,
    list.map(one),
    el('div', { class: 'pick-options' },
      list.length < SUBDIALS_MAX && el('button', { type: 'button', class: 'pill pill--card', 'data-focus': 'sd-add', onclick: add }, 'Add a small dial', el('span', { class: 'pill-note' }, 'Seconds, a counter, a second time zone, the day')),
      !list.length && el('button', { type: 'button', class: 'pill pill--card', 'data-focus': 'sd-three', onclick: () => layout([['minutes30', 3], ['hours12', 6], ['seconds', 9]], 'Three small dials, like a stopwatch') }, 'Three, like a stopwatch', el('span', { class: 'pill-note' }, 'Minutes at 3, hours at 6, seconds at 9')),
      !list.length && el('button', { type: 'button', class: 'pill pill--card', 'data-focus': 'sd-two', onclick: () => layout([['minutes30', 3], ['seconds', 9]], 'Two small dials, at 3 and 9') }, 'Two, at 3 and 9', el('span', { class: 'pill-note' }, 'Stopwatch minutes and running seconds')),
      list.length > 0 && el('button', { type: 'button', class: 'pill pill--card', 'data-focus': 'sd-none', onclick: () => apply([], 'Small dials removed') }, 'No small dials', el('span', { class: 'pill-note' }, 'A clean dial'))));
}
