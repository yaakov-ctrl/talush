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

export const pageHead = (eyebrow, title, sub) => [el('p', { class: 'eyebrow' }, eyebrow), el('h2', {}, title), sub && el('p', { class: 'sub' }, sub)];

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
