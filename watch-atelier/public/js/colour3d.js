// Colour fidelity of the 3D model: the strap and the dial are drawn on the Front in the colour the customer chose, and the 3D
// must show that same colour. What washes a colour out in 3D is never its base colour but the white light a surface mirrors on
// top of it (specular, sheen, lacquer coat). This module holds, as plain numbers, the ground colour and the amount of mirrored
// light for every strap material and every dial finish; render3d.js builds its materials from them, and test/colour3d.test.js
// holds them to the Front palette. No three.js here: the test reads the same numbers the renderer uses.

const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const hex = (c) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
export const mixColour = (a, b, t) => { const A = rgb(a), B = rgb(b); return hex(A.map((v, i) => v + (B[i] - v) * t)); };
const METAL_BANDS = ['bracelet', 'milanese'];

/** How each strap material takes the light. `specular` and `env` scale what it mirrors (lamps, room); `sheen` is the soft bloom of
 *  a napped or woven surface, tinted with the strap's own colour; `coat` is the glaze of a polished leather (a tight highlight). */
const STRAP_LOOK = {
  calf: { roughness: 0.62, specular: 0.3, env: 0.5, sheen: 0.2, sheenRoughness: 0.5, coat: 0.05, coatRoughness: 0.3 },
  ostrich: { roughness: 0.6, specular: 0.3, env: 0.5, sheen: 0.2, sheenRoughness: 0.5, coat: 0.05, coatRoughness: 0.3 },
  cordovan: { roughness: 0.36, specular: 0.34, env: 0.55, sheen: 0.08, sheenRoughness: 0.5, coat: 0.4, coatRoughness: 0.1 }, // glazed: a tight bright highlight, the colour deep beside it
  alligator: { roughness: 1, specular: 0.34, env: 0.55, sheen: 0.18, sheenRoughness: 0.5, coat: 0.2, coatRoughness: 0.22 }, // (its roughness map carries the gloss of each scale)
  lizard: { roughness: 0.72, specular: 0.34, env: 0.55, sheen: 0.15, sheenRoughness: 0.5, coat: 0.28, coatRoughness: 0.2 },
  suede: { roughness: 0.97, specular: 0.1, env: 0.3, sheen: 0.36, sheenRoughness: 0.9, coat: 0, coatRoughness: 0.3 }, // dry nap: no gloss at all, a soft bloom of its own colour
  rubber: { roughness: 0.84, specular: 0.26, env: 0.4, sheen: 0.22, sheenRoughness: 0.75, coat: 0, coatRoughness: 0.3 }, // soft-touch moulding: matt
  silicone: { roughness: 0.72, specular: 0.3, env: 0.45, sheen: 0.18, sheenRoughness: 0.7, coat: 0, coatRoughness: 0.3 },
  nato: { roughness: 0.9, specular: 0.14, env: 0.3, sheen: 0.3, sheenRoughness: 0.6, coat: 0, coatRoughness: 0.3 },
  canvas: { roughness: 0.94, specular: 0.12, env: 0.3, sheen: 0.3, sheenRoughness: 0.7, coat: 0, coatRoughness: 0.3 },
};

/**
 * The surface of a strap in 3D, or null for a metal band. `ground` is the colour the surface is dyed: always the chosen strap
 * colour, exactly as the Front draws it. `sheenColor` is that colour a little lifted, so the bloom never turns it grey or orange.
 */
export function strapSurface(d) {
  if (METAL_BANDS.includes(d.strap)) return null;
  const look = STRAP_LOOK[d.strap] ?? STRAP_LOOK.calf;
  return { ground: d.strapColor, sheenColor: mixColour(d.strapColor, '#ffffff', 0.14), ...look };
}

/** How each dial finish takes the light (the numbers of its material). A lacquer or enamel keeps its mirror in the clear coat, a
 *  tight reflection of the lamps, and next to none in the colour under it, so the colour stays as deep as on the Front. */
const DIAL_LOOK = {
  matte: { metalness: 0.02, roughness: 0.8, envMapIntensity: 0.45, specularIntensity: 0.3 },
  sunburst: { metalness: 0.72, roughness: 0.34, envMapIntensity: 1.15 },
  guilloche: { metalness: 0.6, roughness: 0.3 },
  enamel: { metalness: 0, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.4, specularIntensity: 0.3 },
  meteorite: { metalness: 0.6, roughness: 0.42, envMapIntensity: 0.9 },
  mop: { metalness: 0.25, roughness: 0.16, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 520 },
  lacquer: { metalness: 0, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.015, envMapIntensity: 0.42, specularIntensity: 0.3 },
  stone: { metalness: 0.05, roughness: 0.75, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.6, specularIntensity: 0.4 },
};
export function dialSurface(d) {
  if (d.dialFinish === 'marquetry') return { metalness: d.dialArt === 'straw' ? 0.35 : 0.05, roughness: 0.36, clearcoat: 0.5 };
  return { ...(DIAL_LOOK[d.dialFinish] ?? { metalness: 0.3, roughness: 0.35 }) };
}

/**
 * The ground colour of the dial where it is the customer's colour: the chosen colour itself, as on the Front (meteorite keeps
 * it under its etched figure, mother of pearl lifts it toward the shell). Null where the dial has a colour of its own
 * (a hardstone, marquetry, a fully luminous dial): render3d.js decides those.
 */
export function dialGround(d) {
  if (d.dialFinish === 'mop') return mixColour(d.dialColor, '#f6f3f0', 0.42);
  if (d.lume !== 'none' && d.lumeDial === 'full' && d.dialFinish !== 'skeleton') return null;
  if (d.dialFinish === 'stone' || d.dialFinish === 'marquetry') return null;
  if (d.dialFinish === 'meteorite') return mixColour(d.dialColor, '#a7a9ad', 0.1);
  return d.dialColor;
}

/** A rough measure of the white light a non-metal surface lays over its colour (0 none, 1 a mirror): what the test keeps low. */
export function veilOf(s) {
  const base = 0.04 * (s.specular ?? s.specularIntensity ?? 1) * (0.35 + 0.65 * (1 - (s.roughness ?? 0.5))) * (0.5 + 0.5 * (s.env ?? s.envMapIntensity ?? 1));
  const coat = 0.04 * (s.coat ?? s.clearcoat ?? 0) * (0.3 + 0.7 * (s.coatRoughness ?? s.clearcoatRoughness ?? 0)); // a tight coat mirrors lamps, not the room
  return base + coat;
}
/** Hue (degrees), saturation and lightness of a hex colour. */
export function hslOf(h) {
  const [r, g, b] = rgb(h).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, dd = mx - mn;
  if (!dd) return { h: 0, s: 0, l };
  const s = dd / (1 - Math.abs(2 * l - 1));
  const hue = mx === r ? ((g - b) / dd) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
  return { h: (hue * 60 + 360) % 360, s, l };
}
