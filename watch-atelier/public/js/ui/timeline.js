// The life of a commission.
import { el } from './dom.js';

export const STAGES = [
  ['open', 'Offers'], ['awarded', 'Maker chosen'], ['drawing_sent', 'Drawing sent'], ['drawing_approved', 'Drawing approved'],
  ['in_production', 'In production'], ['testing', 'Testing'], ['delivered', 'Delivered'],
];
export const stageName = (status) => STAGES.find(([key]) => key === status)?.[1] ?? status;

export function timeline(status) {
  const at = STAGES.findIndex(([key]) => key === status);
  return el('ol', { class: 'timeline', 'aria-label': 'Progress of this commission' }, STAGES.map(([key, label], i) => {
    const state = i < at || status === 'delivered' ? 'done' : i === at ? 'current' : 'todo';
    return el('li', { class: `timeline-step timeline-step--${state}`, 'data-stage': key, 'aria-current': i === at ? 'step' : false },
      el('span', { class: 'timeline-mark', 'aria-hidden': 'true' }, state === 'done' ? '◆' : '◇'), ' ', el('span', { class: 'timeline-label' }, label));
  }));
}
