import * as THREE from 'three';
// The amulet: a little riveted robot-bird brooch, built from flat metal plates in code (cel-shaded, vertex colours).
// Local frame: ~1 unit tall, facing +z, centred on the body. Variants: common (brass body, silver wing) and rare (gold wing, new eyes).
const COL = { brass: '#c9a646', brassD: '#a8862f', copper: '#b8703f', silver: '#d9dde2', gold: '#f2c53d', rivet: '#7a5a24',
  tiger: '#8a5a1c', tigerL: '#d49a3a', cream: '#efe4c8', speck: '#8d7b62', jade: '#3fbf86', ruby: '#d2304a', bezel: '#a77b3c' };

function flat(shape, depth) {
  const g = depth ? new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 4 }) : new THREE.ShapeGeometry(shape, 4);
  if (depth) g.translate(0, 0, -depth / 2);
  return g;
}
function put(parts, geo, color, x, y, z, rz = 0, ry = 0, rx = 0, jitter = 0) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  if (jitter) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + (Math.sin(p.getX(i) * 37.1 + p.getY(i) * 19.7) * 0.5) * jitter); }
  g.computeVertexNormals();   // faceted normals: every plate reads hammered under the cel bands
  parts.push({ g, c: new THREE.Color(color) });
}
const circle = (r, n = 8) => { const s = new THREE.Shape(); for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(r, 0); } return s; };

export function buildAmuletGeometry(rare = false) {
  const parts = [];
  // wing first (behind): one big sweeping leaf, silver (gold on the rare one)
  const w = new THREE.Shape(); w.moveTo(-0.05, -0.05); w.quadraticCurveTo(0.05, -0.55, 0.32, -0.78); w.quadraticCurveTo(0.4, -0.62, 0.52, -0.66); w.quadraticCurveTo(0.42, -0.3, 0.3, -0.05); w.lineTo(-0.05, -0.05);
  put(parts, flat(w, 0.025), rare ? COL.gold : COL.silver, -0.06, 0.0, -0.04, 0, 0, 0, 0.012);
  // body: hammered brass trapezoid plate, wider at the top
  const b = new THREE.Shape(); b.moveTo(-0.34, 0.3); b.lineTo(0.3, 0.33); b.lineTo(0.27, -0.22); b.lineTo(-0.24, -0.27); b.lineTo(-0.34, 0.3);
  put(parts, flat(b, 0.05), COL.brass, 0, 0, 0, 0, 0, 0, 0.01);
  // tilted copper cap / beak over the left side
  const c = new THREE.Shape(); c.moveTo(0, -0.3); c.quadraticCurveTo(-0.32, -0.1, -0.12, 0.33); c.quadraticCurveTo(0.08, 0.36, 0.1, 0.25); c.lineTo(0.06, -0.3); c.lineTo(0, -0.3);
  put(parts, flat(c, 0.04), COL.copper, -0.3, 0.02, 0.03, 0.18, 0, 0, 0.01);
  put(parts, flat(circle(0.04, 5), 0.02), COL.copper, -0.56, 0.02, 0.03);         // the little nub on the cap
  // eyes: two mismatched gems in bezels
  const eyes = rare ? [[COL.jade, COL.jade], [COL.ruby, COL.ruby]] : [[COL.cream, COL.speck], [COL.tiger, COL.tigerL]];
  for (const [i, [g0, g1]] of eyes.entries()) {
    const x = -0.16, y = i === 0 ? 0.17 : -0.02;
    put(parts, flat(circle(0.095, 9), 0.03), COL.bezel, x, y, 0.035);
    put(parts, flat(circle(0.072, 8), 0.03), g0, x, y, 0.055);
    put(parts, flat(circle(0.03, 5)), g1, x + 0.02, y + 0.015, 0.072);             // speckle / chatoyant glint
  }
  // silver five-petal flower on the chest
  // five round petals (overlapping discs) around a raised domed centre, so it reads as a flower and not a star
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + Math.PI / 2; put(parts, flat(circle(0.036, 9)), COL.silver, 0.06 + Math.cos(a) * 0.042, -0.02 + Math.sin(a) * 0.042, 0.04 + i * 0.0015); }
  put(parts, flat(circle(0.022, 7)), COL.gold, 0.06, -0.02, 0.05);
  // bent copper arm riveted across the chest (a V)
  put(parts, new THREE.BoxGeometry(0.06, 0.2, 0.02), COL.copper, -0.03, -0.25, 0.04, 0.55);
  put(parts, new THREE.BoxGeometry(0.06, 0.22, 0.02), COL.copper, 0.08, -0.24, 0.04, -0.6);
  // two skinny copper legs off the right edge
  for (const y of [0.16, -0.08]) put(parts, new THREE.BoxGeometry(0.24, 0.035, 0.02), COL.copper, 0.4, y, 0, 0.12);
  for (const y of [0.16, -0.08]) put(parts, new THREE.BoxGeometry(0.06, 0.07, 0.02), COL.copper, 0.53, y + 0.02, 0, 0.12);
  // rivets everywhere
  for (const [x, y] of [[-0.02, 0.27], [0.24, 0.28], [0.23, -0.17], [-0.2, -0.22], [0.0, 0.16], [0.21, 0.06], [-0.08, -0.31], [0.14, -0.31], [-0.44, -0.18], [0.3, 0.16], [0.3, -0.08]])
    put(parts, flat(circle(0.016, 5)), COL.rivet, x, y, 0.03);
  let nv = 0; for (const p of parts) nv += p.g.attributes.position.count;
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3); let o = 0;
  for (const p of parts) { P.set(p.g.attributes.position.array, o * 3); N.set(p.g.attributes.normal.array, o * 3);
    for (let i = 0; i < p.g.attributes.position.count; i++) { C[(o + i) * 3] = p.c.r; C[(o + i) * 3 + 1] = p.c.g; C[(o + i) * 3 + 2] = p.c.b; } o += p.g.attributes.position.count; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  geo.computeBoundingSphere(); geo.userData.tris = nv / 3;
  return geo;
}
export function amuletMaterial(gradientMap) { return new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap, side: THREE.DoubleSide }); }

// the same brooch as a tiny inline SVG for the HUD currency counter
export function amuletSVG(size = 18) {
  return '<svg class="amulet-ico" viewBox="-60 -42 120 100" width="' + size + '" height="' + size + '" aria-hidden="true">' +
    '<path d="M-6 6 Q4 40 30 58 Q40 46 52 50 Q42 20 30 6Z" fill="#d9dde2" stroke="#5c4a2a" stroke-width="3"/>' +
    '<path d="M-34 -30 L30 -33 L27 22 L-24 27Z" fill="#c9a646" stroke="#5c4a2a" stroke-width="3"/>' +
    '<path d="M-30 30 Q-62 10 -42 -33 Q-22 -36 -20 -25 L-24 30Z" fill="#b8703f" stroke="#5c4a2a" stroke-width="3"/>' +
    '<circle cx="-16" cy="-17" r="9" fill="#efe4c8" stroke="#a77b3c" stroke-width="3"/><circle cx="-16" cy="2" r="9" fill="#8a5a1c" stroke="#a77b3c" stroke-width="3"/>' +
    '<path d="M3 -2 l3 -6 l3 6 l6 1 l-5 4 l2 6 l-6 -3 l-6 3 l2 -6 l-5 -4z" fill="#d9dde2"/>' +
    '<path d="M28 -16 h20 M28 8 h20" stroke="#b8703f" stroke-width="4"/></svg>';
}
