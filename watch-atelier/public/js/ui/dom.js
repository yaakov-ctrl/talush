// Small DOM helpers. Every string reaches the page as a text node, never as markup.
export const $ = (id) => document.getElementById(id);

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false && c !== ''));
  return node;
}

/** For the markup produced by render.js and fixed marks only, never for user text. */
export function svg(markup, cls) {
  const node = el('div', { class: cls });
  node.innerHTML = markup;
  // The client's own words are never part of the markup: drawings carry them as code points, set here as text nodes.
  for (const t of node.querySelectorAll('[data-t]')) t.textContent = String.fromCodePoint(...t.getAttribute('data-t').split('-').map((h) => { const n = parseInt(h, 16); return n > 31 && n < 0x110000 ? n : 32; }));
  return cls ? node : node.firstElementChild;
}

export const storage = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; /* private mode or full */ } },
};

export const loading = (label = 'Loading…') => el('p', { class: 'state state--loading', role: 'status' }, label);
export const empty = (message, ...actions) => el('div', { class: 'state state--empty' }, el('p', {}, message), actions);
export const failure = (error, retry) => el('div', { class: 'state state--error', role: 'alert' },
  el('p', {}, error?.message || 'Something went wrong.'), retry && el('button', { type: 'button', class: 'btn small', onclick: retry }, 'Try again'));

/** A name set as a title: its last word in the house italic. Text nodes only. */
export function titled(name) {
  const words = String(name ?? '').trim().split(/\s+/);
  return words.length < 2 ? [words[0] ?? ''] : [`${words.slice(0, -1).join(' ')} `, el('em', {}, words.at(-1))];
}

/** A round swatch of a real colour with its name beneath; `on` draws the ring. `color` is a hex from the catalogue, or null for "any". */
export function swatch({ color, name, on = false, disabled = false, title, onclick }) {
  const dot = el('span', { class: `swatch-dot${color ? '' : ' swatch-dot--any'}`, 'aria-hidden': 'true' });
  if (color && /^#[0-9a-f]{3,8}$/i.test(color)) dot.style.setProperty('--c', color);
  return el('button', { type: 'button', class: 'swatch', 'aria-pressed': String(Boolean(on)), disabled, title: title ?? name, onclick }, dot, el('span', { class: 'swatch-name' }, name));
}
export const swatchRow = (label, swatches) => el('div', { class: 'swatch-row', role: 'group', 'aria-label': label }, el('span', { class: 'eyebrow' }, label), el('div', { class: 'swatches' }, swatches));

/** One title per page, and one short line under it where a first-time visitor needs it. (The first argument was a label above the title; pages no longer carry one.) */
export const pageHead = (_label, title, sub) => [el('h1', { class: 'page-title' }, title), sub && el('p', { class: 'sub' }, sub)];

export const statusLine = () => el('p', { class: 'form-status wide', role: 'status' });

/** Run an async action with the control disabled; errors are shown in the status line. */
export async function busyWhile(control, status, action) {
  if (control) control.disabled = true;
  if (status) { status.textContent = ''; status.classList.remove('form-status--error'); }
  try {
    await action();
  } catch (e) {
    if (status) { status.textContent = e.message || 'Something went wrong.'; status.classList.add('form-status--error'); }
  }
  if (control) control.disabled = false;
}

/** Two-step button in place of a confirm() dialog. */
export function confirmButton(label, confirmLabel, action, cls = 'btn small') {
  let armed = false, timer;
  const button = el('button', {
    type: 'button', class: `${cls} confirm-button`, onclick: async () => {
      clearTimeout(timer);
      if (!armed) {
        armed = true;
        button.textContent = confirmLabel;
        button.classList.add('confirm-button--armed');
        timer = setTimeout(reset, 6000);
        return;
      }
      button.disabled = true;
      await action();
      button.disabled = false;
      reset();
    },
  }, label);
  function reset() { armed = false; button.textContent = label; button.classList.remove('confirm-button--armed'); }
  return button;
}

export const money = (price, currency) => {
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(price); } catch { return `${price} ${currency ?? ''}`; }
};
export const date = (iso, withTime = false) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', withTime ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' });
};
