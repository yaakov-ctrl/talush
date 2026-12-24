// "AI proposes, physics decides": the model can only pick catalog values,
// and whatever it picks goes through the same engine as manual choices.
import Anthropic from '@anthropic-ai/sdk';
import { CALIBERS, CASE_MATERIALS, BEZELS, GEMS, OPTIONS, LUG_WIDTHS, GEM_SIZES, WR, DIAL_COLORS, STRAP_COLORS, RANGES } from '../public/js/catalog.js';
import { normalize, validate, autofix } from '../public/js/engine.js';

const choice = (values) => ({ type: typeof values[0] === 'number' ? 'integer' : 'string', enum: values });
const keys = (o) => choice(Object.keys(o));

export function designSchema() {
  const props = {
    ...Object.fromEntries(Object.entries(OPTIONS).map(([k, map]) => [k, keys(map)])),
    caliber: keys(CALIBERS),
    caseMaterial: keys(CASE_MATERIALS),
    bezel: keys(BEZELS),
    gem: keys(GEMS),
    gemSize: { type: 'number', enum: GEM_SIZES },
    lugWidth: choice(LUG_WIDTHS),
    waterResistance: choice(Object.keys(WR).map(Number)),
    dialColor: choice(DIAL_COLORS),
    strapColor: choice(STRAP_COLORS),
    caseDiameter: { type: 'number', description: `mm, ${RANGES.caseDiameter[0]}-${RANGES.caseDiameter[1]} in 0.5 steps` },
    dateWindow: { type: 'boolean' },
    engraving: { type: 'string', description: 'Caseback text, max 40 chars, empty if none requested' },
  };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['design', 'explanation'],
    properties: {
      design: { type: 'object', additionalProperties: false, required: Object.keys(props), properties: props },
      explanation: { type: 'string', description: 'In Hebrew, 2-4 sentences: the choices made and anything requested that is not physically possible or not in the catalog.' },
    },
  };
}

const SYSTEM = `You are the design assistant of a custom watch atelier. Turn the customer's request into a complete watch design using only the catalog values in the response schema.
Keep every value of the current design that the request does not touch.
The design must be physically buildable: the movement must fit the case with its wall, complications exist only if the caliber has them, and dive watches need water resistance, lume and a screw-down crown.
If the customer asks for something impossible or missing from the catalog, choose the closest buildable alternative and say so plainly in the explanation. Never claim a feature the design does not have.

Catalog:
${JSON.stringify({ calibers: CALIBERS, caseMaterials: CASE_MATERIALS, waterResistance: WR, bezels: BEZELS })}`;

export function createDesigner(client = new Anthropic()) {
  async function ask(messages) {
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-6',
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: designSchema() } },
      messages,
    });
    if (response.stop_reason !== 'end_turn') throw new Error(`model stopped early: ${response.stop_reason}`);
    const text = response.content.find((b) => b.type === 'text')?.text;
    const parsed = JSON.parse(text);
    return { response, design: parsed.design, explanation: String(parsed.explanation) };
  }

  return async function design(prompt, current) {
    const base = normalize(current);
    const messages = [{ role: 'user', content: `Current design:\n${JSON.stringify(base)}\n\nRequest:\n${prompt}` }];
    let result = await ask(messages);
    let next = normalize({ ...base, ...result.design });
    const errors = validate(next).filter((i) => i.level === 'error');

    if (errors.length) {
      // One repair round; thinking blocks are replayed unchanged by echoing the content.
      messages.push(
        { role: 'assistant', content: result.response.content },
        { role: 'user', content: `The engineering engine rejected this design:\n${errors.map((e) => `- ${e.message}`).join('\n')}\nReturn a corrected design.` },
      );
      result = await ask(messages);
      next = normalize({ ...base, ...result.design });
    }

    const fixed = autofix(next);
    return { design: fixed.design, explanation: result.explanation, corrections: fixed.applied.map((i) => i.message) };
  };
}
