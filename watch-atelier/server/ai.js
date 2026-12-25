// Server-side designer on the Claude API. The prompt and the validation are shared with the browser.
import { SHOWS, SUBDIAL_FINISH, SUBDIAL_HANDS, SUBDIALS_MAX, cleanSubdial } from '../public/js/subdials.js'; // small dials
import Anthropic from '@anthropic-ai/sdk';
import { OPTIONS, CALIBERS, CASE_MATERIALS, BEZELS, GEMS, GEM_SIZES, LUG_WIDTHS, WR } from '../public/js/catalog.js';
import { MARK_OPTIONS } from '../public/js/catalog.js';
import { normalize } from '../public/js/engine.js';
import { TINT_FIELDS, TEXT_IDS, DETAIL_KINDS, HOSTS as DETAIL_HOSTS, cleanDetail } from '../public/js/details.js'; // free design: any colour on any part, placed details, the printed lines
import { cleanPath } from '../public/js/figures.js';
import { instructions, requestText, readReply, applyLocks, undoReply, guidedReply, feasibility, withFeasibility, SUGGESTIONS } from '../public/js/designer.js';

const object = (properties) => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) });
const string = { type: 'string' };
const KEEP = 'keep'; // "leave this as it is"; 0 does the same for numbers and "" for colours
const text = (values) => ({ type: 'string', enum: [...values, KEEP] });
const number = (values, type = 'integer') => ({ type, enum: [0, ...values] });

// Every design field is required, with a "keep" value, because optional properties are limited
// and expensive to compile in structured outputs.
export function replySchema() {
  const design = object({
    // every catalogue choice, the buckle's own among them (clasp, buckleShape, buckleMetal, buckleFinish, strapTaper)
    ...Object.fromEntries(Object.entries(OPTIONS).map(([k, map]) => [k, text(Object.keys(map))])),
    caliber: text(Object.keys(CALIBERS)), caseMaterial: text(Object.keys(CASE_MATERIALS)),
    bezel: text(Object.keys(BEZELS)), gem: text(Object.keys(GEMS)),
    gemSize: number(GEM_SIZES, 'number'), lugWidth: number(LUG_WIDTHS), waterResistance: number(Object.keys(WR).map(Number)),
    dialColor: string, strapColor: string, engraving: string, customWork: string,
    // the client's own words and marks (personal.js): the uploaded logo picture itself is never sent or returned
    engraving2: string, engraving3: string, marksAction: { type: 'string', enum: [KEEP, 'replace'] },
    // x, y: mm from the centre for a freely placed mark (0, 0: the usual spot); mm: letter height (0: by size); angle: degrees clockwise; tint: '#rrggbb' or ''
    marks: { type: 'array', items: object({ ...Object.fromEntries(Object.entries(MARK_OPTIONS).map(([k, map]) => [k, { type: 'string', enum: Object.keys(map) }])), text: string, x: { type: 'number' }, y: { type: 'number' }, mm: { type: 'number' }, angle: { type: 'number' }, outline: { type: 'boolean' }, tint: string }) },
    // free design (details.js). A tint is '#rrggbb', "" to keep, "none" to go back to the catalogue colour.
    ...Object.fromEntries(TINT_FIELDS.map((k) => [k, string])),
    // the lines printed on the dial and the back: "keep", "" to remove the line, or the new wording
    texts: object(Object.fromEntries(TEXT_IDS.map((k) => [k, string]))),
    // placed details: detailsAction "keep" with details [] leaves them alone; "replace" gives the complete new list. Unused fields are "" or 0.
    // art: for figure "custom" only, SVG path data drawn in a square from -100 to 100 (y down), filled silhouette; nothing but path commands and numbers.
    detailsAction: { type: 'string', enum: [KEEP, 'replace'] },
    details: { type: 'array', items: object({ kind: { type: 'string', enum: Object.keys(DETAIL_KINDS) }, host: { type: 'string', enum: Object.keys(DETAIL_HOSTS) }, shape: string, cut: string, material: string, colour: string, colour2: string, pattern: string, count: { type: 'number' }, size: { type: 'number' },
      figure: string, art: string, subject: string, technique: string, treatment: string, where: string, x: { type: 'number' }, y: { type: 'number' }, angle: { type: 'number' }, from: { type: 'number' }, to: { type: 'number' }, text: string }) },
    // small dials (subdials.js): subdialsAction "keep" with subdials [] leaves them alone; "replace" gives the complete new list ([] removes them all)
    subdialsAction: { type: 'string', enum: [KEEP, 'replace'] },
    subdials: { type: 'array', items: object({ shows: { type: 'string', enum: Object.keys(SHOWS) }, at: { type: 'number' }, x: { type: 'number' }, y: { type: 'number' }, size: { type: 'number' }, colour: string, finish: { type: 'string', enum: Object.keys(SUBDIAL_FINISH) }, ring: string, print: string, hand: string, handStyle: { type: 'string', enum: Object.keys(SUBDIAL_HANDS) } }) },
    caseDiameter: { type: 'number' }, dateWindow: text(['yes', 'no']),
    thicknessTarget: { type: 'number' }, // 0 for no limit, else the thickest the client accepts, in mm
  });
  return object({
    message: string,
    applied: string,
    // "level" follows the same rule as the design: always present, with 0 for "not a level of the same look".
    options: { type: 'array', items: object({ name: string, story: string, special: string, cost: string, surprise: { type: 'boolean' }, concept: string, why: { type: 'array', items: string }, level: { type: 'integer', enum: [0, 1, 2, 3] }, design }) },
    suggestions: { type: 'array', items: string },
    nextQuestion: string, // consult.js: the decision the model thinks matters most next, or ""; the engine checks it and owns the answers
  });
}

const DESIGN_FORMAT = '\u0000design\u0000';
const REPLY_HEAD = `Reply format. "message" is at most three short plain sentences, as described above: no opener, no lists, no repeating of what the option cards already show. "applied" says in plain words what you changed in options[0] of the client's own watch, and is "" when you changed nothing on it (a question, a blank page, or ideas only). "options" is [] or one to three entries (on a change, options[0] is their watch with exactly that change; on a first brief, three different directions), each with an evocative 2-3 word name, a one-sentence story, "special" and "cost" (for an idea: what makes it special, and the one consequence of making it, one plain sentence each; "" otherwise), "surprise" (true only on the idea the client did not ask for), a "concept" (the idea and the motif that carries it), "why" (three or four concrete reasons for its choices), a "level" (0, or 1 Essential, 2 Signature, 3 Heirloom when the options are levels of the same look) and a design. "suggestions" is three short next things the client might say, ideally answers to your question.
${DESIGN_FORMAT}`;
const FULL_FORMAT = `In each design give a value only for what differs from the current design (or, on a blank page, from a plain steel three-hand watch). Everywhere else use "keep" for names and dateWindow, 0 for numbers, "" for colours, and "keep" for engraving, engraving2, engraving3 and customWork ("" removes one). For the client's marks use marksAction "keep" with marks [] to leave them alone, or marksAction "replace" with the complete new list in marks ([] removes them all). The same for placed details: detailsAction "keep" with details [], or "replace" with the complete new list (the current ones you keep, plus yours). A tint is "#rrggbb", "" to keep, "none" to return to the catalogue colour. In texts give "keep" for a line you leave, "" to remove it, or its new wording.`;

// The short form of a design: only the fields that change, as a list. The full form spells every field of every option ("keep" a hundred times each),
// and the time a reply takes is mostly the time it takes to write. What the list says is checked here against the full form's own values before it is used.
const SHORT_FORMAT = `In each design, "set" lists ONLY the fields that differ from the current design (or, on a blank page, from a plain steel three-hand watch): one entry per field, {"field": its name, "value": the new value as text}. A catalogue choice is its exact name from the catalogue; a number is its digits ("40", "11.5"); dateWindow is "yes" or "no"; a colour is "#rrggbb"; a tint is "#rrggbb", or "none" to return to the catalogue colour; engraving, engraving2, engraving3 and customWork take their wording ("" removes one). Never list a field you leave as it is, and never list a field twice. For the client's marks use marksAction "keep" with marks [] to leave them alone, or marksAction "replace" with the complete new list in marks ([] removes them all). The same for placed details: detailsAction "keep" with details [], or "replace" with the complete new list (the current ones you keep, plus yours). In texts give "keep" for a line you leave, "" to remove it, or its new wording.`;
const replyFormat = (short) => REPLY_HEAD.replace(DESIGN_FORMAT, short ? SHORT_FORMAT : FULL_FORMAT);
const SCALAR = new Set(['string', 'number', 'integer']);
/** The same reply with each design in the short form: every plain field moves into "set"; marks, details and the printed lines stay as they are. */
export function shortSchema(full = replySchema()) {
  const option = full.properties.options.items, design = option.properties.design;
  const plain = Object.keys(design.properties).filter((k) => SCALAR.has(design.properties[k].type) && !/Action$/.test(k));
  const kept = Object.fromEntries(Object.entries(design.properties).filter(([k]) => !plain.includes(k)));
  return object({ ...full.properties, options: { type: 'array', items: object({ ...option.properties, design: object({ set: { type: 'array', items: object({ field: { type: 'string', enum: plain }, value: string }) }, ...kept }) }) } });
}
/** A short design back in the full form's terms. Whatever the full form would not have allowed (an unknown field, a value outside its list) is left out. */
export function expandDesign(design, full = replySchema()) {
  if (!design || typeof design !== 'object' || !Array.isArray(design.set)) return design;
  const props = full.properties.options.items.properties.design.properties;
  const { set, ...out } = design;
  for (const entry of set.slice(0, 200)) {
    const field = String(entry?.field ?? ''), spec = Object.hasOwn(props, field) ? props[field] : null;
    if (!spec || !SCALAR.has(spec.type) || /Action$/.test(field) || typeof entry.value !== 'string') continue;
    const raw = entry.value.trim();
    if (spec.type === 'string') { if (!spec.enum || spec.enum.includes(raw)) out[field] = raw; continue; }
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n) || (spec.type === 'integer' && !Number.isInteger(n)) || (spec.enum && !spec.enum.includes(n))) continue;
    out[field] = n;
  }
  return out;
}

/** Drop the "leave as it is" values so that only real changes remain. */
function changes(design = {}) {
  const out = Object.fromEntries(Object.entries(design).filter(([k, v]) => v !== KEEP && v !== 0 && !(v === '' && !['engraving', 'engraving2', 'engraving3', 'customWork'].includes(k))));
  if (out.marksAction !== 'replace' || !Array.isArray(out.marks)) delete out.marks;
  delete out.marksAction;
  // free design: only what passes the same cleaning the engine uses is kept; a drawn figure is path data and nothing else
  for (const k of TINT_FIELDS) if (out[k] !== undefined) { if (out[k] === 'none') out[k] = ''; else if (!/^#[0-9a-f]{6}$/i.test(String(out[k]))) delete out[k]; }
  if (out.detailsAction === 'replace' && Array.isArray(out.details)) {
    // checked here with the engine's own cleaning (a drawn figure whose path is not plain path data is dropped); readReply turns the list into the design's own form
    out.details = out.details.slice(0, 24).filter((m) => cleanDetail(m?.figure === 'custom' ? { ...m, art: cleanPath(m.art, 100) } : m));
  } else delete out.details;
  delete out.detailsAction;
  // small dials: only entries the engine's own cleaning accepts; without "replace" the list is left alone
  if (out.subdialsAction === 'replace' && Array.isArray(out.subdials)) out.subdials = out.subdials.map(cleanSubdial).filter(Boolean).slice(0, SUBDIALS_MAX);
  else delete out.subdials;
  if (out.subdialsAction === 'replace' && out.subdials) out.subdialsAction = 'replace'; else delete out.subdialsAction;
  if (out.texts && typeof out.texts === 'object') { out.texts = Object.fromEntries(Object.entries(out.texts).filter(([k, v]) => TEXT_IDS.includes(k) && typeof v === 'string' && v !== KEEP)); if (!Object.keys(out.texts).length) delete out.texts; } else delete out.texts;
  if (typeof out.dateWindow === 'string') out.dateWindow = out.dateWindow === 'yes';
  return out;
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
/** data: URLs to image blocks; anything that is not a small jpeg, png or webp is left out. */
export function imageBlocks(images) {
  return (Array.isArray(images) ? images : []).slice(0, 2).flatMap((url) => {
    const match = typeof url === 'string' && /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
    if (!match || match[2].length * 0.75 > MAX_IMAGE_BYTES) return [];
    return [{ type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } }];
  });
}

export function createDesigner(client = new Anthropic(), { short = process.env.DESIGN_REPLY !== 'full', log = () => {} } = {}) {
  let brief_ = short; // the short form of a design, until the service refuses its schema once: then the full form, as before
  /** `state` is what the last reply returned in its own `state` field, when the page stores it; without it the conversation itself is read. */
  return async function design(brief, current, history, locks, images, state) {
    const held = Array.isArray(locks) ? locks.map(String).slice(0, 10) : [];
    const base = current ? normalize(current) : null;
    const photos = imageBlocks(images);
    const unread = (Array.isArray(images) ? images.length : 0) - photos.length;
    const undone = !photos.length && undoReply(brief, base);
    if (undone) return undone;
    const turns = Array.isArray(history) ? history : [];
    const known = state && typeof state === 'object' ? state : undefined;
    // The build walkthrough is the engine's own, like undo: no model is asked for it.
    const built = !photos.length && guidedReply({ brief, current: base, history: turns, state: known });
    if (built) return applyLocks(built, base, held);
    const checked = feasibility(brief, base, held);

    const requestIn = (compact) => ({
      model: 'claude-opus-5-6',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: compact ? shortSchema() : replySchema() } },
      system: [{ type: 'text', text: `${instructions()}\n\n${replyFormat(compact)}`, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: [...photos, { type: 'text', text: requestText({ brief, current: base, history: turns, locks: held, imageCount: photos.length, state: known }) }] }],
    });
    const started = Date.now();
    let compact = brief_, request = requestIn(compact), response;
    try { response = await client.beta.messages.create(request); } catch (err) {
      if (!compact || !(err instanceof Anthropic.BadRequestError)) throw err;
      brief_ = compact = false; request = requestIn(false); // the short schema was refused: the full one from here on
      response = await client.beta.messages.create(request);
    }
    if (response.stop_reason === 'schema_enforcement_failed') response = await client.beta.messages.create(request);
    // what a reply cost in time and words, for whoever measures it: no brief, no design, no name
    if (response.usage) log({ ms: Date.now() - started, form: compact ? 'short' : 'full', input: response.usage.input_tokens, cached: response.usage.cache_read_input_tokens ?? 0, written: response.usage.cache_creation_input_tokens ?? 0, output: response.usage.output_tokens });
    if (response.stop_reason === 'refusal') {
      return withFeasibility({ message: 'I cannot help with that request. Tell me about the watch you have in mind and I will draw it.', options: [], suggestions: SUGGESTIONS.slice(0, 3) }, checked);
    }
    if (response.stop_reason !== 'end_turn') throw new Error(`model stopped early: ${response.stop_reason}`);

    const reply = JSON.parse(response.content.filter((b) => b.type === 'text').at(-1)?.text);
    if (Array.isArray(reply?.options)) reply.options = reply.options.map((o) => ({ ...o, design: changes(compact ? expandDesign(o?.design) : o?.design) }));
    const out = withFeasibility(applyLocks(readReply(reply, base ?? normalize(), '', { words: brief, iterating: Boolean(base), history: turns, state: known }), base, held), checked);
    if (unread > 0) out.message += ' (A photo could not be read, so it was not used: please attach a JPEG, PNG or WebP under 2 MB, two at most.)';
    return out;
  };
}
