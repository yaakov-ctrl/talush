# Atelier: product plan

## The experience
A client starts from a blank page or a signature, describes the watch in their own words, receives three directions, chooses one, and keeps refining until it is theirs. The result is a buildable specification that watchmakers bid on. Evidence behind these choices is in [docs/RESEARCH.md](docs/RESEARCH.md).

## Principle: AI proposes, physics decides
The model turns words into catalogue choices. `public/js/engine.js` has the final word: movement fits the case, water resistance matches crown, crystal and shape, complications exist only if the calibre has them, materials accept their finishes. Three levels: impossible (corrected), not advised (warned), maker must verify (noted).

## Parts
| File | Role |
|---|---|
| `catalog.js` | Movements, materials, shapes, options, signatures |
| `engine.js` | Dimensions, weight, rules, corrections |
| `designer.js` | Prompt, reply validation, locks, part alternatives, production route, offline sketch reader |
| `render.js` | To-scale SVG face and cross-section |
| `market.js` | Commissions and sealed offers |
| `app.js` | The journey |

## Next, in order
1. Interview 10 to 15 watchmakers: will they quote one-offs, at what price, from which specification?
2. Verify every calibre dimension against manufacturer drawings.
3. Accounts, real database, maker verification.
4. Photoreal or 3D rendering, limited to what the engine approved.
5. Deposits and escrow, drawing approval, warranty and consumer-law terms (personalised goods, hallmarking, CITES).
6. CAD hand-off (STEP) for round cases first.

## Main risks
Single-piece economics; wrong dimensional data; a rendering that promises more than a maker can deliver.
