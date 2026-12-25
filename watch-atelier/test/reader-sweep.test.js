// The offline reader, swept: verbs x parts x colours, materials, finishes and stones, with slips of the finger and Hebrew.
// Every sentence names ONE part and ONE thing. Each must (1) change that part to that thing, (2) change no other part,
// except what the engine must move with it AND the reply states, and (3) say truthfully what was done.
// Set SWEEP_REPORT=1 to print every sentence that fails with what the reader did.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, autofix } from '../public/js/engine.js';
import { sketch } from '../public/js/designer.js';
import { readDetails } from '../public/js/details.js';
import { CALIBERS } from '../public/js/catalog.js';

const START = {};
const start = (brief, more = {}) => normalize({ ...(START[brief] ??= normalize(sketch({ brief }).options[0].design)), ...more });
const DIVER = 'steel diver with green dial', DRESS = 'steel dress watch', CHRONO = 'steel chronograph with white dial', FIELD = 'bronze field watch with a cream dial';

// ----- what belongs to each part -----
const OWN = {
  case: ['caseMaterial', 'caseFinish', 'coating', 'caseTint', 'caseTintKind'],
  bezel: ['bezel', 'bezelColor', 'bezelTint', 'bezelInsert', 'gem', 'gemSetting', 'details'],
  dial: ['dialColor', 'dialFinish', 'dialArt', 'dialLayout'],
  markers: ['markers', 'markerColor', 'markerTint', 'markerMake', 'gem', 'gemSetting', 'details'],
  hands: ['handStyle', 'handColor', 'handTint'],
  crown: ['crown', 'crownStyle', 'crownTint', 'crownSize', 'crownGuards', 'details'],
  back: ['caseback'],
  strap: ['strap', 'strapColor', 'stitching', 'stitchTint'],
  buckle: ['buckleMetal', 'buckleFinish', 'buckleShape', 'buckleTint', 'clasp'],
  crystal: ['crystal', 'crystalShape', 'arCoating'],
  smalldials: ['subdials'],
  date: ['dateWindow'],
  lume: ['lume'],
  all: ['caseFinish', 'buckleFinish', 'coating', 'caseTint', 'caseTintKind', 'dialColor', 'strapColor'],
};
// how a reply names a part that moved along (a knock-on must be stated)
const SAID = {
  case: /case|coat|metal|steel|titanium|bronze|gold|ceramic|carbon/i, bezel: /bezel|stones?|ring/i, dial: /dial/i, markers: /marker|numeral|hours|stones?/i, hands: /hands?/i, crown: /crown/i, back: /back/i,
  strap: /strap|bracelet|stitch|band/i, buckle: /buckle|clasp/i, crystal: /crystal|glass/i, smalldials: /small dials?|sub-?dials?/i, date: /date/i, lume: /lume|glow/i,
};
const EXTRA = { caliber: /movement|runs on|wind|quartz|automatic/i, waterResistance: /water| m\b|metres/i, lugWidth: /strap|lug|wide/i, caseDiameter: /mm|wide|size/i, customWork: /watchmaker|note/i, details: /note|stone|drawn|marked/i, purpose: /purpose|diving|dress/i, thicknessTarget: /thick|thin/i, lumeDial: /lume|glow/i, handLume: /lume|glow/i, quality: /finish|level/i };
const partOfField = (f) => Object.keys(OWN).find((p) => p !== 'all' && OWN[p].includes(f));

// ----- what colour a part is drawn in -----
const hsl = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, s, l]; };
const IS = {
  black: (h, s, l) => l < 0.14, white: (h, s, l) => l > 0.82 && s < 0.5, red: (h, s, l) => (h < 16 || h > 340) && s > 0.4 && l > 0.14 && l < 0.7, orange: (h, s, l) => h >= 16 && h < 42 && s > 0.5 && l > 0.3,
  green: (h, s, l) => h > 85 && h < 170 && s > 0.2, blue: (h, s, l) => h > 195 && h < 250 && s > 0.3, brown: (h, s, l) => h > 8 && h < 45 && l < 0.4 && l > 0.1, yellow: (h, s, l) => h > 42 && h < 65 && s > 0.5,
  purple: (h, s, l) => h > 255 && h < 300 && s > 0.2, pink: (h, s, l) => (h > 300 || h < 5) && l > 0.5 && s > 0.4, gold: (h, s, l) => h > 30 && h < 55 && s > 0.3 && l > 0.4,
};
const TONE = { silver: '#d5d8de', gold: '#d8b566', gilt: '#d8b566', black: '#0d0e10', blued: '#23408c', white: '#f4f2ec', blue: '#23508c', 'blue-painted': '#2456c8', green: '#20452f', 'dlc-black': '#0d0e10', 'pvd-gold': '#d8b566', 'pvd-rose': '#d49a7a' };
const drawn = {
  case: (d) => d.caseTint || TONE[d.coating] || '', bezel: (d) => d.bezelTint || TONE[d.bezelColor] || '', dial: (d) => d.dialColor, markers: (d) => d.markerTint || TONE[d.markerColor] || '',
  hands: (d) => d.handTint || TONE[d.handColor] || '', crown: (d) => d.crownTint, strap: (d) => d.strapColor, buckle: (d) => d.buckleTint || TONE[d.buckleMetal] || '',
  smalldials: (d) => { try { return JSON.parse(d.subdials || '[]')[0]?.colour ?? ''; } catch { return ''; } },
};
const isColour = (part, name) => (d) => { const hex = drawn[part](d); return /^#[0-9a-f]{6}$/i.test(hex) && IS[name](...hsl(hex)); };
const stonesAt = (host, stone) => (d) => (host === 'markers' ? (d.gemSetting === 'indices' && new RegExp(stone).test(d.gem)) : host === 'bezel' ? (d.bezel === 'gemset' && d.gemSetting !== 'indices' && new RegExp(stone).test(d.gem)) : false)
  || readDetails(d.details).some((m) => m.kind === 'stones' && m.host === host && new RegExp(stone).test(m.material));
const is = (field, value) => (d) => (value instanceof RegExp ? value.test(String(d[field])) : d[field] === value);

// ----- the sentences -----
const CASES = [];
const add = (on, say, part, want, named, more = {}) => CASES.push({ on, say, part, want, named, ...more });
const COLOUR_WORD = { black: /black|dlc/i, white: /white/i, red: /red/i, orange: /orange/i, green: /green/i, blue: /blue/i, brown: /brown/i, gold: /gold|gilt/i, yellow: /yellow/i, purple: /purple/i, pink: /pink/i };
const colour = (on, say, part, name, more) => add(on, say, part, isColour(part, name), COLOUR_WORD[name], more);

// colours, by every verb and both word orders
for (const c of ['black', 'blue', 'red', 'white']) { colour(DIVER, `make the case ${c}`, 'case', c); colour(DRESS, `change the case to ${c}`, 'case', c); }
colour(DIVER, 'coat the case black', 'case', 'black'); colour(DRESS, 'coat it black', 'case', 'black'); colour(DIVER, 'make it black', 'case', 'black'); colour(DIVER, 'paint the case green', 'case', 'green');
colour(DRESS, 'coat it gold', 'case', 'gold'); colour(DIVER, 'make the case gold', 'case', 'gold'); colour(DRESS, 'a black case', 'case', 'black'); colour(DIVER, 'i want the case blue', 'case', 'blue');
colour(DRESS, 'please make the watch black', 'case', 'black'); colour(DIVER, 'coat the watch in black', 'case', 'black'); colour(CHRONO, 'plate it in gold', 'case', 'gold'); colour(CHRONO, 'the case in red', 'case', 'red');
for (const c of ['blue', 'red', 'green']) { colour(DIVER, `make the bezel ${c}`, 'bezel', c); colour(DIVER, `change the bezel to ${c}`, 'bezel', c); }
colour(DRESS, 'make the bezel black', 'bezel', 'black'); colour(DIVER, 'a blue bezel', 'bezel', 'blue'); colour(DIVER, 'replace the bezel with a red one', 'bezel', 'red'); colour(DRESS, 'coat the bezel black', 'bezel', 'black');
for (const c of ['black', 'red', 'blue', 'white', 'orange']) { colour(DIVER, `make the dial ${c}`, 'dial', c); colour(DRESS, `change the dial to ${c}`, 'dial', c, { before: { dialColor: '#20452f' } }); }
colour(DIVER, 'replace the green dial with a blue one', 'dial', 'blue'); colour(DIVER, 'a purple dial', 'dial', 'purple'); colour(DIVER, 'paint the dial yellow', 'dial', 'yellow'); colour(DIVER, 'the dial in pink', 'dial', 'pink');
for (const c of ['white', 'gold', 'black', 'red']) { colour(DIVER, `make the markers ${c}`, 'markers', c, { before: { markerColor: 'silver' } }); colour(DRESS, `change the hour markers to ${c}`, 'markers', c, { before: { markerColor: 'silver' } }); }
colour(DIVER, 'blue hour markers', 'markers', 'blue'); colour(DRESS, 'paint the markers orange', 'markers', 'orange');
for (const c of ['orange', 'black', 'gold', 'white', 'red']) { colour(DIVER, `make the hands ${c}`, 'hands', c); colour(DRESS, `change the hands to ${c}`, 'hands', c, { before: { handColor: 'blued' } }); }
colour(DIVER, 'replace the hands with blue ones', 'hands', 'blue'); colour(DRESS, 'green hands', 'hands', 'green'); colour(DIVER, 'paint the hands yellow', 'hands', 'yellow');
for (const c of ['red', 'black', 'blue']) { colour(DIVER, `make the crown ${c}`, 'crown', c); colour(DRESS, `change the crown to ${c}`, 'crown', c); }
colour(DIVER, 'an orange crown', 'crown', 'orange'); colour(DRESS, 'coat the crown black', 'crown', 'black');
for (const c of ['black', 'blue', 'green', 'red']) { colour(DRESS, `make the strap ${c}`, 'strap', c, { before: { strapColor: '#5a3a26' } }); colour(DRESS, `change the strap to ${c}`, 'strap', c, { before: { strapColor: '#5a3a26' } }); }
colour(DRESS, 'make the strap brown', 'strap', 'brown', { before: { strapColor: '#0d0e10' } }); colour(DRESS, 'a white strap', 'strap', 'white'); colour(DRESS, 'dye the strap orange', 'strap', 'orange'); colour(DRESS, 'replace the strap with a blue one', 'strap', 'blue');
colour(DRESS, 'make the buckle black', 'buckle', 'black'); colour(DIVER, 'change the buckle to black', 'buckle', 'black'); colour(DRESS, 'coat the buckle black', 'buckle', 'black'); colour(DRESS, 'a black clasp', 'buckle', 'black');
for (const c of ['black', 'blue', 'red']) colour(CHRONO, `make the small dials ${c}`, 'smalldials', c);
colour(CHRONO, 'change the subdials to green', 'smalldials', 'green');

// materials
for (const [w, v] of [['titanium', 'titanium-5'], ['bronze', 'bronze'], ['ceramic', 'ceramic'], ['platinum', 'platinum'], ['carbon', 'forged-carbon']]) { add(DIVER, `make the case ${w}`, 'case', is('caseMaterial', v), new RegExp(w, 'i')); add(DRESS, `change the case to ${w}`, 'case', is('caseMaterial', v), new RegExp(w, 'i')); }
add(DIVER, 'replace the steel with titanium', 'case', is('caseMaterial', 'titanium-5'), /titanium/i); add(FIELD, 'make the case steel', 'case', is('caseMaterial', 'steel-316l'), /steel/i); add(FIELD, 'change the bronze to steel', 'case', is('caseMaterial', 'steel-316l'), /steel/i);
add(DRESS, 'a titanium case', 'case', is('caseMaterial', 'titanium-5'), /titanium/i); add(DIVER, 'make it titanium', 'case', is('caseMaterial', 'titanium-5'), /titanium/i); add(DIVER, 'make it bronze', 'case', is('caseMaterial', 'bronze'), /bronze/i);
for (const [w, v] of [['rubber', 'rubber'], ['nato', 'nato'], ['suede', 'suede'], ['canvas', 'canvas'], ['alligator', 'alligator']]) { add(DRESS, `change the strap to ${w}`, 'strap', is('strap', v), new RegExp(w, 'i'), { before: { strap: 'calf' } }); add(DIVER, `replace the bracelet with a ${w} strap`, 'strap', is('strap', v), new RegExp(w, 'i')); }
add(DRESS, 'make the strap leather', 'strap', is('strap', /calf|alligator|cordovan/), /leather|calf/i, { before: { strap: 'rubber' } }); add(DRESS, 'replace the strap with a steel bracelet', 'strap', is('strap', 'bracelet'), /bracelet/i);
add(DRESS, 'replace the leather strap with a mesh bracelet', 'strap', is('strap', 'milanese'), /mesh|milanese/i); add(DRESS, 'change to a rubber strap', 'strap', is('strap', 'rubber'), /rubber/i); add(DRESS, 'a metal bracelet instead of the strap', 'strap', is('strap', 'bracelet'), /bracelet/i);
add(FIELD, 'swap the strap for a steel bracelet', 'strap', is('strap', 'bracelet'), /bracelet/i); add(FIELD, 'a steel bracelet', 'strap', is('strap', 'bracelet'), /bracelet/i); add(DRESS, 'put it on a bracelet', 'strap', is('strap', 'bracelet'), /bracelet/i);
add(DIVER, 'change the crystal to mineral glass', 'crystal', is('crystal', 'mineral'), /mineral/i); add(DRESS, 'replace the crystal with acrylic', 'crystal', is('crystal', 'acrylic'), /acrylic/i); add(DRESS, 'make the crystal sapphire', 'crystal', is('crystal', 'sapphire'), /sapphire/i, { before: { crystal: 'mineral' } });
add(DRESS, 'replace the glass with mineral glass', 'crystal', is('crystal', 'mineral'), /mineral/i); add(DRESS, 'an acrylic crystal', 'crystal', is('crystal', 'acrylic'), /acrylic/i); add(DRESS, 'make the crystal domed', 'crystal', is('crystalShape', 'domed'), /dome/i, { before: { crystalShape: 'flat' } });
for (const s of ['change to a glass back', 'replace the back with a glass one', 'make the back glass', 'a see-through back', 'add a display back', 'make the back transparent', 'change the back to sapphire', 'open the back']) add(DRESS, s, 'back', is('caseback', 'display'), /display|see-through|glass|sapphire/i, { before: { caseback: 'solid' } });
for (const s of ['make the back solid', 'change to a solid back', 'replace the glass back with a solid one', 'a closed back', 'change the back to steel']) add(DRESS, s, 'back', is('caseback', 'solid'), /solid|closed/i, { before: { caseback: 'display' } });
for (const [w, v] of [['meteorite', 'meteorite'], ['mother of pearl', 'mop'], ['enamel', 'enamel'], ['sunburst', 'sunburst']]) { add(DIVER, `make the dial ${w}`, 'dial', is('dialFinish', v), new RegExp(w === 'mother of pearl' ? 'pearl' : w, 'i')); add(DRESS, `change the dial to ${w}`, 'dial', is('dialFinish', v), new RegExp(w === 'mother of pearl' ? 'pearl' : w, 'i'), { before: { dialFinish: 'matte' } }); }
add(DRESS, 'make the dial matte', 'dial', is('dialFinish', 'matte'), /matte/i, { before: { dialFinish: 'sunburst' } });
add(DRESS, 'make the buckle titanium', 'buckle', is('buckleMetal', 'titanium-5'), /titanium/i); add(DRESS, 'change the buckle to gold', 'buckle', is('buckleMetal', /gold/), /gold/i); add(FIELD, 'make the buckle steel', 'buckle', is('buckleMetal', 'steel-316l'), /steel/i);
add(DRESS, 'replace the buckle with a folding clasp', 'buckle', is('clasp', 'folding'), /folding/i); add(DRESS, 'a rose gold buckle', 'buckle', is('buckleMetal', /rose/), /rose/i);
add(DIVER, 'replace the bezel with a fluted one', 'bezel', is('bezel', 'fluted'), /fluted/i); add(DIVER, 'make the bezel smooth', 'bezel', is('bezel', 'smooth'), /smooth|plain/i); add(DRESS, 'change the bezel to a fluted bezel', 'bezel', is('bezel', 'fluted'), /fluted/i);
add(DIVER, 'make the bezel insert aluminium', 'bezel', is('bezelInsert', 'aluminium'), /alumin/i); add(DRESS, 'a coin edge bezel', 'bezel', is('bezel', 'coin'), /coin/i);

// finishes
for (const s of ['polish the case', 'mirror polish the case', 'make the case polished', 'polish it', 'a polished case', 'make it shiny', 'polish the watch']) add(DIVER, s, 'case', is('caseFinish', 'polished'), /polish/i);
for (const s of ['brush the case', 'make the case brushed', 'brush it', 'change the case to a brushed finish', 'a satin case']) add(DRESS, s, 'case', is('caseFinish', 'brushed'), /brush/i, { before: { caseFinish: 'polished' } });
for (const s of ['make the case matte', 'a matte case', 'bead blast the case']) add(DIVER, s, 'case', is('caseFinish', 'beadblast'), /matte|blast/i);
for (const s of ['polish the buckle', 'make the buckle polished', 'a polished buckle']) add(DRESS, s, 'buckle', is('buckleFinish', 'polished'), /polish/i, { before: { caseFinish: 'brushed' } });
for (const s of ['brush the buckle', 'change the buckle to brushed']) add(DRESS, s, 'buckle', is('buckleFinish', 'brushed'), /brush/i, { before: { caseFinish: 'polished' } });
add(DIVER, 'mirror polish everything', 'all', (d) => d.caseFinish === 'polished' && d.buckleFinish === 'polished', /polish/i); add(DRESS, 'brush everything', 'all', (d) => d.caseFinish === 'brushed' && d.buckleFinish === 'brushed', /brush/i, { before: { caseFinish: 'polished' } });
add(DRESS, 'make everything black', 'all', (d) => isColour('case', 'black')(d) && isColour('dial', 'black')(d) && isColour('strap', 'black')(d), /black[^]*dial[^]*strap|dial[^]*strap[^]*black/i, { before: { strapColor: '#5a3a26' } });

// stones
for (const [w, v] of [['diamonds', 'diamond'], ['rubies', 'ruby'], ['sapphires', 'sapphire'], ['emeralds', 'emerald']]) {
  add(DRESS, `add ${w} to the bezel`, 'bezel', stonesAt('bezel', v), new RegExp(v === 'ruby' ? 'rub' : v, 'i'));
  add(DIVER, `replace the hour markers with ${w}`, 'markers', stonesAt('markers', v), new RegExp(v === 'ruby' ? 'rub' : v, 'i'));
  add(DRESS, `${w} at the hours`, 'markers', stonesAt('markers', v), new RegExp(v === 'ruby' ? 'rub' : v, 'i'));
}
add(DIVER, 'add rubies to the markers', 'markers', stonesAt('markers', 'ruby'), /rub/i); add(DRESS, 'make the markers diamonds', 'markers', stonesAt('markers', 'diamond'), /diamond/i); add(DIVER, 'diamond hour markers', 'markers', stonesAt('markers', 'diamond'), /diamond/i);
add(DRESS, 'ruby markers', 'markers', stonesAt('markers', 'ruby'), /rub/i); add(DRESS, 'rubies instead of the hour markers', 'markers', stonesAt('markers', 'ruby'), /rub/i); add(DRESS, 'set the bezel with diamonds', 'bezel', stonesAt('bezel', 'diamond'), /diamond/i);
add(DRESS, 'a diamond bezel', 'bezel', stonesAt('bezel', 'diamond'), /diamond/i); add(DRESS, 'replace the bezel with a diamond bezel', 'bezel', stonesAt('bezel', 'diamond'), /diamond/i);
for (const [s, v] of [['add an emerald to the crown', 'emerald'], ['a ruby in the crown', 'ruby'], ['add a sapphire to the crown', 'sapphire'], ['put a diamond in the crown', 'diamond']]) add(DIVER, s, 'crown', (d) => readDetails(d.details).some((m) => m.kind === 'stones' && m.host === 'crown' && new RegExp(v).test(m.material)), new RegExp(v === 'ruby' ? 'rub' : v, 'i'));
add(DRESS, 'remove the diamonds', 'bezel', (d) => d.gem === 'none', /stones?|diamond/i, { before: { bezel: 'gemset', gem: 'lab-diamond' } });

// shapes and styles of a part
for (const [w, v] of [['roman numerals', 'roman'], ['arabic numerals', 'arabic'], ['batons', 'batons']]) { add(DIVER, `make the markers ${w}`, 'markers', is('markers', v), new RegExp(w.split(' ')[0].slice(0, 5), 'i')); add(DIVER, `replace the hour markers with ${w}`, 'markers', is('markers', v), new RegExp(w.split(' ')[0].slice(0, 5), 'i')); }
add(DRESS, 'replace the roman numerals with batons', 'markers', is('markers', 'batons'), /baton/i, { before: { markers: 'roman' } }); add(DIVER, 'remove the markers', 'markers', is('markers', 'none'), /marker|unmarked/i);
for (const [w, v] of [['sword', 'sword'], ['leaf', 'leaf'], ['dauphine', 'dauphine'], ['cathedral', 'cathedral']]) { add(DIVER, `replace the hands with ${w} hands`, 'hands', is('handStyle', v), new RegExp(w, 'i'), { before: { handStyle: 'baton' } }); add(DIVER, `change the hands to ${w} hands`, 'hands', is('handStyle', v), new RegExp(w, 'i'), { before: { handStyle: 'baton' } }); }
add(DIVER, 'replace the crown with an onion crown', 'crown', is('crownStyle', 'onion'), /onion/i); add(DRESS, 'change the crown to a screw-down crown', 'crown', is('crown', 'screw-down'), /screw/i, { before: { crown: 'push-pull' } }); add(DIVER, 'add crown guards', 'crown', is('crownGuards', 'guards'), /guard/i);
add(DIVER, 'remove the crown guards', 'crown', is('crownGuards', 'none'), /guard/i, { before: { crownGuards: 'guards' } });

// taking away and adding
add(DIVER, 'remove the date', 'date', is('dateWindow', false), /date/i, { before: { dateWindow: true } }); add(DRESS, 'no date', 'date', is('dateWindow', false), /date/i, { before: { dateWindow: true } });
add(DRESS, 'remove the stitching', 'strap', is('stitching', 'none'), /stitch/i); add(DRESS, 'add contrast stitching', 'strap', is('stitching', 'contrast'), /stitch/i); add(DRESS, 'add red stitching', 'strap', (d) => IS.red(...hsl(d.stitchTint || '#000000')), /red/i);
add(DRESS, 'remove the lume', 'lume', is('lume', 'none'), /lume|glow/i, { before: { lume: 'c3' } }); add(CHRONO, 'remove the small dials', 'smalldials', (d) => !JSON.parse(d.subdials || '[]').length, /small dials/i, { also: ['caliber'] });
add(DIVER, 'remove the bezel', 'bezel', is('bezel', 'smooth'), /bezel/i);

// slips of the finger
colour(DIVER, 'make teh dial bleu', 'dial', 'blue'); colour(DRESS, 'mak the strap blak', 'strap', 'black', { before: { strapColor: '#5a3a26' } }); colour(DIVER, 'chnage the hands to gold', 'hands', 'gold'); colour(DIVER, 'maek the csae black', 'case', 'black');
colour(DIVER, 'make the bezl red', 'bezel', 'red'); colour(DIVER, 'coat teh case blak', 'case', 'black'); colour(DIVER, 'make the crwn red', 'crown', 'red'); colour(DRESS, 'chagne the dail to white', 'dial', 'white', { before: { dialColor: '#20452f' } });
add(DIVER, 'polsh the case', 'case', is('caseFinish', 'polished'), /polish/i); add(DIVER, 'titanum case', 'case', is('caseMaterial', 'titanium-5'), /titanium/i); add(DRESS, 'repalce the strap with a ruber strap', 'strap', is('strap', 'rubber'), /rubber/i);
add(DRESS, 'chnage to a glas back', 'back', is('caseback', 'display'), /display|see-through|glass/i, { before: { caseback: 'solid' } }); add(DIVER, 'replace the hour markrs with rubys', 'markers', stonesAt('markers', 'ruby'), /rub/i);
add(DIVER, 'brsh the case', 'case', is('caseFinish', 'brushed'), /brush/i); add(DIVER, 'remove teh date', 'date', is('dateWindow', false), /date/i, { before: { dateWindow: true } });

// Hebrew
const HE = [
  ['תעשה את המארז שחור', DIVER, 'case', isColour('case', 'black'), /black|dlc/i], ['תשנה את הלוח לכחול', DIVER, 'dial', isColour('dial', 'blue'), /blue/i], ['מחוגים כתומים', DIVER, 'hands', isColour('hands', 'orange'), /orange/i],
  ['תעשה את הרצועה ירוקה', DRESS, 'strap', isColour('strap', 'green'), /green/i], ['תוריד את התאריך', DRESS, 'date', is('dateWindow', false), /date/i, { dateWindow: true }], ['בלי תאריך', DRESS, 'date', is('dateWindow', false), /date/i, { dateWindow: true }],
  ['תעשה את הכתר אדום', DIVER, 'crown', isColour('crown', 'red'), /red/i], ['תחליף את הרצועה לגומי', DRESS, 'strap', is('strap', 'rubber'), /rubber/i], ['מארז טיטניום', DIVER, 'case', is('caseMaterial', 'titanium-5'), /titanium/i],
  ['תלטש את המארז', DIVER, 'case', is('caseFinish', 'polished'), /polish/i], ['מארז מוברש', DRESS, 'case', is('caseFinish', 'brushed'), /brush/i, { caseFinish: 'polished' }], ['גב שקוף', DRESS, 'back', is('caseback', 'display'), /display|see-through|glass/i, { caseback: 'solid' }],
  ['תשנה לגב זכוכית', DRESS, 'back', is('caseback', 'display'), /display|see-through|glass/i, { caseback: 'solid' }], ['גב סגור', DRESS, 'back', is('caseback', 'solid'), /solid|closed/i, { caseback: 'display' }], ['יהלומים על הלונטה', DRESS, 'bezel', stonesAt('bezel', 'diamond'), /diamond/i],
  ['אבני אודם במקום סמני השעות', DIVER, 'markers', stonesAt('markers', 'ruby'), /rub/i], ['תעשה את הלונטה כחולה', DIVER, 'bezel', isColour('bezel', 'blue'), /blue/i], ['ספרות רומיות', DIVER, 'markers', is('markers', 'roman'), /roman/i],
  ['זכוכית מינרלית', DRESS, 'crystal', is('crystal', 'mineral'), /mineral/i], ['אבזם שחור', DRESS, 'buckle', isColour('buckle', 'black'), /black/i], ['לוח אדום', DIVER, 'dial', isColour('dial', 'red'), /red/i],
  ['תעשה את הסמנים לבנים', DIVER, 'markers', isColour('markers', 'white'), /white/i, { markerColor: 'silver' }], ['תצפה את השעון בשחור', DRESS, 'case', isColour('case', 'black'), /black|dlc/i], ['מארז ברונזה', DIVER, 'case', is('caseMaterial', 'bronze'), /bronze/i],
];
for (const [say, on, part, want, named, before] of HE) add(on, say, part, want, named, { before, hebrew: true });

const BAD_REPLY = /did not understand|could not|cannot show it yet|can note this for the watchmaker|nothing (on your watch )?(has )?changed|is already|“[^”]{0,40}[\u0590-\u05ff]?[^”]{0,40}”\. Which part/i;
// other shapes of the same wish: "the colour of the case", "all black", a part named as what it is replaced by
colour(DIVER, 'make the colour of the case black', 'case', 'black'); colour(DIVER, 'change the dial colour to red', 'dial', 'red'); colour(DIVER, 'change the colour of the hands to gold', 'hands', 'gold'); colour(DRESS, 'change the strap colour to blue', 'strap', 'blue');
colour(DIVER, 'the bezel should be black', 'bezel', 'black', { before: { bezelColor: 'blue' } }); colour(DIVER, 'the hands should be white', 'hands', 'white'); colour(DIVER, 'give it a blue dial', 'dial', 'blue'); colour(DIVER, 'swap the hands for gold ones', 'hands', 'gold');
add(DIVER, 'give the case a brushed finish', 'case', is('caseFinish', 'brushed'), /brush/i); add(DIVER, 'do the case in bronze', 'case', is('caseMaterial', 'bronze'), /bronze/i); add(DIVER, 'i would like the case in titanium please', 'case', is('caseMaterial', 'titanium-5'), /titanium/i);
add(DRESS, 'diamonds on the dial', 'dial', (d) => readDetails(d.details).some((m) => m.kind === 'stones' && m.host === 'dial' && /diamond/.test(m.material)) || (d.gemSetting === 'pave' && /diamond/.test(d.gem)), /diamond/i, { own: ['details', 'gem', 'gemSetting'] });

// two parts in one sentence: both change, and nothing else
const PAIRS = [
  [DIVER, 'make the case black and the dial white', ['case', 'dial'], (d) => isColour('case', 'black')(d) && isColour('dial', 'white')(d), /black[^]*white/i],
  [DIVER, 'make the hands orange and the bezel blue', ['hands', 'bezel'], (d) => isColour('hands', 'orange')(d) && isColour('bezel', 'blue')(d), /orange[^]*blue/i],
  [DRESS, 'make the dial and the strap blue', ['dial', 'strap'], (d) => isColour('dial', 'blue')(d) && isColour('strap', 'blue')(d), /dial[^]*strap/i],
  [DIVER, 'make the hands and markers white', ['hands', 'markers'], (d) => isColour('hands', 'white')(d) && isColour('markers', 'white')(d), /hands[^]*markers/i],
  [DIVER, 'polish the case and the buckle', ['case', 'buckle'], (d) => d.caseFinish === 'polished' && d.buckleFinish === 'polished', /case[^]*buckle/i],
  [DIVER, 'polish the case and brush the buckle', ['case', 'buckle'], (d) => d.caseFinish === 'polished' && d.buckleFinish === 'brushed', /polish[^]*brush/i],
  [DIVER, 'make the case and the bracelet black', ['case'], (d) => isColour('case', 'black')(d), /bracelet/i],
  [DIVER, 'change the strap to rubber and make the dial black', ['strap', 'dial'], (d) => d.strap === 'rubber' && isColour('dial', 'black')(d), /rubber[^]*black|black[^]*rubber/i],
  [DIVER, 'replace the bezel with a blue one and the hands with sword hands', ['bezel', 'hands'], (d) => isColour('bezel', 'blue')(d) && d.handStyle === 'sword', /blue[^]*sword/i],
  [DIVER, 'make the dial blue, the hands white and the bezel red', ['dial', 'hands', 'bezel'], (d) => isColour('dial', 'blue')(d) && isColour('hands', 'white')(d) && isColour('bezel', 'red')(d), /white[^]*red[^]*blue|blue[^]*white[^]*red/i],
  [DRESS, 'all black', ['all'], (d) => isColour('case', 'black')(d) && isColour('dial', 'black')(d) && isColour('strap', 'black')(d), /dial[^]*strap/i, { strapColor: '#5a3a26' }],
  [FIELD, 'a steel bracelet', ['strap'], (d) => d.strap === 'bracelet' && d.caseMaterial === 'bronze', /bronze/i],
];
test('reader sweep: two parts in one sentence both change, nothing else does, and the reply names both', () => {
  for (const [on, say, parts, want, named, more] of PAIRS) {
    const before = start(on, more ?? {}), out = sketch({ brief: say, current: before });
    const d = out.inPlace && out.options?.[0]?.design ? normalize(out.options[0].design) : before;
    const reply = [out.message, ...(Array.isArray(out.short) ? out.short : [])].join(' ');
    assert.ok(want(d), `${say}: ${String(out.message).slice(0, 160)}`);
    const stray = Object.keys(d).filter((k) => JSON.stringify(d[k]) !== JSON.stringify(before[k]) && !parts.some((p) => OWN[p].includes(k)));
    assert.deepEqual(stray, [], `${say}: also changed ${stray.join(', ')}`);
    assert.match(reply, named, say); assert.doesNotMatch(out.message, BAD_REPLY, say);
  }
});
test('reader sweep: a movement asked for is a movement, never a word printed on the dial', () => {
  for (const [say, want] of [['change the movement to quartz', (d) => CALIBERS[d.caliber].type === 'quartz'], ['replace the movement with a swiss one', (d) => /sellita|eta|swiss/i.test(d.caliber)]]) {
    const before = start(DIVER), out = sketch({ brief: say, current: before }), d = normalize(out.options[0].design);
    assert.equal(d.texts, before.texts, `${say}: the printed words changed`); assert.notEqual(d.caliber, before.caliber, say); assert.ok(want(d), say);
  }
});

// ----- one sentence, judged -----
void 0;
export function judge(c) {
  const before = start(c.on, c.before ?? {});
  let out;
  try { out = sketch({ brief: c.say, current: before }); } catch (e) { return `threw ${e.message}`; }
  const d = out.inPlace && out.options?.[0]?.design ? normalize(out.options[0].design) : before;
  const reply = [out.message, ...(Array.isArray(out.short) ? out.short : []), out.applied ?? ''].join(' ');
  const changed = Object.keys(d).filter((k) => JSON.stringify(d[k]) !== JSON.stringify(before[k]));
  if (!changed.length) return `nothing changed; reply: ${String(out.message).slice(0, 140)}`;
  if (!c.want(d, before)) return `the ${c.part} is not what was asked [${changed.map((k) => `${k}=${String(d[k]).slice(0, 40)}`).join(', ')}]; reply: ${String(out.message).slice(0, 120)}`;
  const strays = changed.filter((k) => !(c.own ?? OWN[c.part]).includes(k));
  // another part may move only when the engine itself moves it for what was asked (or the sentence's own nature does: `also`), and then the reply must say so
  const forced = normalize(autofix(normalize({ ...before, ...Object.fromEntries(changed.filter((k) => (c.own ?? OWN[c.part]).includes(k)).map((k) => [k, d[k]])) })).design);
  const unasked = strays.filter((k) => !(c.also ?? []).includes(k) && JSON.stringify(forced[k]) !== JSON.stringify(d[k]));
  if (unasked.length) return `changed another part that nothing required: ${unasked.map((k) => `${k}=${String(d[k]).slice(0, 40)}`).join(', ')}; reply: ${String(out.message).slice(0, 120)}`;
  const silent = strays.filter((k) => !(EXTRA[k] ?? SAID[partOfField(k)] ?? /$^/).test(reply));
  if (silent.length) return `changed without a word: ${silent.map((k) => `${k}=${String(d[k]).slice(0, 40)}`).join(', ')}; reply: ${String(out.message).slice(0, 120)}`;
  if (BAD_REPLY.test(out.message)) return `the reply does not say it was done: ${String(out.message).slice(0, 160)}`;
  if (!c.named.test(reply)) return `the reply does not name what was done (${c.named}): ${String(out.message).slice(0, 160)}`;
  if (c.part !== 'all' && c.part !== 'date' && c.part !== 'lume' && !SAID[c.part].test(reply)) return `the reply does not name the part (${c.part}): ${String(out.message).slice(0, 160)}`;
  if (/[\u0590-\u05ff]/.test(c.say) && /“[^”]*”/.test(out.message) && !/[\u0590-\u05ff]/.test(out.message.match(/“[^”]*”/)[0]) && /I did not|not understand/.test(out.message)) return `quotes a half-translated scrap: ${out.message.slice(0, 120)}`;
  return null;
}

test('reader sweep: at least 150 sentences, 20 of them Hebrew', () => {
  assert.ok(CASES.length >= 150, `${CASES.length} sentences`);
  assert.ok(CASES.filter((c) => c.hebrew).length >= 20);
  assert.equal(new Set(CASES.map((c) => `${c.on}|${c.say}|${JSON.stringify(c.before ?? {})}`)).size, CASES.length, 'a sentence is listed twice');
});

const failures = CASES.map((c) => [c, judge(c)]).filter(([, why]) => why);
if (process.env.SWEEP_REPORT === 'all') for (const c of CASES) { const before = start(c.on, c.before ?? {}), out = sketch({ brief: c.say, current: before }), d = out.inPlace && out.options?.[0]?.design ? normalize(out.options[0].design) : before; console.log(`SAY  ${c.say}  =>  [${Object.keys(d).filter((k) => JSON.stringify(d[k]) !== JSON.stringify(before[k])).map((k) => `${k}=${String(d[k]).slice(0, 30)}`).join(', ')}]  ${String(out.message).replace(/\n/g, ' ').slice(0, 200)}`); }
if (process.env.SWEEP_REPORT) { for (const [c, why] of failures) console.log(`FAIL  ${c.say}  (${c.part})  ${why}`); console.log(`reader sweep: ${CASES.length - failures.length} of ${CASES.length} sentences correct`); }

for (const part of [...new Set(CASES.map((c) => c.part))]) {
  test(`reader sweep: the ${part === 'all' ? 'whole watch' : part}, every sentence changes it and nothing else, and the reply says so`, () => {
    const mine = failures.filter(([c]) => c.part === part);
    assert.equal(mine.length, 0, `${mine.length} of ${CASES.filter((c) => c.part === part).length} wrong:\n${mine.map(([c, why]) => `  “${c.say}”: ${why}`).join('\n')}`);
  });
}

test('reader sweep: what the drawing cannot show is never called done ("polish the bezel", "polish the hands", "make the crystal blue")', () => {
  for (const say of ['polish the bezel', 'polish the hands', 'make the crystal blue', 'make the back black']) {
    const before = start(DIVER), out = sketch({ brief: say, current: before });
    const d = out.inPlace && out.options?.[0]?.design ? normalize(out.options[0].design) : before;
    const changed = Object.keys(d).filter((k) => JSON.stringify(d[k]) !== JSON.stringify(before[k]) && k !== 'customWork' && k !== 'details');
    assert.deepEqual(changed, [], `${say}: changed ${changed.join(', ')}`);
    assert.doesNotMatch(out.message, /^Done\b/, say);
  }
});
