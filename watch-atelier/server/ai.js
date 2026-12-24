// Server-side designer on the Claude API. The prompt and the validation are shared with the browser.
import Anthropic from '@anthropic-ai/sdk';
import { OPTIONS, CALIBERS, CASE_MATERIALS, BEZELS, GEMS, GEM_SIZES, LUG_WIDTHS, WR } from '../public/js/catalog.js';
import { normalize } from '../public/js/engine.js';
import { buildPrompt, readReply, applyLocks } from '../public/js/designer.js';

const choice = (values) => ({ type: typeof values[0] === 'number' ? 'integer' : 'string', enum: values });
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, properties, required });

export function replySchema() {
  const string = { type: 'string' };
  const design = object({
    ...Object.fromEntries(Object.entries(OPTIONS).map(([k, map]) => [k, choice(Object.keys(map))])),
    caliber: choice(Object.keys(CALIBERS)), caseMaterial: choice(Object.keys(CASE_MATERIALS)),
    bezel: choice(Object.keys(BEZELS)), gem: choice(Object.keys(GEMS)),
    gemSize: { type: 'number', enum: GEM_SIZES }, lugWidth: choice(LUG_WIDTHS), waterResistance: choice(Object.keys(WR).map(Number)),
    dialColor: string, strapColor: string, engraving: string,
    caseDiameter: { type: 'number' }, dateWindow: { type: 'boolean' },
  }, []); // only changed fields are sent
  return object({
    message: string,
    options: { type: 'array', items: object({ name: string, story: string, design }) },
    suggestions: { type: 'array', items: string },
  });
}

export function createDesigner(client = new Anthropic()) {
  return async function design(brief, current, history, locks) {
    const held = Array.isArray(locks) ? locks.map(String).slice(0, 10) : [];
    const base = current ? normalize(current) : null;
    const past = Array.isArray(history) ? history.slice(-8).map((h) => String(h).slice(0, 600)) : [];
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-6',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: replySchema() } },
      messages: [{ role: 'user', content: buildPrompt({ brief, current: base, history: past, locks: held }) }],
    });
    if (response.stop_reason !== 'end_turn') throw new Error(`model stopped early: ${response.stop_reason}`);
    return applyLocks(readReply(JSON.parse(response.content.find((b) => b.type === 'text')?.text), base ?? normalize()), base, held);
  };
}
