// Deep zoom for a watch picture: wheel and pinch towards the pointer, drag to pan, double-click, buttons, keys, full screen.
// A plain click or tap (not a drag, not half of a double click) is reported to `onPick`, so parts of the drawing can be chosen.
// A vector drawing is zoomed through its viewBox, so it is redrawn sharp at every scale; a photograph is scaled as a picture.
import { el } from './dom.js';

export const ZOOM_MIN = 1, ZOOM_MAX = 12, ZOOM_CLOSE = 2.5;
const STEP = 1.5, PAN_STEP = 60, FOCUS_MAX = 5;
const CLICK_WAIT = 230, TAP_WAIT = 330; // how long a click waits to learn it is not a double click
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** A zoom level and position that outlives redraws: `k` times life size, `x`/`y` the picture's shift from centre as a share of the stage. */
export const zoomState = () => ({ k: 1, x: 0, y: 0 });
export const resetZoom = (state) => Object.assign(state, zoomState());

const peers = new WeakMap(); // every stage showing the same state, so the page and the full-screen view agree
let full = null; // the open full-screen view: { dialog, key, show(content) }

/** When the picture changes while it is open full screen, show the new one there too. */
export function refreshFull(key, content) {
  if (full?.key === key) full.show(content());
}
export function closeFull(key) {
  if (full && (!key || full.key === key)) full.dialog.close();
}
/** Bring a region of a vector drawing ([x0, y0, x1, y1] in its own units) to the middle, filling `fill` of the stage. */
export function zoomToBox(state, box, fill = 0.6) {
  for (const peer of peers.get(state) ?? []) if (peer.box.isConnected && peer.focus) return peer.focus(box, fill);
  return false;
}

/**
 * Wrap a picture so it can be zoomed.
 * @param {Element} content an inline <svg> (or a box holding one), or an <img>
 * @param {{state:object, label:string, key?:string, again?:() => Element, inFull?:boolean, onChange?:() => void, onPick?:(target:Element|null, at:{x:number, y:number, touch:boolean, soon:boolean}) => void}} options
 *   `onPick` hears a plain click twice: at once with `soon: true` (to show what was hit), and again once it is certain no double click follows.
 *   `again` makes a fresh copy of the picture for the full-screen view; without it there is no full-screen button.
 * @returns {Element} the zoomable stage
 */
export function zoomView(content, { state, label, key = label, again = null, inFull = false, onChange = null, onPick = null }) {
  const picture = content.matches?.('svg, img') ? content : content.querySelector('svg, img');
  const vector = picture?.tagName.toLowerCase() === 'svg';
  const base = vector ? (picture.getAttribute('viewBox') ?? '0 0 100 100').trim().split(/[\s,]+/).map(Number) : null;
  const pane = el('div', { class: 'zoom-pane' }, content);
  const percent = el('output', { class: 'zoom-level', 'aria-live': 'polite', title: 'How far in you are' });
  const button = (text, name, title, act) => el('button', { type: 'button', class: `zoom-button zoom-button--${name}`, title, 'aria-label': title, onclick: (e) => { e.stopPropagation(); act(); box.focus({ preventScroll: true }); } }, text);
  const out = button('−', 'out', 'Zoom out', () => zoomBy(1 / STEP));
  const into = button('+', 'in', 'Zoom in', () => zoomBy(STEP));
  const reset = button('Reset', 'reset', 'Show the whole watch again', () => set(1, 0, 0));
  const bar = el('div', { class: 'zoom-bar', role: 'group', 'aria-label': 'Zoom' }, out, percent, into, reset,
    inFull ? button('Close', 'close', 'Close the full screen view (Esc)', () => closeFull())
      : again && button('Full screen', 'full', 'Open the watch over the whole window', () => openFull()));
  const box = el('div', { class: `zoom${inFull ? ' zoom--full' : ''}`, tabindex: 0, role: 'group', 'aria-label': `${label}. Zoom with the plus and minus keys, move with the arrow keys, 0 shows the whole watch.` }, pane, bar);

  const size = () => { const r = pane.getBoundingClientRect(); return [r.width || 1, r.height || 1]; };
  function apply() {
    const [W, H] = size();
    state.k = clamp(Number(state.k) || 1, ZOOM_MIN, ZOOM_MAX);
    const lim = (state.k - 1) / 2; // the picture never leaves the stage
    state.x = clamp(Number(state.x) || 0, -lim, lim);
    state.y = clamp(Number(state.y) || 0, -lim, lim);
    const { k } = state, px = state.x * W, py = state.y * H;
    if (vector) {
      const [bx, by, bw, bh] = base, s = Math.min(W / bw, H / bh) * k;
      const w = W / s, h = H / s;
      picture.setAttribute('viewBox', [bx + bw / 2 - px / s - w / 2, by + bh / 2 - py / s - h / 2, w, h].map((n) => +n.toFixed(4)).join(' '));
    } else if (picture) {
      picture.style.transform = k === 1 ? '' : `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) scale(${k.toFixed(4)})`;
      picture.style.setProperty('--zoom', k.toFixed(3)); // captions inside a drawing keep their size on screen (.art-caption)
    }
    if (picture) picture.style.setProperty('--zoom', k.toFixed(3)); // a drawing zoomed by its viewBox, too
    const zoomed = k > 1.001;
    box.classList.toggle('zoom--in', zoomed);
    pane.style.touchAction = zoomed || inFull ? 'none' : 'pan-y';
    percent.textContent = `${Math.round(k * 100)}%`;
    out.disabled = !zoomed;
    reset.disabled = !zoomed;
    into.disabled = k >= ZOOM_MAX - 0.001;
  }
  function set(k, x, y) {
    Object.assign(state, { k, x, y });
    for (const peer of peers.get(state)) { if (peer === apply || peer.box.isConnected) peer(); else peers.get(state).delete(peer); }
    onChange?.();
  }
  /** Zoom by `factor`, keeping the point at `at` (pixels from the stage's centre) under the pointer. */
  function zoomBy(factor, at = [0, 0]) {
    const [W, H] = size(), k = clamp(state.k * factor, ZOOM_MIN, ZOOM_MAX), r = k / state.k;
    if (r === 1) return false;
    set(k, (at[0] - (at[0] - state.x * W) * r) / W, (at[1] - (at[1] - state.y * H) * r) / H);
    return true;
  }
  function focus([x0, y0, x1, y1], fill) {
    if (!vector) return false;
    const [W, H] = size(), [bx, by, bw, bh] = base, s0 = Math.min(W / bw, H / bh);
    const k = clamp(fill * Math.min(W / ((x1 - x0) * s0), H / ((y1 - y0) * s0)), ZOOM_MIN, FOCUS_MAX), s = s0 * k;
    set(k, -((x0 + x1) / 2 - (bx + bw / 2)) * s / W, -((y0 + y1) / 2 - (by + bh / 2)) * s / H);
    return true;
  }
  const fromCentre = (e) => { const r = pane.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
  const toggleClose = (at) => { if (state.k > 1.001) set(1, 0, 0); else zoomBy(ZOOM_CLOSE, at); };

  // wheel: with ctrl or cmd (a trackpad pinch arrives that way), once the watch has been clicked, when already zoomed, or full screen
  pane.addEventListener('wheel', (e) => {
    const armed = e.ctrlKey || e.metaKey || inFull || state.k > 1.001 || box.contains(document.activeElement);
    if (!armed) return; // the page scrolls
    const moved = zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), fromCentre(e));
    if (moved || e.ctrlKey || e.metaKey || inFull || state.k > 1.001) e.preventDefault(); // at life size, scrolling out lets the page move on
  }, { passive: false });

  // pointers: drag to pan when zoomed, two fingers to pinch, double tap for a close look
  const touches = new Map();
  let pinch = 0, dragged = false, lastTap = null, lastPointer = 'mouse', downAt = null, picking = 0;
  const pick = (e, wait) => {
    if (!onPick) return;
    const at = { x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse' };
    const target = () => document.elementFromPoint(at.x, at.y);
    clearTimeout(picking);
    onPick(target(), { ...at, soon: true });
    picking = setTimeout(() => { if (box.isConnected) onPick(target(), { ...at, soon: false }); }, wait);
  };
  pane.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    lastPointer = e.pointerType;
    dragged = false;
    downAt = [e.clientX, e.clientY];
    if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); }
    if (state.k > 1.001 || touches.size === 2) { try { pane.setPointerCapture(e.pointerId); } catch { /* gone */ } }
    if (state.k > 1.001) box.classList.add('zoom--dragging');
  });
  pane.addEventListener('pointermove', (e) => {
    const was = touches.get(e.pointerId);
    if (!was) return;
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) dragged = true; // a drag is never a click, zoomed or not
    const [W, H] = size();
    if (touches.size === 2 && pinch) {
      const [a, b] = [...touches.values()], dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const r = pane.getBoundingClientRect();
      zoomBy(dist / pinch, [(a[0] + b[0]) / 2 - r.left - W / 2, (a[1] + b[1]) / 2 - r.top - H / 2]);
      pinch = dist;
      dragged = true;
    } else if (touches.size === 1 && state.k > 1.001) {
      const dx = e.clientX - was[0], dy = e.clientY - was[1];
      if (Math.abs(dx) + Math.abs(dy) > 0) { dragged = dragged || Math.abs(dx) + Math.abs(dy) > 2; set(state.k, state.x + dx / W, state.y + dy / H); }
    }
  });
  const lift = (e) => {
    if (!touches.delete(e.pointerId)) return;
    if (touches.size < 2) pinch = 0;
    if (!touches.size) box.classList.remove('zoom--dragging');
    if (e.type !== 'pointerup' || dragged || touches.size) return;
    if (e.pointerType === 'mouse') return pick(e, CLICK_WAIT);
    const now = [e.clientX, e.clientY, e.timeStamp];
    if (lastTap && now[2] - lastTap[2] < 320 && Math.hypot(now[0] - lastTap[0], now[1] - lastTap[1]) < 30) { lastTap = null; clearTimeout(picking); toggleClose(fromCentre(e)); } else { lastTap = now; pick(e, TAP_WAIT); }
  };
  pane.addEventListener('pointerup', lift);
  pane.addEventListener('pointercancel', lift);
  pane.addEventListener('dblclick', (e) => { if (e.detail && !dragged && lastPointer === 'mouse') { e.preventDefault(); clearTimeout(picking); toggleClose(fromCentre(e)); } });
  box.addEventListener('mousedown', (e) => { if (e.detail > 1) e.preventDefault(); }); // a double click must not select the page's text

  box.addEventListener('keydown', (e) => {
    if (e.target !== box || e.ctrlKey || e.metaKey || e.altKey) return;
    const [W, H] = size();
    const pan = { ArrowLeft: [PAN_STEP, 0], ArrowRight: [-PAN_STEP, 0], ArrowUp: [0, PAN_STEP], ArrowDown: [0, -PAN_STEP] }[e.key];
    if (e.key === '+' || e.key === '=') zoomBy(STEP);
    else if (e.key === '-' || e.key === '_') zoomBy(1 / STEP);
    else if (e.key === '0') set(1, 0, 0);
    else if (pan && state.k > 1.001) set(state.k, state.x + pan[0] / W, state.y + pan[1] / H);
    else return;
    e.preventDefault();
  });

  function openFull() {
    closeFull();
    const dialog = el('dialog', { class: 'zoom-dialog', 'aria-label': `${label}, full screen` });
    const show = (fresh) => {
      const view = zoomView(fresh, { state, label, key, inFull: true, onChange });
      dialog.replaceChildren(view, el('p', { class: 'zoom-hint' }, 'Scroll or pinch to zoom, drag to move, double-click for a close look. Esc closes.'));
      view.focus({ preventScroll: true });
    };
    dialog.addEventListener('close', () => { full = null; dialog.remove(); if (box.isConnected) box.focus({ preventScroll: true }); });
    document.body.append(dialog);
    full = { dialog, key, show };
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    show(again());
  }

  apply.box = box;
  apply.focus = focus;
  if (!peers.has(state)) peers.set(state, new Set());
  peers.get(state).add(apply);
  if (typeof ResizeObserver === 'function') new ResizeObserver(apply).observe(pane);
  apply();
  return box;
}
