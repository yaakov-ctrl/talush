// Server-side designer on the Claude API. The prompt and the validation are shared with the browser.
import Anthropic from '@anthropic-ai/sdk';
import { OPTIONS, CALIBERS, CASE_MATERIALS, BEZELS, GEMS, GEM_SIZES, LUG_WIDTHS, WR } from '../public/js/catalog.js';
import { normalize } from '../public/js/engine.js';
import { instructions, requestText, readReply, applyLocks, undoReply, feasibility, withFeasibility, SUGGESTIONS } from '../public/js/designer.js';

const object = (properties) => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) });
const string = { type: 'string' };
const KEEP = 'keep'; // "leave this as it is"; 0 does the same for numbers and "" for colours
const text = (values) => ({ type: 'string', enum: [...values, KEEP] });
const number = (values, type = 'integer') => ({ type, enum: [0, ...values] });

// Every design field is required, with a "keep" value, because optional properties are limited
// and expensive to compile in structured outputs.
export function replySchema() {
  const design = object({
    ...Object.fromEntries(Object.entries(OPTIONS).map(([k, map]) => [k, text(Object.keys(map))])),
    caliber: text(Object.keys(CALIBERS)), caseMaterial: text(Object.keys(CASE_MATERIALS)),
    bezel: text(Object.keys(BEZELS)), gem: text(Object.keys(GEMS)),
    gemSize: number(GEM_SIZES, 'number'), lugWidth: number(LUG_WIDTHS), waterResistance: number(Object.keys(WR).map(Number)),
    dialColor: string, strapColor: string, engraving: string, customWork: string,
    caseDiameter: { type: 'number' }, dateWindow: text(['yes', 'no']),
  });
  return object({
    message: string,
    applied: string,
    options: { type: 'array', items: object({ name: string, story: string, concept: string, why: { type: 'array', items: string }, design }) },
    suggestions: { type: 'array', items: string },
  });
}

const REPLY_FORMAT = `Reply format. "message" is your consultation, as described above. "applied" says in plain words what you changed in options[0] of the client's own watch, and is "" when you changed nothing on it (a question, a blank page, or ideas only). "options" is [] or one to three entries (on a change, options[0] is their watch with exactly that change; on a first brief, three different directions), each with an evocative 2-3 word name, a one-sentence story, a "concept" (the idea and the motif that carries it), "why" (three or four concrete reasons for its choices) and a design. "suggestions" is three short next things the client might say, ideally answers to your question.
In each design give a value only for what differs from the current design (or, on a blank page, from a plain steel three-hand watch). Everywhere else use "keep" for names and dateWindow, 0 for numbers, "" for colours, and "keep" for engraving and customWork ("" removes one).`;

/** Drop the "leave as it is" values so that only real changes remain. */
function changes(design = {}) {
  const out = Object.fromEntries(Object.entries(design).filter(([k, v]) => v !== KEEP && v !== 0 && !(v === '' && k !== 'engraving' && k !== 'customWork')));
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

export function createDesigner(client = new Anthropic()) {
  return async function design(brief, current, history, locks, images) {
    const held = Array.isArray(locks) ? locks.map(String).slice(0, 10) : [];
    const base = current ? normalize(current) : null;
    const photos = imageBlocks(images);
    const unread = (Array.isArray(images) ? images.length : 0) - photos.length;
    const undone = !photos.length && undoReply(brief, base);
    if (undone) return undone;
    const checked = feasibility(brief, base, held);

    const request = {
      model: 'claude-opus-5-6',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: replySchema() } },
      system: [{ type: 'text', text: `${instructions()}\n\n${REPLY_FORMAT}`, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: [...photos, { type: 'text', text: requestText({ brief, current: base, history: Array.isArray(history) ? history : [], locks: held, imageCount: photos.length }) }] }],
    };
    let response = await client.beta.messages.create(request);
    if (response.stop_reason === 'schema_enforcement_failed') response = await client.beta.messages.create(request);
    if (response.stop_reason === 'refusal') {
      return withFeasibility({ message: 'I cannot help with that request. Tell me about the watch you have in mind and I will draw it.', options: [], suggestions: SUGGESTIONS.slice(0, 3) }, checked);
    }
    if (response.stop_reason !== 'end_turn') throw new Error(`model stopped early: ${response.stop_reason}`);

    const reply = JSON.parse(response.content.filter((b) => b.type === 'text').at(-1)?.text);
    if (Array.isArray(reply?.options)) reply.options = reply.options.map((o) => ({ ...o, design: changes(o?.design) }));
    const out = withFeasibility(applyLocks(readReply(reply, base ?? normalize(), '', { words: brief, iterating: Boolean(base) }), base, held), checked);
    if (unread > 0) out.message += ' (A photo could not be read, so it was not used: please attach a JPEG, PNG or WebP under 2 MB, two at most.)';
    return out;
  };
}
