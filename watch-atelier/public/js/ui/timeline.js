// A commission's coarse status, as a word for lists and badges. The order's own steps are drawn by order.js.
export const STAGES = [
  ['open', 'Offers'], ['awarded', 'Watchmaker chosen'], ['drawing_sent', 'Drawing sent'], ['drawing_approved', 'Drawing approved'],
  ['in_production', 'In production'], ['testing', 'Testing'], ['shipped', 'Shipped'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled'],
];
export const stageName = (status) => STAGES.find(([key]) => key === status)?.[1] ?? status;

/** One short line for a list: where the order is and whose turn it is. `r` is a commission with its order. */
export function orderLine(r, role) {
  const o = r.order;
  if (!o) return stageName(r.status);
  if (o.cancelled) return 'Cancelled';
  if (o.dispute?.status === 'open') return 'With Trait: payments frozen';
  const step = o.steps.find((s) => s.key === o.step);
  const label = step?.kind === 'confirm' ? 'Shipped, to be confirmed' : step?.kind === 'pay' ? `${step.label} due` : step?.label ?? stageName(r.status);
  if (!o.next.actor) return 'Delivered';
  return `${o.next.actor === role ? 'Your turn' : 'Waiting'} · ${label}`;
}
