// Who a watchmaker is, as a client sees them (name, country, verified), and the client's choice of where offers come from.
import { COUNTRIES, REGIONS, MAX_REGIONS, countryName, countryList } from '../countries.js';
import { el } from './dom.js';
import { backend } from './session.js';

/** What "verified" means here, exactly as the system does it: a person at Trait approves each account by hand. */
export const VERIFIED_MEANS = 'A person at Trait looked at this workshop and approved it by hand before it could see designs or send offers. Until then it sees nothing. It is not a guarantee of their work: your payments are held by Trait for that.';
const DEMO_MEANS = 'Demo only. Nobody has checked this watchmaker.';
const WITHDRAWN_MEANS = 'Trait has not approved this watchmaker, or has withdrawn its approval. Their offer cannot be accepted.';

/** A country picker for forms. `value` is a code; the first option is empty. */
export function countrySelect({ name = 'country', value = '', required = false, onchange } = {}) {
  const node = el('select', { name, required, autocomplete: 'country-name', onchange },
    el('option', { value: '' }, 'Choose a country'), COUNTRIES.map(([code, label]) => el('option', { value: code }, label)));
  node.value = value || '';
  return node;
}

/** The mark beside a watchmaker's name. Tap or hover says what it means. `open`: nobody is checked (demo, testing). */
export function verifiedMark({ verified, open }) {
  const [label, means, kind] = open ? ['Demo watchmaker', DEMO_MEANS, 'demo'] : verified ? ['✓ Verified', VERIFIED_MEANS, 'verified'] : ['Not verified', WITHDRAWN_MEANS, 'unverified'];
  return el('details', { class: `verified verified--${kind}` }, el('summary', { title: means }, el('span', { class: `badge badge--${kind}` }, label)), el('p', { class: 'verified-means' }, means));
}

/** Country and the verified mark for whoever sent an offer. `q` is an offer as the client receives it. */
export function makerLine(q, open) {
  return el('div', { class: 'maker-id' }, el('span', { class: 'maker-country' }, countryName(q.makerCountry) || 'Country not given'),
    verifiedMark({ verified: q.makerVerified, open }));
}

/** "3 verified watchmakers in Switzerland and Japan." from the real counts. */
export function matchText(counts, codes) {
  const who = counts.open ? 'demo watchmaker' : 'verified watchmaker';
  const n = codes.length ? codes.reduce((sum, code) => sum + (counts.countries?.[code] ?? 0), 0) : counts.total ?? 0;
  const where = codes.length ? ` in ${countryList(codes)}` : '';
  if (!n) return { n, text: codes.length ? `No ${who}s${where} yet.` : `No ${who}s yet. Offers arrive as they join.` };
  return { n, text: `${n} ${who}${n === 1 ? '' : 's'}${where} can send you offers.` };
}

/**
 * "Offers from": Anywhere, or one or more countries. One row of choices; the full list sits behind "Other countries…".
 * @param {{value?:string[], onchange:(codes:string[]) => void|Promise<void>}} options `onchange` may refuse by throwing: the choice goes back.
 */
export function regionPicker({ value = [], onchange }) {
  let codes = value.filter((code) => countryName(code));
  let counts = null, more = false;
  const row = el('div', { class: 'chips region-chips' });
  const count = el('p', { class: 'meta region-count', role: 'status' });
  const node = el('div', { class: 'region wide', role: 'group', 'aria-label': 'Offers from' }, el('span', { class: 'eyebrow' }, 'Offers from'), row, count);

  async function choose(next) {
    const before = codes;
    codes = next.slice(0, MAX_REGIONS);
    more = false;
    draw();
    try { await onchange?.(codes); } catch (e) {
      codes = before;
      draw();
      count.textContent = e.message || 'That could not be changed. Please try again.';
    }
  }
  const chip = (label, on, onclick) => el('button', { type: 'button', class: 'chip lock', 'aria-pressed': String(on), onclick }, label);
  function draw() {
    const listed = [...REGIONS, ...codes.filter((code) => !REGIONS.includes(code))];
    const rest = COUNTRIES.filter(([code]) => !listed.includes(code));
    const other = more
      ? el('select', { class: 'region-other', 'aria-label': 'Other countries', onchange: (e) => { if (e.target.value) choose([...codes, e.target.value]); } },
        el('option', { value: '' }, 'Choose a country'), rest.map(([code, label]) => el('option', { value: code }, label)))
      : el('button', { type: 'button', class: 'chip region-more', onclick: () => { more = true; draw(); row.querySelector('select')?.focus(); } }, 'Other countries…');
    row.replaceChildren(chip('Anywhere', !codes.length, () => choose([])),
      ...listed.map((code) => chip(counts?.countries?.[code] ? `${countryName(code)} · ${counts.countries[code]}` : countryName(code), codes.includes(code), () => choose(codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code]))),
      other);
    if (!counts) { count.textContent = ''; return; }
    const { n, text } = matchText(counts, codes);
    count.replaceChildren(text, ...(!n && codes.length ? [' ', el('button', { type: 'button', class: 'quiet region-anywhere', onclick: () => choose([]) }, 'Ask anywhere')] : []));
  }
  draw();
  backend().then((api) => api.makerCounts()).then((c) => { counts = c; draw(); }).catch(() => { /* the choice works without the count */ });
  return node;
}
