// Example watchmakers for the browser demo only. Every person, workshop and fact here is invented, and every screen
// that shows them says "Demo watchmaker". They have no photographs: the portrait is a monogram of their initials and the workshop
// pictures are neutral line drawings (`ph`), each labelled as an example. A watch drawing (`art`, a preset in catalog.js) is only
// ever used for a piece of past work, never for a person or a workshop.
import { INSPIRATION, inspirationDesign } from './inspiration.js';
import { normalize } from './engine.js';
const work = (art, title, year, text, techniques) => ({ art, title, year, text, techniques });
const page = (p) => ({
  status: 'published', portrait: null, techniquesNote: '', sourced: '', video: '', currency: 'EUR', publishedAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  cover: { ph: 'bench' }, bench: [{ ph: 'tools', caption: 'The tools (example drawing)' }, { ph: 'room', caption: 'The room (example drawing)' }], honours: [], ...p,
});

const MAKERS = [
  {
    id: 'demo-maker-1', name: 'Élodie Varnier', workshop: 'Atelier Brume', country: 'CH', years: 19, specialities: ['Grand feu enamel', 'Hand finishing'],
    bio: 'Enamel dials and hand-finished dress watches, one at a time.',
    page: page({
      city: 'La Chaux-de-Fonds', headline: 'Enamel dials fired by hand, and movements finished to be looked at.',
      story: 'I grew up above my grandfather’s repair shop and learned to hold tweezers before I could ride a bicycle. After school I trained as a watchmaker, then spent eleven years finishing movements for other people’s names.\n\nIn 2018 I took a bench of my own. I make about six watches a year. Each dial is fired in my own kiln, usually five or six times, and I throw away more than I keep.\n\nI like quiet watches: thin, clear, made to be worn for forty years and then handed on.',
      training: [{ text: 'Watchmaking school, four-year diploma', years: '2003–2007' }, { text: 'Movement finisher in a complications workshop', years: '2007–2018' }, { text: 'Own atelier', years: '2018–' }],
      techniques: ['Grand feu enamel', 'Hand finishing', 'Anglage', 'Heat bluing', 'Regulation'],
      inHouse: 'Dials, hands, all finishing and assembly, regulation in six positions.', sourced: 'Movement blanks, cases to my drawings, crystals and straps.',
      work: [work('dress', 'Sonata in white', 2024, 'White grand feu enamel, blued hands, rose gold case.', 'Enamel, heat bluing'), work('salon', 'Arcade', 2023, 'A rectangular hand-wound watch for an architect.', 'Anglage, black polish'), work('default', 'Blue hour', 2022, 'Sunburst blue dial, the first watch under my own name.', 'Hand finishing')],
      honours: [{ kind: 'membership', text: 'Member of a regional guild of independent watchmakers', year: 2020 }],
      languages: ['French', 'English', 'German'], leadMin: 20, leadMax: 32, priceMin: 9000, priceMax: 28000, currency: 'CHF',
      how: 'We begin with a long conversation. I then send a drawing, and nothing is cut until you approve it. You get photos at every step, and I answer messages within two working days.',
    }),
  },
  {
    id: 'demo-maker-2', name: 'Haruto Minase', workshop: 'Kōbō Hoshizora', country: 'JP', years: 12, specialities: ['Dial making', 'Case making'],
    bio: 'Small cases and textured dials, made in a two-person workshop.',
    page: page({
      city: 'Nagano', headline: 'Small, light watches with dials you want to touch.',
      story: 'I trained as a machinist and came to watches sideways, by making a case for a friend. That case took me four months and taught me how much I did not know.\n\nToday my partner and I make cases and dials ourselves on two lathes and one old milling machine. We work in titanium and steel, and we keep watches under 38 millimetres because that is what we like to wear.\n\nWe make about ten watches a year and keep a notebook for each one.',
      training: [{ text: 'Precision machinist, apprenticeship', years: '2008–2012' }, { text: 'Evening watchmaking course', years: '2013–2015' }, { text: 'Kōbō Hoshizora', years: '2015–' }],
      techniques: ['Case making', 'Dial making', 'Hand finishing', 'Regulation'],
      inHouse: 'Cases, casebacks, crowns, dials and all assembly.', sourced: 'Movements, hands, crystals, gaskets.',
      work: [work('field', 'Expedition 37', 2025, 'Matte titanium field watch, sand-textured dial.', 'Case making'), work('travel', 'Meridian', 2024, 'Two time zones for a pilot.', 'Dial making'), work('dive', 'Abyss', 2023, 'A 200 metre diver, tested in our own pressure tank.', 'Case making, regulation')],
      languages: ['Japanese', 'English'], leadMin: 12, leadMax: 20, priceMin: 3500, priceMax: 9000, currency: 'USD',
      how: 'Please tell us your wrist size and how you will wear the watch. We send photos from the bench every week or two. We write in English slowly but carefully.',
    }),
  },
  {
    id: 'demo-maker-3', name: 'Jonas Altreuter', workshop: 'Werkstatt Falkenried', country: 'DE', years: 24, specialities: ['Complications', 'Restoration'],
    bio: 'Chronographs and restoration. Twenty-four years at the bench.',
    page: page({
      city: 'Dresden', headline: 'Chronographs built and regulated by one pair of hands.',
      story: 'For fifteen years I restored chronographs that other people had given up on. You learn a movement best when you have to make the part that is missing.\n\nSince 2017 I also build new watches, mostly chronographs and calendars, in small numbers. I am not fast. A chronograph takes me about seven months.\n\nEvery watch leaves with its timing sheet and my drawings, so that any good watchmaker can service it after me.',
      training: [{ text: 'Watchmaker apprenticeship, journeyman certificate', years: '1998–2002' }, { text: 'Master watchmaker certificate', years: '2006' }, { text: 'Restoration workshop for vintage chronographs', years: '2002–2017' }, { text: 'Werkstatt Falkenried', years: '2017–' }],
      techniques: ['Complications', 'Restoration', 'Movement design', 'Anglage', 'Regulation'],
      inHouse: 'Chronograph levers and bridges, finishing, assembly, regulation.', sourced: 'Base movements, cases, dials to my drawings.',
      work: [work('chrono', 'Paddock', 2025, 'Column-wheel chronograph with a tachymeter dial.', 'Complications'), work('travel', 'Second time zone', 2023, 'A traveller’s watch with a jumping hour hand.', 'Movement design')],
      honours: [{ kind: 'press', text: 'Profile in a regional crafts magazine', year: 2022 }],
      languages: ['German', 'English'], leadMin: 26, leadMax: 40, priceMin: 12000, priceMax: 45000, currency: 'EUR',
      how: 'I say plainly what I can and cannot make. You approve the drawing, then the movement, then the finished watch. I prefer few, long messages to many short ones.',
    }),
  },
  {
    id: 'demo-maker-4', name: 'Moira Kessock', workshop: 'Tidewright & Daughter', country: 'GB', years: 9, specialities: ['Hand engraving', 'Guilloché'],
    bio: 'Engraved and engine-turned dials from a small Scottish workshop.',
    page: page({
      city: 'Edinburgh', headline: 'Hand engraving and engine turning, on watches made to be read.',
      story: 'I was a silver engraver first. Watches came when a client asked me to engrave a caseback, and I could not stop looking at what was inside.\n\nI now make dials on a rose engine older than my grandmother, and I engrave every case myself. My mother keeps the books and tests every watch for a week before it leaves, which is why her name is on the door too.\n\nI make eight to ten watches a year.',
      training: [{ text: 'Silversmithing and engraving, degree', years: '2011–2014' }, { text: 'Engraver for a jewellery workshop', years: '2014–2017' }, { text: 'Tidewright & Daughter', years: '2017–' }],
      techniques: ['Hand engraving', 'Guilloché', 'Dial making', 'Heat bluing'],
      inHouse: 'Dials, engraving, hands, assembly and testing.', sourced: 'Movements and cases.',
      work: [work('salon', 'Arcade, engraved', 2025, 'Art-deco rectangle with an engraved bezel.', 'Hand engraving'), work('dress', 'Wedding watch', 2024, 'Engine-turned silver dial, initials on the back.', 'Guilloché'), work('default', 'Harbour', 2023, 'Wave pattern dial in deep blue.', 'Guilloché, heat bluing')],
      languages: ['English'], leadMin: 14, leadMax: 24, priceMin: 4500, priceMax: 14000, currency: 'EUR',
      how: 'Send me a few lines about who the watch is for. I draw by hand first, then on the computer. You see the dial before it goes near a case.',
    }),
  },
  {
    id: 'demo-maker-5', name: 'Sandro Belmare', workshop: 'Bottega Ventolina', country: 'IT', years: 16, specialities: ['Skeletonising', 'Hand finishing'],
    bio: 'Openworked movements, cut and finished by hand.',
    page: page({
      city: 'Bologna', headline: 'Movements opened up by hand, until only what is needed is left.',
      story: 'My father repaired clocks in a shop the size of a cupboard. I learned from him that a movement is a small machine, and that a machine can be beautiful when nothing in it is hidden.\n\nI skeletonise movements with a piercing saw and files. One movement takes me six to eight weeks, and I photograph every stage because clients like to see how much metal ends up on the bench.\n\nI work alone and take five or six commissions a year.',
      training: [{ text: 'Family clock repair workshop', years: '2004–2010' }, { text: 'Watchmaking school, technician course', years: '2010–2012' }, { text: 'Bottega Ventolina', years: '2012–' }],
      techniques: ['Skeletonising', 'Hand finishing', 'Anglage', 'Hand engraving'],
      inHouse: 'Skeletonising, bevelling, engraving, assembly.', sourced: 'Base movements, cases, crystals, straps.',
      work: [work('travel', 'Meridian, opened', 2025, 'A travel watch with an openworked dial side.', 'Skeletonising'), work('chrono', 'Open chronograph', 2023, 'Bridges cut back to show the column wheel.', 'Skeletonising, anglage')],
      languages: ['Italian', 'English', 'French'], leadMin: 18, leadMax: 30, priceMin: 7000, priceMax: 22000, currency: 'EUR',
      how: 'I show you the movement before and after. If you want to keep more metal, or less, you say so at the drawing. I do not rush, and I tell you if I am late.',
    }),
  },
];

/** Add the example watchmakers to the demo's data when they are not there yet. */
// Example gallery designs for the example watchmakers: real studio designs (a gallery watch with a few values changed), so each
// can be opened, changed and ordered like any other. Labelled as examples wherever they are shown. [maker, base design, name, words, changes, price, currency, weeks]
const PIECES = [
  ['demo-maker-1', 'candlewick', 'Brume No. 3', 'Ivory enamel fired in my own kiln, in a slimmer case.', { caseDiameter: 36 }, 9800, 'CHF', 26],
  ['demo-maker-1', 'midnight-sonnet', 'Brume Nocturne', 'The same hand, a night-blue dial.', { caseDiameter: 38 }, 11200, 'CHF', 30],
  ['demo-maker-2', 'midnight-sonnet', 'Hoshizora 38', 'A quiet blue dial I cut and print myself.', { caseDiameter: 37 }, 6400, 'USD', 18],
  ['demo-maker-2', 'candlewick', 'Yoake', 'First light: a pale dial and a thin case.', { caseDiameter: 38 }, 5900, 'USD', 16],
  ['demo-maker-3', 'candlewick', 'Falkenried Klassik', 'Built to be serviced for a hundred years.', { caseDiameter: 39 }, 8700, 'EUR', 24],
  ['demo-maker-3', 'midnight-sonnet', 'Falkenried Blau', 'A sober blue watch for every day.', { caseDiameter: 40 }, 8900, 'EUR', 24],
  ['demo-maker-4', 'candlewick', 'Tidewright One', 'Engraved by hand at the bench by the harbour.', { caseDiameter: 40 }, 7200, 'EUR', 22],
  ['demo-maker-4', 'midnight-sonnet', 'Harbour Night', 'Deep blue, with an engraved case back.', { caseDiameter: 39 }, 7600, 'EUR', 22],
  ['demo-maker-5', 'midnight-sonnet', 'Ventolina Notte', 'Hand-finished bridges under a night dial.', { caseDiameter: 41 }, 6900, 'EUR', 20],
  ['demo-maker-5', 'candlewick', 'Ventolina Sera', 'Warm, slim and finished by hand.', { caseDiameter: 35 }, 6600, 'EUR', 20],
];
export function seedDemoMakers(db) {
  for (const m of MAKERS) {
    if (!db.users.some((u) => u.id === m.id)) db.users.push({ ...JSON.parse(JSON.stringify(m)), role: 'maker', verified: true, seed: true });
  }
  if (!Array.isArray(db.gallery)) db.gallery = [];
  PIECES.forEach(([makerId, base, title, text, patch, price, currency, weeks], i) => {
    const id = `demo-piece-${i + 1}`, entry = INSPIRATION.find((e) => e.id === base);
    if (!entry || db.gallery.some((g) => g.id === id)) return;
    db.gallery.push({ id, makerId, title, text, price, currency, weeks, design: normalize({ ...inspirationDesign(entry), ...patch }), photos: [], state: 'approved', example: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });
  });
  return db;
}

// ---------- the example watchmakers answer, so the whole flow can be seen without a second person ----------
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
export const DEMO_WAIT = 8000; // milliseconds before an example watchmaker does its part
const DEMO_NOTE = 'Demo: an example watchmaker did this step by itself. A real watchmaker adds real photos here.';

/**
 * Example watchmakers send sample offers to an open commission, and one that is chosen does its own steps after a short
 * wait. `market` is the rules module; `at` is the time now. Returns true when something changed.
 */
export function demoMakersAct(db, market, at = Date.now()) {
  let changed = false;
  const seeds = db.users.filter((u) => u.seed);
  const attempt = (fn) => { try { fn(); changed = true; } catch { /* the rules said no: the example watchmaker simply waits */ } };
  for (const c of db.commissions) {
    if (c.status === 'open') {
      const from = Array.isArray(c.offersFrom) ? c.offersFrom : [];
      const asked = Array.isArray(c.invited) ? c.invited : [];
      const able = [...seeds.filter((m) => asked.includes(m.id)), ...seeds.filter((m) => !asked.includes(m.id) && (!from.length || from.includes(m.country)))].slice(0, 3);
      able.forEach((m, i) => {
        if (c.quotes.some((q) => q.makerId === m.id) || at - Date.parse(c.createdAt) < DEMO_WAIT * (i + 1)) return;
        const p = m.page ?? {}, low = p.priceMin ?? 4000, high = p.priceMax ?? 12000;
        attempt(() => market.quoteCommission(db, m, c.id, {
          price: Math.round((low + (high - low) * (0.2 + 0.15 * i)) / 100) * 100, weeks: (p.leadMin ?? 14) + 2 * i, currency: p.currency ?? 'EUR', quality: 'fine', confirmed: true,
          notes: 'Demo offer: an example to show how offers look. Not a real price.',
          terms: { shipping: 'Insured courier, signed for', insured: true, included: 'Technical drawing, strap, presentation box.' },
        }));
      });
      continue;
    }
    const o = c.order, m = o && seeds.find((u) => u.id === o.makerId);
    if (!m || o.cancelled || o.dispute?.status === 'open' || at - Date.parse(o.since) < DEMO_WAIT) continue;
    let seen;
    try { seen = market.getCommission(db, m, c.id).order; } catch { continue; }
    const step = seen.steps.find((s) => s.key === seen.next.key);
    if (seen.next.actor !== 'maker' || !step) continue;
    attempt(() => {
      const photos = step.photo ? [market.addUpload(db, m, { mime: 'image/png', size: 70, url: PIXEL }).id] : [];
      market.postStep(db, m, c.id, {
        done: true, notes: DEMO_NOTE, photos,
        ...(step.readings && { readings: { rate: 2, waterBar: 5, reserve: 42 } }),
        ...(step.shipping && { shipping: { carrier: 'Demo courier', tracking: 'DEMO-0001', insuredValue: Math.round(seen.money.total / 100) } }),
      });
    });
  }
  return changed;
}
