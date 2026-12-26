// Gemstones on the 3D watch (gems.js holds the cuts and the optics; this file only builds them).
// A stone is a real faceted solid. Light is followed through it: it bends in at the facet it meets, bounces inside
// off the pavilion, and leaves split into colours toward the studio, so every facet is its own small window that
// opens and shuts as the watch turns. The stone is opaque to the renderer (no second pass over the scene), which
// keeps it cheap; a weak device follows the light through fewer bounces. Settings (collets, claws, rails, beads)
// are geometry in the metal of the case.
import * as THREE from '../vendor/three.module.js';
import { CUTS, cutSolid, cutTriangles, opticsOf } from './gems.js';
import { CASE_MATERIALS } from './catalog.js';

const weak = () => typeof navigator !== 'undefined' && ((navigator.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4);
const cache = new Map();
const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

/** The cut a stone is built in: an opaque stone is a cabochon unless it was asked for as a step cut. */
export const cutFor = (cut, optics) => (optics?.opaque && !CUTS[cut]?.step && cut !== 'princess' ? 'cabochon' : Object.hasOwn(CUTS, cut) ? cut : 'round');

/** A cut as a mesh of width 1, table up (+z), girdle at z = 0, one flat normal per facet. Shared: never dispose it. */
export function gemGeometry(cut) {
  return once(`g:${cut}`, () => {
    const S = cutSolid(cut), g = new THREE.BufferGeometry();
    if (S.dome) { const dome = new THREE.SphereGeometry(0.5, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.6); dome.userData.shared = true; return dome; }
    const tris = cutTriangles(cut), pos = new Float32Array(tris.length * 9), nor = new Float32Array(tris.length * 9);
    tris.forEach((t, i) => { pos.set(t.slice(0, 9), i * 9); for (let k = 0; k < 3; k++) nor.set(t.slice(9, 12), i * 9 + k * 3); });
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.userData.planes = S.planes.map((P) => new THREE.Vector4(...P)); g.userData.shared = true;
    g.computeBoundingSphere();
    return g;
  });
}

/** The colour a stone shows from inside: its body colour pushed deep and pure, so it never greys at a small size. */
function bodyOf(hex) {
  const c = new THREE.Color(hex), h = c.getHSL({});
  return new THREE.Color().setHSL(h.h, Math.min(1, h.s * 1.25 + 0.15), Math.min(0.42, h.l * 0.9)).multiplyScalar(0.8);
}
/** What the stone keeps back of the light that crosses it, per unit of path: from its body colour. */
function soakOf(hex, strength) {
  const c = new THREE.Color(hex); // linear
  return new THREE.Vector3(...[c.r, c.g, c.b].map((v) => -Math.log(Math.min(1, Math.max(0.03, v))) * strength));
}

/**
 * The material of a cut stone of this colour. `optics` from gems.js opticsOf(); `seat` is the colour of the metal under it.
 * One program per cut serves every colour (the colour is a uniform).
 */
export function gemMaterial(cut, colour, optics, seat = '#eceef2') {
  const o = optics ?? opticsOf('diamond', colour), hex = colour || o.colour;
  if (o.opaque || CUTS[cut]?.dome) {
    return new THREE.MeshPhysicalMaterial({ color: hex, metalness: 0, roughness: o.pearl ? 0.22 : 0.06, userData: { gem: true }, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.5, ...(o.transparency > 0.2 && { emissive: hex, emissiveIntensity: 0.25, sheen: 0.4 }), ...((o.pearl || o.play) && { iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [200, 600] }), flatShading: !CUTS[cut]?.dome });
  }
  const planes = gemGeometry(cut).userData.planes, lite = weak(), bounces = lite ? 3 : 6;
  const white = new THREE.Color(hex).getHSL({}).l > 0.85;
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', metalness: 1, roughness: 0, flatShading: true, side: THREE.FrontSide, envMapIntensity: 1 });
  m.defines = { ...m.defines, GEM_N: planes.length, GEM_BOUNCES: bounces };
  const uniforms = { uGemPlanes: { value: planes }, uGemSoak: { value: soakOf(hex, white ? 0.2 : 1.25 + 0.5 * (1 - o.transparency)) }, uGemWhite: { value: white ? 1 : 0 }, uGemGain: { value: white ? 1.9 : 1.6 + 0.4 * o.brilliance }, uGemSeat: { value: new THREE.Color(seat).multiplyScalar(0.85) }, uGemIor: { value: o.ior }, uGemFire: { value: 0.012 + 0.04 * o.fire }, uGemGlow: { value: white ? new THREE.Color('#ffffff').multiplyScalar(0.12) : bodyOf(hex) } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `varying vec3 vGemP; varying vec3 vGemEye; varying mat3 vGemM;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        mat4 gm = modelMatrix;
        #ifdef USE_INSTANCING
          gm = modelMatrix * instanceMatrix;
        #endif
        vGemP = position; vGemEye = (inverse(gm) * vec4(cameraPosition, 1.0)).xyz; vGemM = mat3(gm);
      }`);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `
      uniform vec4 uGemPlanes[GEM_N]; uniform vec3 uGemSoak, uGemSeat, uGemGlow; uniform float uGemIor, uGemFire, uGemGain, uGemWhite;
      varying vec3 vGemP; varying vec3 vGemEye; varying mat3 vGemM;
      #ifdef ENVMAP_TYPE_PMREM
      // light leaving through the underside meets the polished seat of the setting and is thrown back up
      vec3 gemSky(vec3 dir) {
        float under = smoothstep(0.05, -0.25, dir.z);
        vec3 up = vec3(dir.xy, abs(dir.z));
        vec3 sky = textureLod(envMap, envMapRotation * normalize(vGemM * up), roughnessToMip(mix(0.0, 0.35, under))).rgb;
        // a cut stone lives on contrast: the lamps blaze in it and the dark of the room stays dark
        float lum = dot(sky, vec3(0.3, 0.6, 0.1));
        sky *= mix(0.3, 2.1, smoothstep(0.15, 1.3, lum));
        return (sky * mix(vec3(1.0), uGemSeat, under) + 0.03) * uGemGain;
      }
      float gemFresnel(float c, float ior) { float r = (ior - 1.0) / (ior + 1.0); r *= r; return r + (1.0 - r) * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
      vec3 gemTrace() {
        vec3 rd = normalize(vGemP - vGemEye), n = vec3(0.0, 0.0, 1.0);
        float best = -1e9;
        for (int i = 0; i < GEM_N; i++) { float h = dot(uGemPlanes[i].xyz, vGemP) - uGemPlanes[i].w; if (h > best) { best = h; n = uGemPlanes[i].xyz; } }
        if (dot(n, rd) > 0.0) n = -n;
        float F = gemFresnel(dot(-rd, n), uGemIor);
        // the surface mirrors the room at its true, small strength: what is seen is the light from inside the stone
        vec3 shine = F * gemSky(reflect(rd, n)) * (mix(0.5, 1.2, uGemWhite) / uGemGain), col = vec3(0.0);
        // the lamp caught square on a facet: a point of white light that jumps from facet to facet as the watch turns
        vec3 wr = normalize(vGemM * reflect(rd, n));
        float flash = pow(max(dot(wr, normalize(vec3(-0.45, 0.62, 0.64))), 0.0), 220.0) + pow(max(dot(wr, normalize(vec3(0.5, 0.35, 0.79))), 0.0), 320.0) + 0.6 * pow(max(dot(wr, normalize(vec3(0.05, -0.5, 0.86))), 0.0), 260.0);
        shine += vec3(flash) * 5.0;
        // the stone's own colour, facet by facet: a facet turned to the key light glows, its neighbour stays deep
        float lit = pow(max(dot(wr, normalize(vec3(-0.35, 0.5, 0.79))), 0.0), 2.0), side = pow(max(dot(wr, normalize(vec3(0.6, -0.2, 0.77))), 0.0), 4.0);
        col += uGemGlow * (0.22 + 1.0 * lit + 0.6 * side);
        vec3 dir = refract(rd, n, 1.0 / uGemIor), pos = vGemP;
        float carry = 1.0 - F, path = 0.0;
        for (int b = 0; b < GEM_BOUNCES; b++) {
          float t = 1e9; vec3 m = n;
          for (int i = 0; i < GEM_N; i++) {
            float dn = dot(uGemPlanes[i].xyz, dir);
            if (dn > 1e-4) { float ti = (uGemPlanes[i].w - dot(uGemPlanes[i].xyz, pos)) / dn; if (ti < t) { t = ti; m = uGemPlanes[i].xyz; } }
          }
          t = max(t, 0.0); pos += dir * t; path += t;
          vec3 leave = refract(dir, -m, uGemIor);
          if (dot(leave, leave) > 0.5) {
            float Fb = gemFresnel(dot(leave, m), uGemIor);
            vec3 red = refract(dir, -m, uGemIor - uGemFire), blue = refract(dir, -m, uGemIor + uGemFire);
            vec3 sky = vec3(gemSky(dot(red, red) > 0.5 ? red : leave).r, gemSky(leave).g, gemSky(dot(blue, blue) > 0.5 ? blue : leave).b);
            col += carry * (1.0 - Fb) * exp(-uGemSoak * path) * sky;
            carry *= Fb;
          }
          if (carry < 0.02) break;
          dir = reflect(dir, m);
        }
        // what is still inside after the last bounce leaves as the stone's own colour: a coloured stone is never black
        col += carry * exp(-uGemSoak * path) * gemSky(dir);
        // the renderer's film curve bleaches a colour that is too bright: the light from inside is held where it stays pure
        col = mix(col / (1.0 + max(col.r, max(col.g, col.b)) * 2.6) * 0.95, col, uGemWhite);
        return col + shine;
      }
      #endif
      void main() {`).replace('#include <opaque_fragment>', `#include <opaque_fragment>
      #ifdef ENVMAP_TYPE_PMREM
        gl_FragColor.rgb = gemTrace();
      #endif`);
  };
  m.customProgramCacheKey = () => `gems-${cut}-${planes.length}-${bounces}`;
  return m;
}

/** A cut stone where light cannot be followed through it (on the strap, whose parts are merged into one mesh): every facet a small coloured mirror. */
export function gemFacetMaterial(colour, optics) {
  const o = optics ?? opticsOf('diamond', colour), hex = colour || o.colour, white = new THREE.Color(hex).getHSL({}).l > 0.85;
  if (o.opaque) return gemMaterial('cabochon', hex, o);
  return new THREE.MeshPhysicalMaterial({ color: white ? '#ffffff' : bodyOf(hex).multiplyScalar(1.5), metalness: 0.92, roughness: 0.04, flatShading: true, envMapIntensity: white ? 2.2 : 2.6, emissive: white ? '#000000' : hex, emissiveIntensity: white ? 0 : 0.22 });
}

/** How far the girdle of a set stone stands above the surface it is set on, in stone widths (negative: sunk into it). */
export const gemLift = (setting) => ({ claw: 0.3, bezel: 0.26, channel: 0.04, pave: 0.03, flush: -0.11, none: 0.05 })[setting] ?? 0.05;

const merged = (parts) => {
  const pos = [], nor = [];
  for (const g of parts) { const q = g.index ? g.toNonIndexed() : g; if (!q.attributes.normal) q.computeVertexNormals(); pos.push(...q.attributes.position.array); nor.push(...q.attributes.normal.array); if (q !== g) q.dispose(); g.dispose(); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.userData.shared = true;
  return out;
};
/** The metal that holds a stone of this cut, as one mesh in the stone's own units (it is placed with the stone's matrix). Null when nothing shows. */
export function settingGeometry(cut, setting) {
  if (!setting || setting === 'none') return null;
  return once(`s:${cut}:${setting}`, () => {
    const S = cutSolid(cut), lift = gemLift(setting), out = S.outline, parts = [];
    const ring = (k0, k1, z0, z1, bevel = 0.02) => {
      const shape = new THREE.Shape(out.map((p) => new THREE.Vector2(p[0] * k1, p[1] * k1)));
      if (k0 > 0) shape.holes.push(new THREE.Path(out.map((p) => new THREE.Vector2(p[0] * k0, p[1] * k0)).reverse()));
      const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.005, z1 - z0 - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 1 });
      return g.translate(0, 0, z0 + bevel);
    };
    const support = (deg) => { const d = [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)]; return out.reduce((b, p) => (p[0] * d[0] + p[1] * d[1] > b[0] * d[0] + b[1] * d[1] ? p : b), out[0]); };
    if (setting === 'claw') {
      parts.push(ring(0.78, 1.04, -lift, -0.03, 0.015)); // the collet the pavilion sits in
      const at = { pear: [0, 125, 235], marquise: [0, 180, 62, 118, 242, 298] }[cut] ?? (cut === 'oval' ? [38, 142, 218, 322] : [45, 135, 225, 315]);
      for (const deg of at) {
        const p = support(deg), d = Math.hypot(p[0], p[1]) || 1, u = [p[0] / d, p[1] / d], r = 0.085;
        parts.push(new THREE.CylinderGeometry(r, r * 0.9, lift + 0.08, 10).rotateX(Math.PI / 2).translate(p[0] + u[0] * r * 0.55, p[1] + u[1] * r * 0.55, (0.08 - lift) / 2));
        parts.push(new THREE.SphereGeometry(r * 1.25, 12, 8).scale(1, 1, 0.8).translate(p[0] - u[0] * r * 0.25, p[1] - u[1] * r * 0.25, 0.09)); // the tip, pushed over the crown
      }
    } else if (setting === 'bezel') {
      parts.push(ring(0.9, 1.24, -lift, 0.075, 0.035));
    } else if (setting === 'flush') {
      parts.push(ring(1.0, 1.16, -0.02, 0.125, 0.012)); // the bright cut round the seat, level with the metal
    } else if (setting === 'pave') {
      for (const deg of [45, 135, 225, 315]) { const p = support(deg), d = Math.hypot(p[0], p[1]) || 1; parts.push(new THREE.SphereGeometry(0.105, 12, 8).translate(p[0] * (1 + 0.07 / d), p[1] * (1 + 0.07 / d), 0.03)); }
    } else if (setting === 'channel') {
      const e = S.aspect / 2;
      for (const side of [-1, 1]) parts.push(new THREE.BoxGeometry(1.1, 0.16, lift + 0.1).translate(0, side * (e + 0.06), (0.1 - lift) / 2));
    }
    return parts.length ? merged(parts) : null;
  });
}
/** The metal of a setting. */
export const settingMaterial = (hex) => new THREE.MeshStandardMaterial({ color: hex || '#d9dce2', metalness: 1, roughness: 0.16, envMapIntensity: 1.25 });
/** The metal a watch's settings are made in: the case's own gold, or bright white metal on any other case. */
export const settingMetal = (d) => ({ 'pvd-gold': '#d9b45b', 'pvd-rose': '#d39c82', 'dlc-black': '#2a2b2f' }[d?.coating] ? { 'pvd-gold': '#d9b45b', 'pvd-rose': '#d39c82', 'dlc-black': '#2a2b2f' }[d.coating] : /gold/.test(String(d?.caseMaterial)) ? (d.caseTint || CASE_MATERIALS[d.caseMaterial]?.color || '#d9b25a') : '#e4e7ee');
