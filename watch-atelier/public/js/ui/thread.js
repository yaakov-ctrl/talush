// One private conversation per commission and maker: words, photos, and a line for every change of state.
import { el, loading, failure, statusLine, busyWhile, date } from './dom.js';
import { backend } from './session.js';
import { photoPicker, photoRow } from './order.js';

const WHO = { maker: 'Watchmaker', client: 'Client', owner: 'Trait' };
export const STAY_HERE = 'Keep payment and contact on Trait. Money paid anywhere else is not held or protected.';
const HID = 'Trait hid contact details in this message. Keeping contact here is what protects you both.';
const OUTSIDE = 'This message mentions paying outside Trait. Money paid elsewhere is not held or protected.';

/**
 * @param {{id:string, makerId?:string, role:'client'|'maker'|'owner', title:string, closed?:string, who?:Node, unread?:number,
 *   messages?:object[], onNew?:() => void}} options
 * `makerId` is passed by clients only. `closed` is the reason no new message can be sent; earlier ones stay readable.
 * `who` is an optional node shown under the title. `unread`: how many of the newest messages the reader has not seen.
 * `messages`: a fixed list to show (Trait reading a record) instead of fetching. `onNew`: called when the other side has written.
 */
export function thread(ctx, { id, makerId, role, title, closed, who, unread = 0, messages: fixed, onNew }) {
  const list = el('div', { class: 'thread-log', 'aria-live': 'polite' }, loading('Opening the conversation…'));
  const status = statusLine();
  const badge = unread > 0 && el('span', { class: 'badge badge--new' }, `${unread} new`);
  const input = el('textarea', { class: 'thread-input', rows: 2, maxlength: 2000, 'aria-label': 'Your message', placeholder: 'Write a message…' });
  const send = el('button', { class: 'btn small' }, 'Send');
  const photos = photoPicker(undefined, 'Add photo');
  let seen = null, stopped = false, timer, fresh = unread, count = null;
  const stop = () => { stopped = true; clearInterval(timer); };

  const line = (m) => {
    if (m.from === 'system') return el('p', { class: 'message message--system' }, el('span', {}, m.text), el('span', { class: 'message-meta' }, date(m.createdAt, true)));
    return el('div', { class: `message message--${m.from === role ? 'mine' : 'theirs'}${m.from === 'owner' ? ' message--trait' : ''}` },
      m.text && el('p', { class: 'message-text' }, m.text), photoRow(m.photos),
      m.flag && el('p', { class: 'message-flag', role: 'note' }, m.flag === 'contact' ? HID : OUTSIDE),
      m.original && el('p', { class: 'message-flag', role: 'note' }, `Original, seen by Trait only: ${m.original}`),
      el('p', { class: 'message-meta' }, `${m.from === role ? 'You' : WHO[m.from] ?? 'Trait'} · ${date(m.createdAt, true)}`));
  };

  function show(messages) {
    const key = JSON.stringify(messages);
    if (key === seen) return;
    const first = seen === null;
    seen = key;
    // On opening, a "New" line sits above what the reader has not seen yet.
    const others = messages.map((m, i) => (m.from !== role && m.from !== 'system' ? i : -1)).filter((i) => i >= 0);
    const mark = first && fresh > 0 ? others.at(-fresh) ?? others[0] : -1;
    list.replaceChildren(...(messages.length ? messages.flatMap((m, i) => (i === mark ? [el('p', { class: 'message-new', role: 'separator' }, 'New'), line(m)] : [line(m)]))
      : [el('p', { class: 'state state--empty' }, closed ? 'No messages were exchanged.' : 'No messages yet. Say hello.')]));
    list.scrollTop = list.scrollHeight;
    if (count !== null && messages.length > count && messages.at(-1).from !== role) onNew?.();
    count = messages.length;
  }

  async function refresh() {
    try {
      const api = await backend();
      const messages = await api.commissions.messages(id, ...(makerId ? [makerId] : []));
      if (stopped || !ctx.alive()) return;
      const changed = JSON.stringify(messages) !== seen;
      show(messages);
      if (changed && messages.some((m) => m.from !== role && m.from !== 'system')) api.orders.read(id, makerId).then(() => setTimeout(() => badge?.remove?.(), 4000)).catch(() => { /* the mark is kept next time */ });
    } catch (e) {
      if (stopped || !ctx.alive() || seen !== null) return; // a failed background refresh keeps what is shown
      list.replaceChildren(failure(e, refresh));
    }
  }

  const form = el('form', {
    class: 'thread-form', onsubmit: (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text && !photos.ids().length) return;
      busyWhile(send, status, async () => {
        if (photos.busy()) throw new Error('A photo is still being added. Please wait a moment.');
        await (await backend()).commissions.send(id, text, makerId || undefined, photos.ids());
        input.value = '';
        photos.clear();
        fresh = 0;
        badge?.remove?.();
        await refresh();
      });
    },
  }, input, send);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });

  if (fixed) show(fixed);
  else {
    refresh();
    if (!closed) timer = setInterval(() => { if (!document.hidden) refresh(); }, 8000);
    ctx.onLeave(stop);
  }
  return {
    node: el('section', { class: `thread${closed ? ' thread--closed' : ''}` }, el('h3', {}, title, badge), who ?? '', list,
      closed ? el('p', { class: 'thread-closed', role: 'note' }, closed)
        : [form, photos.node, el('p', { class: 'meta thread-hint' }, STAY_HERE), status]),
    stop, refresh,
  };
}
