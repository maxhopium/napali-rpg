import * as THREE from 'three';

// Tiny procedural rigging kit: build one skinned, vertex-coloured mesh out of primitives (one draw call),
// an inflated outline hull (separate BackSide mesh, or baked into the same mesh as an inverted hull),
// and spring bones for floppy secondary motion (hair, sleeves, jacket hem, ears, tail).

export const INK = new THREE.Color(0x14213a);

// bones: [{ name, parent (index or -1), pos: [x, y, z] in model space }] -> THREE.Bone[] with local offsets
export function makeBones(spec) {
  const bones = spec.map((b) => { const o = new THREE.Bone(); o.name = b.name; return o; });
  spec.forEach((b, i) => {
    const p = b.parent >= 0 ? spec[b.parent].pos : [0, 0, 0];
    bones[i].position.set(b.pos[0] - p[0], b.pos[1] - p[1], b.pos[2] - p[2]);
    if (b.parent >= 0) bones[b.parent].add(bones[i]);
  });
  return bones;
}

// parts: [{ geo, color, m: Matrix4 (model space), bone: index | (vertex: Vector3) => [[bone, w], ...], ink: outline thickness (m) }]
// opts.bake: append the outline as an inverted hull (same draw call); otherwise returns { geo, hull } as two geometries
export function skinParts(parts, opts = {}) {
  const out = (hull) => {
    let nv = 0, ni = 0;
    for (const p of parts) { if (hull && !p.ink) continue; nv += p.geo.attributes.position.count; ni += p.geo.index.count; }
    return { pos: new Float32Array(nv * 3), nor: new Float32Array(nv * 3), col: new Float32Array(nv * 3), si: new Uint16Array(nv * 4), sw: new Float32Array(nv * 4), idx: new Uint32Array(ni), vo: 0, io: 0 };
  };
  const A = out(false), H = out(true);
  const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color();
  for (const p of parts) {
    nm.getNormalMatrix(p.m); c.set(p.color);
    const P = p.geo.attributes.position, N = p.geo.attributes.normal, I = p.geo.index;
    for (const [T, hull] of [[A, false], [H, true]]) {
      if (hull && !p.ink) continue;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(p.m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        const w = typeof p.bone === 'function' ? p.bone(v) : [[p.bone, 1]];
        if (hull) v.addScaledVector(n, p.ink);
        const k = (T.vo + i) * 3, s = (T.vo + i) * 4;
        T.pos[k] = v.x; T.pos[k + 1] = v.y; T.pos[k + 2] = v.z;
        T.nor[k] = hull ? -n.x : n.x; T.nor[k + 1] = hull ? -n.y : n.y; T.nor[k + 2] = hull ? -n.z : n.z;
        const cc = hull ? INK : c; T.col[k] = cc.r; T.col[k + 1] = cc.g; T.col[k + 2] = cc.b;
        let tot = 0; for (let j = 0; j < Math.min(4, w.length); j++) tot += w[j][1];
        for (let j = 0; j < 4; j++) { T.si[s + j] = j < w.length ? w[j][0] : 0; T.sw[s + j] = j < w.length ? w[j][1] / tot : 0; }
      }
      // the baked hull is drawn front-faced with reversed winding (inverted hull trick)
      const rev = hull && opts.bake;
      for (let i = 0; i < I.count; i += 3) {
        const a = I.getX(i) + T.vo, b = I.getX(i + 1) + T.vo, d = I.getX(i + 2) + T.vo;
        T.idx[T.io + i] = a; T.idx[T.io + i + 1] = rev ? d : b; T.idx[T.io + i + 2] = rev ? b : d;
      }
      T.vo += P.count; T.io += I.count;
    }
  }
  const geom = (...Ts) => {
    const g = new THREE.BufferGeometry(), cat = (key, Ctor) => { const L = Ts.reduce((a, T) => a + T[key].length, 0), r = new Ctor(L); let o = 0; for (const T of Ts) { r.set(T[key], o); o += T[key].length; } return r; };
    g.setAttribute('position', new THREE.BufferAttribute(cat('pos', Float32Array), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(cat('nor', Float32Array), 3));
    g.setAttribute('color', new THREE.BufferAttribute(cat('col', Float32Array), 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(cat('si', Uint16Array), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(cat('sw', Float32Array), 4));
    let off = 0; const idx = []; for (const T of Ts) { for (let i = 0; i < T.idx.length; i++) idx.push(T.idx[i] + off); off += T.vo; }
    g.setIndex(idx); return g;
  };
  return opts.bake ? { geo: geom(A, H) } : { geo: geom(A), hull: geom(H) };
}

export const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
// a limb segment from a to b (model space), radius r0 at a and r1 at b
export function segment(a, b, r0, r1, radial = 8) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const geo = new THREE.CylinderGeometry(r1, r0, L, radial, 1, false); geo.translate(0, L / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  return { geo, m: new THREE.Matrix4().compose(a.clone(), q, new THREE.Vector3(1, 1, 1)) };
}

// Spring bone: a tip point trails the bone's rest pose with a damped spring, and the bone turns to point at it.
const _o = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _pq = new THREE.Quaternion(), _q = new THREE.Quaternion(), _r = new THREE.Vector3();
export class SpringBone {
  constructor(bone, { dir = [0, -1, 0], len = 0.1, k = 90, c = 8, g = 0, max = 1.2 } = {}) {
    this.bone = bone; this.rest = bone.quaternion.clone(); this.dir = new THREE.Vector3(...dir).normalize(); this.len = len;
    this.k = k; this.c = c; this.g = g; this.max = max; this.p = null; this.v = new THREE.Vector3(); this.pose = null; // pose: extra local quaternion set by animation
  }
  kick(x, y, z) { this.v.x += x; this.v.y += y; this.v.z += z; }
  update(dt) {
    const b = this.bone, par = b.parent;
    const base = this.pose ? _q.copy(this.rest).multiply(this.pose) : _q.copy(this.rest);
    b.quaternion.copy(base); b.updateMatrixWorld(true);
    _o.setFromMatrixPosition(b.matrixWorld);
    _t.copy(this.dir).multiplyScalar(this.len).applyMatrix4(b.matrixWorld);      // rest tip (world)
    if (!this.p || this.p.distanceTo(_t) > 2) { this.p = _t.clone(); this.v.set(0, 0, 0); }
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v.x += ((_t.x - this.p.x) * this.k - this.v.x * this.c) * h;
      this.v.y += ((_t.y - this.p.y) * this.k - this.v.y * this.c - this.g) * h;
      this.v.z += ((_t.z - this.p.z) * this.k - this.v.z * this.c) * h;
      this.p.addScaledVector(this.v, h);
    }
    _d.subVectors(this.p, _o); const L = _d.length() || 1; this.p.copy(_o).addScaledVector(_d, this.len / L);
    // rotate the bone so its rest direction points at the trailing tip (in the bone's own frame)
    b.getWorldQuaternion(_pq); _d.subVectors(this.p, _o).normalize().applyQuaternion(_pq.invert());
    let ang = this.dir.angleTo(_d);
    if (ang > this.max) { _r.crossVectors(this.dir, _d).normalize(); _d.copy(this.dir).applyAxisAngle(_r, this.max); }
    b.quaternion.copy(base).multiply(_q.setFromUnitVectors(this.dir, _d)); b.updateMatrixWorld(true);
  }
}
