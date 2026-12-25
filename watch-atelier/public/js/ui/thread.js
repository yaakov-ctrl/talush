// One private conversation per commission and maker.
import { el, loading, failure, statusLine, busyWhile, date } from './dom.js';
import { backend } from './session.js';

/**
 * @param {{id:string, makerId?:string, role:'client'|'maker', title:string, closed?:string}} options
 * `makerId` is passed by clients only. `closed` is the reason no new message can be sent; earlier ones stay readable.
 * `who` is an optional node shown under the title: the watchmaker's country and verified mark, for clients.
 */
export function thread(ctx, { id, makerId, role, title, closed, who }) {
  const list = el('div', { class: 'thread-log', 'aria-live': 'polite' }, loading('Opening the conversation…'));
  const status = statusLine();
  const input = el('textarea', { class: 'thread-input', rows: 2, maxlength: 2000, required: true, 'aria-label': 'Your message', placeholder: 'Write a message…' });
  const send = el('button', { class: 'btn small' }, 'Send');
  let seen = null, stopped = false, timer;
  const stop = () => { stopped = true; clearInterval(timer); };

  async function refresh() {
    try {
      const api = await backend();
      const messages = await api.commissions.messages(id, ...(makerId ? [makerId] : []));
      if (stopped || !ctx.alive()) return;
      const key = JSON.stringify(messages);
      if (key === seen) return;
      seen = key;
      list.replaceChildren(...(messages.length ? messages.map((m) => el('div', { class: `message message--${m.from === role ? 'mine' : 'theirs'}` },
        el('p', { class: 'message-text' }, m.text), el('p', { class: 'message-meta' }, `${m.from === role ? 'You' : m.from === 'maker' ? 'Watchmaker' : 'Client'} · ${date(m.createdAt, true)}`)))
        : [el('p', { class: 'state state--empty' }, closed ? 'No messages were exchanged.' : 'No messages yet. Say hello.')]));
      list.scrollTop = list.scrollHeight;
    } catch (e) {
      if (stopped || !ctx.alive() || seen !== null) return; // a failed background refresh keeps what is shown
      list.replaceChildren(failure(e, refresh));
    }
  }

  const form = el('form', {
    class: 'thread-form', onsubmit: (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      busyWhile(send, status, async () => {
        await (await backend()).commissions.send(id, text, ...(makerId ? [makerId] : []));
        input.value = '';
        await refresh();
      });
    },
  }, input, send);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });

  refresh();
  if (!closed) timer = setInterval(() => { if (!document.hidden) refresh(); }, 8000);
  ctx.onLeave(stop);
  return {
    node: el('section', { class: `thread${closed ? ' thread--closed' : ''}` }, el('h3', {}, title), who ?? '', list,
      closed ? el('p', { class: 'thread-closed', role: 'note' }, closed)
        : [form, el('p', { class: 'meta thread-hint' }, 'Keep payment and personal details out of messages. No payment is taken here.'), status]),
    stop,
  };
}
