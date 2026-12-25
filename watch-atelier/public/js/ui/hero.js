// The home page's showcase: a sentence types itself in the field and the watch it describes appears beside it.
// Each watch brings its own ground colour (picked once from the photograph and kept here). Clicking the watch opens it in the studio.
// It rests while the pointer or the keyboard is on the field or the watch, while the field holds words, and for visitors who prefer no motion.
import { $, el } from './dom.js';

const SHOW = [
  { id: 'lagoon-noon', say: 'A steel diver with an aqua dial', tint: '#BDEBE6' },
  { id: 'dress', say: 'Rose gold, ivory dial, blue hands', tint: '#FFD6C2' },
  { id: 'gilded-lift', say: 'A gold art-deco rectangle', tint: '#FBE391' },
  { id: 'pomegranate', say: 'Rose gold with a ring of rubies', tint: '#FFC4D4' },
  { id: 'open-lantern', say: 'Forged carbon, with the balance showing', tint: '#D9D4F5' },
  { id: 'field', say: 'A titanium field watch in green', tint: '#C5E8C8' },
];
const TYPE = 38, HOLD = 3400, WAIT = 500; // ms: per letter, per watch, before typing

/** @param {(id:string) => ({name:string, start:() => void})|undefined} find a starting watch by its id: its name, and the action that opens it in the studio */
export function mountHero(find) {
  for (const w of SHOW) w.name = find(w.id)?.name ?? '';
  const hero = $('hero'), show = $('hero-show'), open = $('hero-watch'), field = $('hero-brief'), dots = $('hero-dots'), name = $('hero-name');
  if (!hero || !show || !open) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const photos = [open.querySelector('img')];
  let at = 0, timer = 0, held = false;

  const photo = (i) => {
    if (!photos[i]) {
      const w = SHOW[i];
      photos[i] = el('img', { class: 'hero-photo', alt: '', width: 896, height: 1200, decoding: 'async', sizes: '(max-width: 900px) 78vw, 560px',
        srcset: `img/watches/flat/${w.id}-480.webp 480w, img/watches/flat/${w.id}-900.webp 896w`, src: `img/watches/flat/${w.id}-900.webp` });
      open.append(photos[i]);
    }
    return photos[i];
  };
  const reveal = (i) => {
    at = i;
    const w = SHOW[i], img = photo(i);
    const on = () => {
      photos.forEach((p, n) => p?.classList.toggle('is-on', n === i));
      hero.style.setProperty('--tint', w.tint);
    };
    if (img.complete) on(); else img.decode?.().then(on, on) ?? on();
    open.setAttribute('aria-label', `Start from ${w.name}: open it in the studio`);
    field.dataset.example = w.say; // drawn when the field is sent empty
    name.textContent = w.name;
    [...dots.children].forEach((d, n) => d.setAttribute('aria-pressed', String(n === i)));
  };
  /** Type the sentence in the field's hint, then show its watch. */
  const say = (i, then) => {
    const text = SHOW[i].say;
    let n = 0;
    photo(i); // fetched while the sentence is typed
    hero.classList.add('hero--typing');
    const step = () => {
      field.placeholder = text.slice(0, ++n);
      if (n < text.length) timer = setTimeout(step, TYPE);
      else { hero.classList.remove('hero--typing'); reveal(i); then?.(); }
    };
    field.placeholder = '';
    timer = setTimeout(step, WAIT);
  };
  const resting = () => held || still.matches || document.hidden || field.value !== '' || $('view-home').hidden;
  const next = () => { clearTimeout(timer); timer = setTimeout(() => { if (!resting()) say((at + 1) % SHOW.length, next); else next(); }, HOLD); };
  const jump = (i) => { clearTimeout(timer); hero.classList.remove('hero--typing'); field.placeholder = SHOW[i].say; reveal(i); next(); };

  dots.replaceChildren(...SHOW.map((w, i) => {
    const dot = el('button', { type: 'button', class: 'hero-dot', 'aria-label': w.name, 'aria-pressed': String(i === 0), title: w.name, onclick: () => jump(i) });
    dot.style.setProperty('--dot', w.tint);
    return dot;
  }));
  open.addEventListener('click', () => find(SHOW[at].id)?.start());
  const hold = (on) => () => { held = on; };
  for (const node of [open, $('hero-form'), dots]) {
    node.addEventListener('pointerenter', hold(true));
    node.addEventListener('pointerleave', hold(false));
    node.addEventListener('focusin', hold(true));
    node.addEventListener('focusout', hold(false));
  }
  field.placeholder = SHOW[0].say;
  reveal(0);
  next();
}
