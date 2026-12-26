// The watch glass for the 3D model: what tells a flat, a domed and a box crystal apart is the edge (the thickness of the glass
// seen through its side, the line of light on its corner), what tells sapphire, mineral glass and acrylic apart is the body
// colour of that edge, and what tells the coatings apart is how much of the room the glass mirrors and in which colour.
// render3d.js builds the shape; this module gives the materials and the edge.

/** How each coating mirrors the room: `env` how strongly, `tint` in which colour, `floor` how much of the dim room is dropped
 *  (so a black dial stays black under the glass and only the lamps show). */
export const AR_LOOK = {
  none: { tint: '#ffffff', env: 0.8, floor: 0.022 }, // bare glass: clear white reflections of every lamp, a faint veil
  inside: { tint: '#cfdcff', env: 0.34, floor: 0.05 }, // coated underneath: half the reflection, a breath of blue
  both: { tint: '#7f6cff', env: 0.3, floor: 0.035 }, // coated on both faces: what is left of the lamps is blue-violet
};
/** The body colour seen through the edge of each glass. */
export const GLASS_BODY = { sapphire: '#e8f1fa', mineral: '#cfe9dd', acrylic: '#f4ead0' };

/** The mirror face of the glass (added onto what lies under it). */
export function crystalGlass(THREE, kit, d) {
  const look = AR_LOOK[d.arCoating] ?? AR_LOOK.inside;
  const glass = kit.physical({
    color: '#000000', metalness: 0, roughness: d.crystal === 'acrylic' ? 0.05 : 0.015, ior: d.crystal === 'sapphire' ? 1.76 : d.crystal === 'mineral' ? 1.52 : 1.49,
    specularColor: new THREE.Color(look.tint), envMapIntensity: look.env, side: THREE.FrontSide,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  // the dim walls of the room are dropped from the reflection: only what is brighter than the floor (the lamps) is mirrored
  glass.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight = max(outgoingLight - vec3(${look.floor.toFixed(4)}), vec3(0.0));\n#include <opaque_fragment>`);
  };
  glass.customProgramCacheKey = () => `crystal-glass-${look.floor}`;
  return glass;
}

/**
 * The edge of the glass: its side wall with the body colour of the material, a line of light on the corner, and for a dome the
 * darker ring where the dial's edge is bent out of sight. `profile` is the loft profile render3d.js made ([inset, z] from the rim in).
 */
export function crystalEdge({ THREE, mesh, loft, kit }, { root, d, dialShape, ca, cb, profile, z0, corner }) {
  const shape = d.crystalShape, body = GLASS_BODY[d.crystal] ?? GLASS_BODY.sapphire, o = { cast: false, receive: false };
  const opt = { planar: false, corner };
  const wall = kit.physical({ color: body, metalness: 0, roughness: d.crystal === 'acrylic' ? 0.12 : 0.04, transparent: true, opacity: shape === 'box' ? 0.3 : shape === 'domed' ? 0.22 : 0.16, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 1.25, clearcoat: 1, clearcoatRoughness: 0.03 });
  const line = kit.physical({ color: '#eef4fb', metalness: 1, roughness: 0.03, transparent: true, opacity: 0.6, depthWrite: false });
  const shade = kit.physical({ color: '#05070a', metalness: 0, roughness: 1, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0, specularIntensity: 0 });
  const out = (z) => z + 0.012; // just proud of the mirror face
  if (shape === 'box') {
    const side = profile.filter(([r]) => r <= 1.12).map(([r, z]) => [r - 0.01, out(z)]), top = side.at(-1);
    mesh(root, loft(dialShape, ca, cb, side, opt), wall, o).renderOrder = 9;
    mesh(root, loft(dialShape, ca, cb, [[top[0] - 0.22, top[1] - 0.16], [top[0], top[1] + 0.03], [top[0] + 0.3, top[1] + 0.05]], opt), line, o).renderOrder = 12; // the corner, ground and polished
    mesh(root, loft(dialShape, ca, cb, [[top[0] + 0.3, top[1] + 0.03], [top[0] + 1.5, top[1] + 0.06]], opt), shade, o).renderOrder = 9; // the step seen through the wall
  } else if (shape === 'domed') {
    const side = profile.filter(([r]) => r <= 2.4).map(([r, z]) => [r - 0.01, out(z)]), last = side.at(-1);
    mesh(root, loft(dialShape, ca, cb, side, opt), wall, o).renderOrder = 9;
    mesh(root, loft(dialShape, ca, cb, [[last[0], last[1]], [last[0] + 1.6, last[1] + 0.25]], opt), shade, o).renderOrder = 9; // where the curve bends the dial's edge away
    mesh(root, loft(dialShape, ca, cb, [[0.05, z0 + 0.2], [0.3, out(profile[2]?.[1] ?? z0 + 0.4) + 0.02]], opt), line, o).renderOrder = 12;
  } else {
    mesh(root, loft(dialShape, ca, cb, [[0.0, z0 + 0.1], [0.28, out(profile.at(-1)[1])], [0.5, out(profile.at(-1)[1])]], opt), wall, o).renderOrder = 9; // a flat glass shows only its chamfer
  }
}
