// The life of a commission: seven milestones, each with a plain status and who acts next.
import { el } from './dom.js';

export const STAGES = [
  ['open', 'Offers'], ['awarded', 'Watchmaker chosen'], ['drawing_sent', 'Drawing sent'], ['drawing_approved', 'Drawing approved'],
  ['in_production', 'In production'], ['testing', 'Testing'], ['delivered', 'Delivered'],
];
export const stageName = (status) => STAGES.find(([key]) => key === status)?.[1] ?? status;

/** Each milestone: whose turn it is, what it means, and what each side reads while the commission waits there. */
const ABOUT = {
  open: ['client', 'Watchmakers send sealed offers and the client chooses one.',
    'Watchmakers are sending sealed offers. Compare them and choose one when you are ready.', 'The client is comparing sealed offers and will choose one.'],
  awarded: ['maker', 'The watchmaker prepares the technical drawing from the frozen specification.',
    'Your watchmaker is preparing the technical drawing from your frozen specification.', 'Prepare the technical drawing from the frozen specification and send it to the client.'],
  drawing_sent: ['client', 'The client checks the drawing and approves it. Nothing is cut before this.',
    'Check the drawing with your watchmaker and approve it. Nothing is cut before you do.', 'The client is checking your drawing. Nothing is cut before it is approved.'],
  drawing_approved: ['maker', 'The drawing is agreed. The watchmaker orders parts and starts production.',
    'The drawing is agreed. Your watchmaker orders the parts and starts production.', 'The drawing is agreed. Order the parts and start production.'],
  in_production: ['maker', 'Case, dial and hands are made and finished, then the watch is assembled.',
    'Your watch is being made: case, dial and hands are finished, then assembled.', 'Make and finish the case, dial and hands, then assemble the watch.'],
  testing: ['maker', 'Rate, power reserve and water resistance are tested before the watch leaves the bench.',
    'Your watch is being tested for rate, power reserve and water resistance.', 'Test rate, power reserve and water resistance before the watch leaves the bench.'],
  delivered: [null, 'The watch has been handed over.', 'Delivered. Wear it well.', 'Delivered. The commission is complete.'],
};

/** One sentence for the person looking: is it their turn, or are they waiting? */
export function nextStep(status, role) {
  const [actor, , client, maker] = ABOUT[status] ?? [];
  if (!client) return '';
  const text = role === 'maker' ? maker : client;
  return actor ? `${actor === role ? 'Your turn.' : `Waiting for ${role === 'maker' ? 'the client' : 'your watchmaker'}.`} ${text}` : text;
}

export function timeline(status) {
  const at = STAGES.findIndex(([key]) => key === status);
  const finished = status === 'delivered';
  return el('ol', { class: 'timeline', 'aria-label': 'Progress of this commission' }, STAGES.map(([key, label], i) => {
    const state = i < at || finished ? 'done' : i === at ? 'current' : 'todo';
    return el('li', { class: `timeline-step timeline-step--${state}`, 'data-stage': key, 'aria-current': i === at ? 'step' : false, title: ABOUT[key][1] },
      el('span', { class: 'timeline-mark', 'aria-hidden': 'true' }, state === 'done' ? '◆' : '◇'), ' ',
      el('span', { class: 'timeline-label' }, label, el('span', { class: 'timeline-state' }, state === 'done' ? 'Done' : state === 'current' ? 'Now' : 'To come')));
  }));
}

/** The timeline with its one-sentence status underneath. */
export const milestones = (status, role) => el('section', { class: 'milestones', 'aria-label': 'Milestones' },
  timeline(status),
  el('p', { class: 'order-next', role: 'status' }, el('span', { class: 'eyebrow' }, `Step ${STAGES.findIndex(([key]) => key === status) + 1} of ${STAGES.length} · ${stageName(status)}`), nextStep(status, role)));
