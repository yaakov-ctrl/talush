# Atelier

Describe a watch, choose between three buildable directions, refine, and invite makers to quote.

```
npm install
npm test
npm start        # http://127.0.0.1:3000
```

The designer uses Claude: set `ANTHROPIC_API_KEY` for the server, or open the shared preview, which asks Claude on the viewer's account. Without either, a simple offline reader picks up materials, shapes, colours and styles.

## Limits of this prototype
- The live Claude paths have only been tested with stand-ins.
- Dimensions come from catalogue and secondary sources and need checking against current drawings.
- Drawings are to scale but schematic, not photographs.
- No accounts, payments or maker verification. Commissions are stored in a JSON file (or in the browser for the preview).

See [PLAN.md](PLAN.md) and [docs/RESEARCH.md](docs/RESEARCH.md).
