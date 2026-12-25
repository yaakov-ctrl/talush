// The photographer's side of the 3D view: the light the model stands in, the tone curve, the camera
// angles of the home-page photographs, and the "studio still" (a finished picture for downloads and
// for the Photo tab where no photoreal picture can be made).
//
// render3d.js builds the watch and owns the renderer; it calls in here through a few small hooks:
//   lightStudio(renderer)                  the environment every metal and glass surface reflects
//   TONE                                   tone mapping and exposure
//   PHOTO_VIEWS                            extra named angles ('photo', 'photo-front', 'photo-back')
//   GLOW                                   how much glow the brightest glints keep
//   finishStill(glCanvas, { width, height, backdrop, shadow, vignette }) -> canvas
// Everything is drawn in code: no image files, no extra libraries (CSP: script-src 'self').
import * as THREE from '../vendor/three.module.js';

/**
 * Why a light studio: the photographs on the home page are shot in a white tent, so steel reads as
 * bright satin with soft gradients, not as a dark mirror. The room is drawn with light only: a pale
 * dome (bright overhead, warm floor bounce), one large soft key at the upper left, rim strips, and a
 * few narrow dark cards so polished edges keep a line of contrast.
 */
export function lightStudio(renderer) {
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(60, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 vP;
      void main(){
        vec3 d = normalize(vP);
        // the room: bright overhead and behind (the white backdrop), a warm bounce from the light floor
        float v = mix(0.5, 0.78, smoothstep(-1.0, 0.0, d.y));
        v = mix(v, 1.15, smoothstep(0.0, 0.9, d.y));
        // the camera's side of the room is dim, as in any studio: what faces the lens (dial, crystal, a
        // black bezel) keeps its depth. Only the tent wall at the upper left glows there, falling away to
        // the lower right, so a polished face turned to the lens runs from white into its own colour.
        float front = smoothstep(0.0, 0.75, d.z);
        float glow = smoothstep(-0.35, 1.0, -0.62 * d.x + 0.78 * d.y);
        float tent = mix(0.2, 1.5, glow * glow);
        v = mix(v, tent, front * 0.9);
        // away from the lens the walls are not even: lighter on the lamp's side, and a darker band low down
        // (the edge of the table), so a polished flank shows a light half and a deep half instead of one flat tone
        float sides = 1.0 - front;
        v *= mix(1.0, mix(1.12, 0.62, smoothstep(-0.7, 0.8, d.x)), sides * (1.0 - smoothstep(0.35, 0.8, d.y)));
        v *= 1.0 - 0.5 * sides * smoothstep(0.02, -0.16, d.y) * (1.0 - smoothstep(-0.42, -0.7, d.y));
        vec3 warm = mix(vec3(1.0, 0.98, 0.95), vec3(1.0, 0.995, 0.985), smoothstep(-0.2, 0.6, d.y));
        gl_FragColor = vec4(v * warm, 1.0);
      }`,
  }));
  scene.add(dome);
  const panel = (dir, w, h, power, tint = '#ffffff', soft = 0.25, roll = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
      uniforms: { c: { value: new THREE.Color(tint).multiplyScalar(power) }, s: { value: soft } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform vec3 c; uniform float s; varying vec2 vUv;
        void main(){ vec2 e = smoothstep(vec2(0.0), vec2(s), vUv) * smoothstep(vec2(0.0), vec2(s), 1.0 - vUv);
          float hot = 1.0 - 0.3 * length(vUv - vec2(0.42, 0.6));
          gl_FragColor = vec4(c * hot, e.x * e.y); }`,
    }));
    m.position.set(...dir).normalize().multiplyScalar(30);
    m.lookAt(0, 0, 0);
    m.rotateZ(roll);
    scene.add(m);
  };
  panel([-0.8, 0.6, 0.5], 28, 22, 4.2, '#fff7ea', 0.34);      // key: a large softbox, upper left
  panel([0.05, 1, 0.2], 34, 16, 3.0, '#fffaf2', 0.45);        // overhead bank
  panel([0.95, 0.18, 0.28], 6, 36, 3.0, '#fff1dc', 0.35);     // rim strip, right
  panel([-1, -0.05, -0.1], 5, 32, 2.2, '#f6f8ff', 0.4);       // cool kicker, left
  panel([0.3, -0.9, 0.4], 30, 10, 1.3, '#ffe9cf', 0.5);       // bounce from the floor
  panel([0.5, 0.55, 0.7], 4, 18, 1.8, '#ffffff', 0.4, -0.7);  // a thin accent that travels along a bevel
  panel([-0.55, 0.5, -0.65], 20, 16, 3.0, '#fff4e2', 0.35);   // for the caseback
  panel([0.75, -0.15, -0.65], 9, 30, 2.3, '#f1f5ff', 0.35);
  // dark cards: narrow, so they draw a line along a polished edge without turning the metal black
  panel([0.66, -0.36, 0.66], 5, 13, 0.05, '#20201e', 0.45);
  panel([-0.93, 0.06, 0.36], 2.4, 20, 0.05, '#20201e', 0.45);
  panel([0.9, -0.02, -0.12], 3, 22, 0.05, '#20201e', 0.45);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.014, 1, 100);
  pmrem.dispose();
  scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return target;
}

/** The tone curve of the finished picture. Exposure is set so a white strap stays white and steel keeps its highlights. */
// The scene is lit at `LEVEL` of full strength and exposed up by the same amount: the picture is the same, but only real
// glints (a lamp in a polished edge) are bright enough to bloom, not whole faces of white metal.
const LEVEL = 0.62;
export const TONE = { mapping: THREE.ACESFilmicToneMapping, exposure: 0.93 / LEVEL };

/** How strongly the lamps of the scene are set beside the tent (the tent now carries most of the light). */
export const LAMPS = { key: 1.15 * LEVEL, rim: 0.14 * LEVEL, fill: 0.3 * LEVEL, envIntensity: LEVEL };
/** How much of the glow round the brightest glints is kept: on a light ground a strong glow reads as a smudge, not as light. */
export const GLOW = 0.2;

/** The angles of the photographs: named views beside 'front', 'angle', 'side' and 'back'. */
export const PHOTO_VIEWS = {
  photo: { yaw: -0.3, pitch: 0.12, roll: 0, zoom: 0.92 },        // three-quarter front, like the home page
  'photo-front': { yaw: 0, pitch: 0, roll: 0, zoom: 0.92 },
  'photo-back': { yaw: Math.PI, pitch: 0, roll: 0, zoom: 0.92 },
};
/** The 3D angle that goes with each kind of photo. */
export const viewForAngle = (angle) => ({ front: 'photo-front', back: 'photo-back' }[angle] ?? 'photo');

// ---------- the studio still ----------

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

/** A soft copy of a picture's outline in one colour: drawn small, then enlarged (a blur every browser has). */
function softSilhouette(source, w, h, blur) {
  const k = Math.max(1, blur / 2.5), small = sheet(w / k, h / k), g = small.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, small.width, small.height);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#1a1714';
  g.fillRect(0, 0, small.width, small.height);
  // twice through a smaller sheet rounds the steps of the enlargement away
  const tiny = sheet(small.width / 2, small.height / 2), t = tiny.getContext('2d');
  t.imageSmoothingQuality = 'high';
  t.drawImage(small, 0, 0, tiny.width, tiny.height);
  return tiny;
}

/** The backdrop of the home-page photographs: a pale warm ground, a touch lighter behind the watch. */
export const BACKDROP = { top: '#f6f3ed', middle: '#fbf9f5', bottom: '#efebe3' };

/**
 * Finish a rendered watch (transparent around it) as a studio photograph: the light backdrop, the soft
 * shadow the watch throws on it, a contact shadow under it, and a faint vignette.
 * @param {CanvasImageSource} picture the rendered watch, any size
 * @param {{width:number, height:number, backdrop?:object|string|null, shadow?:boolean, vignette?:number}} options
 * @returns {HTMLCanvasElement}
 */
export function finishStill(picture, { width, height, backdrop = BACKDROP, shadow = true, vignette = 0.1 } = {}) {
  const out = sheet(width, height), g = out.getContext('2d');
  g.imageSmoothingQuality = 'high';
  if (typeof backdrop === 'string') { g.fillStyle = backdrop; g.fillRect(0, 0, width, height); } else if (backdrop) {
    const wash = g.createLinearGradient(0, 0, 0, height);
    wash.addColorStop(0, backdrop.top); wash.addColorStop(0.55, backdrop.middle); wash.addColorStop(1, backdrop.bottom);
    g.fillStyle = wash; g.fillRect(0, 0, width, height);
  }
  if (shadow) {
    const unit = Math.max(width, height);
    // a band that runs out of the top of the picture casts its shadow from above the frame too: the strip the shift leaves bare is filled from the first row
    const cast = (soft, dx, dy, alpha) => {
      g.globalAlpha = alpha;
      g.drawImage(soft, dx, dy, width, height);
      g.drawImage(soft, 0, 0, soft.width, 1, dx, 0, width, dy + 1);
    };
    cast(softSilhouette(picture, width, height, unit * 0.05), unit * 0.034, unit * 0.026, 0.2); // on the backdrop: wide and faint, down and to the right of the lamp
    cast(softSilhouette(picture, width, height, unit * 0.014), unit * 0.008, unit * 0.007, 0.26); // the contact shadow: close and darker
    g.globalAlpha = 1;
  }
  g.drawImage(picture, 0, 0, width, height);
  if (vignette > 0 && backdrop) {
    const r = Math.hypot(width, height) / 2, v = g.createRadialGradient(width / 2, height * 0.48, r * 0.55, width / 2, height * 0.48, r * 1.02);
    v.addColorStop(0, 'rgba(60,50,40,0)'); v.addColorStop(1, `rgba(60,50,40,${vignette})`);
    g.fillStyle = v; g.fillRect(0, 0, width, height);
  }
  return out;
}
