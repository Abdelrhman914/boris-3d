/* ============================================================
   Neon Apex — 3D multiplayer racing
   client engine: three.js world + drift physics + netcode + audio
   ============================================================ */
import * as THREE from './vendor/three.module.min.js';

/* ------------------------------------------------------------------ config */
const LAPS = 3;
const N = 600;                     // centreline samples per circuit
const BASE_MAX = 66;               // starting top speed (units/s)
let ROAD_HALF = 9;
let WALL = 15;
const START_INDEX = 0;
const COLORS = ['#ff4d5e', '#3fa9ff', '#ffc93c', '#34e07f', '#ff7ad9', '#a97bff'];
const SKID_LIFE = 3800;            // ms a tyre mark stays on the road

const TRACKS = [
  {
    id: 'apex', name: 'Neon Apex', tag: 'Medium · fast sweepers', half: 9,
    pts: [[-150, -20], [-122, -92], [-42, -122], [42, -112], [124, -80], [156, -8],
          [140, 72], [70, 106], [-8, 100], [-82, 78], [-142, 40]]
  },
  {
    id: 'ridge', name: 'Long Haul Ridge', tag: 'Long · late hairpins', half: 9,
    pts: [[-230, -40], [-212, -130], [-140, -182], [-46, -172], [16, -208], [104, -206],
          [190, -158], [228, -80], [214, -4], [248, 74], [212, 150], [136, 168], [76, 140],
          [18, 182], [-62, 180], [-134, 142], [-196, 104], [-236, 36]]
  },
  {
    id: 'switchback', name: 'Switchback Alley', tag: 'Hard · tight turns', half: 8.2,
    pts: [[-190, -84], [-198, -18], [-188, 44], [-196, 106], [-134, 150], [-66, 132], [-30, 164],
          [50, 156], [74, 100], [116, 70], [106, 12], [140, -36], [104, -90], [30, -88],
          [-26, -114], [-112, -112]]
  },
  {
    id: 'speedway', name: 'Night Speedway', tag: 'Very fast · wide sweepers', half: 11.5,
    pts: [[-240, -130], [-120, -158], [0, -148], [120, -158], [240, -130], [272, 0],
          [240, 130], [120, 158], [0, 148], [-120, 158], [-240, 130], [-272, 0]]
  }
];

/* --------------------------------------------------------------------- dom */
const $ = id => document.getElementById(id);
const el = {
  canvas: $('scene'), hud: $('hud'), menu: $('menu'), lobby: $('lobby'),
  results: $('results'), fatal: $('fatal'),
  name: $('nameInput'), code: $('codeInput'), swatches: $('swatches'),
  createBtn: $('createBtn'), joinBtn: $('joinBtn'), menuErr: $('menuErr'),
  codeShow: $('codeShow'), playerList: $('playerList'), racerCount: $('racerCount'),
  startBtn: $('startBtn'), lobbyHint: $('lobbyHint'), leaveLobby: $('leaveLobbyBtn'),
  copyCode: $('copyCodeBtn'), copyLink: $('copyLinkBtn'), netPill: $('netPill'),
  trackList: $('trackList'), trackMeta: $('trackMeta'),
  resultList: $('resultList'), againBtn: $('againBtn'), resultHint: $('resultHint'),
  lapCur: $('lapCur'), lapMax: $('lapMax'), raceTime: $('raceTime'), lapTimes: $('lapTimes'),
  posCur: $('posCur'), posMax: $('posMax'), board: $('board'),
  speedVal: $('speedVal'), speedBar: $('speedBar'),
  leaveBtn: $('leaveBtn'), muteBtn: $('muteBtn'),
  centerMsg: $('centerMsg'), minimap: $('minimap'), fatalMsg: $('fatalMsg'),
  touch: $('touch'), lights: $('lights')
};

/* --------------------------------------------------------------- renderer */
const renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.28;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe3f0, 240, 980);

const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.1, 2600);
camera.position.set(0, 12, 30);

scene.add(new THREE.HemisphereLight(0xdcefff, 0x7b9a68, 1.55));
const sun = new THREE.DirectionalLight(0xfff6e2, 2.6);
sun.position.set(140, 210, 90);
scene.add(sun);
scene.add(new THREE.AmbientLight(0xa9c8e2, 0.55));

/* -------------------------------------------------------------------- sky */
(function buildSky() {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.00, '#14406f');
  grad.addColorStop(0.30, '#3f8cc8');
  grad.addColorStop(0.46, '#93cbe8');
  grad.addColorStop(0.56, '#dceffa');
  grad.addColorStop(0.64, '#f2f8fb');
  grad.addColorStop(1.00, '#c3d3c4');
  g.fillStyle = grad; g.fillRect(0, 0, 8, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  scene.background = tex;
})();

/* distant hills (static, built once) */
(function mountains() {
  const geo = new THREE.ConeGeometry(1, 1, 5);
  const mats = [0x8fa8bd, 0x9db6c9, 0x7d94a9].map(c =>
    new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true }));
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + Math.random() * 0.12;
    const r = 620 + Math.random() * 320;
    const h = 70 + Math.random() * 140;
    const w = 100 + Math.random() * 150;
    const m = new THREE.Mesh(geo, mats[i % 3]);
    m.position.set(Math.cos(a) * r, h * 0.5 - 6, Math.sin(a) * r);
    m.scale.set(w, h, w * 0.8);
    m.rotation.y = Math.random() * Math.PI;
    scene.add(m);
  }
})();

/* ---------------------------------------------------------------- textures */
function noiseTexture(size, base, spread, repeat, dots) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * spread;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  if (dots) {
    for (let i = 0; i < dots; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
      g.fillRect(Math.random() * size, Math.random() * size, 1.5, 1.5);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ============================================================================
   WORLD — rebuilt whenever the room switches circuit
   ========================================================================== */
let samples = [];
let trackGroup = null;
let lamps = { red: null, yellow: null, green: null };
let mmPath = null;
let skids = null;

const S = i => samples[((i % N) + N) % N];

function clearGroup(g) {
  for (let i = g.children.length - 1; i >= 0; i--) {
    const o = g.children[i];
    o.traverse(c => {
      if (c.geometry) c.geometry.dispose();
      if (c.material) {
        const mats = Array.isArray(c.material) ? c.material : [c.material];
        mats.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
    g.remove(o);
  }
}

function ribbonGeometry(offA, offB, y, uScale) {
  const verts = [], uvs = [], idx = [];
  for (let i = 0; i < N; i++) {
    const s = samples[i];
    verts.push(s.x + s.nx * offA, y, s.z + s.nz * offA);
    verts.push(s.x + s.nx * offB, y, s.z + s.nz * offB);
    const u = i * (uScale || 0.5);
    uvs.push(u, 0, u, 1);
  }
  for (let i = 0; i < N; i++) {
    const a = i * 2, b = ((i + 1) % N) * 2;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const norms = new Float32Array(verts.length);
  for (let i = 1; i < norms.length; i += 3) norms[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(norms, 3));
  g.setIndex(idx);
  return g;
}

function buildSamples(def) {
  const curve = new THREE.CatmullRomCurve3(
    def.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'catmullrom', 0.5
  );
  curve.arcLengthDivisions = 2600;
  const pts = curve.getSpacedPoints(N);
  pts.pop();
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const a = pts[(i - 1 + pts.length) % pts.length];
    const b = pts[(i + 1) % pts.length];
    let tx = b.x - a.x, tz = b.z - a.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len; tz /= len;
    out.push({ x: p.x, z: p.z, tx, tz, nx: -tz, nz: tx });
  }
  return { samples: out, length: curve.getLength() };
}

function buildWorld(def) {
  if (trackGroup) { scene.remove(trackGroup); clearGroup(trackGroup); }
  trackGroup = new THREE.Group();
  scene.add(trackGroup);

  const built = buildSamples(def);
  samples = built.samples;
  ROAD_HALF = def.half;
  WALL = def.half + 6;
  const halfW = ROAD_HALF;

  const add = m => { trackGroup.add(m); return m; };

  /* ground */
  add(new THREE.Mesh(
    new THREE.PlaneGeometry(1800, 1800),
    new THREE.MeshStandardMaterial({ map: noiseTexture(128, '#4f8f4f', 30, 90, 240), roughness: 1 })
  )).rotation.x = -Math.PI / 2;
  trackGroup.children[trackGroup.children.length - 1].position.y = -0.08;

  /* asphalt */
  const asphalt = new THREE.Mesh(
    ribbonGeometry(-halfW - 0.4, halfW + 0.4, 0, 0.34),
    new THREE.MeshStandardMaterial({ map: noiseTexture(128, '#3b4048', 24, 1, 400), roughness: 0.94, metalness: 0.05, side: THREE.DoubleSide })
  );
  add(asphalt);

  /* kerbs */
  const kerbCanvas = document.createElement('canvas');
  kerbCanvas.width = 16; kerbCanvas.height = 16;
  const kg = kerbCanvas.getContext('2d');
  kg.fillStyle = '#e8e8e8'; kg.fillRect(0, 0, 8, 16);
  kg.fillStyle = '#d3394b'; kg.fillRect(8, 0, 8, 16);
  const kerbTex = new THREE.CanvasTexture(kerbCanvas);
  kerbTex.wrapS = kerbTex.wrapT = THREE.RepeatWrapping;
  kerbTex.colorSpace = THREE.SRGBColorSpace;
  const kerbMat = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.85, side: THREE.DoubleSide });
  for (const sgn of [-1, 1]) {
    add(new THREE.Mesh(ribbonGeometry(sgn * (halfW - 0.1), sgn * (halfW + 1.1), 0.03, 1.6), kerbMat));
  }

  /* run-off */
  const runoffMat = new THREE.MeshStandardMaterial({ color: 0x74a866, roughness: 1, side: THREE.DoubleSide });
  for (const sgn of [-1, 1]) {
    add(new THREE.Mesh(ribbonGeometry(sgn * (halfW + 1.1), sgn * (WALL + 1.5), 0.01, 0.4), runoffMat));
  }

  /* centre dashes */
  const dashVerts = [], dashIdx = [];
  const pushQuad = (i, lateral, hw, len, arr, idx, y) => {
    const base = arr.length / 3;
    for (let k = 0; k <= len; k++) {
      const s = S(i + k);
      arr.push(s.x + s.nx * (lateral - hw), y, s.z + s.nz * (lateral - hw));
      arr.push(s.x + s.nx * (lateral + hw), y, s.z + s.nz * (lateral + hw));
    }
    for (let k = 0; k < len; k++) {
      const a = base + k * 2, b = base + (k + 1) * 2;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  };
  for (let i = 0; i < N; i += 14) pushQuad(i, 0, 0.28, 7, dashVerts, dashIdx, 0.045);
  const dashGeo = new THREE.BufferGeometry();
  dashGeo.setAttribute('position', new THREE.Float32BufferAttribute(dashVerts, 3));
  dashGeo.setIndex(dashIdx);
  add(new THREE.Mesh(dashGeo, new THREE.MeshBasicMaterial({ color: 0xf2f6ff, side: THREE.DoubleSide })));

  /* start / finish chequer */
  (function startLine() {
    const verts = [], cols = [], idx = [];
    const rows = 3, colsN = 12;
    const spanW = halfW + 0.6;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < colsN; c++) {
        const base = verts.length / 3;
        const A = S(START_INDEX + r), B = S(START_INDEX + r + 1);
        const offA = -spanW + (c / colsN) * 2 * spanW;
        const offB = -spanW + ((c + 1) / colsN) * 2 * spanW;
        verts.push(A.x + A.nx * offA, 0.05, A.z + A.nz * offA);
        verts.push(A.x + A.nx * offB, 0.05, A.z + A.nz * offB);
        verts.push(B.x + B.nx * offA, 0.05, B.z + B.nz * offA);
        verts.push(B.x + B.nx * offB, 0.05, B.z + B.nz * offB);
        const dark = (r + c) % 2 === 0;
        const col = dark ? [0.08, 0.09, 0.11] : [0.96, 0.97, 1];
        for (let k = 0; k < 4; k++) cols.push(col[0], col[1], col[2]);
        idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.setIndex(idx);
    add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  })();

  /* gantry + banner + start lights */
  (function gantry() {
    const s = samples[START_INDEX];
    const span = halfW + 3.2;
    const ang = Math.atan2(s.tx, s.tz);
    const postMat = new THREE.MeshStandardMaterial({ color: 0xdfe7ef, metalness: 0.5, roughness: 0.4 });
    for (const sgn of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 11.2, 12), postMat);
      post.position.set(s.x + s.nx * span * sgn, 5.6, s.z + s.nz * span * sgn);
      add(post);
    }

    const c = document.createElement('canvas');
    c.width = 1024; c.height = 192;
    const g = c.getContext('2d');
    g.fillStyle = '#0b1424'; g.fillRect(0, 0, 1024, 192);
    g.strokeStyle = '#6cf7d4'; g.lineWidth = 10; g.strokeRect(9, 9, 1006, 174);
    g.fillStyle = '#6cf7d4';
    g.font = '900 96px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(def.name.toUpperCase(), 512, 100);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(span * 2, 2.9),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    banner.position.set(s.x, 10.1, s.z);
    banner.rotation.y = ang + Math.PI;
    add(banner);

    /* start-light pod hanging under the banner, facing the grid */
    const podMat = new THREE.MeshStandardMaterial({ color: 0x0d1116, roughness: 0.85, metalness: 0.2 });
    const pod = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.25, 0.5), podMat);
    pod.position.set(s.x, 7.9, s.z);
    pod.rotation.y = ang;
    add(pod);

    const lampGeo = new THREE.SphereGeometry(0.4, 16, 12);
    const specs = [['red', -2.1, 0xff2230], ['yellow', 0, 0xffc400], ['green', 2.1, 0x22e785]];
    for (const [key, off, color] of specs) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x0a0d12, emissive: new THREE.Color(color), emissiveIntensity: 0.04, roughness: 0.85, metalness: 0
      });
      const lamp = new THREE.Mesh(lampGeo, mat);
      lamp.position.set(
        s.x + s.nx * off - s.tx * 0.3,
        7.9,
        s.z + s.nz * off - s.tz * 0.3
      );
      add(lamp);
      lamps[key] = mat;
    }
  })();

  /* trees + rocks */
  (function scenery() {
    const trunkGeo = new THREE.CylinderGeometry(0.42, 0.55, 3.2, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b3d28, roughness: 1 });
    const leafGeo = new THREE.ConeGeometry(2.6, 6.4, 7);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f8048, roughness: 1 });
    const total = 170;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, total);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, total);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < total; i++) {
      const s = S(Math.floor((i / total) * N) + (i % 3) * 5);
      const sgn = i % 2 === 0 ? 1 : -1;
      const off = sgn * (WALL + 8 + Math.random() * 46);
      const jitter = (Math.random() - 0.5) * 26;
      const x = s.x + s.nx * off + s.tx * jitter;
      const z = s.z + s.nz * off + s.tz * jitter;
      const scale = 0.6 + Math.random() * 0.75;
      dummy.position.set(x, 1.6 * scale, z);
      dummy.scale.setScalar(scale);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.y = (3.2 + 2.6) * scale;
      dummy.updateMatrix();
      leaves.setMatrixAt(i, dummy.matrix);
    }
    add(trunks); add(leaves);

    const rockGeo = new THREE.DodecahedronGeometry(1.5, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d8f93, roughness: 1, flatShading: true });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 60);
    for (let i = 0; i < 60; i++) {
      const s = S(Math.floor(Math.random() * N));
      const sgn = Math.random() < 0.5 ? 1 : -1;
      const off = sgn * (WALL + 2 + Math.random() * 26);
      dummy.position.set(s.x + s.nx * off, 0.3, s.z + s.nz * off);
      dummy.scale.setScalar(0.5 + Math.random() * 1.4);
      dummy.rotation.set(Math.random(), Math.random() * 3, Math.random());
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    add(rocks);
  })();

  /* tyre marks live in the world too */
  skids = new Skids(trackGroup);

  mmPath = makeMinimapPath();
  setLamps('off');
  placeOnGrid();
}

/* ------------------------------------------------------------- skid marks */
class Skids {
  constructor(parent) {
    this.max = 900;
    this.pos = new Float32Array(this.max * 4 * 3);
    this.alpha = new Float32Array(this.max * 4);
    this.born = new Float32Array(this.max).fill(-1e9);
    const index = new Uint32Array(this.max * 6);
    for (let i = 0; i < this.max; i++) {
      const b = i * 4, o = i * 6;
      index[o] = b; index[o + 1] = b + 2; index[o + 2] = b + 1;
      index[o + 3] = b + 1; index[o + 4] = b + 2; index[o + 5] = b + 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5000);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color(0x080a0d) } },
      vertexShader: 'attribute float aAlpha; varying float vA;\n' +
        'void main(){ vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uColor; varying float vA;\n' +
        'void main(){ if(vA <= 0.004) discard; gl_FragColor = vec4(uColor, vA * 0.62); }'
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    parent.add(this.mesh);
    this.cursor = 0;
    this.geo = geo;
  }
  addQuad(ax, az, bx, bz, halfW, now) {
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return;
    const px = (-dz / len) * halfW, pz = (dx / len) * halfW;
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const v = i * 12;
    const y = 0.07;
    this.pos[v] = ax + px; this.pos[v + 1] = y; this.pos[v + 2] = az + pz;
    this.pos[v + 3] = ax - px; this.pos[v + 4] = y; this.pos[v + 5] = az - pz;
    this.pos[v + 6] = bx + px; this.pos[v + 7] = y; this.pos[v + 8] = bz + pz;
    this.pos[v + 9] = bx - px; this.pos[v + 10] = y; this.pos[v + 11] = bz - pz;
    this.born[i] = now;
    this.alpha[i * 4] = this.alpha[i * 4 + 1] = this.alpha[i * 4 + 2] = this.alpha[i * 4 + 3] = 1;
    this.geo.attributes.position.needsUpdate = true;
  }
  update(now) {
    let dirty = false;
    for (let i = 0; i < this.max; i++) {
      if (this.born[i] < -1e8) continue;
      const age = now - this.born[i];
      let a = age >= SKID_LIFE ? 0 : 1 - age / SKID_LIFE;
      a = Math.max(0, a);
      const o = i * 4;
      if (Math.abs(this.alpha[o] - a) > 0.002) {
        this.alpha[o] = this.alpha[o + 1] = this.alpha[o + 2] = this.alpha[o + 3] = a;
        dirty = true;
      }
      if (a === 0) this.born[i] = -1e9;
    }
    if (dirty) this.geo.attributes.aAlpha.needsUpdate = true;
  }
  clear() {
    this.born.fill(-1e9);
    this.alpha.fill(0);
    this.geo.attributes.aAlpha.needsUpdate = true;
  }
}

/* --------------------------------------------------------------------- car */
const wheelGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.36, 14);
const wheelMat = new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.85 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xc9d3dd, metalness: 0.8, roughness: 0.35 });

function createCar(colorHex) {
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: new THREE.Color(colorHex), metalness: 0.45, roughness: 0.32 });
  paint.userData.isPaint = true;
  const dark = new THREE.MeshStandardMaterial({ color: 0x171b22, metalness: 0.4, roughness: 0.6 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xa7d8f5, metalness: 0.9, roughness: 0.12, transparent: true, opacity: 0.72 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.58, 4.2), paint);
  body.position.y = 0.66; group.add(body);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.34, 1.1), paint);
  nose.position.set(0, 0.52, 2.2); group.add(nose);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.52, 1.75), glass);
  cabin.position.set(0, 1.18, 0.1); group.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.14, 1.35), paint);
  roof.position.set(0, 1.46, 0.05); group.add(roof);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.22, 3.5), dark);
  skirt.position.y = 0.36; group.add(skirt);

  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.11, 0.52), dark);
  spoiler.position.set(0, 1.16, -2.0); group.add(spoiler);
  for (const sgn of [-1, 1]) {
    const support = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.14), dark);
    support.position.set(sgn * 0.7, 0.95, -1.98); group.add(support);
  }

  const wheels = [];
  for (const [sx, sz] of [[-0.98, 1.35], [0.98, 1.35], [-0.98, -1.35], [0.98, -1.35]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx, 0.45, sz);
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.z = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.38, 8), rimMat);
    rim.rotation.z = Math.PI / 2;
    pivot.add(w, rim);
    group.add(pivot);
    wheels.push({ pivot, mesh: w, front: sz > 0 });
  }

  const lightMat = new THREE.MeshBasicMaterial({ color: 0xfffbe8 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2d3a });
  for (const sgn of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.1), lightMat);
    hl.position.set(sgn * 0.62, 0.74, 2.72); group.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.1), tailMat);
    tl.position.set(sgn * 0.62, 0.8, -2.12); group.add(tl);
  }

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.9, 18),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.26, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.06;
  shadow.scale.set(1, 1.55, 1);
  group.add(shadow);

  scene.add(group);
  return { group, wheels };
}

/* ------------------------------------------------------------------- state */
const G = {
  phase: 'menu',
  myId: null, code: null, isHost: false,
  cars: new Map(), roster: [], results: null,
  track: TRACKS[0].id,
  raceStart: 0, myIndex: 0, lastLapSent: 0
};
let myCar = null;

function makeCarState(id, color) {
  const built = createCar(color);
  return {
    id, color, group: built.group, wheels: built.wheels,
    x: 0, z: 0, h: 0, vx: 0, vz: 0, spd: 0, steer: 0,
    idx: START_INDEX, lastIdx: START_INDEX, travel: 0, dist: 0,
    lap: 0, lapAt: 0, prog: 0, finished: false, bestLap: null, lastLap: null,
    tx: 0, tz: 0, th: 0, tspeed: 0, thave: false,
    skidPrev: [null, null], slip: 0, rpm: 0
  };
}

/* ---------------------------------------------------------------- controls */
const keys = new Set();
const touch = { up: 0, down: 0, left: 0, right: 0, brake: 0 };
const DRIVE_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD']);

window.addEventListener('keydown', e => {
  if (DRIVE_KEYS.has(e.code)) e.preventDefault();
  keys.add(e.code);
  Sfx.resume();
}, { passive: false });
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

/* the on-screen arrow pads are mirrored: the ▶ pad steers left, the ◀ pad steers right.
   (data-k only decides where the pad sits in the grid, PAD_ACTION decides what it does) */
const PAD_ACTION = { left: 'right', right: 'left', up: 'up', brake: 'brake', down: 'down' };
for (const btn of el.touch.querySelectorAll('.tbtn')) {
  const k = PAD_ACTION[btn.dataset.k] || btn.dataset.k;
  const on = e => { e.preventDefault(); touch[k] = 1; btn.classList.add('on'); Sfx.resume(); };
  const off = e => { e.preventDefault(); touch[k] = 0; btn.classList.remove('on'); };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointercancel', off);
  btn.addEventListener('pointerleave', off);
}

if ((navigator.maxTouchPoints || 0) > 0 && window.matchMedia('(pointer:coarse)').matches) {
  document.body.classList.add('touch-on');
  el.lobbyHint.textContent = 'Tap GAS to accelerate, ◀ ▶ to steer, BRAKE to slow.';
}

function readInput() {
  return {
    up: (keys.has('KeyW') || keys.has('ArrowUp') || touch.up) ? 1 : 0,
    down: (keys.has('KeyS') || keys.has('ArrowDown') || touch.down) ? 1 : 0,
    brake: (keys.has('Space') || touch.brake) ? 1 : 0,
    left: (keys.has('KeyA') || keys.has('ArrowLeft') || touch.left) ? 1 : 0,
    right: (keys.has('KeyD') || keys.has('ArrowRight') || touch.right) ? 1 : 0
  };
}

/* ------------------------------------------------------------------- audio */
const Sfx = {
  ctx: null, master: null, engineGain: null, engineOsc: [], filter: null,
  screechGain: null, muted: localStorage.getItem('na_mute') === '1', ready: false,

  resume() {
    try {
      if (!this.ctx) this.build();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    } catch (_) {}
  },
  build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.5;
    master.connect(ctx.destination);
    this.master = master;

    /* engine: two detuned oscillators through a lowpass */
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    filter.Q.value = 6;
    const eg = ctx.createGain();
    eg.gain.value = 0;
    filter.connect(eg); eg.connect(master);

    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 70;
    const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 105;
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    o1.connect(filter); o2.connect(g2); g2.connect(filter);
    o1.start(); o2.start();
    this.engineOsc = [o1, o2];
    this.engineGain = eg;
    this.filter = filter;

    /* tyre screech: noise through a bandpass */
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf; noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 3.5;
    const sg = ctx.createGain(); sg.gain.value = 0;
    noise.connect(bp); bp.connect(sg); sg.connect(master);
    noise.start();
    this.screechGain = sg;
    this.ready = true;
    this.updateMuteBtn();
  },
  setEngine(rpm, load) {
    if (!this.ready) return;
    const f = 62 + rpm * 168;
    const now = this.ctx.currentTime;
    this.engineOsc[0].frequency.setTargetAtTime(f, now, 0.05);
    this.engineOsc[1].frequency.setTargetAtTime(f * 1.51, now, 0.05);
    this.filter.frequency.setTargetAtTime(420 + rpm * 1900, now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.028 + load * 0.055 + rpm * 0.02, now, 0.09);
  },
  setScreech(v) {
    if (!this.ready) return;
    this.screechGain.gain.setTargetAtTime(Math.min(0.09, v * 0.11), this.ctx.currentTime, 0.07);
  },
  idle() {
    if (!this.ready) return;
    this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    this.screechGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
  },
  beep(freq, dur, type, vol) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol == null ? 0.22 : vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },
  thud() {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.22);
  },
  chime() {
    [660, 880, 1320].forEach((f, i) => setTimeout(() => this.beep(f, 0.3, 'sine', 0.2), i * 130));
  },
  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('na_mute', this.muted ? '1' : '0');
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    this.updateMuteBtn();
  },
  updateMuteBtn() {
    el.muteBtn.textContent = this.muted ? 'SOUND OFF' : 'SOUND ON';
  }
};
el.muteBtn.onclick = () => { Sfx.resume(); Sfx.toggleMute(); };
Sfx.updateMuteBtn();

/* --------------------------------------------------------------- track math */
function nearestIndex(x, z, hint) {
  let best = 0, bd = Infinity;
  if (hint === null) {
    for (let i = 0; i < N; i++) {
      const s = samples[i], dx = x - s.x, dz = z - s.z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  for (let k = -26; k <= 26; k++) {
    const i = ((hint + k) % N + N) % N;
    const s = samples[i], dx = x - s.x, dz = z - s.z, d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = i; }
  }
  if (bd > 900) return nearestIndex(x, z, null);
  return best;
}
const shortDelta = d => (d > N / 2 ? d - N : d < -N / 2 ? d + N : d);

function gridSlot(i) {
  const idx = (N - 8 - i * 9 + N * 2) % N;
  const side = i % 2 === 0 ? -3.4 : 3.4;
  const s = S(idx);
  return { idx, x: s.x + s.nx * side, z: s.z + s.nz * side, h: Math.atan2(s.tx, s.tz) };
}

function placeOnGrid() {
  if (!samples.length) return;
  G.roster.forEach((p, i) => {
    const car = G.cars.get(p.id);
    if (!car) return;
    const slot = gridSlot(i);
    car.x = slot.x; car.z = slot.z; car.h = slot.h;
    car.vx = 0; car.vz = 0; car.spd = 0; car.steer = 0;
    car.idx = slot.idx; car.lastIdx = slot.idx;
    car.travel = slot.idx - N; car.dist = car.travel;
    car.lap = 0; car.prog = 0; car.finished = false;
    car.bestLap = null; car.lastLap = null; car.lapAt = 0;
    car.skidPrev = [null, null];
    car.tx = slot.x; car.tz = slot.z; car.th = slot.h; car.thave = true;
    car.group.position.set(car.x, 0, car.z);
    car.group.rotation.y = car.h;
  });
  if (!G.roster.length && myCar) {
    const slot = gridSlot(0);
    myCar.x = slot.x; myCar.z = slot.z; myCar.h = slot.h;
    myCar.idx = slot.idx; myCar.lastIdx = slot.idx; myCar.travel = slot.idx - N;
    myCar.vx = myCar.vz = myCar.spd = 0;
    myCar.group.position.set(myCar.x, 0, myCar.z);
    myCar.group.rotation.y = myCar.h;
  }
}

/* --------------------------------------------------------------------- net */
class Net {
  constructor() {
    this.mode = null;
    this.cid = 'c' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    this.onmsg = () => {};
    this.pumping = false;
  }
  join(msg) {
    return new Promise((resolve, reject) => {
      this.tryWS(msg).then(resolve).catch(() => {
        this.tryPoll(msg).then(resolve).catch(reject);
      });
    });
  }
  tryWS(msg) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
      let ws;
      try { ws = new WebSocket(proto + location.host + '/ws'); } catch (e) { return reject(e); }
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { ws.close(); } catch (_) {}
        reject(new Error('ws-timeout'));
      }, 4500);

      ws.onopen = () => ws.send(JSON.stringify(msg));
      ws.onmessage = ev => {
        let m;
        try { m = JSON.parse(ev.data); } catch (_) { return; }
        if (!settled) {
          if (m.t === 'welcome') {
            settled = true; clearTimeout(timer);
            this.mode = 'ws'; this.ws = ws;
            this.onmsg(m); resolve({ mode: 'ws' }); return;
          }
          if (m.t === 'error') {
            settled = true; clearTimeout(timer);
            try { ws.close(); } catch (_) {}
            reject(new Error(m.msg || 'Could not join.'));
            return;
          }
        }
        this.onmsg(m);
      };
      ws.onerror = () => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        reject(new Error('ws-error'));
      };
      ws.onclose = () => {
        clearTimeout(timer);
        if (!settled) { settled = true; reject(new Error('ws-closed')); return; }
        if (this.mode === 'ws') this.onmsg({ t: 'netdown' });
      };
    });
  }
  async tryPoll(msg) {
    const r = await fetch('/api/msg', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cid: this.cid, msg })
    });
    const j = await r.json();
    if (j.error) throw new Error(j.error === 'session' ? 'Session lost — reload.' : j.error);
    this.mode = 'poll';
    (j.events || []).forEach(m => this.onmsg(m));
    if (!this.pumping) { this.pumping = true; this.pollLoop(); }
    return { mode: 'poll' };
  }
  pollLoop() {
    const tick = async () => {
      if (!this.pumping) return;
      try {
        const r = await fetch('/api/poll?cid=' + encodeURIComponent(this.cid), { cache: 'no-store' });
        const j = await r.json();
        (j.events || []).forEach(m => this.onmsg(m));
        if (j.snap) this.onmsg(j.snap);
      } catch (_) {}
      setTimeout(tick, 45);
    };
    tick();
  }
  send(m) {
    if (this.mode === 'ws') {
      if (this.ws && this.ws.readyState === 1) { try { this.ws.send(JSON.stringify(m)); } catch (_) {} }
    } else if (this.mode === 'poll') {
      fetch('/api/msg', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cid: this.cid, msg: m })
      }).then(r => r.json()).then(j => (j.events || []).forEach(x => this.onmsg(x))).catch(() => {});
    }
  }
  quit() {
    if (this.mode === 'poll') {
      try { fetch('/api/leave?cid=' + encodeURIComponent(this.cid), { keepalive: true }); } catch (_) {}
    } else if (this.ws) {
      try { this.ws.send(JSON.stringify({ t: 'quit' })); } catch (_) {}
    }
  }
}
const net = new Net();

/* ------------------------------------------------------------------ screens */
function showScreen(name) {
  el.menu.classList.toggle('hidden', name !== 'menu');
  el.lobby.classList.toggle('hidden', name !== 'lobby');
  el.results.classList.toggle('hidden', name !== 'results');
  el.fatal.classList.toggle('hidden', name !== 'fatal');
  el.hud.classList.toggle('hidden', !(name === 'race' || name === 'results'));
}

/* colour picker */
let myColor = COLORS[Math.floor(Math.random() * COLORS.length)];
(function buildSwatches() {
  COLORS.forEach(c => {
    const b = document.createElement('button');
    b.className = 'sw';
    b.style.background = c;
    b.dataset.color = c;
    b.onclick = () => {
      myColor = c;
      [...el.swatches.children].forEach(x => x.classList.toggle('active', x.dataset.color === c));
      for (const car of G.cars.values()) {
        if (car.id !== 'preview' && car.id !== G.myId) continue;
        car.color = myColor;
        car.group.traverse(o => {
          if (o.isMesh && o.material && o.material.userData && o.material.userData.isPaint) o.material.color.set(myColor);
        });
      }
    };
    if (c === myColor) b.classList.add('active');
    el.swatches.appendChild(b);
  });
})();
el.name.value = localStorage.getItem('na_name') || '';

function menuError(msg) {
  el.menuErr.textContent = msg;
  el.menuErr.classList.toggle('hidden', !msg);
}
function readName() {
  const n = (el.name.value || '').trim().slice(0, 14) || 'Racer';
  localStorage.setItem('na_name', n);
  return n;
}

const urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, 4);
if (urlRoom) { el.code.value = urlRoom; el.joinBtn.focus(); }

/* ------------------------------------------------------------------- join */
let starting = false;
async function doJoin(action) {
  if (starting) return;
  starting = true;
  menuError('');
  Sfx.resume();
  el.createBtn.disabled = true; el.joinBtn.disabled = true;
  const msg = { t: 'join', action, name: readName(), color: myColor };
  if (action !== 'create') msg.room = (el.code.value || '').trim().toUpperCase();
  try {
    await net.join(msg);
  } catch (e) {
    menuError(e.message || 'Could not join. Try again.');
    starting = false;
    el.createBtn.disabled = false; el.joinBtn.disabled = false;
  }
}
el.createBtn.onclick = () => doJoin('create');
el.joinBtn.onclick = () => doJoin('join');
el.code.addEventListener('input', () => {
  el.code.value = el.code.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
});
el.code.addEventListener('keydown', e => { if (e.key === 'Enter') doJoin('join'); });
el.name.addEventListener('keydown', e => { if (e.key === 'Enter') el.code.focus(); });

/* -------------------------------------------------------- lobby / results */
el.copyCode.onclick = () => copyText(G.code, el.copyCode, 'Copied!');
el.copyLink.onclick = () => copyText(inviteLink(), el.copyLink, 'Link copied!');
function inviteLink() {
  const u = new URL(location.href);
  u.search = '?room=' + G.code;
  u.hash = '';
  return u.toString();
}
function copyText(text, btn, label) {
  const done = () => { const old = btn.textContent; btn.textContent = label; setTimeout(() => (btn.textContent = old), 1400); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallback());
  } else fallback();
  function fallback() {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (_) {}
    ta.remove();
  }
}

el.startBtn.onclick = () => { Sfx.resume(); net.send({ t: 'start' }); };
el.againBtn.onclick = () => net.send({ t: 'lobby' });
el.leaveLobby.onclick = () => { net.quit(); location.reload(); };
el.leaveBtn.onclick = () => { net.quit(); location.reload(); };

/* circuit picker */
function buildTrackButtons() {
  el.trackList.innerHTML = '';
  for (const t of TRACKS) {
    const b = document.createElement('button');
    b.className = 'track-btn';
    b.dataset.id = t.id;
    b.innerHTML = `<b>${t.name}</b><span>${t.tag}</span>`;
    b.onclick = () => {
      if (!G.isHost || G.phase !== 'lobby') return;
      net.send({ t: 'track', id: t.id });
    };
    el.trackList.appendChild(b);
  }
}
buildTrackButtons();

function refreshTrackUI() {
  const def = TRACKS.find(t => t.id === G.track) || TRACKS[0];
  [...el.trackList.children].forEach(b => {
    b.classList.toggle('on', b.dataset.id === def.id);
    b.disabled = !G.isHost || G.phase !== 'lobby';
  });
  el.trackMeta.textContent = G.isHost ? 'tap to change' : 'host picks';
  if (G.track !== (currentTrack && currentTrack.id)) {
    currentTrack = def;
    buildWorld(def);
  }
}
let currentTrack = null;

/* ------------------------------------------------------------ net handlers */
net.onmsg = m => {
  switch (m.t) {
    case 'welcome': onWelcome(m); break;
    case 'snap': onSnapshot(m); break;
    case 'race': onRace(m); break;
    case 'results': onResults(m.results); break;
    case 'lobby': onLobbyMsg(); break;
    case 'track': break;   /* the next snapshot carries it */
    case 'error': showFatal(m.msg || 'Room error'); break;
    case 'netdown':
      if (G.phase !== 'menu') showFatal('The connection dropped. Reload to rejoin the room.');
      break;
  }
};

function onWelcome(m) {
  if (G.cars.has('preview')) {
    const pv = G.cars.get('preview');
    scene.remove(pv.group);
    G.cars.delete('preview');
  }
  G.myId = m.id;
  G.code = m.room;
  G.isHost = !!m.host;
  G.phase = 'lobby';
  el.codeShow.textContent = m.room;
  showScreen('lobby');
  el.netPill.textContent = net.mode === 'ws' ? 'live connection' : 'compatibility mode';
  const car = makeCarState(m.id, myColor);
  G.cars.set(m.id, car);
  myCar = car;
  const slot = gridSlot(0);
  car.x = slot.x; car.z = slot.z; car.h = slot.h;
  car.idx = slot.idx; car.lastIdx = slot.idx; car.travel = slot.idx - N;
  car.group.position.set(car.x, 0, car.z);
  car.group.rotation.y = car.h;
  placeOnGrid();
  starting = false;
}

function onSnapshot(s) {
  G.roster = s.players || [];
  G.isHost = s.host === G.myId;
  G.track = s.track || G.track;
  G.myIndex = Math.max(0, G.roster.findIndex(p => p.id === G.myId));

  const seen = new Set();
  for (const c of s.cars || []) {
    seen.add(c.i);
    if (c.i === G.myId) continue;
    let car = G.cars.get(c.i);
    if (!car) {
      const info = G.roster.find(p => p.id === c.i);
      car = makeCarState(c.i, (info && info.color) || '#cccccc');
      G.cars.set(c.i, car);
    }
    car.tx = c.x; car.tz = c.z; car.th = c.h; car.tspeed = c.s;
    car.lap = c.l; car.prog = c.pr; car.finished = !!c.f;
    car.bestLap = c.bt;
    if (!car.thave) {
      car.x = c.x; car.z = c.z; car.h = c.h; car.thave = true;
      car.group.position.set(c.x, 0, c.z);
      car.group.rotation.y = c.h;
    }
  }
  for (const [id, car] of [...G.cars]) {
    if (!seen.has(id) && id !== G.myId) {
      scene.remove(car.group);
      G.cars.delete(id);
    }
  }
  if (G.cars.has(G.myId)) myCar = G.cars.get(G.myId);

  if (s.st === 'lobby') {
    if (G.phase !== 'lobby') {
      G.phase = 'lobby';
      G.results = null;
      centerUntil = 0;
      centerMsg('', true);
      if (myCar) myCar.finished = false;
      refreshTrackUI();
      placeOnGrid();
      showScreen('lobby');
    }
    refreshTrackUI();
    placeOnGrid();
    renderLobby(s);
  } else if (s.st === 'racing') {
    refreshTrackUI();
    if (G.phase === 'lobby' || G.phase === 'menu') {
      placeOnGrid();
      G.raceStart = performance.now();
      G.phase = 'racing';
    }
    if (G.phase === 'countdown' || G.phase === 'racing') showScreen('race');
    if (s.results && G.phase !== 'results') onResults(s.results);
  } else if (s.st === 'finished') {
    if (s.results && G.phase !== 'results') onResults(s.results);
  }
}

function renderLobby(s) {
  const list = s.players || [];
  el.racerCount.textContent = `${list.length} / ${s.max || 6}`;
  el.playerList.innerHTML = list.map(p => `
    <li>
      <span class="dot" style="color:${p.color}"></span>
      <span>${escapeHtml(p.name)}${p.id === G.myId ? ' <span class="dim">(you)</span>' : ''}</span>
      ${p.host ? '<span class="tag-host">HOST</span>' : ''}
    </li>`).join('');
  el.startBtn.classList.toggle('hidden', !G.isHost);
  el.startBtn.disabled = list.length < 1;
  if (G.isHost) {
    el.lobbyHint.textContent = list.length > 1
      ? 'Pick a circuit, then hit start — 3 laps, red‑yellow‑green lights.'
      : 'Send the code to your friend, then start (you can also race solo).';
  } else {
    el.lobbyHint.textContent = 'Waiting for the host to start…';
  }
  refreshTrackUI();
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function onRace(m) {
  if (m.track && m.track !== G.track) G.track = m.track;
  refreshTrackUI();
  G.phase = 'countdown';
  G.raceStart = performance.now() + m.inMs;
  G.results = null;
  if (skids) skids.clear();
  placeOnGrid();
  snapCameraBehind();
  showScreen('race');
  el.lapMax.textContent = LAPS;
  setLamps('red');
  centerMsg('', true);
}

function onResults(results) {
  G.results = results;
  G.phase = 'results';
  Sfx.idle();
  Sfx.setScreech(0);
  renderResults(results);
  showScreen('results');
  centerMsg('', true);
}

function onLobbyMsg() {
  G.phase = 'lobby';
  G.results = null;
  centerMsg('', true);
  setLamps('off');
  if (myCar) { myCar.finished = false; myCar.vx = myCar.vz = myCar.spd = 0; }
  if (skids) skids.clear();
  placeOnGrid();
  showScreen('lobby');
}

function renderResults(results) {
  el.resultList.innerHTML = (results || []).map(r => `
    <li>
      <span class="pos">${r.pos}</span>
      <span class="dot" style="color:${r.color}"></span>
      <span>${escapeHtml(r.name)}${r.id === G.myId ? ' <span class="dim">(you)</span>' : ''}</span>
      <span class="best">${r.best ? 'best ' + fmtTime(r.best) : ''}</span>
      <span class="tm">${r.time == null ? 'DNF' : fmtTime(r.time)}</span>
    </li>`).join('');
  if (G.isHost) {
    el.againBtn.classList.remove('hidden');
    el.resultHint.textContent = 'Run it back? You can start another race from the lobby.';
  } else {
    el.againBtn.classList.add('hidden');
    el.resultHint.textContent = 'Waiting for the host to open the lobby again…';
  }
}

function showFatal(msg) {
  G.phase = 'menu';
  el.fatalMsg.textContent = msg;
  showScreen('fatal');
}

/* ------------------------------------------------------------------- lamps */
function setLamps(phase) {
  const on = { red: 1.7, yellow: 1.8, green: 1.9 };
  for (const key of ['red', 'yellow', 'green']) {
    if (lamps[key]) lamps[key].emissiveIntensity = phase === key ? on[key] : 0.06;
  }
  if (el.lights) {
    const dom = { red: 0, yellow: 1, green: 2 };
    [...el.lights.children].forEach((lamp, i) => {
      lamp.classList.toggle('on', Object.keys(dom).find(k => dom[k] === i) === phase);
    });
  }
}

/* ---------------------------------------------------------------- messages */
let centerUntil = 0;
function centerMsg(text, clear) {
  if (clear) { el.centerMsg.classList.add('hidden'); el.centerMsg.textContent = ''; return; }
  el.centerMsg.textContent = text;
  el.centerMsg.classList.remove('hidden');
}
function flash(text, ms, small) {
  centerMsg(text, false);
  el.centerMsg.classList.toggle('small', !!small);
  centerUntil = performance.now() + ms;
}

function finishMe() {
  if (!myCar || myCar.finished) return;
  myCar.finished = true;
  myCar.lap = LAPS;
  net.send({ t: 'finish' });
  const pos = myPosition();
  Sfx.chime();
  flash(pos === 1 ? 'FINISHED · P1!' : `FINISHED · P${pos}`, 2800, true);
}

function myPosition() {
  const mine = myCar ? myCar.lap + myCar.prog : 0;
  let pos = 1;
  for (const p of G.roster) {
    if (p.id === G.myId) continue;
    const car = G.cars.get(p.id);
    if (!car) continue;
    if (car.lap + car.prog > mine + 1e-6) pos++;
  }
  return pos;
}

/* ----------------------------------------------------------------- physics */
function topSpeedNow() {
  if (G.phase !== 'racing') return BASE_MAX;
  const t = Math.max(0, (performance.now() - G.raceStart) / 1000);
  return Math.min(BASE_MAX + 36, BASE_MAX + t * 0.75);   /* ramps up over ~48 s */
}

function stepOwn(dt, now) {
  const c = myCar;
  if (!c) return;
  const canDrive = (G.phase === 'racing') && !c.finished;
  const input = canDrive ? readInput() : { up: 0, down: 0, brake: 0, left: 0, right: 0 };
  const topSpeed = topSpeedNow();

  /* ---- steering input ---- */
  const steerIn = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  c.steer += (steerIn - c.steer) * Math.min(1, dt * 9);

  /* ---- current velocity in the car frame ---- */
  let fx = Math.sin(c.h), fz = Math.cos(c.h);
  let rx = fz, rz = -fx;
  let vLong = c.vx * fx + c.vz * fz;
  let vLat = c.vx * rx + c.vz * rz;

  /* ---- engine, brake, reverse, drag ---- */
  if (input.up) vLong += 30 * dt * (1 - Math.min(1, Math.max(0, vLong) / topSpeed) * 0.82);
  if (input.down) {
    if (vLong > 0.6) vLong -= 24 * dt;                 /* engine braking */
    else vLong = Math.max(-18, vLong - 16 * dt);       /* reverse */
  }
  if (input.brake) {
    if (vLong > 1.2) vLong -= 62 * dt;
    else if (vLong > -0.4) vLong = Math.max(-18, vLong - 14 * dt);
  }
  vLong -= Math.sign(vLong) * 0.0055 * vLong * vLong * dt;
  if (!input.up && !input.brake && !input.down) vLong -= vLong * 0.9 * dt;

  /* ---- recompose world velocity, then rotate the car ---- */
  c.vx = fx * vLong + rx * vLat;
  c.vz = fz * vLong + rz * vLat;

  const spd0 = Math.hypot(c.vx, c.vz);
  const authority = Math.min(1, spd0 / 14) * (1 - 0.3 * Math.min(1, spd0 / topSpeed));
  c.h -= c.steer * 2.15 * authority * dt * (vLong < -0.5 ? -1 : 1);

  /* ---- new frame: lateral grip / drift ---- */
  fx = Math.sin(c.h); fz = Math.cos(c.h); rx = fz; rz = -fx;
  vLong = c.vx * fx + c.vz * fz;
  vLat = c.vx * rx + c.vz * rz;

  const load = Math.min(1, Math.abs(vLong) / topSpeed) * Math.abs(c.steer);
  let grip = 8.8 * (1 - 0.74 * load);
  if (input.brake && Math.abs(vLong) > 9) grip *= 0.5;
  if (input.down && Math.abs(vLong) > 4) grip *= 0.62;
  grip = Math.max(2.1, grip);
  vLat -= vLat * Math.min(1, grip * dt);

  const slip = Math.abs(vLong) > 1 ? Math.atan2(Math.abs(vLat), Math.abs(vLong)) : 0;
  c.slip = slip;
  if (slip > 0.05) vLong *= 1 - Math.min(0.55, slip * 1.1) * dt * 1.6;   /* scrubbing speed */

  c.vx = fx * vLong + rx * vLat;
  c.vz = fz * vLong + rz * vLat;

  /* ---- integrate ---- */
  c.x += c.vx * dt;
  c.z += c.vz * dt;
  c.spd = vLong;

  /* ---- track limits ---- */
  const idx = nearestIndex(c.x, c.z, c.lastIdx);
  const delta = shortDelta(idx - c.lastIdx);
  c.lastIdx = idx;
  c.travel += delta;
  const s = samples[idx];
  const lat = (c.x - s.x) * s.nx + (c.z - s.z) * s.nz;
  const aLat = Math.abs(lat);
  if (aLat > ROAD_HALF + 0.5) {
    const over = Math.min(1, (aLat - ROAD_HALF) / 5);
    c.vx *= 1 - 2.4 * over * dt;
    c.vz *= 1 - 2.4 * over * dt;
    c.spd *= 1 - 2.4 * over * dt;
  }
  if (aLat > WALL) {
    const sgn = lat >= 0 ? 1 : -1;
    c.x -= s.nx * (lat - sgn * WALL);
    c.z -= s.nz * (lat - sgn * WALL);
    /* kill the velocity going into the wall, keep the part along it */
    const into = c.vx * s.nx * sgn + c.vz * s.nz * sgn;
    if (into > 0) {
      c.vx -= s.nx * sgn * into * 1.35;
      c.vz -= s.nz * sgn * into * 1.35;
      if (into > 8 && now - lastThud > 260) { lastThud = now; Sfx.thud(); }
    }
    c.spd *= 0.94;
  }

  /* ---- lap counting + splits ---- */
  c.idx = idx;
  c.dist = c.travel;
  const lapNow = c.finished ? LAPS : Math.max(0, Math.floor(c.dist / N));
  if (lapNow > c.lap && G.phase === 'racing') {
    const t = now - G.raceStart;
    const split = t - (c.lapAt || 0);
    if (split > 1500) {
      c.lapAt = t;
      c.lastLap = split;
      if (!c.bestLap || split < c.bestLap) c.bestLap = split;
      net.send({ t: 'lap', ms: Math.round(split), n: lapNow });
      Sfx.beep(760, 0.1, 'sine', 0.12);
    }
  }
  c.lap = lapNow;
  c.prog = Math.max(0, c.dist / N);
  if (c.lap >= LAPS) finishMe();

  /* ---- visuals ---- */
  c.group.position.set(c.x, 0, c.z);
  c.group.rotation.y = c.h;
  const spin = c.spd * dt / 0.44;
  for (const w of c.wheels) {
    w.mesh.rotation.x += spin;
    w.pivot.rotation.y = w.front ? -c.steer * 0.42 : 0;
  }

  /* ---- tyre marks ---- */
  const skidding = G.phase === 'racing' && Math.hypot(c.vx, c.vz) > 9 &&
    (slip > 0.045 || (input.brake && Math.abs(vLong) > 14));
  if (skidding && skids) {
    for (let side = 0; side < 2; side++) {
      const sgn = side === 0 ? -1 : 1;
      const wx = c.x + fx * -1.35 + rx * (0.95 * sgn);
      const wz = c.z + fz * -1.35 + rz * (0.95 * sgn);
      const prev = c.skidPrev[side];
      if (prev) {
        const d = Math.hypot(wx - prev[0], wz - prev[1]);
        if (d > 0.45) {
          skids.addQuad(prev[0], prev[1], wx, wz, 0.22, now);
          c.skidPrev[side] = [wx, wz];
        }
      } else {
        c.skidPrev[side] = [wx, wz];
      }
    }
  } else {
    c.skidPrev[0] = c.skidPrev[1] = null;
  }

  /* ---- audio ---- */
  const speedRatio = Math.min(1, Math.abs(vLong) / topSpeed);
  const gears = 5;
  const gp = speedRatio * gears;
  const gear = Math.min(gears - 1, Math.floor(gp));
  const within = gp - gear;
  c.rpm = Math.abs(vLong) < 0.4 ? (input.up ? 0.18 : 0.04) : 0.24 + within * 0.76;
  Sfx.setEngine(c.rpm, input.up ? 1 : (input.brake ? 0.35 : 0.15));
  Sfx.setScreech(skidding ? Math.min(1, slip * 3 + 0.25) : 0);
}
let lastThud = 0;

function stepRemotes(dt) {
  const k = 1 - Math.exp(-11 * dt);
  for (const [id, c] of G.cars) {
    if (id === G.myId) continue;
    c.x += (c.tx - c.x) * k;
    c.z += (c.tz - c.z) * k;
    let dh = c.th - c.h;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    c.h += dh * k;
    c.spd += (c.tspeed - c.spd) * k;
    c.group.position.set(c.x, 0, c.z);
    c.group.rotation.y = c.h;
    const spin = c.spd * dt / 0.44;
    for (const w of c.wheels) w.mesh.rotation.x += spin;
  }
}

/* ------------------------------------------------------------------- camera */
function snapCameraBehind() {
  const c = myCar;
  if (!c) return;
  const fx = Math.sin(c.h), fz = Math.cos(c.h);
  camera.position.set(c.x - fx * 9.4, 4.6, c.z - fz * 9.4);
  lookNow.set(c.x + fx * 9, 1.7, c.z + fz * 9);
  lookInit = true;
  camera.lookAt(lookNow);
}

const camGoal = new THREE.Vector3();
const lookGoal = new THREE.Vector3();
const lookNow = new THREE.Vector3();
let lookInit = false;

function updateCamera(dt) {
  const c = myCar;
  if (!c) return;
  let fovGoal = 64;
  if (G.phase === 'lobby' || G.phase === 'menu' || G.phase === 'results') {
    const t = performance.now() * 0.00028;
    const cx = Math.cos(t), cz = Math.sin(t);
    camGoal.set(c.x + cx * 11.5, 4.6, c.z + cz * 11.5);
    lookGoal.set(c.x - cz * 3.6, 1.5, c.z + cx * 3.6);
  } else {
    const fx = Math.sin(c.h), fz = Math.cos(c.h);
    const spd = Math.hypot(c.vx, c.vz);
    const back = 9.4 + Math.min(3.6, spd * 0.06);
    camGoal.set(c.x - fx * back, 4.6 + Math.min(1.6, spd * 0.016), c.z - fz * back);
    lookGoal.set(c.x + fx * 9, 1.7, c.z + fz * 9);
    fovGoal = 64 + Math.min(12, spd * 0.16);
  }
  camera.position.lerp(camGoal, 1 - Math.pow(0.0016, dt));
  if (!lookInit) { lookNow.copy(lookGoal); lookInit = true; }
  lookNow.lerp(lookGoal, 1 - Math.pow(0.0025, dt));
  camera.lookAt(lookNow);
  if (Math.abs(camera.fov - fovGoal) > 0.05) {
    camera.fov += (fovGoal - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  }
}

/* ---------------------------------------------------------------------- hud */
const hudState = { nextUidate: 0, nextBoard: 0, elapsed: 0 };

function fmtTime(ms) {
  const t = Math.max(0, ms || 0);
  const m = Math.floor(t / 60000);
  const s = Math.floor((t % 60000) / 1000);
  const d = Math.floor((t % 1000) / 100);
  return `${m}:${String(s).padStart(2, '0')}.${d}`;
}

function updateHud(now) {
  const c = myCar;
  if (!c) return;

  if (now > hudState.nextUidate) {
    hudState.nextUidate = now + 80;
    el.speedVal.textContent = Math.round(Math.abs(c.spd) * 3.6);
    el.speedBar.style.width = Math.min(100, (Math.abs(c.spd) / topSpeedNow()) * 100) + '%';
    el.lapCur.textContent = Math.min(LAPS, c.lap + 1);
    el.posMax.textContent = Math.max(1, G.roster.length);
    const mineRes = G.results && G.results.find(r => r.id === G.myId);
    el.posCur.textContent = mineRes ? mineRes.pos : myPosition();
    const t = G.phase === 'racing' ? Math.max(0, now - G.raceStart) : hudState.elapsed;
    if (G.phase === 'racing') hudState.elapsed = t;
    el.raceTime.textContent = fmtTime(t);
    el.lapTimes.textContent = `LAST ${c.lastLap ? fmtTime(c.lastLap) : '–'} · BEST ${c.bestLap ? fmtTime(c.bestLap) : '–'}`;
  }

  if (now > hudState.nextBoard) {
    hudState.nextBoard = now + 260;
    const rows = G.roster.map(p => {
      const car = G.cars.get(p.id);
      return { name: p.name, color: p.color, id: p.id, v: car ? car.lap + car.prog : 0, lap: car ? car.lap + 1 : 1 };
    }).sort((a, b) => b.v - a.v);
    el.board.innerHTML = rows.map((r, i) => `
      <div class="row ${r.id === G.myId ? 'me' : ''}">
        <span class="p">${i + 1}</span>
        <span class="dot" style="color:${r.color}"></span>
        <span class="n">${escapeHtml(r.name)}</span>
        <span class="p">L${Math.min(LAPS, r.lap)}</span>
      </div>`).join('');
  }

  drawMinimap();
}

/* ------------------------------------------------------------------ minimap */
const mmCtx = el.minimap.getContext('2d');
function makeMinimapPath() {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minZ = Math.min(minZ, s.z); maxZ = Math.max(maxZ, s.z);
  }
  const pad = 24, size = 300;
  const scale = (size - pad * 2) / Math.max(maxX - minX, maxZ - minZ);
  const ox = pad + ((size - pad * 2) - (maxX - minX) * scale) / 2;
  const oy = pad + ((size - pad * 2) - (maxZ - minZ) * scale) / 2;
  return {
    map: (x, z) => [ox + (x - minX) * scale, oy + (z - minZ) * scale],
    pts: samples.map(s => [ox + (s.x - minX) * scale, oy + (s.z - minZ) * scale])
  };
}

function drawMinimap() {
  if (!mmPath) return;
  const g = mmCtx;
  g.clearRect(0, 0, 300, 300);
  g.fillStyle = 'rgba(6,11,20,0.55)';
  g.beginPath();
  if (g.roundRect) g.roundRect(0, 0, 300, 300, 26); else g.rect(0, 0, 300, 300);
  g.fill();

  g.strokeStyle = 'rgba(215,235,250,0.28)';
  g.lineWidth = 15; g.lineJoin = 'round';
  g.beginPath();
  mmPath.pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  g.closePath(); g.stroke();

  g.strokeStyle = 'rgba(108,247,212,0.8)';
  g.lineWidth = 5;
  g.beginPath();
  mmPath.pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  g.closePath(); g.stroke();

  const [sx, sy] = mmPath.map(samples[START_INDEX].x, samples[START_INDEX].z);
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(sx, sy, 5, 0, Math.PI * 2); g.fill();

  for (const [id, c] of G.cars) {
    const [x, y] = mmPath.map(c.x, c.z);
    g.fillStyle = c.color;
    g.beginPath(); g.arc(x, y, id === G.myId ? 9 : 7, 0, Math.PI * 2); g.fill();
    if (id === G.myId) {
      g.strokeStyle = '#fff'; g.lineWidth = 3;
      g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2); g.stroke();
    }
  }
}

/* -------------------------------------------------------------------- loop */
let lastT = performance.now();
let sendAcc = 0;
let lampPhase = 'off';

function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
  lastT = now;

  if (G.phase === 'countdown') {
    const left = G.raceStart - now;
    const phase = left > 1500 ? 'red' : left > 0 ? 'yellow' : 'green';
    if (phase !== lampPhase) {
      lampPhase = phase;
      setLamps(phase);
      if (phase === 'red') Sfx.beep(520, 0.14, 'square', 0.2);
      if (phase === 'yellow') Sfx.beep(620, 0.14, 'square', 0.2);
    }
    if (left <= 0) {
      G.phase = 'racing';
      G.raceStart = now;
      lampPhase = 'green';
      setLamps('green');
      Sfx.beep(980, 0.5, 'square', 0.26);
      flash('GO!', 1000);
      setTimeout(() => { if (G.phase === 'racing') setLamps('off'); }, 1500);
    }
  } else if (lampPhase !== 'off' && G.phase === 'racing') {
    /* keep the green on for a moment, then clear */
    lampPhase = 'off';
  }

  stepOwn(dt, now);
  stepRemotes(dt);
  updateCamera(dt);
  updateHud(now);

  if (centerUntil && now > centerUntil) { centerUntil = 0; centerMsg('', true); }

  sendAcc += dt;
  const interval = net.mode === 'poll' ? 0.1 : 0.05;
  if (sendAcc >= interval && myCar && (G.phase === 'racing' || G.phase === 'results')) {
    sendAcc = 0;
    net.send({
      t: 'state',
      x: +myCar.x.toFixed(2), z: +myCar.z.toFixed(2), h: +myCar.h.toFixed(3),
      s: +myCar.spd.toFixed(1), l: myCar.lap, pr: +myCar.prog.toFixed(3)
    });
  }

  if (skids) skids.update(now);
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

/* --------------------------------------------------------------- lifecycle */
function onResize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 220));
window.addEventListener('beforeunload', () => { try { net.quit(); } catch (_) {} });
document.addEventListener('pointerdown', () => Sfx.resume(), { once: true });

/* ------------------------------------------------------------------- boot */
buildWorld(TRACKS[0]);
currentTrack = TRACKS[0];
refreshTrackUI();

(function previewCar() {
  const c = makeCarState('preview', myColor);
  const slot = gridSlot(0);
  c.x = slot.x; c.z = slot.z; c.h = slot.h;
  c.group.position.set(c.x, 0, c.z);
  c.group.rotation.y = c.h;
  myCar = c;
  G.cars.set('preview', c);
})();

window.__neon = {
  G, cars: G.cars, net, TRACKS, Sfx, camera, touch,
  get samples() { return samples; },
  get skidCursor() { return skids ? skids.cursor : -1; },
  get skidLive() { return skids ? skids.born.filter(b => b > -1e8).length : 0; },
  get topSpeed() { return topSpeedNow(); },
  get lampGlow() { return { red: lamps.red ? +lamps.red.emissiveIntensity.toFixed(2) : null,
                            yellow: lamps.yellow ? +lamps.yellow.emissiveIntensity.toFixed(2) : null,
                            green: lamps.green ? +lamps.green.emissiveIntensity.toFixed(2) : null }; }
};

showScreen('menu');
requestAnimationFrame(loop);
