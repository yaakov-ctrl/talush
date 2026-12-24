// Marketplace rules shared by the server and the offline (browser storage) mode.
import { normalize, derive, validate } from './engine.js';

const text = (v, max) => String(v ?? '').trim().slice(0, max);
const uid = () => globalThis.crypto.randomUUID();

export class MarketError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function createRequest(db, body) {
  const design = normalize(body?.design);
  const errors = validate(design).filter((i) => i.level === 'error');
  if (errors.length) throw new MarketError(422, `This design cannot be made: ${errors[0].message}`);
  const request = {
    id: uid(), ownerToken: uid(), createdAt: new Date().toISOString(), status: 'open',
    title: text(body.title, 60) || 'Untitled piece', notes: text(body.notes, 500), design, quotes: [],
  };
  db.requests.unshift(request);
  return { id: request.id, ownerToken: request.ownerToken };
}

/** Public view: no owner token and no quotes (bids are sealed). */
export function listRequests(db) {
  return db.requests.map(({ ownerToken, quotes, ...r }) => {
    const x = derive(r.design);
    return { ...r, quoteCount: quotes.length, spec: { thickness: x.thickness, weight: x.weight, lugToLug: x.lugToLug, gemCount: x.gemCount } };
  });
}

const find = (db, id) => {
  const request = db.requests.find((r) => r.id === id);
  if (!request) throw new MarketError(404, 'Commission not found');
  return request;
};

export function addQuote(db, id, body) {
  const request = find(db, id);
  if (request.status !== 'open') throw new MarketError(409, 'This commission is closed');
  const price = Number(body?.price), weeks = Number(body?.weeks);
  const maker = text(body?.maker, 60);
  if (!maker) throw new MarketError(400, 'Maker name is required');
  if (!(price > 0 && price < 1e7)) throw new MarketError(400, 'Invalid price');
  if (!(Number.isInteger(weeks) && weeks > 0 && weeks <= 156)) throw new MarketError(400, 'Lead time must be 1 to 156 weeks');
  if (!body.confirmed) throw new MarketError(400, 'Please confirm you have reviewed the specification');
  const quote = {
    id: uid(), createdAt: new Date().toISOString(), maker, price, weeks,
    currency: ['ILS', 'USD', 'EUR', 'CHF'].includes(body.currency) ? body.currency : 'USD',
    quality: ['standard', 'fine', 'haute'].includes(body.quality) ? body.quality : 'standard',
    notes: text(body.notes, 500),
  };
  request.quotes.push(quote);
  return { id: quote.id };
}

function owned(db, id, ownerToken) {
  const request = find(db, id);
  if (!ownerToken || request.ownerToken !== ownerToken) throw new MarketError(403, 'Only the owner can see the offers');
  return request;
}

export function ownerView(db, id, ownerToken) {
  const { ownerToken: _, ...request } = owned(db, id, ownerToken);
  return request;
}

export function acceptQuote(db, id, ownerToken, quoteId) {
  const request = owned(db, id, ownerToken);
  if (request.status !== 'open') throw new MarketError(409, 'An offer has already been accepted');
  if (!request.quotes.some((q) => q.id === quoteId)) throw new MarketError(404, 'Offer not found');
  request.status = 'awarded';
  request.acceptedQuoteId = quoteId;
  return { status: request.status };
}
