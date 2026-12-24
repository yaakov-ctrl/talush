# Research: how to run "describe it, choose, refine, commission"

Gathered December 2026 from web search summaries (the pages themselves were not read in full). Much of the manufacturing data comes from sellers' own marketing, so treat prices and timelines as leads to verify with real makers.

## What others do, and what we take from it

| Source | What it shows | Decision here |
|---|---|---|
| [Swatch AI-DADA](https://watchesbysjx.com/2026/03/swatch-ai-dada-review.html) | A text prompt yields a one-off dial on one fixed 41 mm case; reviewers report a three-per-day limit, about CHF 170, and weaker results away from the house style ([also](https://manofmany.com/watches/swatch-ai-dada-custom-watch)) | Prompt-first works for consumers. Our difference: the whole watch, unlimited refinement, and engineering rules |
| [Parallel prototyping, Dow et al. 2010](https://hci.stanford.edu/publications/2010/parallel-prototyping/ParallelPrototyping2010-final.pdf) | Making alternatives in parallel gave better rated and more varied results than one at a time (the task was ad design) | Every round shows three directions |
| [Midjourney-style variation controls](https://www.cambridge.org/core/journals/proceedings-of-the-design-society/article/understanding-designers-experiences-with-generative-ai-through-user-interaction-pattern-analysis/2D032A364384A3D9517B9EB1E63442E9) | Subtle or strong variations, and changing one region while keeping the composition | "Subtle variations", "Bolder take", "Reconsider a detail", "Lock what you love" |
| [DesignTrace, CHI 2026](https://dl.acm.org/doi/full/10.1145/3772318.3791036) | Keeping and revisiting alternatives helps designers stay consistent | Version strip; kept designs are never discarded |
| [Vacheron Constantin Les Cabinotiers](https://en.a7magazine.com/news/2199/from-an-idea-to-a-timepiece-inside-vacheron-constantins-les-cabinotiers/) | Starts with conversation and references; sketches and renderings; the client approves before work continues | Conversation first, dossier, drawing approval step |
| [Independent maker terms](https://www.jgwatchmaker.com/available-to-order/) | One US maker asks for a deposit and written agreement; 9 to 12 months for custom pieces | Stages shown in the dossier |
| [AI jewellery pipelines](https://tashvi.ai/) | A render is a concept; dimensions and tolerances still need CAD | We say so plainly; the maker confirms the drawing |

## The hard truth about one-off cases

Factory guides quote a minimum of roughly 300 to 500 pieces for a fully custom CNC case, about $1,500 to $3,500 for a single prototype, and tooling in the thousands ([startup cost guide](https://www.billowtimewatch.com/how-much-money-do-you-need-to-start-a-watch-brand-in-2026/), [manufacturer guide](https://www.gzwatchfactory.com/info-detail/microbrand-watch-manufacturer-guide-custom-watch-manufacturer)). Existing cases with a custom dial are far more accessible.

So each design now carries a production route: existing case with a bespoke face, made-to-order case, or specialist crafts.

## Recommended approach

1. **Words first, never a form.** A blank page or a signature, then free description.
2. **Three directions per round**, one faithful and two interpretive.
3. **Steer by choosing.** Keep, lock, vary, reconsider one part, go back.
4. **AI proposes, rules decide.** The model only picks catalogue values; the engine checks and corrects every proposal and says what it changed.
5. **Finish with a commission, not a cart.** Dossier, sealed offers, deposit, drawing approval, making, pressure test.
6. **Launch narrow.** Start with round cases on existing case blanks, where a single piece is realistic, with a few committed makers. Open shaped and precious cases as makers prove them.

## Not answered yet

- What real makers charge for one piece, and whether enough of them will quote. Interview 10 to 15 before building payments.
- No solid research found on the ideal number of options, or on luxury configurator conversion.
- No photoreal rendering yet. The drawings are to scale but schematic. A 3D renderer or image model is the next visual step, and an image model must never show what the engine did not approve.

## Second pass: chat, makers, trust and presentation (24 December 2026)

Again from web search summaries; pages were not read in full (direct fetches of legislation.gov.uk and nngroup.com were blocked by the research session's network settings). Tags: **[vendor]** = a seller's or tool maker's own claim; **[unverified]** = secondary, old or not checked against the primary source. Nothing here is legal advice.

### Design chat and reference photos
- AI jewellery tools accept a photo or sketch and refine it in conversation ([Tashvi](https://tashvi.ai/) [vendor]); one warns that generated redesigns can alter small construction details ([getimg](https://getimg.ai/use-cases/ai-jewelry-design) [vendor]).
- NN/g: put upload controls with the other context controls near the input and follow standard error conventions ([prompt controls](https://www.nngroup.com/articles/prompt-controls-genai/)); tailored follow-up suggestions are useful ([suggestions](https://www.nngroup.com/articles/prompt-suggestions/)) and work better as buttons ([chatbot guidelines](https://www.nngroup.com/articles/ai-chatbots-design-guidelines/)); answer briefly first, then offer more ([less chat, more answer](https://www.nngroup.com/articles/less-chat-more-answer/)).
- Uploads: OWASP advises re-encoding images, which also drops metadata such as location but is not a complete defence ([cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)).

### Makers, quoting and milestones
- CustomMade: makers are vetted by web footprint, reviews and interview ([2013-era article](https://retailtouchpoints.com/topics/customer-experience/custommade-makes-one-of-a-kind-products-more-accessible) [unverified]); deposit before renderings, photos before shipping ([how it works](https://www.custommade.com/how-it-works/) [vendor]).
- Watch commissions run brief, drawing, technical choices, making, handover with full specification ([Augustin](https://augustinwatches.com/en/commission/) [vendor]); one maker requires deposit, written scope and agreement before building ([JG](https://www.jgwatchmaker.com/available-to-order/) [vendor]).
- Sample commission terms cap revisions, stage cancellation fees and separate ownership of the object from the design files ([guide](https://sprintlaw.co.uk/articles/artist-commission-agreement/) [unverified, not watch-specific]). No source found for how long quotes should stay valid, or for standard warranty terms.
- EU Digital Services Act art. 30: marketplaces must collect and check trader identity and contact details ([text](https://www.springlex.eu/en/packages/dsa/dsa-regulation/article-30/); size-based exemptions not checked).

### Trust, payments and IP
- Brand-modified watches are being litigated: Rolex has brought or won actions over altered watches and dials in France, Canada and the UK ([Canada](https://www.thehourmarkers.com/articles/rolex-lawsuit-against-bijoux-medusa), [France](https://www.everestbands.com/blogs/bezel-barrel/rolex-wins-lawsuit-against-custom-atelier-skeleton-concept), [UK](https://www.lexology.com/library/detail.aspx?g=6aa7ac00-1781-4901-b79e-fe60cb185348)) [unverified against court records]. These concern modified genuine watches, not look-alike new builds, but logos and origin confusion are the common thread.
- Jewellers commonly say reference photos guide general traits only and that they will not copy protected designs, logos or signature motifs ([example policies and discussion](https://www.goodstoneinc.com/blogs/news/can-a-jeweler-recreate-a-ring-you-saw-online) [vendor]).
- Stripe Connect can delay payouts per milestone, but Stripe says it does not provide escrow, so do not use that word ([overview](https://zeroic.in/blog/marketplace-escrow-payments-stripe-connect) [unverified]; hold limits vary by country).
- Off-platform payment requests are a recognised marketplace risk; Etsy bans them ([policy](https://www.etsy.com/legal/policy/off-platform-transactions/1254654515806)).
- EU/UK distance sales: goods made to the buyer's specification have no 14-day withdrawal right ([Directive art. 16(c)](https://www.legislation.gov.uk/eudr/2011/83/article/16)); this does not by itself remove rights for faulty goods [unverified here].
- UK: gold and silver watch cases generally need hallmarking before sale ([Assay Office guidance](https://www.assayofficelondon.co.uk/media/3227/hallmarking-guidance-leaflet-2022.pdf); thresholds not checked). Exotic straps shipped abroad may need CITES permits ([50 CFR 23.70](https://www.law.cornell.edu/cfr/text/50/23.70); importing-country rules also apply).

### Presentation
- A student concept for Audemars Piguet found fewer, better framed choices felt more luxurious, with the preview filling most of the screen ([case study](https://dillonb.design/work/audemars-piguet-configurator) [unverified, no user testing]).
- An open-source demo moves through reveal, dial, profile and studio views while parts change in place ([Meridian](https://github.com/melissamahfouf6-droid/meridian-watch)).
- Macro views expose modelling errors, and dial and crystal need their own lighting ([CGI guide](https://www.artivoxa.com/luxury-watch-cgi/) [vendor]).
- B.R.M says its configurator can now be driven by AI assistants ([announcement](https://brm-chronographes.com/en/blog-service-client-c6.html) [vendor]).

### Ranked improvements (beyond the current plan and contract)
1. **Photo read-back:** the chat lists what it took from the photo (shape, colour, finish) and what it will not copy; the client ticks what to keep.
2. **IP guard:** fixed (not model-only) checks for brand names in briefs and commissions, a "no logos or copies" confirmation on upload and quote, and a report button.
3. **Fuller quotes:** valid-until date, deposit share, revision rounds, cancellation and warranty terms, plus notices for made-to-order rights, hallmarking and exotic straps.
4. **Maker verification:** application with trader details and portfolio, pending/verified states, and a plain statement of what "verified" checked.
5. **Milestones with evidence:** a photo and note at each stage, expected date, and a visible timeline for the client.
6. **Safe uploads:** re-encode and downscale in the browser to drop metadata; errors shown beside the attach button.
7. **Frozen specification:** acceptance snapshots the design; later changes are a priced change request both sides approve.
8. **Answer, then act:** short answers, two or three follow-up buttons, and "ask a watchmaker" that carries the design into a thread.
9. **Honest money wording:** say no money is taken yet, never "escrow", and warn against paying off-platform.
10. **Atelier presentation:** large watch that stays in view, with dial close-up and profile views and few choices at a time.
