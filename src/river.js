import * as THREE from 'three';
import { SUN, FOG_COLOR, SWIM_DEPTH, WADE_DEPTH } from './world.js';
import { makeNoise } from './noise.js';

// Real river water: a ribbon surface that follows the carved channel from the plunge pool to the sea,
// cel-shaded falls and cascades, spray billboards, and the depth/current query used by the hiker.

const NOISE = /* glsl */ `
  float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
  float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
    return mix(mix(hash21(i),hash21(i+vec2(1,0)),u.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),u.x), u.y); }
`;

export function makeWaterQuery(river, ground) {
  const { riverX, level, edgeDist, basins, zStart, zEnd } = river;
  const out = { depth: 0, level: 0, kind: 'none', fx: 0, fz: 0, cur: 0, bx: 0, bz: 0, ground: 0 };
  return function waterAt(x, z) {
    const g = ground(x, z);
    out.ground = g; out.depth = 0; out.level = g; out.kind = 'none'; out.cur = 0; out.fx = 0; out.fz = 1; out.bx = 0; out.bz = -1;
    if (z > zStart - 2 && z < zEnd && edgeDist(x, z) < 10) {
      const L = level(z), dep = L - g;
      if (dep > 0.02) {
        const dx = (riverX(z + 2) - riverX(z - 2)) / 4, l = Math.hypot(dx, 1);
        out.depth = dep; out.level = L; out.kind = 'river'; out.fx = dx / l; out.fz = 1 / l;
        let cur = 0.45, inBasin = null;
        for (const b of basins) {
          if (Math.hypot(x - b.x, z - b.z) < b.r) inBasin = b;
          const z0 = b.z - b.r; if (!b.falls && z > z0 - 3 && z < z0 + 5) cur = 1.0; // riffle below a cascade
        }
        if (inBasin) {
          cur = 0.12;
          const rx = x - inBasin.x, rz = z - inBasin.z, rl = Math.hypot(rx, rz) || 1; out.bx = rx / rl; out.bz = rz / rl;
        } else { const a = x - riverX(z); out.bx = a >= 0 ? 1 : -1; out.bz = 0; }
        out.cur = cur;
        return out;
      }
    }
    if (g < 0) { out.depth = -g; out.level = 0; out.kind = 'sea'; out.cur = 0; }
    return out;
  };
}

export function buildRiver(river, ground, quality) {
  const { riverX, level, basins, zStart, zEnd, HW } = river;
  const group = new THREE.Group();
  const n = makeNoise(77);
  // ---- rocks in the channel (they ride along in the cairn stone mesh; foam rings come from uRocks) ----
  const rocks = [];
  for (const b of basins) if (!b.falls) {
    const z0 = b.z - b.r + 1.5;
    for (const k of [-0.55, 0.05, 0.6]) rocks.push({ x: riverX(z0) + k * HW + (n.rnd() - 0.5), z: z0 + n.rnd() * 1.5, r: 0.7 + n.rnd() * 0.5 });
  }
  for (let i = 0; i < 6; i++) {
    const z = -820 + n.rnd() * 900; if (basins.some((b) => Math.abs(z - b.z) < b.r + 4)) continue;
    rocks.push({ x: riverX(z) + (n.rnd() - 0.5) * HW, z, r: 0.6 + n.rnd() * 0.6 });
  }
  for (const r of rocks) r.y = level(r.z) - 0.25;
  const rockU = []; for (let i = 0; i < 16; i++) { const r = rocks[i]; rockU.push(r ? new THREE.Vector4(r.x, r.z, r.r, 1) : new THREE.Vector4(0, 0, 0, 0)); }
  const foamU = basins.map((b) => new THREE.Vector4(b.x, b.z - b.r * (b.falls ? 0.45 : 0.75), b.falls ? 9 : 3.5, b.falls ? 1 : 0.6));
  while (foamU.length < 6) foamU.push(new THREE.Vector4(0, 0, 0, 0));

  // ---- water ribbon ----
  const ACROSS = quality === 'high' ? 8 : 6;
  const zs = [];
  for (let z = zStart; z <= zEnd; z += quality === 'high' ? 2.5 : 4) zs.push(z);
  for (const b of basins) { const z0 = b.z - b.r; zs.push(z0 - 1.5, z0 + 1.5); }
  zs.sort((p, q) => p - q);
  const rows = zs.filter((z, i) => i === 0 || z - zs[i - 1] > 0.4);
  const pos = [], aD = [], aS = [], aA = [], aSl = [], idx = [];
  let s = 0;
  rows.forEach((z, j) => {
    if (j) s += Math.hypot(z - rows[j - 1], riverX(z) - riverX(rows[j - 1]));
    let half = HW + 4;
    for (const b of basins) { const dz = z - b.z; if (Math.abs(dz) < b.r) half = Math.max(half, Math.sqrt(b.r * b.r - dz * dz) + 4); }
    half += 3 * Math.max(0, Math.min(1, (z - (river.zMouth - 120)) / 120));
    const L = level(z), Lu = level(z - 1.5), Ld = level(z + 1.5), slope = Math.max(0, (Lu - Ld) / 3);
    const cx = riverX(z);
    for (let i = 0; i <= ACROSS; i++) {
      const t = i / ACROSS * 2 - 1, x = cx + t * half;
      pos.push(x, L, z); aD.push(Math.max(0, L - ground(x, z))); aS.push(s); aA.push(t * half); aSl.push(slope);
    }
    if (j) for (let i = 0; i < ACROSS; i++) {
      const a = (j - 1) * (ACROSS + 1) + i, b2 = a + 1, c = a + ACROSS + 1, d = c + 1;
      idx.push(a, c, b2, b2, c, d);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(aD, 1));
  geo.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 1));
  geo.setAttribute('aAcross', new THREE.Float32BufferAttribute(aA, 1));
  geo.setAttribute('aSlope', new THREE.Float32BufferAttribute(aSl, 1));
  geo.setIndex(idx);
  const waterMat = new THREE.ShaderMaterial({
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uTime: { value: 0 }, uSun: { value: SUN }, uFog: { value: FOG_COLOR }, uRocks: { value: rockU }, uFoam: { value: foamU } },
    vertexShader: /* glsl */ `
      attribute float aDepth; attribute float aS; attribute float aAcross; attribute float aSlope;
      varying vec3 vW; varying float vD; varying float vS; varying float vA; varying float vSl;
      void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vD = aDepth; vS = aS; vA = aAcross; vSl = aSlope;
        gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: NOISE + /* glsl */ `
      uniform float uTime; uniform vec3 uSun; uniform vec3 uFog; uniform vec4 uRocks[16]; uniform vec4 uFoam[6];
      varying vec3 vW; varying float vD; varying float vS; varying float vA; varying float vSl;
      void main(){
        float t = uTime; vec2 p = vW.xz;
        vec3 toC = cameraPosition - vW; float dist = length(toC); vec3 V = toC/dist;
        float d = vD;
        // teal-to-clear: very shallow water shows the pale bed through it
        vec3 bed = vec3(0.74,0.80,0.66), shallow = vec3(0.36,0.84,0.80), teal = vec3(0.07,0.60,0.64), deep = vec3(0.05,0.40,0.58);
        vec3 col = mix(bed, shallow, smoothstep(0.02, 0.30, d));
        col = mix(col, teal, smoothstep(0.35, 1.2, d));
        col = mix(col, deep, smoothstep(1.4, 3.2, d));
        // flow streaks scrolling downstream (cel: hard-edged lighter bands stretched along the flow)
        float speed = 0.7 + vSl * 6.0;
        float st = vnoise(vec2(vA*0.9, vS*0.22 - t*speed));
        float st2 = vnoise(vec2(vA*4.5 + 7.0, vS*1.3 - t*speed*1.8));
        col = mix(col, col + vec3(0.10,0.13,0.12), step(0.72, st) * smoothstep(0.1, 0.5, d));
        col = mix(col, vec3(0.80,0.95,0.97), step(0.88, st2) * 0.4 * smoothstep(0.2, 0.6, d));
        // fine silver glints, brighter toward the sun
        vec3 N = normalize(vec3((st-0.5)*0.25, 1.0, (st2-0.5)*0.25));
        float sd = max(dot(reflect(-V, N), uSun), 0.0);
        vec2 g = vec2(vA*3.4, vS*3.4 - t*speed*2.0);
        float gl = smoothstep(0.62, 0.70, vnoise(g)*vnoise(g*1.73 + 3.1));
        col = mix(col, vec3(0.95,0.98,1.0), clamp(gl*(0.15 + 2.4*pow(sd, 5.0)), 0.0, 1.0));
        // foam: at the edges, on cascades, around rocks and in the plunge-pool rings
        float foam = smoothstep(0.16, 0.04, d + (vnoise(p*0.9 + t*0.4) - 0.5)*0.08);
        foam = max(foam, smoothstep(0.12, 0.3, vSl) * step(0.4, vnoise(vec2(vA*1.5, vS*1.2 - t*4.0))));
        for (int i = 0; i < 16; i++) {
          vec4 r = uRocks[i]; if (r.w < 0.5) continue;
          vec2 q = p - r.xy; q.y = q.y < 0.0 ? q.y : q.y*0.45;    // tail stretched downstream (+z)
          float rd = length(q) - r.z;
          foam = max(foam, step(rd, 0.55 + 0.35*vnoise(p*3.0 + t*2.0)) * step(-0.2, rd));
        }
        for (int i = 0; i < 6; i++) {
          vec4 f = uFoam[i]; if (f.w <= 0.0) continue;
          float fd = length(p - f.xy) / f.z;
          float ring = step(0.55, fract(fd*2.2 - t*0.9 + vnoise(p*0.7)*0.4)) * (1.0 - smoothstep(0.7, 1.0, fd));
          foam = max(foam, max(ring, step(fd, 0.35 + 0.15*vnoise(p*1.3 + t))) * f.w);
        }
        col = mix(col, vec3(0.97,1.0,1.0), clamp(foam, 0.0, 1.0) * 0.92);
        float fo = 1.0 - exp(-pow(0.00032*dist, 2.0));
        col = mix(col, uFog, clamp(fo, 0.0, 0.85));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const water = new THREE.Mesh(geo, waterMat);
  group.add(water);

  // ---- falls and cascades: one merged mesh of strips draped just in front of the rock ----
  const fp = [], fu = [], fv = [], fi = [];
  const strip = (pts, wTop, wBot) => {           // pts: [{x,y,z}] from top to bottom
    const base = fp.length / 3;
    pts.forEach((q, k) => {
      const v = k / (pts.length - 1), hw = wTop + (wBot - wTop) * v;
      fp.push(q.x - hw, q.y, q.z, q.x + hw, q.y, q.z); fu.push(-1, 1); fv.push(v, v);
      if (k) { const a = base + (k - 1) * 2; fi.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    });
  };
  const plunge = basins[0];
  {
    const pts = [], N = 18, top = river.fallsTop, bot = plunge.level;
    for (let k = 0; k <= N; k++) {
      const y = top - (top - bot) * k / N;
      // walk downstream from the cliff top until the rock is below this height, then stand 1.5 m off it
      let z = river.Z_CLIFF - 20; const x = riverX(river.Z_CLIFF);
      while (z < plunge.z && ground(x, z) > y) z += 0.25;
      pts.push({ x, y, z: z + 1.5 + k / N * 2.5 });
    }
    strip(pts, 4.5, 9);
  }
  for (const b of basins) if (!b.falls) {
    const z0 = b.z - b.r, x = riverX(z0), top = b.top + 0.15, bot = b.level - 0.1, pts = [];
    for (let k = 0; k <= 3; k++) { const v = k / 3; pts.push({ x, y: top + (bot - top) * v, z: z0 - 1.5 + 3 * v }); }
    strip(pts, HW * 0.85, HW * 0.95);
  }
  const fgeo = new THREE.BufferGeometry();
  fgeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  fgeo.setAttribute('aU', new THREE.Float32BufferAttribute(fu, 1));
  fgeo.setAttribute('aV', new THREE.Float32BufferAttribute(fv, 1));
  fgeo.setIndex(fi);
  const fallsMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uFog: { value: FOG_COLOR } },
    vertexShader: /* glsl */ `attribute float aU; attribute float aV; varying float vU; varying float vV; varying vec3 vW;
      void main(){ vU = aU; vV = aV; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: NOISE + /* glsl */ `
      uniform float uTime; uniform vec3 uFog; varying float vU; varying float vV; varying vec3 vW;
      void main(){
        float t = uTime;
        float across = vU * 2.2;
        float s1 = vnoise(vec2(across*3.0 + vW.x*0.0, vW.y*0.09 + t*2.2));
        float s2 = vnoise(vec2(across*7.0 + 3.0, vW.y*0.22 + t*3.4));
        float edge = abs(vU) + (vnoise(vec2(vW.y*0.4 + t*2.0, vU*2.0)) - 0.5) * 0.35;
        float a = 1.0 - smoothstep(0.78, 0.92, edge);
        if (a < 0.02) discard;
        vec3 dark = vec3(0.42,0.74,0.84), mid = vec3(0.72,0.90,0.95), lite = vec3(0.98,1.0,1.0);
        vec3 col = mix(dark, mid, step(0.38, s1));
        col = mix(col, lite, step(0.62, s1*0.6 + s2*0.5));
        col = mix(col, lite, smoothstep(0.82, 0.97, vV));                // white spray at the foot
        float alpha = a * (0.82 + 0.18*step(0.5, s2));
        float dist = length(cameraPosition - vW);
        col = mix(col, uFog, clamp(1.0 - exp(-pow(0.00032*dist, 2.0)), 0.0, 0.85));
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  const falls = new THREE.Mesh(fgeo, fallsMat);
  falls.renderOrder = 2; group.add(falls);

  // ---- mist / spray billboards at the foot of each fall (one merged, camera-facing mesh) ----
  const mc = [], mo = [], ms = [], mi = [];
  const puff = (x, y, z, size) => { const b = mc.length / 3; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { mc.push(x, y, z); mo.push(u, v); ms.push(size); } mi.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  puff(riverX(plunge.z - plunge.r * 0.45), plunge.level + 6, plunge.z - plunge.r * 0.45, 13);
  puff(riverX(plunge.z - plunge.r * 0.45) + 3, plunge.level + 14, plunge.z - plunge.r * 0.55, 9);
  for (const b of basins) if (!b.falls) puff(riverX(b.z - b.r) , b.level + 1.0, b.z - b.r + 1.5, 3.2);
  const mgeo = new THREE.BufferGeometry();
  mgeo.setAttribute('position', new THREE.Float32BufferAttribute(mc, 3));
  mgeo.setAttribute('aOff', new THREE.Float32BufferAttribute(mo, 2));
  mgeo.setAttribute('aSize', new THREE.Float32BufferAttribute(ms, 1));
  mgeo.setIndex(mi);
  const mistMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `attribute vec2 aOff; attribute float aSize; varying vec2 vO; varying float vSeed;
      void main(){ vO = aOff; vSeed = position.x*0.13 + position.z*0.07;
        vec4 mv = modelViewMatrix*vec4(position,1.0); mv.xy += aOff*aSize; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: NOISE + `
      uniform float uTime; varying vec2 vO; varying float vSeed;
      void main(){
        float r = length(vO);
        float nn = vnoise(vO*2.2 + vec2(vSeed, -uTime*0.6)) * 0.6 + vnoise(vO*4.5 - vec2(uTime*0.3, uTime*0.9)) * 0.4;
        float v = (1.0 - r) + (nn - 0.5) * 0.7;
        float a = step(0.25, v) * 0.38 + step(0.5, v) * 0.32;              // two painted density levels
        if (a < 0.01) discard;
        gl_FragColor = vec4(mix(vec3(0.85,0.93,0.98), vec3(1.0), step(0.5, v)), a);
      }`,
  });
  const mist = new THREE.Mesh(mgeo, mistMat);
  mist.renderOrder = 3; mist.frustumCulled = false; group.add(mist);

  // ---- splash ripples at the hiker's legs while wading/swimming ----
  const sgeo = new THREE.PlaneGeometry(4.5, 4.5); sgeo.rotateX(-Math.PI / 2);
  const splashMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    uniforms: { uTime: { value: 0 }, uAmt: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform float uTime; uniform float uAmt; varying vec2 vUv;
      void main(){ float d = length(vUv - 0.5) * 2.0;
        float ring = step(0.82, fract(d*2.6 - uTime*1.6)) * (1.0 - smoothstep(0.55, 1.0, d));
        float core = step(d, 0.2) * 0.6;
        float a = max(ring, core) * uAmt;
        if (a < 0.02) discard;
        gl_FragColor = vec4(1.0, 1.0, 1.0, a * 0.85); }`,
  });
  const splash = new THREE.Mesh(sgeo, splashMat);
  splash.visible = false; splash.renderOrder = 4; group.add(splash);

  function update(time, hiker) {
    waterMat.uniforms.uTime.value = time; fallsMat.uniforms.uTime.value = time; mistMat.uniforms.uTime.value = time; splashMat.uniforms.uTime.value = time;
    if (hiker && hiker.inWater) {
      splash.visible = true; splash.position.set(hiker.x, hiker.level + 0.03, hiker.z);
      splashMat.uniforms.uAmt.value = Math.min(1, 0.35 + hiker.speed * 0.6);
    } else splash.visible = false;
  }
  const info = {
    falls: { x: riverX(river.Z_CLIFF), z: river.Z_CLIFF, top: river.fallsTop, bottom: plunge.level, height: river.fallsTop - plunge.level },
    plunge: { x: plunge.x, z: plunge.z, r: plunge.r, level: plunge.level, depth: plunge.depth },
    pools: basins.filter((b) => b.r >= 10).map((b) => ({ x: b.x, z: b.z, r: b.r, level: b.level, depth: b.depth, falls: !!b.falls })),
    cascades: basins.filter((b) => !b.falls).map((b) => ({ z: b.z - b.r, drop: b.top - b.level })),
    triangles: idx.length / 3 + fi.length / 3 + mi.length / 3 + 2,
  };
  return { group, update, rocks, info, meshes: { water, falls, mist, splash } };
}
