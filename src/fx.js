import * as THREE from 'three';

// Pooled particle systems (one THREE.Points = one draw call each, hidden when empty), squash & stretch,
// and the camera kick. All procedural: round cel dots drawn in the fragment shader, no textures.

export class Particles {
  constructor({ count = 96, color = '#ffffff', rim = '#ffffff', gravity = 9.8, drag = 1.5, size = 0.35 } = {}) {
    this.n = count; this.gravity = gravity; this.drag = drag; this.size = size;
    this.pos = new Float32Array(count * 3); this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count); this.max = new Float32Array(count); this.sz = new Float32Array(count);
    this.next = 0; this.alive = 0;
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3); this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aLife = new THREE.BufferAttribute(new Float32Array(count), 1); this.aLife.setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.sz, 1); this.aSize.setUsage(THREE.DynamicDrawUsage);
    // v0.12 optional per-particle tint (leaf bursts, hearts) in the same draw call; a = 0 keeps the system colour
    this.col = new Float32Array(count * 4); this.aCol = new THREE.BufferAttribute(this.col, 4); this.aCol.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('aLife', this.aLife); g.setAttribute('aSize', this.aSize); g.setAttribute('aCol', this.aCol);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uPx: { value: 600 }, uCol: { value: new THREE.Color(color) }, uRim: { value: new THREE.Color(rim) } },
      vertexShader: 'attribute float aLife; attribute float aSize; attribute vec4 aCol; uniform float uPx; varying float vL; varying vec4 vC;\n' +
        'void main(){ vL = aLife; vC = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;\n' +
        '  gl_PointSize = aLife > 0.0 ? max(1.0, aSize * (0.55 + 0.45 * aLife) * uPx / max(0.5, -mv.z)) : 0.0; }',
      fragmentShader: 'uniform vec3 uCol; uniform vec3 uRim; varying float vL; varying vec4 vC;\n' +
        'void main(){ if (vL <= 0.0) discard; vec2 c = gl_PointCoord - 0.5; float d = length(c) * 2.0; if (d > 1.0) discard;\n' +
        '  vec3 col = vC.a > 0.5 ? mix(vC.rgb, vC.rgb * 0.72, step(0.68, d)) : mix(uCol, uRim, step(0.68, d)); gl_FragColor = vec4(col, min(1.0, vL * 1.6) * 0.92); }',
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 6;
  }
  emit(x, y, z, n, { speed = 2, up = 2, spread = 1, life = 0.7, size = 1, dir = null, r = 0.2, col = null } = {}) {
    for (let k = 0; k < n; k++) {
      const i = this.next; this.next = (this.next + 1) % this.n;
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6);
      let vx = Math.cos(a) * s * spread, vz = Math.sin(a) * s * spread;
      if (dir) { vx += dir.x * speed * (0.5 + Math.random() * 0.5); vz += dir.z * speed * (0.5 + Math.random() * 0.5); }
      this.pos[i * 3] = x + Math.cos(a) * r * Math.random(); this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z + Math.sin(a) * r * Math.random();
      this.vel[i * 3] = vx; this.vel[i * 3 + 1] = up * (0.5 + Math.random() * 0.7); this.vel[i * 3 + 2] = vz;
      this.max[i] = life * (0.6 + Math.random() * 0.6); this.life[i] = this.max[i];
      this.sz[i] = this.size * size * (0.6 + Math.random() * 0.8);
      if (col) { const j = 0.85 + Math.random() * 0.3; this.col[i * 4] = col.r * j; this.col[i * 4 + 1] = col.g * j; this.col[i * 4 + 2] = col.b * j; this.col[i * 4 + 3] = 1; } else this.col[i * 4 + 3] = 0;
    }
    this.aCol.needsUpdate = true;
  }
  update(dt) {
    let alive = 0; const L = this.aLife.array;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { L[i] = 0; continue; }
      this.life[i] -= dt; alive++;
      const k = Math.max(0, 1 - this.drag * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 2] *= k; this.vel[i * 3 + 1] -= this.gravity * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      L[i] = Math.max(0, this.life[i] / this.max[i]);
    }
    this.alive = alive; this.points.visible = alive > 0;
    if (alive) { this.aPos.needsUpdate = true; this.aLife.needsUpdate = true; this.aSize.needsUpdate = true; }
  }
}

// squash on landing / stretch while flying, applied to the hiker's body group as a damped spring
export class Squash {
  constructor(body) { this.body = body; this.s = 0; this.v = 0; this.target = 0; }
  hit(amount) { this.v -= amount * 9; }
  update(dt, stretch = 0) {
    this.target = stretch;
    const k = 140, c = 14, n = 3, h = dt / n;
    for (let i = 0; i < n; i++) { const a = -k * (this.s - this.target) - c * this.v; this.v += a * h; this.s += this.v * h; }
    this.s = Math.max(-0.45, Math.min(0.3, this.s));
    const y = 1 + this.s, xz = 1 / Math.sqrt(Math.max(0.3, y));
    this.body.scale.set(xz, y, xz);
  }
}

// small camera kick: FOV punch + decaying shake
export class CamKick {
  constructor(camera) { this.cam = camera; this.base = camera.fov; this.fov = 0; this.shake = 0; this.off = new THREE.Vector3(); }
  kick(fov, shake) { this.fov = Math.max(this.fov, fov); this.shake = Math.max(this.shake, shake); }
  update(dt) {
    this.fov *= Math.exp(-dt * 7); this.shake *= Math.exp(-dt * 9);
    if (this.fov < 0.01) this.fov = 0; if (this.shake < 0.002) this.shake = 0;
    const f = this.base + this.fov;
    if (Math.abs(this.cam.fov - f) > 1e-3) { this.cam.fov = f; this.cam.updateProjectionMatrix(); }
    this.off.set((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    return this.off;
  }
}
