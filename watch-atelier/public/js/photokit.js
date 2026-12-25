// Pictures of a design to keep and to send: the exact drawing as SVG or PNG, a studio still of the 3D
// model, and the photoreal photo with a small wordmark. Also the fingerprint that says whether a photo
// still shows the design on screen. The top half is plain arithmetic and text (used by the tests);
// the lower half needs a browser.
import { normalize } from './engine.js';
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
  return new Blob([drawingSvg(design, { face, fonts: await loadFonts(plain) })], { type: 'image/svg+xml' });
}

/** The drawing on a canvas, its longer side `long` px, on `background` (null: transparent). */
export async function drawingCanvas(design, { face = 'front', long = 3000, background = '#ffffff' } = {}) {
  const plain = drawingSvg(design, { face, long });
  const markup = drawingSvg(design, { face, long, fonts: await loadFonts(plain) });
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

/** Hand a file to the browser to save. */
export function saveBlob(blob, name) {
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
  const file = typeof File === 'function' ? new File([blob], name, { type: blob.type }) : null;
  if (file && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  if (blob.type === 'image/png' && navigator.clipboard?.write && typeof ClipboardItem === 'function') {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); return 'copied'; } catch { /* not allowed here: save instead */ }
  }
  saveBlob(blob, name);
  return 'saved';
}
