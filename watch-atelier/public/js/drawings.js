// Drawings: a drawing is never put on the watch straight from a sentence.
//   1. CREATE   the request makes a set of candidate drawings, each shown on the client's own watch;
//   2. CONFIRM  nothing changes until one is picked ("use the second one", or a tap on its card);
//   3. APPLY    the picked drawing is placed, and the reply says which drawing, where, how big and how made;
//   4. LIBRARY  every set that was made is kept in "My drawings" and can be used again on any watch.
// The candidates come from the hand-built figure library (figures.js) in several treatments and places, from a model's
// own drawing only when it passes the quality gate below, and from the client's uploads. No renderer imports.
import { FIGURES, FIGURE_IDS, figureIn, cleanPath } from './figures.js';
import { readDetails, writeDetails, cleanDetail, deriveDetails, describeDetail, minFigure, TECHNIQUES, ART_IMAGE_MAX } from './details.js';
import { normalize, derive, autofix } from './engine.js';
import { CALIBERS, dateHour } from './catalog.js';
import { lumaOf, mixHex, isHex, nameOf, hexOf } from './colours.js';

const r1 = (n) => Math.round(n * 10) / 10;
const low = (t) => `${String(t).charAt(0).toLowerCase()}${String(t).slice(1)}`;
const cap = (t) => `${String(t).charAt(0).toUpperCase()}${String(t).slice(1)}`;
const sentencesOf = (t) => String(t ?? '').match(/[^.!?]+(?:[.!?](?![\s”"’)]|$)[^.!?]*)*[.!?]+[”"’)]*(?=\s|$)|[^.!?]+$/g)?.map((x) => x.trim()).filter(Boolean) ?? [];

/** Figures that are drawings of the same subject: asking for one offers the others too. */
export const FAMILIES = [
  ['lion', 'lion-head', 'lion-profile', 'lion-rampant'], ['wolf', 'wolf-head'], ['moon', 'crescent', 'stars'], ['star', 'stars', 'starofdavid'], ['stars', 'star', 'moon'],
  ['anchor', 'wave', 'fish'], ['tree', 'olive', 'flower'], ['crown', 'shield'], ['eagle', 'bird'], ['heart', 'flower'], ['sun', 'stars', 'moon'],
  ['starofdavid', 'hamsa', 'menorah', 'pomegranate'], ['hamsa', 'starofdavid', 'menorah'], ['menorah', 'starofdavid', 'hamsa'], ['cross', 'crown'], ['skull', 'cross'],
  ['horse', 'eagle', 'lion'], ['bear', 'wolf', 'lion'], ['dragon', 'lion-rampant', 'eagle'], ['mountain', 'sun', 'tree'], ['wave', 'anchor', 'fish'], ['fish', 'wave', 'anchor'],
];
const familyOf = (id) => { const f = FAMILIES.find((g) => g[0] === id) ?? FAMILIES.find((g) => g.includes(id) && g[0].split('-')[0] === id.split('-')[0]); return f ? [id, ...f.filter((x) => x !== id)] : [id]; };
/** The short plain name of a library figure, as it is said in a reply. */
const SAY = { lion: 'lion', 'lion-head': 'lion’s head', 'lion-profile': 'roaring lion’s head', 'lion-rampant': 'rampant lion', wolf: 'howling wolf', 'wolf-head': 'wolf’s head', eagle: 'eagle', bird: 'bird in flight', stars: 'stars', note: 'music note', crescent: 'crescent and star', starofdavid: 'Star of David' };
export const figureName = (m) => (m.figure === 'custom' ? m.subject || 'your own drawing' : SAY[m.figure] ?? low(FIGURES[m.figure]?.name ?? 'figure').split(',')[0]);

// ---------- the quality gate for a drawing that is not from the library ----------
/** A path as closed outlines of points (curves sampled coarsely): [{ pts, closed }]. Good enough to measure, not to draw. */
function outlines(d) {
  const tokens = String(d ?? '').match(/[MLHVCSQTAZmlhvcsqtaz]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? [];
  const N = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
  const out = []; let cur = null, x = 0, y = 0, sx = 0, sy = 0, i = 0, commands = 0;
  while (i < tokens.length) {
    const c = tokens[i++]; if (!/^[A-Za-z]$/.test(c)) return null;
    const up = c.toUpperCase(), rel = c !== up, n = N[up];
    if (up === 'Z') { if (cur) cur.closed = true; x = sx; y = sy; commands++; continue; }
    let first = true;
    while (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i])) {
      const a = tokens.slice(i, i + n).map(Number); i += n; commands++;
      if (a.length < n || a.some((v) => !Number.isFinite(v))) return null;
      let nx = x, ny = y; const mid = [];
      if (up === 'H') nx = rel ? x + a[0] : a[0];
      else if (up === 'V') ny = rel ? y + a[0] : a[0];
      else { nx = (rel ? x : 0) + a[n - 2]; ny = (rel ? y : 0) + a[n - 1]; }
      if (up === 'C') mid.push([(rel ? x : 0) + (a[0] + a[2]) / 2, (rel ? y : 0) + (a[1] + a[3]) / 2]);
      if (up === 'Q' || up === 'S') mid.push([(rel ? x : 0) + a[0], (rel ? y : 0) + a[1]]);
      if (up === 'A') { // the far side of the arc, so a circle drawn as two arcs measures as a circle
        const mx = (x + nx) / 2, my = (y + ny) / 2, dx = nx - x, dy = ny - y, chord = Math.hypot(dx, dy) || 1, r = Math.max(Math.abs(a[0]), chord / 2);
        const h = (a[3] ? 1 : -1) * 0 + Math.sqrt(Math.max(0, r * r - (chord / 2) ** 2)), sag = a[3] ? r + h : r - h, s = a[4] ? -1 : 1;
        mid.push([mx + (s * dy / chord) * sag, my - (s * dx / chord) * sag]);
      }
      if (up === 'M' && first) { cur = { pts: [[nx, ny]], closed: false }; out.push(cur); sx = nx; sy = ny; } else if (cur) { for (const m of mid) cur.pts.push(m); cur.pts.push([nx, ny]); }
      x = nx; y = ny; first = false;
    }
  }
  return { list: out, commands };
}
const areaOf = (pts) => Math.abs(pts.reduce((s, [px, py], k) => { const [qx, qy] = pts[(k + 1) % pts.length]; return s + px * qy - qx * py; }, 0) / 2);
/**
 * Is this drawing good enough to offer? A drawing that reads at 4 mm is a few large closed shapes filling its square.
 * Refused: open lines, too many points, a tiny drawing in a big square, a lace of small loops, a sliver.
 * `d` is path data in the -1..1 square (what cleanPath returns). Returns { ok, why }.
 */
export function drawingGate(d) {
  const clean = cleanPath(d, 1);
  if (!clean) return { ok: false, why: 'not plain path data' };
  const o = outlines(clean);
  if (!o || !o.list.length) return { ok: false, why: 'no shapes' };
  if (o.commands > 160) return { ok: false, why: 'too many points to be made small' };
  if (o.list.some((s) => !s.closed || s.pts.length < 3)) return { ok: false, why: 'open lines, not solid shapes' };
  if (o.list.length > 14) return { ok: false, why: 'too many separate pieces' };
  const all = o.list.flatMap((s) => s.pts), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  if (Math.max(...xs.map(Math.abs), ...ys.map(Math.abs)) > 1.3) return { ok: false, why: 'drawn outside its square' };
  if (w < 0.9 || h < 0.9) return { ok: false, why: 'too small in its square, or a sliver' };
  const areas = o.list.map((s) => areaOf(s.pts)).sort((a, b) => b - a), box = w * h, sum = areas.reduce((a, b) => a + b, 0);
  if (areas[0] < box * 0.16) return { ok: false, why: 'no large solid shape' };
  const small = areas.filter((a) => a < box * 0.05).length;
  if (o.list.length >= 6 && small >= o.list.length - 1 && areas[0] < sum * 0.5) return { ok: false, why: 'a ring of small loops' };
  if (small >= 6 && areas[0] < box * 0.3) return { ok: false, why: 'a lace of small loops' };
  return { ok: true, why: '' };
}

// ---------- where a drawing goes on the dial ----------
const ZONES = { upper: [0, -1, 'in the upper half, under 12'], lower: [0, 1, 'in the lower half, above 6'], left: [-1, 0, 'on the left, towards 9'], right: [1, 0, 'on the right, towards 3'] };
/**
 * A clear place on this dial for a drawing: never the centre, where the hands turn. Returns { zone, x, y, size, where }.
 * Each half is weighed by what already stands there (the date, a subdial, the printed lines, another detail or mark).
 */
export function clearZone(design, { want = '', scale = 1 } = {}) {
  const d = normalize(design), x = derive(d), a = Math.min(x.dialD, x.dialD) / 2, c = CALIBERS[d.caliber] ?? {};
  const busy = { upper: 0, lower: 0, left: 0, right: 0 };
  const at = (hour, weight) => { const h = ((Number(hour) % 12) + 12) % 12; if (h >= 10.5 || h < 1.5) busy.upper += weight; else if (h < 4.5) busy.right += weight; else if (h < 7.5) busy.lower += weight; else busy.left += weight; };
  for (const q of derive(d).subdials.list) if (q.at) at(Math.round(q.at), 3); // small dials: the ones on this watch
  for (const k of [c.moon, c.gauge]) if (k) at(k, 3);
  if ((c.complications ?? []).includes('openheart')) at(9, 3);
  { const h = dateHour(d); if (h) at(h, 2); }
  try { for (const m of readDetails(d.details)) if ((m.kind === 'text' || m.kind === 'figure' || m.kind === 'custom') && m.host === 'dial' && Math.hypot(m.x ?? 0, m.y ?? 0) > 1) { const k = Math.abs(m.x) > Math.abs(m.y) ? (m.x < 0 ? 'left' : 'right') : m.y < 0 ? 'upper' : 'lower'; busy[k] += 2; } } catch { /* a broken list places nothing */ }
  let marks = []; try { marks = JSON.parse(d.marks || '[]'); } catch { marks = []; }
  if (Array.isArray(marks) && marks.some((m) => !m?.place || /dial|12|top|upper/.test(String(m.place)))) busy.upper += 1;
  busy.lower += 1; // the movement word and the depth are printed above 6
  const order = ['upper', 'lower', 'left', 'right'];
  const zone = ZONES[want] ? want : order.reduce((best, k) => (busy[k] < busy[best] ? k : best), 'upper');
  const [ux, uy, where] = ZONES[zone];
  // between the hand pivot and the hour markers there is a band about 0.6 of the radius deep
  const size = r1(Math.max(2.4, a * (busy[zone] >= 3 ? 0.3 : 0.4) * scale)), r = a * 0.44;
  return { zone, x: r1(ux * r), y: r1(uy * r), size, where, busy: busy[zone] };
}

// ---------- the candidates ----------
const root = (id) => String(id).split('-')[0].replace(/^stars$/, 'star');
const sig = (m) => `${m.host}|${m.figure}|${m.figure === 'custom' ? `${m.art}`.slice(0, 80) : ''}|${m.where ?? ''}`;
/** The figure details a reply added to the watch (or put in place of another figure): [{ detail, index }]. */
export function newFigures(before, after) {
  const was = readDetails(before?.details).filter((m) => m.kind === 'figure').map(sig);
  return readDetails(after?.details).map((detail, index) => ({ detail, index })).filter(({ detail }) => { if (detail.kind !== 'figure') return false; const k = was.indexOf(sig(detail)); if (k >= 0) { was.splice(k, 1); return false; } return true; });
}
const toneOn = (dial) => { const hex = isHex(dial) ? dial : '#888888'; return mixHex(hex, lumaOf(hex) > 0.5 ? '#000000' : '#ffffff', 0.16); };
const HOST_SAY = { dial: 'on the dial', back: 'on the back', bezel: 'round the bezel', rotor: 'on the rotor', markers: 'at the hours' };
const HOW = { printed: 'printed', engraved: 'engraved', applied: 'applied in relief', enamel: 'painted in enamel', cutout: 'cut out' };

/**
 * The candidate drawings for a request. `seed` is the figure detail the reader understood (its figure, host, technique,
 * colour); `rest` is the client's watch with everything else the sentence asked for and WITHOUT the new drawing.
 * `mode`: 'first' | 'more' (other drawings and places) | 'style' (other ways of making it) | 'like' (close to one option).
 * Returns [{ name, note, details: [detail...], source: 'library' | 'drawn' }], at most six, each buildable on this watch.
 */
export function candidates(seed, rest, { mode = 'first', page = 0, like = null, words = '', drawn = [], zone: zoneWant = '', scale: scaleWant = 1 } = {}) {
  const d0 = normalize(rest), dialHex = hexOf(d0.dialColor) || '';
  // the place is found on the dial as it will be: a dial drawing that this one replaces does not hold its place
  const d = seed.host === 'dial' ? normalize({ ...d0, details: writeDetails(readDetails(d0.details).filter((m) => !(m.kind === 'figure' && m.host === 'dial' && (seed.figure === 'custom' ? m.figure === 'custom' : root(m.figure) === root(seed.figure))))) }) : d0;
  const out = [], seen = new Set();
  const dialFig = (m, { zone = zoneWant, scale = scaleWant, full = false } = {}) => {
    if (m.host !== 'dial') return { ...m };
    if (full) { const a = derive(d).dialD / 2; return { ...m, x: 0, y: 0, size: r1(a * 1.5), technique: m.technique === 'applied' ? 'engraved' : m.technique, colour: m.colour || toneOn(dialHex), _where: 'across the whole dial, tone on tone, under the hands' }; }
    const z = clearZone(d, { want: zone, scale });
    return { ...m, x: z.x, y: z.y, size: z.size, _where: z.where };
  };
  const push = (name, details, note = '', source = 'library') => {
    const list = details.map((m) => { const { _where, ...plain } = m; const c = cleanDetail(plain); return c && { ...c, ...( _where && { _where }) }; }).filter(Boolean);
    if (!list.length) return;
    const key = JSON.stringify(list.map(({ _where, ...m }) => m));
    if (seen.has(key)) return; seen.add(key);
    out.push({ name, note, details: list, source });
  };
  const base = { kind: 'figure', host: seed.host, figure: seed.figure, subject: seed.subject ?? '', art: seed.art ?? '', artLine: seed.artLine ?? '', technique: seed.technique, treatment: seed.treatment ?? 'relief', colour: seed.colour ?? '', ...(seed.host === 'markers' && { where: seed.where ?? 'all' }) };
  const title = (m) => cap(figureName(m));
  const fam = seed.figure === 'custom' ? [] : familyOf(seed.figure), said = String(words).toLowerCase();
  const kin = fam.slice(1), dial = seed.host === 'dial', big = dial && seed.size > derive(d).dialD / 2 * 1.15;
  // a scene of two library subjects ("a wolf howling at the moon") is arranged from both
  const second = dial ? FIGURE_IDS.find((id) => id !== seed.figure && !fam.slice(0, 1).includes(id) && FIGURES[id].words.test(said.replace(FIGURES[seed.figure]?.words ?? /$^/, ' ')) && !/lion|wolf-head/.test(id)) : null;
  if (mode === 'like' && like) {
    const m = like.details[0];
    for (const [label, zone, scale] of [['larger', '', 1.3], ['smaller', '', 0.7], ['lower half', 'lower', 1], ['upper half', 'upper', 1], ['left side', 'left', 0.9], ['right side', 'right', 0.9]]) if (m.host === 'dial') push(`${title(m)}, ${label}`, [dialFig({ ...m, size: 0 }, { zone, scale })]);
    for (const t of ['printed', 'engraved', 'applied', 'enamel']) if (t !== m.technique) push(`${title(m)}, ${HOW[t]}`, [{ ...m, technique: t }]);
    return out.slice(page * 6, page * 6 + 6).length ? out.slice(page * 6, page * 6 + 6) : out.slice(0, 6);
  }
  if (mode === 'style') {
    push(`${title(base)}, fine line engraving`, [dialFig({ ...base, treatment: 'line', technique: 'engraved' })]);
    push(`${title(base)}, printed flat`, [dialFig({ ...base, treatment: 'relief', technique: 'printed' })]);
    push(`${title(base)}, enamel painting`, [dialFig({ ...base, technique: 'enamel', colour: base.colour || '#b8862e' })]);
    if (dial && !['enamel', 'stone', 'marquetry', 'mop', 'meteorite'].includes(d.dialFinish)) push(`${title(base)}, cut out of the dial`, [dialFig({ ...base, technique: 'cutout' })]);
    if (dial) push(`${title(base)}, tone on tone across the dial`, [dialFig({ ...base }, { full: true })]);
    if (seed.host !== 'back') push(`${title(base)}, engraved on the back`, [{ ...base, host: 'back', technique: 'engraved', x: 0, y: 0, size: 0 }]);
    if (seed.host !== 'markers' && seed.figure !== 'custom') push(`${title(base)} at 12, in place of the marker`, [{ ...base, host: 'markers', where: 'twelve', technique: 'applied' }]);
    return out.slice(0, 6);
  }
  // 'first' and 'more'
  for (const art of drawn) push(art.name || cap(seed.subject || 'Drawn for you'), [dialFig({ ...base, figure: 'custom', art: art.art, artLine: '', subject: art.subject || seed.subject || 'drawing' })], 'drawn for this request', 'drawn');
  if (seed.figure !== 'custom' || !drawn.length) push(big ? `${title(base)}, across the dial` : title(base), [big ? dialFig(base, { full: true }) : dialFig(base)], dial && !big ? '' : '');
  if (second) { const z = clearZone(d, { want: 'lower' }); push(`${title(base)}, with a ${low(FIGURES[second].name).split(',')[0]}`, [{ ...base, x: r1(-z.size * 0.35), y: z.y, size: z.size, _where: 'in the lower half, with the second figure above it' }, { ...base, figure: second, subject: '', x: r1(z.size * 0.7), y: r1(-z.y * 0.9), size: r1(z.size * 0.6) }], 'arranged from two library drawings'); }
  for (const id of kin) push(cap(figureName({ figure: id })), [dialFig({ ...base, figure: id, subject: '' })]);
  if (seed.figure !== 'custom') {
    push(`${title(base)}, line engraving`, [dialFig({ ...base, treatment: 'line', technique: 'engraved' })]);
    if (dial && !big) push(`${title(base)}, across the dial`, [dialFig(base, { full: true })]);
    if (dial) push(`${title(base)}, lower half`, [dialFig(base, { zone: clearZone(d).zone === 'lower' ? 'upper' : 'lower' })]);
    if (seed.host !== 'markers') push(`${title(base)} at 12, in place of the marker`, [{ ...base, host: 'markers', where: 'twelve', technique: 'applied' }]);
    if (seed.host !== 'back') push(`${title(base)}, engraved on the back`, [{ ...base, host: 'back', technique: 'engraved', x: 0, y: 0, size: 0 }]);
    for (const id of kin) push(`${cap(figureName({ figure: id }))}, line engraving`, [dialFig({ ...base, figure: id, subject: '', treatment: 'line', technique: 'engraved' })]);
    push(`${title(base)}, printed flat`, [dialFig({ ...base, technique: 'printed' })]);
  }
  if (mode !== 'more') return out.slice(0, 6);
  const cut = out.slice(page * 6, page * 6 + 6);
  if (cut.length >= 2) return cut;
  // the library's drawings of this subject have all been shown: other ways of making it follow
  const shown = new Set(out.map((c) => c.name));
  return candidates(seed, rest, { mode: 'style', words }).filter((c) => !shown.has(c.name));
}

/** The watch with a candidate on it: the engine has the last word (a figure that cannot be built there is moved or dropped, with the reason). */
export function withCandidate(rest, cand, replaceHost = true) {
  const d = normalize(rest), hosts = new Set(cand.details.map((m) => m.host));
  // a drawing of the same subject in the same place is replaced; another subject stands beside it
  const roots = new Set(cand.details.map((m) => (m.figure === 'custom' ? 'custom' : root(m.figure))));
  const kept = readDetails(d.details).filter((m) => !(m.kind === 'art' && cand.details.some((q) => q.kind === 'art')) && !(replaceHost && m.kind === 'figure' && hosts.has(m.host) && m.host !== 'markers' && m.host !== 'bezel' && roots.has(m.figure === 'custom' ? 'custom' : root(m.figure))) && !(m.kind === 'figure' && m.host === 'markers' && hosts.has('markers')));
  const fixed = autofix(normalize({ ...d, details: writeDetails([...kept, ...cand.details.map(({ _where, ...m }) => m)]) }));
  return fixed;
}
/** One sentence for a placed drawing: which, where, how big, how made. Only what the drawing data says. */
export function placedSentence(design, cand) {
  const d = normalize(design), x = derive(d), m = cand.details[0];
  if (m.kind === 'art') { const q = deriveDetails(d, x).find((k) => k.kind === 'art'); return q ? `${cap(describeDetail(q))}.` : 'The artwork could not be placed.'; }
  const p = deriveDetails(d, x).filter((q) => q.kind === 'figure' && q.host === m.host && q.figure === m.figure).at(-1);
  const size = p?.sizeMm ? `${p.sizeMm} mm tall` : '';
  const where = m.host === 'dial' ? (m._where || (p?.full ? 'across the whole dial' : 'on the dial')) : m.host === 'markers' ? (m.where === 'twelve' ? 'at 12, in place of the marker' : m.where === 'quarters' ? 'at 12, 3, 6 and 9' : 'at every hour') : HOST_SAY[m.host];
  const made = `${HOW[m.technique] ?? low(TECHNIQUES[m.technique]?.name ?? '')}${m.treatment === 'line' ? ', in fine line' : ''}${m.colour ? `, in ${nameOf(m.colour)}` : ''}`;
  return `${cap(figureName(m))}: ${[where, size, made].filter(Boolean).join(', ')}.`;
}

export const DRAWING_CHIPS = ['More options', 'Different style', 'Upload my own'];
const PICK = /^(?:ok(?:ay)?[, ]+|yes[, ]+|please[, ]+)*(?:(?:i(?:.ll| will)? )?(?:use|take|pick|choose|want|like|go with|apply|place|put)\s+)?(?:the |numbers? |option |no\.? ?|#)?\s*(first|second|third|fourth|fifth|sixth|last|this one|that one|[1-6])(?:\s+(?:one|option|drawing))?[.! ]*(?:please)?[.! ]*$/;
const ORD = { first: 0, second: 1, third: 2, fourth: 3, fifth: 4, sixth: 5 };
/**
 * A turn while drawings are waiting to be chosen. `ask` is the state kept from the turn that made them
 * ({ kind: 'drawing', seed, rest, items, page, words }). Returns null when the words are about something else, or
 * { pick: i } | { mode: 'more' | 'style' | 'like', like } | { upload: true } | { cancel: true }.
 */
export function drawingAnswer(words, ask) {
  if (!ask || ask.kind !== 'drawing' || !Array.isArray(ask.items)) return null;
  const w = String(words ?? '').toLowerCase().trim().replace(/[“”"]/g, '');
  if (!w) return null;
  const n = ask.items.length;
  if (/^(more|other|another|different|new) (options?|drawings?|ideas?|ones?|choices)\b|^show (me )?(more|others)\b|^more$|^none of (these|them)\b|^(i )?(do not|don.?t) like (any|these|them)\b/.test(w)) return { mode: 'more' };
  if (/\b(different|another|other|change the) styles?\b|^styles?$/.test(w)) return { mode: 'style' };
  const likeM = w.match(/\bmore like (?:the |numbers? |option )?(first|second|third|fourth|fifth|sixth|last|this one|that one|[1-6])\b/);
  if (likeM) { const k = likeM[1]; const i = /this|that/.test(k) ? 0 : k === 'last' ? n - 1 : ORD[k] ?? Number(k) - 1; return i >= 0 && i < n ? { mode: 'like', like: i } : null; }
  if (/\bupload\b|\bmy own (picture|drawing|logo|image|file|photo)\b/.test(w)) return { upload: true };
  if (/^(cancel|never ?mind|forget it|no drawing|none|no thanks?|leave it)\b/.test(w)) return { cancel: true };
  const m = w.match(PICK);
  if (m) { const k = m[1]; const i = /this|that/.test(k) ? 0 : k === 'last' ? n - 1 : ORD[k] ?? Number(k) - 1; return i >= 0 && i < n ? { pick: i } : null; }
  // by its name: "the line engraving", "use the lion's head"
  if (w.split(/\s+/).length <= 8 && /^(?:use|take|pick|choose|the|i want|i like|go with|apply)\b/.test(w)) {
    const key = w.replace(/^(?:i want|i like|go with|use|take|pick|choose|apply)\s+/, '').replace(/^the\s+/, '').replace(/\s+(one|option|drawing)$/, '').replace(/[’']/g, '');
    const hits = ask.items.map((c, i) => [i, low(c.name).replace(/[’']/g, '')]).filter(([, name]) => key.length >= 4 && (name === key || name.endsWith(key) || name.includes(`, ${key}`) || name.startsWith(key)));
    if (hits.length === 1) return { pick: hits[0][0] };
  }
  return null;
}

const SUBJECT = { stars: 'star', 'lion-head': 'lion', 'lion-profile': 'lion', 'lion-rampant': 'lion', 'wolf-head': 'wolf', starofdavid: 'Star of David', note: 'music note', olive: 'olive branch' };
const subjectOf = (seed) => (seed.figure === 'custom' ? seed.subject || 'drawing' : seed.subject || SUBJECT[seed.figure] || seed.figure);
/** Where and how large the words ask for a dial drawing: { zone, scale }. */
export function placeHints(words) {
  const w = String(words ?? '').toLowerCase();
  const zone = /\b(above|over|at|near|by) (the )?(6|six)\b|\blower half\b|\bbottom\b/.test(w) ? 'lower' : /\b(under|below|at|near|by) (the )?(12|twelve)\b|\bupper half\b|\btop\b/.test(w) ? 'upper' : /\b(at|near|by|towards) (the )?(9|nine)\b|\bleft\b/.test(w) ? 'left' : /\b(at|near|by|towards) (the )?(3|three)\b|\bright\b/.test(w) ? 'right' : '';
  const scale = /\b(tiny|very small)\b/.test(w) ? 0.45 : /\b(small|little|discreet|subtle)\b/.test(w) ? 0.6 : 1;
  return { zone, scale };
}
/** The reply that offers candidates: a question, with each candidate drawn on the client's own watch as an option. Never "Done". */
export function offer({ seed, rest, current, words = '', mode = 'first', page = 0, like = null, drawn = [], inexact = false, lead = '', zone = '', scale = 1 }) {
  const items = candidates(seed, rest, { mode, page, like, words, drawn, zone, scale });
  const options = items.map((c) => { const fixed = withCandidate(rest, c); return { cand: c, fixed }; }).filter(({ fixed, cand }) => newFigures(current ?? {}, fixed.design).length || readDetails(fixed.design.details).some((m) => m.kind === 'figure' && m.figure === cand.details[0].figure));
  const subject = subjectOf(seed), n = options.length;
  const blankish = (v) => (v === '[]' || v === '{}' || v == null ? '' : v);
  const others = Object.keys(rest ?? {}).some((k) => k !== 'details' && JSON.stringify(blankish(normalize(rest)[k])) !== JSON.stringify(blankish(normalize(current ?? {})[k])));
  const head = mode === 'style' ? `${cap(numberWord(n))} other ways to make the ${subject}.` : mode === 'like' ? `${cap(numberWord(n))} more like ${like?.name ? `“${like.name}”` : 'that one'}.` : mode === 'more' ? `${cap(numberWord(n))} more ${subject} drawings.` : `${cap(numberWord(n))} ${subject} drawings ${HOST_SAY[seed.host] ?? 'for your watch'}, each shown on your own watch.`;
  const honest = inexact ? `I cannot draw a good ${inexact} myself yet: upload your picture or logo and I will place it exactly, or choose one of these nearest drawings. ` : '';
  const message = `${lead}${honest}${lead ? low(head) : head} Which one shall I use? Your watch is unchanged until you choose${others ? ', and the rest of your request waits with it' : ''}.`;
  return {
    message, short: [`${lead}${honest}${lead ? low(head) : head}`.trim(), 'Which one shall I use? Nothing changes until you choose.'].filter(Boolean),
    options: options.map(({ cand, fixed }, i) => ({ name: cand.name, story: cand.note || `Option ${i + 1}`, concept: placedSentence(fixed.design, cand), why: [placedSentence(fixed.design, cand)], design: fixed.design, adjusted: fixed.applied.map((a) => a.message), pick: `Placed. ${placedSentence(fixed.design, cand)} Say “bigger”, “move it lower”, a colour, or printed, engraved, applied or enamel.` })),
    suggestions: [...(n ? ['Use the first one'] : []), ...DRAWING_CHIPS].slice(0, 4),
    ask: { kind: 'drawing', subject, seed, rest: normalize(rest), items: options.map(({ cand }) => cand), page, mode, words: String(words).slice(0, 200), ...(inexact && { inexact }), ...(zone && { zone }), ...(scale !== 1 && { scale }) },
    drawings: { subject, items: options.map(({ cand }) => ({ name: cand.name, details: cand.details.map(({ _where, ...m }) => m) })) },
  };
}
function numberWord(n) { return ['no', 'one', 'two', 'three', 'four', 'five', 'six'][n] ?? String(n); }

/**
 * Step 2 and 3 as one function: the client's words while drawings wait. Returns a reply, or null when the words are not
 * about the waiting drawings. `current` is the watch on screen.
 */
export function drawingTurn(words, ask, current) {
  const a = drawingAnswer(words, ask);
  if (!a) return null;
  if (a.cancel) return { message: 'No drawing was placed. Your watch is as it was.', options: [], suggestions: [], cleared: true };
  if (a.upload) return { message: 'Upload your picture or logo with the picture button next to the message box, or in Personalise, “Your logo”. I will place it exactly as it is and you can move and size it. The drawings above stay ready until you choose.', options: [], suggestions: ['Use the first one', 'More options'], ask };
  if (a.pick != null) {
    const cand = ask.items[a.pick], fixed = withCandidate(ask.rest ?? current, cand);
    const landed = readDetails(fixed.design.details).some((m) => m.kind === 'figure' && m.figure === cand.details[0].figure && m.host === cand.details[0].host);
    if (!landed) return { message: `“${cand.name}” cannot be built on this watch as it is now: ${fixed.applied.map((x) => x.message).join(' ') || 'there is no room for it there'} Choose another, or say “more options”.`, options: [], suggestions: DRAWING_CHIPS, ask };
    const line = placedSentence(fixed.design, cand);
    return { message: `Placed. ${line} Say “bigger”, “move it lower”, a colour, or printed, engraved, applied or enamel.`, short: [`Placed. ${line}`, 'Say “bigger”, “move it lower”, a colour, or another technique.'], options: [{ name: 'Your watch, revised', story: '', design: fixed.design, adjusted: fixed.applied.map((x) => x.message), why: [line] }], inPlace: true, applied: line, suggestions: ['Make it bigger', 'Move it lower', 'Engraved instead'], placed: { name: cand.name, details: cand.details.map(({ _where, ...m }) => m) } };
  }
  const next = offer({ seed: ask.seed, rest: ask.rest ?? current, current, words: ask.words, zone: ask.zone ?? '', scale: ask.scale ?? 1, mode: a.mode, page: (ask.page ?? 0) + 1, like: a.mode === 'like' ? ask.items[a.like] : null, inexact: false });
  if (!next.options.length) return { message: 'I have no further drawings of this subject. Upload your own picture, or choose one of those already shown.', options: [], suggestions: ['Use the first one', 'Upload my own'], ask };
  return next;
}

/**
 * Step 1 as a filter on any reply (the offline reader's, the page model's, the server's): when the reply put a NEW
 * drawing on the watch, the drawing is taken off again and offered as candidates instead. A reply that only changed
 * a drawing already there (bigger, moved, another colour) passes untouched.
 */
export function confirmDrawings(reply, current, words = '') {
  if (!reply || !Array.isArray(reply.options) || !reply.options.length || reply.ask) return reply;
  const first = reply.options[0];
  if (!first?.design) return reply;
  const before = current ? normalize(current) : normalize();
  const said = String(words ?? '').toLowerCase();
  let added = newFigures(before, first.design);
  const hints = placeHints(said);
  if (!added.length && current) {
    // a symbol placed as the client's mark (an anchor, a heart) is a drawing too: the library's figure of it is offered instead
    let was = [], now = []; try { was = JSON.parse(before.marks || '[]'); now = JSON.parse(normalize(first.design).marks || '[]'); } catch { now = []; }
    const mark = Array.isArray(now) && now.length > (Array.isArray(was) ? was.length : 0) ? now.at(-1) : null;
    const lib0 = figureIn(said);
    const id = mark?.kind === 'symbol' ? (FIGURE_IDS.includes(mark.symbol) ? mark.symbol : mark.symbol === 'star' ? 'stars' : lib0?.exact ? lib0.id : null) : null;
    if (!id) return reply;
    if (/^(flank|crown|buckle|bezel|ring|rotor|bridge)$/.test(String(mark.place))) return reply; // a small mark on the side, the crown end, the buckle, the bezel, the ring or the rotor stays where it was asked: a drawing cannot go there, and offering it "on the dial" would move it
    const back = /back/.test(String(mark.place));
    const seed0 = { kind: 'figure', host: back ? 'back' : 'dial', figure: id, subject: '', technique: back ? 'engraved' : 'printed', treatment: 'relief', colour: '' };
    const out0 = offer({ seed: seed0, rest: normalize({ ...first.design, marks: before.marks }), current: before, words: said, zone: hints.zone || (/12/.test(String(mark.place)) ? 'upper' : /6/.test(String(mark.place)) ? 'lower' : ''), scale: mark.size === 'small' ? 0.6 : mark.size === 'large' ? 1 : 0.8 });
    return out0.options.length ? { ...out0, ...(reply.note && { note: reply.note }), ...(reply.state && { state: reply.state }) } : reply;
  }
  if (!added.length) return reply;
  let seed = added[0].detail; const drawn = [];
  const lib = figureIn(said);
  // the model's own drawing: never used for a subject the library holds, and only when it passes the gate
  if (seed.figure === 'custom') {
    if (lib?.exact) seed = { ...seed, figure: lib.id, art: '', artLine: '', subject: '' };
    else if (drawingGate(seed.art).ok && !seed.artLine) drawn.push({ art: seed.art, subject: seed.subject, name: cap(seed.subject || 'Drawn for you') });
  }
  for (const o of reply.options.slice(1)) for (const { detail } of newFigures(before, o?.design ?? {})) if (detail.figure === 'custom' && !lib?.exact && drawingGate(detail.art).ok && !drawn.some((x) => x.art === detail.art)) drawn.push({ art: detail.art, subject: detail.subject, name: cap(detail.subject || 'Drawn for you') });
  let inexact = '';
  if (seed.figure === 'custom' && !drawn.length) { // nothing good was drawn: the nearest library figures, said honestly
    inexact = seed.subject || 'drawing of that';
    seed = { ...seed, figure: lib?.id ?? 'crown', art: '', artLine: '', subject: '' };
  } else if (seed.figure !== 'custom' && seed.subject && !(lib?.exact)) inexact = seed.subject;
  if (inexact) seed = { ...seed, subject: '' };
  const firstDetails = readDetails(first.design.details), addedIdx = new Set(added.map((x) => x.index));
  // the watch with everything else the sentence asked for, the figures that were there before kept until one is chosen
  const wasFigures = readDetails(before.details).filter((m) => m.kind === 'figure');
  const restDetails = [...firstDetails.filter((m, i) => !addedIdx.has(i)), ...wasFigures.filter((m) => !firstDetails.some((q) => q.kind === 'figure' && sig(q) === sig(m)))];
  const rest = normalize({ ...first.design, details: writeDetails(restDetails) });
  if (!current) {
    // a first watch: the watch is shown without the drawing, and the drawings are offered on the next turn
    const subject = subjectOf(seed);
    const strip = (o) => (o?.design ? { ...o, design: autofix(normalize({ ...o.design, details: writeDetails(readDetails(o.design.details).filter((m) => m.kind !== 'figure')) })).design } : o);
    const options = reply.options.map(strip);
    const add = `The ${subject} is not on the watch yet: a drawing is chosen first. Say “show me ${subject} drawings” and pick one.`;
    // nothing in the reply may say the drawing is there
    const honest = (t) => sentencesOf(t).filter((x) => !/\b(drawn|engraved|applied|printed|painted)\b[^.]*\b(mm tall|on the dial|on the back|at the hours|hour markers)\b/i.test(x) || !new RegExp(`\\b(${subject}|lion|figure)`, 'i').test(x));
    const kept = honest(reply.message);
    return { ...reply, options, message: [...kept.slice(0, 2), add].join(' '), ...(typeof reply.detail === 'string' && { detail: [...honest(reply.detail), add].join(' ') }), suggestions: [`Show me ${subject} drawings`, ...(reply.suggestions ?? [])].slice(0, 3), waiting: { seed, words: said.slice(0, 200), ...(inexact && { inexact }) } };
  }
  const explicit = Math.hypot(seed.x ?? 0, seed.y ?? 0) > 1; // the words gave an hour: that place is kept
  // their own picture cannot be seen in words: it has to be uploaded, and the library's nearest drawings wait meanwhile
  const own = /\bmy (?:own |daughter.?s |son.?s |wife.?s |husband.?s |kids?.?s? |child.?s |children.?s |company.?s? |family.?s? |father.?s |mother.?s )?(?:drawing|picture|photo|logo|sketch|painting|crest|artwork|design)\b/.test(said);
  const out = offer({ seed, rest, current: before, words: said, drawn, inexact: own ? false : inexact, lead: own ? 'I cannot see your own picture from words: upload it with “Upload my own” and I will place it exactly. Meanwhile, from my library: ' : '', zone: hints.zone || (explicit ? (Math.abs(seed.x) > Math.abs(seed.y) ? (seed.x < 0 ? 'left' : 'right') : seed.y < 0 ? 'upper' : 'lower') : ''), scale: seed.size && seed.host === 'dial' && seed.size < derive(rest).dialD / 2 * 0.4 ? 0.6 : hints.scale });
  if (!out.options.length) return reply;
  return { ...out, ...(reply.note && { note: reply.note }), ...(reply.state && { state: reply.state }), ...(reply.feasibility && { feasibility: reply.feasibility }) };
}

// ---------- My drawings: the client's own library ----------
export const LIBRARY_KEY = 'trait.drawings.v1';
export const LIBRARY_MAX = 60;
const safeName = (v) => String(v ?? '').replace(/[<>{}\\\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 48);
/** One kept drawing: a name and the details that make it, each checked again as it is read. */
const cleanEntry = (e) => {
  if (!e || typeof e !== 'object') return null;
  const details = (Array.isArray(e.details) ? e.details : []).slice(0, 4).map((m) => cleanDetail(m)).filter((m) => m && (m.kind === 'figure' || m.kind === 'art'));
  if (!details.length) return null;
  return { id: typeof e.id === 'string' && /^[a-z0-9]{4,24}$/.test(e.id) ? e.id : Math.random().toString(36).slice(2, 12), name: safeName(e.name) || 'Drawing', subject: safeName(e.subject), at: Number.isFinite(Number(e.at)) ? Number(e.at) : 0, details };
};
/**
 * The library over any storage with getItem and setItem (localStorage in the browser, a plain object in tests, the
 * account's store on the server). Every read is cleaned, so a tampered store can put nothing unsafe on a watch.
 */
export function drawingLibrary(storage, key = LIBRARY_KEY) {
  const read = () => { try { const v = JSON.parse(storage?.getItem(key) ?? '[]'); return (Array.isArray(v) ? v : []).map(cleanEntry).filter(Boolean).slice(0, LIBRARY_MAX); } catch { return []; } };
  const write = (list) => { try { storage?.setItem(key, JSON.stringify(list.slice(0, LIBRARY_MAX))); } catch { /* storage full or shut: the library is simply not kept */ } return list; };
  // the same drawing in another place or size is one drawing in the library
  const face = (e) => JSON.stringify(e.details.map((m) => (m.kind === 'art' ? [m.art || m.image] : [m.figure, m.art, m.treatment, m.technique, m.host === 'markers' ? m.where : '', m.host === 'back' ? 'back' : ''])));
  const same = (a, b) => face(a) === face(b);
  return {
    list: read,
    /** Keep a set of drawings (the newest first); one already kept is not kept twice. Returns the entries now in the library. */
    add(items, subject = '', at = Date.now()) {
      const list = read();
      for (const it of [...(Array.isArray(items) ? items : [])].reverse()) { const e = cleanEntry({ ...it, subject, at }); if (e && !list.some((x) => same(x, e))) list.unshift(e); }
      return write(list);
    },
    rename(id, name) { const list = read(), e = list.find((x) => x.id === id); if (e && safeName(name)) e.name = safeName(name); return write(list); },
    remove(id) { return write(read().filter((x) => x.id !== id)); },
    get(id) { return read().find((x) => x.id === id) ?? null; },
  };
}
/** A kept drawing put on a watch: placed in a clear zone of THIS dial (its old position belonged to another watch). */
export function useDrawing(entry, design) {
  const e = cleanEntry(entry); if (!e) return null;
  const d = normalize(design);
  const details = e.details.map((m, i) => (m.kind === 'figure' && m.host === 'dial' && i === 0 && !(m.size > derive(d).dialD / 2 * 1.15) ? (() => { const z = clearZone(d); return { ...m, x: z.x, y: z.y, size: z.size, _where: z.where }; })() : m));
  const cand = { name: e.name, details };
  const fixed = withCandidate(d, cand);
  const art = deriveDetails(fixed.design, derive(fixed.design)).find((q) => q.kind === 'art');
  const read = art && art.legible && !art.legible.ok ? ` ${art.legible.why} Say “outline the markers” or “make the picture calmer” and I will do it.` : '';
  return { design: fixed.design, adjusted: fixed.applied.map((a) => a.message), message: `Placed. ${placedSentence(fixed.design, cand)}${read}` };
}

// ---------- step 3, afterwards: a drawing already on the watch is changed directly ----------
const G_COLOUR = /\b(gold|silver|black|white|red|blue|green|yellow|orange|purple|pink|brown|grey|gray|bronze|copper|rose|cream|ivory|navy|teal|turquoise|burgundy|#[0-9a-f]{6})\b/;
const FIG_WORD = /\b(lions?|figures?|drawings?|emblems?|pictures?|artworks?|motifs?|symbols?|silhouettes?|logos?)\b/;
/**
 * "make the lion bigger", "move it lower", "engraved instead", "the lion in gold", "remove the lion": a change to the
 * drawing that is already placed. `recent` says the last turn was about the drawing, so "bigger" alone means the drawing.
 * Returns { design, message, removed } or null when the words are not about a placed drawing.
 */
export function figureEdit(words, design, { recent = false } = {}) {
  const w = String(words ?? '').toLowerCase().trim();
  const d = normalize(design), list = readDetails(d.details);
  // the full-dial artwork: calmer, stronger, outlined, moved to a half, removed
  const artAt = list.findIndex((m) => m.kind === 'art');
  if (artAt >= 0 && w.split(/\s+/).length <= 12 && (/\b(picture|artwork|art|image|photo|pattern|scene|map|portrait|texture)\b/.test(w) || /\boutline the (markers|hands)\b/.test(w) || (recent && /\b(it|calmer|fainter|stronger|outline)\b/.test(w)))) {
    const m = { ...list[artAt] }, did = [];
    if (/\b(remove|delete|take (?:off|away|out)|get rid of|without)\b/.test(w)) { const fixed = autofix(normalize({ ...d, details: writeDetails(list.filter((_, i) => i !== artAt)) })); return { design: fixed.design, removed: true, message: 'Done: the artwork is removed from the dial.', adjusted: fixed.applied.map((q) => q.message) }; }
    if (/\b(calmer|fainter|lighter|softer|subtler|paler|less strong|quieter)\b/.test(w)) { m.opacity = Math.max(0.15, Math.round(m.opacity * 70) / 100); did.push(`calmer (${Math.round(m.opacity * 100)}% strength)`); }
    else if (/\b(stronger|bolder|more visible|darker|clearer)\b/.test(w)) { m.opacity = Math.min(1, Math.round((m.opacity / 0.7) * 100) / 100); did.push(`stronger (${Math.round(m.opacity * 100)}% strength)`); }
    if (/\boutline\b/.test(w)) { m.outline = !/\b(no|remove|without)\b/.test(w); did.push(m.outline ? 'marked for a thin outline round markers and hands' : 'without the outline'); }
    const fit = /\b(whole|entire|full)\b/.test(w) ? 'full' : /\b(upper|top)\b/.test(w) ? 'upper' : /\b(lower|bottom)\b/.test(w) ? 'lower' : '';
    if (fit && fit !== m.fit) { m.fit = fit; did.push(fit === 'full' ? 'across the whole dial' : `in the ${fit} half`); }
    const tech = /\benamel|\bminiature\b/.test(w) ? 'enamel' : /\blacquer/.test(w) ? 'lacquer' : /\bmarquetry\b/.test(w) ? 'marquetry' : /\bengrav|\bguilloch/.test(w) ? 'engraving' : /\bprint/.test(w) ? 'print' : '';
    if (tech && tech !== m.technique) { m.technique = tech; did.push(`made in ${tech}`); }
    if (did.length) { list[artAt] = m; const fixed = autofix(normalize({ ...d, details: writeDetails(list) })); return { design: fixed.design, message: `Done: the artwork is now ${did.join(', ')}.`, adjusted: fixed.applied.map((q) => q.message) }; }
  }
  const figs = list.map((m, i) => [m, i]).filter(([m]) => m.kind === 'figure');
  if (!figs.length || !w || w.split(/\s+/).length > 14) return null;
  // which drawing: the one named, else the last placed
  const named = figs.filter(([m]) => m.figure !== 'custom' ? (FIGURES[m.figure].words.test(w) || new RegExp(`\\b${m.figure.split('-')[0]}s?\\b`).test(w)) : Boolean(m.subject && w.includes(low(m.subject))));
  const generic = FIG_WORD.test(w) || (recent && /^(?:make it |a (?:bit|little) |much |slightly |and )?(?:bigger|larger|smaller|tinier|lower|higher|engraved|printed|applied|enamel|cut[- ]?out|move it|line|outline|solid|filled|across|centre|center|tone[- ]on[- ]tone|gold|silver|black|white|red|blue|green)\b/.test(w)) || (recent && /\b(it|that)\b/.test(w));
  if (!named.length && !generic) return null;
  if (named.length === 0 && /\b(case|dial colou?r|strap|bracelet|hands?|bezel|crown|crystal|numbers?|numerals?|markers?|date|text|word|letters?)\b/.test(w) && !FIG_WORD.test(w)) return null;
  // another drawing of a named subject is a new request, not an edit ("lion face" while a walking lion is placed)
  const asked = figureIn(w);
  const [m, index] = named.at(-1) ?? figs.at(-1);
  const editing = /\b(bigger|larger|smaller|tinier|big|large|small|tiny|enlarge|shrink|move|shift|lower|higher|remove|delete|take (off|away|out)|get rid|print(ed)?|engrav\w+|enamel|applied|relief|cut[- ]?out|outline[d]?|line|solid|filled|across|centre|center|in [a-z]+|to (3|6|9|12)|at (3|6|9|12))\b/.test(w);
  if (asked?.exact && m.figure !== 'custom' && asked.id !== m.figure && !named.some(([q]) => q.figure === asked.id) && !(editing && asked.id.split('-')[0] === m.figure.split('-')[0] && !/\b(head|face|profile|rampant|roaring)\b/.test(w))) return null;
  if (!editing && !G_COLOUR.test(w)) return null;
  const x = derive(d), a = x.dialD / 2, p = deriveDetails(d, x).find((q) => q.index === index) ?? {};
  const now = { ...m }, did = [];
  const name = figureName(m), cur = p.sizeMm || m.size || a * 0.4;
  if (/\b(remove|delete|take (?:off|away|out)|get rid of|no more|without|lose)\b/.test(w) && (named.length || FIG_WORD.test(w) || /\b(it|that)\b/.test(w))) {
    const fixed = autofix(normalize({ ...d, details: writeDetails(list.filter((_, i) => i !== index)) }));
    return { design: fixed.design, removed: true, message: `Done: the ${name} is removed from ${HOST_SAY[m.host]?.replace(/^(on|round|at) /, '') ?? 'the watch'}.`, adjusted: fixed.applied.map((q) => q.message) };
  }
  const k = /\b(much|a lot|far|twice|double|huge|way)\b/.test(w) ? 1.6 : /\b(a bit|a little|slightly|a touch|somewhat)\b/.test(w) ? 1.15 : 1.3;
  if (/\b(bigger|larger|big|large|enlarge|grow|increase|huge)\b/.test(w) && !/\bnot (so |that |as )?(big|large)\b|\btoo (big|large)\b/.test(w)) { now.size = r1(cur * k); did.push('larger'); }
  else if (/\b(smaller|tinier|small|little|tiny|shrink|reduce|discreet|subtle)\b|\btoo (big|large)\b|\bnot (so |that |as )?(big|large)\b/.test(w) && !/\ba (little|bit)\b(?! smaller)/.test(w.replace(/a (little|bit) (smaller|tinier)/, 'smaller'))) { now.size = r1(Math.max(minFigure(m), cur / k)); did.push('smaller'); }
  if (m.host === 'dial') {
    const zone = /\b(lower|down|bottom|above (the )?6|over (the )?6|at 6|to 6)\b/.test(w) ? 'lower' : /\b(higher|up|upper|top|under (the )?12|below (the )?12|at 12|to 12)\b/.test(w) ? 'upper' : /\b(left|at 9|to 9|towards 9)\b/.test(w) ? 'left' : /\b(right|at 3|to 3|towards 3)\b/.test(w) ? 'right' : '';
    const whole = /\b(across|whole|entire|full|fill)\b[^.]{0,12}\bdial\b|\bfull[- ]dial\b|\btone[- ]on[- ]tone\b/.test(w);
    if (whole) { now.x = 0; now.y = 0; now.size = r1(a * 1.5); if (now.technique === 'applied') now.technique = 'engraved'; if (!now.colour) now.colour = toneOn(hexOf(d.dialColor) || ''); did.push('across the whole dial'); }
    else if (/\b(centre|center|middle)\b/.test(w)) { now.x = 0; now.y = 0; did.push('at the centre, under the hands'); }
    else if (zone && /\b(move|put|place|shift|slide|lower|higher|up|down|left|right|to|at)\b/.test(w)) { const z = clearZone({ ...d, details: writeDetails(list.filter((_, i) => i !== index)) }, { want: zone }); now.x = z.x; now.y = z.y; did.push(z.where); }
  }
  const tech = /\bprint(ed)?\b|\bpad[- ]print/.test(w) ? 'printed' : /\benamel|\bpainted\b/.test(w) ? 'enamel' : /\bcut[- ]?out\b|\bpierced\b/.test(w) ? 'cutout' : /\bengrav\w+|\betched\b/.test(w) ? 'engraved' : /\bapplied\b|\brelief\b|\braised\b/.test(w) ? 'applied' : null;
  if (tech && tech !== m.technique) { now.technique = tech; did.push(HOW[tech]); }
  const treat = /\b(line|outline[d]?|line[- ]?art|contour)\b/.test(w) ? 'line' : /\b(filled|solid|silhouette)\b/.test(w) ? 'relief' : null;
  if (treat && treat !== m.treatment) { now.treatment = treat; did.push(treat === 'line' ? 'in fine line' : 'as a solid silhouette'); }
  return { edit: { now, index, did, name, host: m.host } };
}
/** The second half of figureEdit, once the caller has read a colour from the words (it knows the colour names). */
export function applyFigureEdit(design, edit, colour = '') {
  const d = normalize(design), list = readDetails(d.details), { now, index, did, name, host } = edit;
  if (colour && colour !== now.colour) { now.colour = colour; did.push(`in ${nameOf(colour)}`); }
  if (!did.length) return null;
  list[index] = now;
  const fixed = autofix(normalize({ ...d, details: writeDetails(list) }));
  const p = deriveDetails(fixed.design, derive(fixed.design)).filter((q) => q.kind === 'figure' && q.host === host).at(-1);
  if (!p) return { design: fixed.design, message: `The ${name} cannot stay there after this change: ${fixed.applied.map((q) => q.message).join(' ')}`, adjusted: fixed.applied.map((q) => q.message) };
  const limited = did.includes('larger') && p.sizeMm < now.size - 0.2 ? ` The dial has room for ${p.sizeMm} mm there, so that is its size.` : '';
  const before = deriveDetails(d, derive(d)).find((q) => q.index === index);
  if (JSON.stringify(normalize(fixed.design).details) === JSON.stringify(d.details) || (did.length === 1 && did[0] === 'larger' && before && p.sizeMm <= before.sizeMm)) return { design: d, same: true, message: `The ${name} is already as large as this place on the dial allows (${p.sizeMm} mm). Say “across the whole dial” for a large tone-on-tone drawing under the hands, or “move it lower”.` };
  return { design: fixed.design, message: `Done: the ${name} is now ${did.join(', ')}${p.sizeMm ? ` (${p.sizeMm} mm tall)` : ''}.${limited}`, adjusted: fixed.applied.map((q) => q.message) };
}
/** A short sentence that only names a subject ("lion face", "a wolf howling at the moon", "an anchor please"): the figure it names, or null. */
export function bareSubject(words) {
  const w = String(words ?? '').toLowerCase().replace(/[.!?]+$/, '').trim();
  if (!w || w.split(/\s+/).length > 9) return null;
  if (/\b(colou?r|strap|bracelet|case|hands?|bezel|crystal|movement|size|mm|price|cost|budget|cheaper|remove|delete|bigger|smaller|move)\b/.test(w)) return null;
  if (/\b(onion|knurled|screw|guards?|lugs?|buckle|clasp|i love|love it|like it|happy|perfect|great|thanks?|thank you|budget|wrist|ideas?|different|bolder|similar)\b/.test(w)) return null;
  // a small mark on the crown end, the buckle, the strap or the case side is the mark reader's: a dial drawing offered for it would move it
  if (/\bon (?:the |my )?(?:crown|buckle|clasp|strap|side|flank|lugs?)\b/.test(w)) return null;
  const fig = figureIn(w);
  if (!fig) return null;
  // a near word ("love", "night", "water") is a subject only when the sentence is nothing but that thing
  if (!fig.exact && !(new RegExp(`^(?:i want |i.d like |add |draw |put |give me |please )?(?:a |an |the |my |some )?(?:[a-z-]+ ){0,2}${fig.said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: please| on (?:the |my )?(?:dial|back|face))?$`).test(w)) || /^(love|light|day|night|water|sea|fire|royal|space|songs?|music|rocks?)$/.test(fig.said)) return null;
  return fig;
}

/** A dial artwork detail from an upload that the page has already re-encoded through a canvas. Null when it is not a safe picture. */
export function artFromImage(dataUrl, { subject = 'My picture', luma = 0.5, fit = 'full' } = {}) {
  if (typeof dataUrl !== 'string' || dataUrl.length > ART_IMAGE_MAX) return null;
  return cleanDetail({ kind: 'art', host: 'dial', image: dataUrl, luma, subject, fit, technique: 'print', opacity: 0.85 });
}
