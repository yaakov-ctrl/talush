// Pictures of a design to keep and to send: the exact drawing as SVG or PNG, a studio still of the 3D
// model, and the photoreal photo with a small wordmark. Also the fingerprint that says whether a photo
// still shows the design on screen. The top half is plain arithmetic and text (used by the tests);
// the lower half needs a browser.
import { inlineArt } from './artinline.js';
import { normalize, derive } from './engine.js';
import { claspOf } from './catalog.js';
import { detailName } from './details.js';
import { renderTop } from './render.js';
import { inlineUserText, renderBack, renderSides } from './personalart.js';

// ---------- plain helpers ----------

/** The pictures a client can ask for, with the word shown for each. The same keys as server/imagegen.js PHOTO_ANGLES. */
export const ANGLES = { 'three-quarter': 'Three-quarter', front: 'Front', wrist: 'On the wrist', back: 'Back' };
export const angleOf = (v) => (Object.hasOwn(ANGLES, v) ? v : 'three-quarter');

/**
 * What a photo shows, as a short code: two designs that would give the same photo from the same angle
 * have the same code. Wrist size and purpose never show; the back engraving shows only from behind.
 * (The server keeps its own key, with the same rules, in server/imagegen.js designKey.)
 */
export function photoFingerprint(design, angle) {
  const { wrist, purpose, ...seen } = normalize(design);
  const view = angleOf(angle);
  if (view !== 'back') { seen.engraving = ''; seen.engraving2 = ''; seen.engraving3 = ''; }
  if (view === 'wrist') seen.wrist = wrist;
  const text = JSON.stringify([view, seen]);
  // FNV-1a, twice with different seeds: 64 bits is plenty to tell a client's own designs apart
  const hash = (seed) => { let h = seed >>> 0; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, '0'); };
  return hash(2166136261) + hash(0x9747b28c);
}

/** A file name from the watch's name: "trait-the-abyss-photo-front.png". Letters of any alphabet are kept. */
export function fileName(name, kind, ext) {
  const slug = String(name ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return `trait-${slug || 'watch'}-${kind}.${ext}`;
}

/** Bytes of a data URL, and what kind of picture it says it is. */
export function dataUrlBytes(url) {
  const m = /^data:([\w/+.-]+)(;charset=[\w-]+)?(;base64)?,/.exec(String(url));
  if (!m) throw new Error('Not a picture');
  const body = String(url).slice(m[0].length);
  if (m[3]) return { mime: m[1], bytes: Uint8Array.from(atob(body), (c) => c.charCodeAt(0)) };
  return { mime: m[1], bytes: new TextEncoder().encode(decodeURIComponent(body)) };
}

/** Width and height (px) written at the start of a PNG, or null when the bytes are not a PNG. */
export function pngSize(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length < 24 || b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return null;
  const at = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  return { width: at(16), height: at(20) };
}

/** A drawing's own proportions, read from its viewBox: { x, y, w, h }. */
export function viewBoxOf(markup) {
  const m = /viewBox="\s*(-?[\d.]+)[ ,]+(-?[\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)\s*"/.exec(String(markup));
  return m ? { x: Number(m[1]), y: Number(m[2]), w: Number(m[3]), h: Number(m[4]) } : { x: 0, y: 0, w: 62, h: 96 };
}

/** Pixel size of a drawing whose longer side is `long` px. */
export function drawingSize(markup, long = 3000) {
  const { w, h } = viewBoxOf(markup), k = long / Math.max(w, h);
  return { width: Math.round(w * k), height: Math.round(h * k) };
}

/** Where the small "Trait" wordmark sits on a picture of w x h px: bottom right, clear of the edge. */
export function wordmarkBox(w, h) {
  const size = Math.round(Math.max(14, Math.min(w, h) * 0.026)), pad = Math.round(size * 1.5);
  return { size, x: w - pad, y: h - pad, pad };
}

/** How many times larger than the screen a 3D still is made: 2x to 4x, within what a browser can draw. */
export function stillSize(cssWidth, cssHeight, scale = 3, limit = 4096) {
  const w = Math.max(1, cssWidth), h = Math.max(1, cssHeight);
  const k = Math.max(1, Math.min(scale, 4, limit / Math.max(w, h)));
  return { width: Math.round(w * k), height: Math.round(h * k), scale: Math.round(k * 100) / 100 };
}

const FACES = { front: renderTop, back: renderBack, side: renderSides };
const FONT_FILES = [
  [/Hanken Grotesk/, "font-family:'Hanken Grotesk';font-style:normal;font-weight:100 900", 'fonts/hanken-normal-100-900.woff2'],
  [/Newsreader/, "font-family:'Newsreader';font-style:normal;font-weight:200 800", 'fonts/newsreader-normal-200-800.woff2'],
  [/Newsreader[\s\S]*italic|italic[\s\S]*Newsreader/, "font-family:'Newsreader';font-style:italic;font-weight:200 800", 'fonts/newsreader-italic-200-800.woff2'],
  [/Frank Ruhl Libre/, "font-family:'Frank Ruhl Libre';font-style:normal;font-weight:300 900", 'fonts/frankruhllibre-hebrew-300-900.woff2'],
];
/** The font files a drawing needs, by what its markup names. */
export const fontsFor = (markup) => FONT_FILES.filter(([test]) => test.test(markup)).map(([, face, file]) => ({ face, file }));

/**
 * The drawing as a file that stands on its own: sized, with the client's words written in, and with the
 * typefaces it uses carried inside it (`fonts`: [{ face, data }] from loadFonts), so it looks the same anywhere.
 */
export function drawingSvg(design, { face = 'front', long = 3000, fonts = [] } = {}) {
  let markup = inlineUserText((FACES[face] ?? renderTop)(normalize(design)));
  const { width, height } = drawingSize(markup, long);
  markup = markup.replace(/^<svg /, `<svg width="${width}" height="${height}" `);
  if (!/ xmlns="/.test(markup.slice(0, 400))) markup = markup.replace(/^<svg /, '<svg xmlns="http://www.w3.org/2000/svg" ');
  if (fonts.length) markup = markup.replace(/^(<svg [^>]*>)/, `$1<style>${fonts.map((f) => `@font-face{${f.face};src:url(${f.data}) format('woff2')}`).join('')}</style>`);
  return markup;
}

// ---------- the all-angles package: which pictures, and the ZIP they are packed in ----------

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
/** CRC-32 of bytes, as ZIP and PNG use it. */
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/**
 * A ZIP archive of files, stored without compression (pictures are compressed already): no library, nothing leaves the browser.
 * @param {{name:string, bytes:Uint8Array}[]} files names in UTF-8, forward slashes for folders
 * @param {Date} [when] the date written on every file
 * @returns {Uint8Array}
 */
export function zipStore(files, when = new Date()) {
  const enc = new TextEncoder();
  const time = ((when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1)) & 0xffff;
  const date = (((Math.max(1980, when.getFullYear()) - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate()) & 0xffff;
  const entries = files.map((file) => ({ name: enc.encode(String(file.name).replace(/\\/g, '/').replace(/^\/+/, '')), bytes: file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes), offset: 0, crc: 0 }));
  const total = entries.reduce((n, e) => n + 30 + e.name.length + e.bytes.length + 46 + e.name.length, 22);
  const out = new Uint8Array(total), view = new DataView(out.buffer);
  let at = 0;
  const u16 = (v) => { view.setUint16(at, v, true); at += 2; }, u32 = (v) => { view.setUint32(at, v >>> 0, true); at += 4; };
  const put = (bytes) => { out.set(bytes, at); at += bytes.length; };
  for (const e of entries) {
    e.offset = at; e.crc = crc32(e.bytes);
    u32(0x04034b50); u16(20); u16(0x0800); u16(0); u16(time); u16(date); u32(e.crc); u32(e.bytes.length); u32(e.bytes.length); u16(e.name.length); u16(0);
    put(e.name); put(e.bytes);
  }
  const dir = at;
  for (const e of entries) {
    u32(0x02014b50); u16(20); u16(20); u16(0x0800); u16(0); u16(time); u16(date); u32(e.crc); u32(e.bytes.length); u32(e.bytes.length); u16(e.name.length); u16(0); u16(0); u16(0); u16(0); u32(0); u32(e.offset);
    put(e.name);
  }
  const size = at - dir;
  u32(0x06054b50); u16(0); u16(0); u16(entries.length); u16(entries.length); u32(size); u32(dir); u16(0);
  return out;
}
/** Read a stored ZIP back: [{ name, bytes, crc, ok }] (`ok`: the bytes match the CRC written for them). Used to check our own archives. */
export function unzipStore(zip) {
  const b = zip instanceof Uint8Array ? zip : new Uint8Array(zip), view = new DataView(b.buffer, b.byteOffset, b.byteLength), dec = new TextDecoder();
  let end = b.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Not a ZIP archive');
  const count = view.getUint16(end + 10, true), out = [];
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('Broken ZIP directory');
    const method = view.getUint16(at + 10, true), crc = view.getUint32(at + 16, true), size = view.getUint32(at + 20, true), full = view.getUint32(at + 24, true);
    const n = view.getUint16(at + 28, true), extra = view.getUint16(at + 30, true), note = view.getUint16(at + 32, true), offset = view.getUint32(at + 42, true);
    const name = dec.decode(b.subarray(at + 46, at + 46 + n));
    if (method !== 0 || size !== full || view.getUint32(offset, true) !== 0x04034b50) throw new Error('Not a stored ZIP');
    const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true), bytes = b.slice(start, start + size);
    out.push({ name, bytes, crc, ok: crc32(bytes) === crc });
    at += 46 + n + extra + note;
  }
  return out;
}

const two = (n) => String(n).padStart(2, '0');
const slugOf = (text) => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 28);
/**
 * The pictures of the all-angles package for this watch, in order: the watch from every side, close-ups of its parts,
 * and one close-up for each of the client's own marks, the back engraving and each free detail that is on this watch.
 * Each: { file: '01-front', label, about, view } where `view` is what render3d.renderStill takes.
 */
export function packageShots(design) {
  const d = normalize(design), x = derive(d);
  const at = x.crown.at, crownSide = Math.sin((at * Math.PI) / 180) >= 0 ? 1 : -1, top = at === 0;
  const clasp = claspOf(d) === 'pin' ? 'buckle' : 'clasp';
  const shots = [
    ['front', 'Front', 'The watch face on, as it is read.', { yaw: 0, pitch: 0 }],
    ['front-three-quarter-left', 'Front, three-quarter from the left', 'Turned to show the dial and the left side of the case.', { yaw: 0.56, pitch: 0.14, zoom: 0.8, clip: false }],
    ['front-three-quarter-right', 'Front, three-quarter from the right', 'Turned to show the dial and the right side of the case.', { yaw: -0.56, pitch: 0.14, zoom: 0.8, clip: false }],
    ['side-crown', 'Side, crown side', 'The case edge-on from the side that carries the crown, with the whole strap.', { yaw: (top ? -1 : -crownSide) * Math.PI / 2, pitch: 0 }],
    ['side-opposite', 'Side, opposite the crown', 'The case edge-on from the other side.', { yaw: (top ? 1 : crownSide) * Math.PI / 2, pitch: 0 }],
    ['back', 'Back', 'The case back, square on.', { yaw: Math.PI, pitch: 0, zoom: 1.3 }],
    ['back-three-quarter', 'Back, three-quarter', 'The case back turned, with the side of the case and the strap from behind.', { yaw: Math.PI - 0.6, pitch: 0.16 }],
    ['flat-lay', 'Flat lay, from above', 'Looking straight down on the watch lying dial up, set on the diagonal.', { yaw: 0, pitch: 0, roll: -0.42, zoom: 0.8, clip: false }],
    ['low-hero', 'Low hero angle', 'From low at 6 o’clock, looking up along the case.', { yaw: -0.34, pitch: -0.62, roll: 0.1, zoom: 1.2, clip: true }],
    ['wrist-angle', 'Wrist angle', 'As the wearer sees it, glancing down at the wrist.', { yaw: 0.22, pitch: 0.58, roll: -0.16, zoom: 1, clip: true }],
    ['detail-dial', 'Close-up: dial', 'The dial, the markers and the hands.', { yaw: -0.2, pitch: 0.2, aim: 'dial', zoom: 1.15, clip: true }],
    ['detail-crown', 'Close-up: crown', 'The crown, and the pushers or guards beside it.', top ? { yaw: 0.25, pitch: 0.95, aim: { part: 'crown', pad: 1.6 }, zoom: 0.7 } : { yaw: -crownSide * 1.15, pitch: 0.2, aim: { part: 'crown', pad: 1.6 }, zoom: 0.7 }],
    ['detail-case-side', 'Close-up: case side', 'The finish of the case band and the bezel edge.', { yaw: (top ? 1 : crownSide) * 1.2, pitch: 0.22, aim: { part: 'case', side: (top ? 1 : crownSide) > 0 ? 'left' : 'right' }, zoom: 0.8 }],
    ['detail-lugs', 'Close-up: lugs and strap', 'Where the strap meets the case, at 6 o’clock.', { yaw: -0.4, pitch: -0.5, aim: { part: 'case', side: 'bottom' }, zoom: 0.72, clip: true }],
    [`detail-${clasp}`, `Close-up: ${clasp}`, `The ${clasp}, closed, from behind the wrist.`, { ...BUCKLE_VIEW }],
  ].map(([file, label, about, view]) => ({ file, label, about, view }));
  // the client's own marks, each where it really is
  x.personal.marks.forEach((p, i) => {
    if (!p.ok) return;
    const what = p.kind === 'symbol' ? `symbol ${p.symbol ?? ''}`.trim() : p.kind === 'logo' ? 'logo' : p.text ? `“${p.text}”` : 'mark';
    shots.push(p.place === 'buckle'
      ? { file: `mark-${slugOf(p.text || p.symbol || p.kind) || i + 1}`, label: `Your mark: ${what}`, about: `Your ${what} on the ${clasp}.`, view: { ...BUCKLE_VIEW, zoom: 1.6 } }
      : { file: `mark-${slugOf(p.text || p.symbol || p.kind) || i + 1}`, label: `Your mark: ${what}`, about: `Your ${what}, close.`, view: { mark: p.index ?? i } });
  });
  if ([d.engraving, d.engraving2, d.engraving3].some((t) => String(t ?? '').trim())) shots.push({ file: 'engraving-back', label: 'Engraving on the back', about: `The words on the back: “${[d.engraving, d.engraving2, d.engraving3].filter((t) => String(t ?? '').trim()).join(' / ')}”.`, view: { mark: 'back' } });
  // free details, each where it really is
  const ANGLE = { dial: { yaw: -0.2, pitch: 0.22, clip: true }, markers: { yaw: -0.2, pitch: 0.22, clip: true }, bezel: { yaw: -0.3, pitch: 0.3, clip: true }, lugs: { yaw: -0.4, pitch: -0.45, clip: true }, strap: { yaw: -0.3, pitch: -0.5 }, back: { yaw: Math.PI - 0.22, pitch: 0.25 }, rotor: { yaw: Math.PI - 0.22, pitch: 0.25 }, movement: { yaw: Math.PI - 0.22, pitch: 0.25 }, crown: { yaw: -crownSide * 1.15, pitch: 0.2 }, flank: { yaw: -crownSide * 1.2, pitch: 0.2 }, buckle: null };
  x.details.forEach((p, i) => {
    if (p.ok === false) return;
    const name = detailName(p), where = p.host ?? 'dial';
    // on the dial a detail is where its own measurements put it (x to 3 o'clock, y to 6, in millimetres)
    const items = Array.isArray(p.items) ? p.items.filter((it) => Number.isFinite(it?.x) && Number.isFinite(it?.y)) : [];
    let target = null;
    if ((where === 'dial' || where === 'markers') && items.length) {
      const xs = items.flatMap((it) => [it.x - (it.w ?? 0) / 2, it.x + (it.w ?? 0) / 2]), ys = items.flatMap((it) => [it.y - (it.h ?? 0) / 2, it.y + (it.h ?? 0) / 2]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      target = { at: [(x0 + x1) / 2, -(y0 + y1) / 2, 0.4], r: Math.max(3.4, Math.hypot(x1 - x0, y1 - y0) / 2 * 1.15) };
    }
    shots.push({ file: `detail-${slugOf(`${name}-${where}`) || i + 1}`, label: `Your detail: ${name}`, about: `${name}, on the ${where}.`, view: ANGLE[where] ? { ...ANGLE[where], ...(target ? { target, look: true } : { aim: { detail: p.index ?? i } }), zoom: 0.9 } : { ...BUCKLE_VIEW } });
  });
  const seen = new Map();
  return shots.map((shot, i) => {
    const n = (seen.get(shot.file) ?? 0) + 1; seen.set(shot.file, n);
    return { ...shot, file: `${two(i + 1)}-${shot.file}${n > 1 ? `-${n}` : ''}` };
  });
}
const BUCKLE_VIEW = { yaw: Math.PI - 0.6, pitch: 0.5, zoom: 1, look: true };

/** The README of a package: the watch, the date, and what each file shows. */
export function packageReadme(name, shots, { when = new Date(), kind = '3D pictures, all angles', extra = [] } = {}) {
  const day = `${when.getFullYear()}-${two(when.getMonth() + 1)}-${two(when.getDate())}`;
  const wide = Math.max(...shots.map((s) => s.name.length), 'contact-sheet.jpg'.length);
  return [
    `${name}`, `Trait: ${kind}`, `Made on ${day}`, '',
    'These pictures are made from the 3D model of this design, in the same studio light and on the same ground as the Photo still.',
    'The drawing remains the build reference.', '',
    'Files', ...shots.map((s) => `  ${s.name.padEnd(wide)}  ${s.label}. ${s.about}`), ...extra.map(([file, about]) => `  ${file.padEnd(wide)}  ${about}`), '',
  ].join('\r\n');
}

// ---------- in the browser ----------

const fontData = new Map();
/** The typefaces a drawing names, read once from this site's own files as data URLs. A missing file is left out. */
export async function loadFonts(markup) {
  const out = [];
  for (const { face, file } of fontsFor(markup)) {
    if (!fontData.has(file)) {
      fontData.set(file, fetch(file).then((r) => (r.ok ? r.blob() : null)).then((blob) => blob && new Promise((done) => {
        const reader = new FileReader();
        reader.onload = () => done(String(reader.result).replace(/^data:[^;,]*/, 'data:font/woff2'));
        reader.onerror = () => done(null);
        reader.readAsDataURL(blob);
      })).catch(() => null));
    }
    const data = await fontData.get(file);
    if (data) out.push({ face, data });
  }
  return out;
}

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const toBlob = (canvas, type = 'image/png', quality) => new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('Your browser could not make this picture.'))), type, quality));
const loadImage = async (src) => { const image = new Image(); image.decoding = 'async'; image.src = src; await image.decode(); return image; };

/** The drawing as a standalone SVG file (a Blob). */
export async function drawingSvgBlob(design, face = 'front') {
  const plain = drawingSvg(design, { face });
  return new Blob([await inlineArt(drawingSvg(design, { face, fonts: await loadFonts(plain) }))], { type: 'image/svg+xml' });
}

/** The drawing on a canvas, its longer side `long` px, on `background` (null: transparent). */
export async function drawingCanvas(design, { face = 'front', long = 3000, background = '#ffffff' } = {}) {
  const plain = drawingSvg(design, { face, long });
  const markup = await inlineArt(drawingSvg(design, { face, long, fonts: await loadFonts(plain) })); // the dial artwork is written in: a picture file fetches nothing
  const { width, height } = drawingSize(markup, long);
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
  try {
    const image = await loadImage(url);
    const canvas = sheet(width, height), pen = canvas.getContext('2d');
    if (background) { pen.fillStyle = background; pen.fillRect(0, 0, width, height); }
    pen.drawImage(image, 0, 0, width, height);
    return canvas;
  } catch {
    throw new Error('Your browser could not prepare the drawing.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** The exact drawing as a PNG, 3000 px on its longer side. */
export const drawingPngBlob = async (design, options) => toBlob(await drawingCanvas(design, options));

/** Our drawing as the reference for a photo: a PNG data URL, 3:4, small enough for the server (under 2 MB). */
export async function referenceDrawing(design, face = 'front') {
  for (const height of [1400, 1100, 800]) {
    const drawn = await drawingCanvas(design, { face, long: height * 0.94, background: null });
    const canvas = sheet(Math.round(height * 0.75), height), pen = canvas.getContext('2d');
    pen.fillStyle = '#ffffff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    const k = Math.min(canvas.width * 0.94 / drawn.width, canvas.height * 0.94 / drawn.height);
    pen.drawImage(drawn, (canvas.width - drawn.width * k) / 2, (canvas.height - drawn.height * k) / 2, drawn.width * k, drawn.height * k);
    const png = canvas.toDataURL('image/png');
    if (png.length <= 2.6 * 1024 * 1024) return png;
  }
  throw new Error('Your browser could not prepare the drawing for the photo.');
}

/** Write the small wordmark in a corner of a canvas (the picture stays as it is everywhere else). */
export function stampWordmark(canvas) {
  const pen = canvas.getContext('2d'), { size, x, y } = wordmarkBox(canvas.width, canvas.height);
  pen.save();
  pen.font = `500 ${size}px Newsreader, Georgia, serif`;
  pen.textAlign = 'right'; pen.textBaseline = 'alphabetic';
  // read on light and on dark: a soft light edge under dark ink
  pen.shadowColor = 'rgba(255,255,255,.55)'; pen.shadowBlur = size * 0.35;
  pen.fillStyle = 'rgba(22,24,26,.62)';
  pen.fillText('Trait', x, y);
  pen.restore();
  return canvas;
}

/**
 * A picture (a URL of this site, a data URL or a canvas) as a file: PNG or JPEG at its full size,
 * with the wordmark unless `mark` is false.
 */
export async function pictureBlob(source, { mark = true, type = 'image/png', quality = 0.92 } = {}) {
  let canvas = source;
  if (!(source instanceof HTMLCanvasElement)) {
    const image = await loadImage(source);
    canvas = sheet(image.naturalWidth, image.naturalHeight);
    const pen = canvas.getContext('2d');
    if (type === 'image/jpeg') { pen.fillStyle = '#ffffff'; pen.fillRect(0, 0, canvas.width, canvas.height); }
    pen.drawImage(image, 0, 0);
  }
  if (mark) stampWordmark(canvas);
  return toBlob(canvas, type, quality);
}

/**
 * Hand a file to the browser to save. Inside the Claude preview the page may not start a download itself,
 * so the preview's own save is used there; everywhere else it is an ordinary browser download.
 */
let previewSave;
export async function saveBlob(blob, name) {
  if (window.claude?.use) {
    previewSave ??= Promise.race([window.claude.use('downloads').catch(() => null), new Promise((r) => setTimeout(() => r(null), 8000))]);
    const downloads = await previewSave;
    if (downloads) {
      try { await downloads.save({ filename: name, data: blob }); return; } catch (err) {
        if (err?.code === 'declined') throw new Error('Not saved: the save was cancelled.');
        if (err?.code === 'rate_limited') throw new Error('A save is already open. Finish it, then try again.');
        throw new Error('This preview could not save the file. On the live site it downloads normally.');
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: name, rel: 'noopener' });
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/**
 * Share a picture: the phone's or computer's own share sheet where it takes files; otherwise the picture
 * is copied so it can be pasted into a message; otherwise it is saved. Says which happened.
 * @returns {Promise<'shared'|'copied'|'saved'|'cancelled'>}
 */
export async function sharePicture(blob, name, title = 'My watch design') {
  if (window.claude?.use) { await saveBlob(blob, name); return 'saved'; } // a preview frame blocks the share sheet and the clipboard: the picture is saved instead
  const file = typeof File === 'function' ? new File([blob], name, { type: blob.type }) : null;
  if (file && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  if (blob.type === 'image/png' && navigator.clipboard?.write && typeof ClipboardItem === 'function') {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); return 'copied'; } catch { /* not allowed here: save instead */ }
  }
  await saveBlob(blob, name);
  return 'saved';
}


// ---------- the all-angles package, in the browser ----------

/**
 * A contact sheet of pictures: a grid of small pictures with a label under each, the watch's name above. JPEG.
 * @param {{label:string, name:string, canvas:CanvasImageSource}[]} pictures
 */
export async function contactSheet(title, pictures, { columns = Math.min(5, Math.max(3, Math.ceil(Math.sqrt(pictures.length * 0.9)))), cell = 520 } = {}) {
  const ratio = pictures[0] ? pictures[0].canvas.height / pictures[0].canvas.width : 4 / 3;
  const pad = 36, gap = 26, label = 64, head = 150, tall = Math.round(cell * ratio), rows = Math.ceil(pictures.length / columns);
  const canvas = sheet(pad * 2 + columns * cell + (columns - 1) * gap, head + rows * (tall + label + gap) + pad), pen = canvas.getContext('2d');
  pen.fillStyle = '#f4f1ea'; pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = '#16181a'; pen.textBaseline = 'alphabetic';
  pen.font = "500 54px Newsreader, Georgia, serif"; pen.fillText(String(title).slice(0, 60), pad, 84);
  pen.font = "400 24px 'Hanken Grotesk', Arial, sans-serif"; pen.fillStyle = '#5d5a54';
  pen.fillText(`Trait · ${pictures.length} pictures · contact sheet`, pad, 122);
  pen.imageSmoothingQuality = 'high';
  pictures.forEach((pic, i) => {
    const x = pad + (i % columns) * (cell + gap), y = head + Math.floor(i / columns) * (tall + label + gap);
    pen.drawImage(pic.canvas, x, y, cell, tall);
    pen.strokeStyle = 'rgba(22,24,26,.14)'; pen.lineWidth = 1; pen.strokeRect(x + 0.5, y + 0.5, cell - 1, tall - 1);
    pen.fillStyle = '#16181a'; pen.font = "600 21px 'Hanken Grotesk', Arial, sans-serif";
    let text = pic.label; while (text.length > 4 && pen.measureText(text).width > cell) text = `${text.slice(0, -2).trimEnd()}…`;
    pen.fillText(text, x, y + tall + 28);
    pen.fillStyle = '#77736b'; pen.font = "400 17px 'Hanken Grotesk', Arial, sans-serif"; pen.fillText(pic.name, x, y + tall + 52);
  });
  return toBlob(canvas, 'image/jpeg', 0.9);
}
const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
const breathe = () => new Promise((done) => setTimeout(done, 0));
const stopped = (signal) => { if (signal?.aborted) throw Object.assign(new Error('Cancelled. Nothing was saved.'), { cancelled: true }); };

/**
 * The all-angles package as one ZIP: every picture of `packageShots`, a contact sheet and a README.
 * The pictures are made one after another by `still(view)` (a PNG data URL per view), with a pause between them so the page stays alive.
 * @returns {Promise<{blob:Blob, name:string, count:number}>}
 */
export async function anglesPackage(design, { name = 'Watch', still, onProgress = () => {}, signal = null, when = new Date() } = {}) {
  const shots = packageShots(design), files = [], thumbs = [];
  for (const [i, shot] of shots.entries()) {
    stopped(signal);
    onProgress(i + 1, shots.length, shot);
    await breathe();
    const { bytes } = dataUrlBytes(await still(shot.view, shot));
    stopped(signal);
    const file = `${shot.file}.png`;
    files.push({ name: file, bytes, label: shot.label, about: shot.about });
    // a small copy for the contact sheet, so the full pictures need not all stay decoded
    const image = await loadImage(URL.createObjectURL(new Blob([bytes], { type: 'image/png' })));
    const small = sheet(520, Math.round(520 * image.naturalHeight / image.naturalWidth)), pen = small.getContext('2d');
    pen.imageSmoothingQuality = 'high'; pen.drawImage(image, 0, 0, small.width, small.height);
    URL.revokeObjectURL(image.src);
    thumbs.push({ label: shot.label, name: file, canvas: small });
  }
  stopped(signal);
  onProgress(shots.length, shots.length, null);
  await breathe();
  const sheetBytes = await bytesOf(await contactSheet(name, thumbs));
  const readme = packageReadme(name, files, { when, extra: [['contact-sheet.jpg', 'All the pictures on one sheet, with their names.'], ['README.txt', 'This list.']] });
  const zip = zipStore([...files, { name: 'contact-sheet.jpg', bytes: sheetBytes }, { name: 'README.txt', bytes: new TextEncoder().encode(readme) }], when);
  return { blob: new Blob([zip], { type: 'application/zip' }), name: packageName(name, '3d-angles'), count: files.length };
}
/** "<watch name>-3d-angles.zip", safe as a file name in any alphabet. */
export const packageName = (name, kind) => `${String(name ?? '').normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'Watch'}-${kind}.zip`;

/** Where there is no 3D: the drawings as a package (Front, Back and Sides, each as PNG and SVG) with a README. */
export async function drawingsPackage(design, { name = 'Watch', onProgress = () => {}, signal = null, when = new Date() } = {}) {
  const faces = [['front', 'Front'], ['back', 'Back'], ['side', 'Sides']], files = [];
  for (const [i, [face, label]] of faces.entries()) {
    stopped(signal);
    onProgress(i + 1, faces.length, { label });
    await breathe();
    files.push({ name: `${two(i * 2 + 1)}-drawing-${face}.png`, bytes: await bytesOf(await drawingPngBlob(design, { face })), label: `${label}, drawing`, about: 'PNG, 3000 px.' });
    files.push({ name: `${two(i * 2 + 2)}-drawing-${face}.svg`, bytes: await bytesOf(await drawingSvgBlob(design, face)), label: `${label}, drawing`, about: 'SVG, sharp at any size.' });
  }
  stopped(signal);
  const readme = packageReadme(name, files, { when, kind: 'drawings (this browser has no 3D)', extra: [['README.txt', 'This list.']] }).replace(/These pictures are made from the 3D model[^\r]*\r\n/, 'These are the exact drawings of this design.\r\n');
  const zip = zipStore([...files, { name: 'README.txt', bytes: new TextEncoder().encode(readme) }], when);
  return { blob: new Blob([zip], { type: 'application/zip' }), name: packageName(name, 'drawings'), count: files.length };
}
