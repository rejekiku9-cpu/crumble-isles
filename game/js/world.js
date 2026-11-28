// The island world: seeded generation, chunked meshing with baked ambient occlusion,
// the lumen crystals, and the twist — every cycle the rim of the world crumbles into the void.

import { BLOCK, BLOCK_DEFS, buildAtlas, tileUV } from './blocks.js';

const THREE = window.THREE;

const CHUNK = 16;
const OFF = 64;
const SPAN = 128;
const SPAN2 = SPAN * SPAN;

// Face data: normal, the two in-plane axes (u x v === normal), and how much light it catches.
const FACES = [
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], light: 0.86, key: 'side' },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], light: 0.86, key: 'side' },
  { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0], light: 1.0, key: 'top' },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], light: 0.64, key: 'bottom' },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], light: 0.93, key: 'side' },
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0], light: 0.93, key: 'side' },
];

// Corner order is counter-clockwise seen from outside the block.
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
// Kept gentle: strong occlusion turned the shaded corners of the islands into
// near-black patches, which read as silhouettes rather than voxel faces.
const AO_LEVELS = [0.64, 0.76, 0.88, 1.0];

export function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashNoise(ix, iz, seed) {
  const n = Math.sin(ix * 127.1 + iz * 311.7 + (seed % 1000) * 0.37) * 43758.5453;
  return n - Math.floor(n);
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = hashNoise(ix, iz, seed);
  const b = hashNoise(ix + 1, iz, seed);
  const c = hashNoise(ix, iz + 1, seed);
  const d = hashNoise(ix + 1, iz + 1, seed);
  return a * (1 - fx) * (1 - fz) + b * fx * (1 - fz) + c * (1 - fx) * fz + d * fx * fz;
}

function encode(x, y, z) {
  return (x + OFF) + (z + OFF) * SPAN + (y + OFF) * SPAN2;
}

function decodeX(code) {
  return (code % SPAN) - OFF;
}

function decodeZ(code) {
  return (Math.floor(code / SPAN) % SPAN) - OFF;
}

function decodeY(code) {
  return Math.floor(code / SPAN2) - OFF;
}

function chunkKeyOf(x, z) {
  return Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK);
}

export class World {
  constructor(scene, seedText) {
    this.scene = scene;
    this.seedText = seedText;
    this.seed = hashSeed(seedText);
    this.rand = mulberry32(this.seed);
    this.blocks = new Map();
    this.chunks = new Map();
    this.meshes = new Map();
    this.dirty = new Set();
    this.crystals = [];
    this.debris = [];
    this.warningBlocks = [];

    this.group = new THREE.Group();
    this.group.name = 'island';
    scene.add(this.group);

    this.atlas = buildAtlas();
    this.material = new THREE.MeshLambertMaterial({ map: this.atlas, vertexColors: true });
    this.debrisMesh = this.createDebrisMesh();
    this.crystalMat = new THREE.MeshBasicMaterial({ color: 0xa9fbff });
    this.crystalGeo = new THREE.OctahedronGeometry(0.34, 0);
    this.glowTexture = this.createGlowTexture();
    this.glowMat = new THREE.SpriteMaterial({
      map: this.glowTexture, color: 0x9df7ff, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.crystalGroup = new THREE.Group();
    this.group.add(this.crystalGroup);

    this.generate();
  }

  getBlock(x, y, z) {
    if (x < -OFF || x >= OFF || z < -OFF || z >= OFF || y < -OFF || y >= OFF) return 0;
    const id = this.blocks.get(encode(x, y, z));
    return id === undefined ? 0 : id;
  }

  addBlock(x, y, z, id) {
    const code = encode(x, y, z);
    this.blocks.set(code, id);
    const key = chunkKeyOf(x, z);
    let set = this.chunks.get(key);
    if (!set) {
      set = new Set();
      this.chunks.set(key, set);
    }
    set.add(code);
  }

  setBlock(x, y, z, id) {
    const code = encode(x, y, z);
    const prev = this.blocks.get(code) || 0;
    if (prev === id) return;
    const key = chunkKeyOf(x, z);
    const set = this.chunks.get(key);
    if (id === BLOCK.AIR) {
      this.blocks.delete(code);
      if (set) set.delete(code);
    } else {
      this.blocks.set(code, id);
      if (set) set.add(code);
      else this.chunks.set(key, new Set([code]));
    }
    this.dirty.add(key);
    if (x % CHUNK === 0) this.dirty.add(chunkKeyOf(x - 1, z));
    if (x % CHUNK === CHUNK - 1) this.dirty.add(chunkKeyOf(x + 1, z));
    if (z % CHUNK === 0) this.dirty.add(chunkKeyOf(x, z - 1));
    if (z % CHUNK === CHUNK - 1) this.dirty.add(chunkKeyOf(x, z + 1));
    this.flushDirty();
  }

  flushDirty() {
    for (const key of this.dirty) this.rebuildChunk(key);
    this.dirty.clear();
  }

  chunkCoords(key) {
    const parts = key.split(',');
    return [Number(parts[0]), Number(parts[1])];
  }

  rebuildChunk(key) {
    const existing = this.meshes.get(key);
    if (existing) {
      this.group.remove(existing);
      existing.geometry.dispose();
      this.meshes.delete(key);
    }
    const set = this.chunks.get(key);
    if (!set || set.size === 0) return;
    const geometry = this.buildChunkGeometry(set);
    if (!geometry) return;
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.name = 'chunk ' + key;
    this.group.add(mesh);
    this.meshes.set(key, mesh);
  }

  buildChunkGeometry(set) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const colours = [];
    const indices = [];

    for (const code of set) {
      const id = this.blocks.get(code);
      const def = BLOCK_DEFS[id];
      if (!def) continue;
      const x = decodeX(code);
      const y = decodeY(code);
      const z = decodeZ(code);
      const tint = def.tint;

      for (const face of FACES) {
        const nx = x + face.n[0];
        const ny = y + face.n[1];
        const nz = z + face.n[2];
        if (this.getBlock(nx, ny, nz) !== BLOCK.AIR) continue;

        const uv = tileUV(def.tile[face.key]);
        const base = positions.length / 3;

        for (let i = 0; i < 4; i++) {
          const su = CORNERS[i][0];
          const sv = CORNERS[i][1];
          positions.push(
            x + 0.5 + face.n[0] * 0.5 + face.u[0] * su * 0.5 + face.v[0] * sv * 0.5,
            y + 0.5 + face.n[1] * 0.5 + face.u[1] * su * 0.5 + face.v[1] * sv * 0.5,
            z + 0.5 + face.n[2] * 0.5 + face.u[2] * su * 0.5 + face.v[2] * sv * 0.5
          );
          normals.push(face.n[0], face.n[1], face.n[2]);

          if (i === 0) uvs.push(uv.u0, uv.v0);
          else if (i === 1) uvs.push(uv.u1, uv.v0);
          else if (i === 2) uvs.push(uv.u1, uv.v1);
          else uvs.push(uv.u0, uv.v1);

          const sideA = this.getBlock(
            nx + face.u[0] * su, ny + face.u[1] * su, nz + face.u[2] * su
          ) !== BLOCK.AIR ? 1 : 0;
          const sideB = this.getBlock(
            nx + face.v[0] * sv, ny + face.v[1] * sv, nz + face.v[2] * sv
          ) !== BLOCK.AIR ? 1 : 0;
          const corner = this.getBlock(
            nx + face.u[0] * su + face.v[0] * sv,
            ny + face.u[1] * su + face.v[1] * sv,
            nz + face.u[2] * su + face.v[2] * sv
          ) !== BLOCK.AIR ? 1 : 0;
          const ao = (sideA && sideB) ? 0 : 3 - (sideA + sideB + corner);
          const light = face.light * AO_LEVELS[ao];
          colours.push(tint[0] * light, tint[1] * light, tint[2] * light);
        }

        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }

    if (positions.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
  }

  generate() {
    this.rand = mulberry32(this.seed);
    this.buildMainIsland();
    this.buildIslets();
    this.plantTrees();
    this.placeCrystals();
    this.rebuildAll();
  }

  buildMainIsland() {
    const R = 12;
    this.mainRadius = R;
    for (let x = -R - 2; x <= R + 2; x++) {
      for (let z = -R - 2; z <= R + 2; z++) {
        const wobble = (valueNoise(x * 0.22, z * 0.22, this.seed) - 0.5) * 2.6;
        const d = Math.hypot(x, z) + wobble;
        if (d > R) continue;
        const edge = Math.max(0, d - (R - 4)) / 4;
        let top = Math.round(
          1.4 + (valueNoise(x * 0.13 + 40, z * 0.13 - 20, this.seed + 11) - 0.5) * 3.2 - edge * 2
        );
        if (top < -1) top = -1;
        const bottom = -4 - Math.round(valueNoise(x * 0.3, z * 0.3, this.seed + 5) * 2 + edge * 1.5);
        for (let y = bottom; y <= top; y++) {
          this.addBlock(x, y, z, y > top - 2 ? BLOCK.DIRT : BLOCK.STONE);
        }
      }
    }
  }

  buildIslets() {
    this.islets = [];
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + (this.rand() - 0.5) * 0.55;
      const dist = 23.5 + this.rand() * 3.5;
      const cx = Math.round(Math.cos(angle) * dist);
      const cz = Math.round(Math.sin(angle) * dist);
      const radius = 3.1 + this.rand() * 1.5;
      const baseTop = 0.4 + this.rand() * 1.4;

      const minX = Math.floor(cx - radius - 1);
      const maxX = Math.ceil(cx + radius + 1);
      const minZ = Math.floor(cz - radius - 1);
      const maxZ = Math.ceil(cz + radius + 1);
      for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
          const wob = (valueNoise(x * 0.4, z * 0.4, this.seed + 21) - 0.5) * 1.6;
          const d = Math.hypot(x - cx, z - cz) + wob;
          if (d > radius) continue;
          const dome = Math.sqrt(Math.max(0, 1 - (d / radius) * (d / radius)));
          const top = Math.round(baseTop + dome * 1.4);
          const bottom = -2 - Math.round(dome * 2.2);
          for (let y = bottom; y <= top; y++) {
            this.addBlock(x, y, z, y === top ? BLOCK.DIRT : BLOCK.STONE);
          }
        }
      }
      this.islets.push({ cx, cz, radius, top: baseTop });
    }
  }

  plantTrees() {
    let planted = 0;
    for (let attempt = 0; attempt < 40 && planted < 4; attempt++) {
      const x = Math.round((this.rand() * 2 - 1) * (this.mainRadius - 5));
      const z = Math.round((this.rand() * 2 - 1) * (this.mainRadius - 5));
      const ground = this.surfaceY(x, z);
      if (ground < -1) continue;
      if (this.getBlock(x, ground, z) !== BLOCK.DIRT) continue;

      const trunk = 4 + Math.floor(this.rand() * 2);
      for (let i = 1; i <= trunk; i++) this.addBlock(x, ground + i, z, BLOCK.TIMBER);
      const crownY = ground + trunk;
      for (let dy = 0; dy <= 2; dy++) {
        const r = dy === 2 ? 1 : 2;
        for (let dx = -r; dx <= r; dx++) {
          for (let dz = -r; dz <= r; dz++) {
            if (Math.abs(dx) === r && Math.abs(dz) === r) continue;
            const yy = crownY + dy;
            if (this.getBlock(x + dx, yy, z + dz) === BLOCK.AIR) {
              this.addBlock(x + dx, yy, z + dz, BLOCK.CANOPY);
            }
          }
        }
      }
      planted++;
    }
  }

  surfaceY(x, z) {
    for (let y = 30; y >= -20; y--) {
      if (this.getBlock(x, y, z) !== BLOCK.AIR) return y;
    }
    return -999;
  }

  placeCrystals() {
    const perIslet = [3, 2, 2, 3, 2, 2];
    for (let i = 0; i < this.islets.length; i++) {
      const islet = this.islets[i];
      const count = perIslet[i];
      for (let k = 0; k < count; k++) {
        const angle = (k / count) * Math.PI * 2 + i * 0.9;
        const spread = islet.radius * 0.5;
        const x = Math.round(islet.cx + Math.cos(angle) * spread);
        const z = Math.round(islet.cz + Math.sin(angle) * spread);
        const top = this.surfaceY(x, z);
        if (top < -8) continue;
        this.addCrystalPedestal(x, z, top);
      }
    }

    // The goal is always 14 crystals: an islet that lost a spot to the coast
    // wobble still gets its share, planted at its centre.
    let guard = 0;
    while (this.crystals.length < 14 && guard < 60) {
      const islet = this.islets[guard % this.islets.length];
      const top = this.surfaceY(islet.cx, islet.cz);
      if (top >= -8 && this.getBlock(islet.cx, top + 1, islet.cz) === BLOCK.AIR) {
        this.addCrystalPedestal(islet.cx, islet.cz, top);
      }
      guard++;
    }
  }

  addCrystalPedestal(x, z, top) {
    const pedestalY = top + 1;
    this.addBlock(x, pedestalY, z, BLOCK.LUMEN);
    this.spawnCrystal(x + 0.5, pedestalY + 1.5, z + 0.5);
  }

  spawnCrystal(x, y, z) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    const core = new THREE.Mesh(this.crystalGeo, this.crystalMat);
    group.add(core);
    const glow = new THREE.Sprite(this.glowMat);
    glow.scale.set(2.1, 2.1, 1);
    group.add(glow);
    this.crystalGroup.add(group);
    this.crystals.push({
      pos: new THREE.Vector3(x, y, z),
      group, core, glow,
      baseY: y,
      phase: this.crystals.length * 0.8,
      alive: true,
    });
  }

  // A block is on the rim when nothing holds it up and the void touches its side.
  findCrumbly() {
    const list = [];
    for (const code of this.blocks.keys()) {
      const x = decodeX(code);
      const y = decodeY(code);
      const z = decodeZ(code);
      if (this.getBlock(x, y - 1, z) !== BLOCK.AIR) continue;
      const airSides =
        (this.getBlock(x + 1, y, z) === BLOCK.AIR ? 1 : 0) +
        (this.getBlock(x - 1, y, z) === BLOCK.AIR ? 1 : 0) +
        (this.getBlock(x, y, z + 1) === BLOCK.AIR ? 1 : 0) +
        (this.getBlock(x, y, z - 1) === BLOCK.AIR ? 1 : 0);
      if (airSides >= 1) list.push(code);
    }
    return list;
  }

  showWarning() {
    this.clearWarning();
    this.warningBlocks = this.findCrumbly();
    if (this.warningBlocks.length === 0) return;

    const points = [];
    for (const code of this.warningBlocks) {
      const x = decodeX(code) + 0.5;
      const y = decodeY(code) + 0.5;
      const z = decodeZ(code) + 0.5;
      pushBoxEdges(points, x, y, z, 0.52);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const material = new THREE.LineBasicMaterial({
      color: 0xff6b4a, transparent: true, opacity: 0.85, depthWrite: false,
    });
    this.warningLines = new THREE.LineSegments(geometry, material);
    this.warningLines.frustumCulled = false;
    this.warningLines.name = 'crumble warning';
    this.group.add(this.warningLines);
  }

  clearWarning() {
    this.warningBlocks = [];
    if (!this.warningLines) return;
    this.group.remove(this.warningLines);
    this.warningLines.geometry.dispose();
    this.warningLines.material.dispose();
    this.warningLines = null;
  }

  // The twist: the whole fragile rim lets go at once and falls away.
  crumble() {
    const list = this.warningBlocks.length > 0 ? this.warningBlocks.slice() : this.findCrumbly();
    this.clearWarning();
    if (list.length === 0) return 0;

    for (const code of list) {
      const id = this.blocks.get(code);
      const x = decodeX(code);
      const y = decodeY(code);
      const z = decodeZ(code);
      const key = chunkKeyOf(x, z);
      this.blocks.delete(code);
      const set = this.chunks.get(key);
      if (set) set.delete(code);
      this.dirty.add(key);

      if (this.debris.length < 700) {
        const def = BLOCK_DEFS[id];
        this.debris.push({
          x: x + 0.5, y: y + 0.5, z: z + 0.5,
          vx: (this.rand() - 0.5) * 1.6,
          vy: -0.4 - this.rand() * 1.4,
          vz: (this.rand() - 0.5) * 1.6,
          rot: this.rand() * Math.PI,
          spin: (this.rand() - 0.5) * 3.4,
          colour: def ? def.debris : 0x888888,
          life: 2.2 + this.rand() * 0.9,
        });
      }
    }
    this.flushDirty();
    return list.length;
  }

  collectCrystal(index) {
    const crystal = this.crystals[index];
    if (!crystal || !crystal.alive) return false;
    crystal.alive = false;
    crystal.group.visible = false;
    return true;
  }

  update(dt, time) {
    for (const crystal of this.crystals) {
      if (!crystal.alive) continue;
      crystal.group.position.y = crystal.baseY + Math.sin(time * 1.7 + crystal.phase) * 0.12;
      crystal.core.rotation.y += dt * 1.5;
      crystal.core.rotation.x = Math.sin(time * 0.8 + crystal.phase) * 0.2;
      const pulse = 1.9 + Math.sin(time * 2.4 + crystal.phase) * 0.25;
      crystal.glow.scale.set(pulse, pulse, 1);
    }

    if (this.warningLines) {
      this.warningLines.material.opacity = 0.35 + 0.45 * Math.abs(Math.sin(time * 7));
    }

    this.updateDebris(dt);
  }

  updateDebris(dt) {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const piece = this.debris[i];
      piece.life -= dt;
      if (piece.life <= 0 || piece.y < -40) {
        this.debris.splice(i, 1);
        continue;
      }
      piece.vy -= 16 * dt;
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      piece.z += piece.vz * dt;
      piece.rot += piece.spin * dt;
    }

    const mesh = this.debrisMesh;
    mesh.count = this.debris.length;
    if (this.debris.length === 0) return;
    const dummy = this.dummy || (this.dummy = new THREE.Object3D());
    const colour = this.colour || (this.colour = new THREE.Color());
    for (let i = 0; i < this.debris.length; i++) {
      const piece = this.debris[i];
      const scale = Math.min(1, piece.life / 1.1) * 0.9;
      dummy.position.set(piece.x, piece.y, piece.z);
      dummy.rotation.set(piece.rot, piece.rot * 0.7, piece.rot * 0.3);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      colour.setHex(piece.colour);
      mesh.setColorAt(i, colour);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  rebuildAll() {
    for (const mesh of this.meshes.values()) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
    }
    this.meshes.clear();
    for (const key of Array.from(this.chunks.keys())) this.rebuildChunk(key);
  }

  spawnPoint() {
    const top = this.surfaceY(1, 1);
    return new THREE.Vector3(1.5, top < -50 ? 4 : top + 1, 1.5);
  }

  countBlocks() {
    return this.blocks.size;
  }

  createDebrisMesh() {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const mesh = new THREE.InstancedMesh(geometry, material, 700);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.name = 'falling debris';
    this.group.add(mesh);
    return mesh;
  }

  createGlowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(220, 255, 255, 1)');
    gradient.addColorStop(0.25, 'rgba(150, 240, 255, 0.55)');
    gradient.addColorStop(1, 'rgba(90, 200, 255, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    if ('colorSpace' in texture) texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  dispose() {
    this.clearWarning();
    this.scene.remove(this.group);
    for (const mesh of this.meshes.values()) mesh.geometry.dispose();
    this.meshes.clear();
    this.material.dispose();
    this.atlas.dispose();
    this.debrisMesh.geometry.dispose();
    this.debrisMesh.material.dispose();
    this.crystalGeo.dispose();
    this.crystalMat.dispose();
    this.glowTexture.dispose();
    this.glowMat.dispose();
  }
}

// Push the 12 edges of a cube (used for the red rim warning outline).
function pushBoxEdges(out, cx, cy, cz, half) {
  const x0 = cx - half, x1 = cx + half;
  const y0 = cy - half, y1 = cy + half;
  const z0 = cz - half, z1 = cz + half;
  const corners = [
    [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
    [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1],
  ];
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  for (const [a, b] of edges) {
    out.push(corners[a][0], corners[a][1], corners[a][2]);
    out.push(corners[b][0], corners[b][1], corners[b][2]);
  }
}

// Amanatides & Woo voxel walk: the first solid block under a ray.
export function raycastBlocks(world, origin, direction, maxDistance) {
  const dir = direction.clone().normalize();
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
  const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
  const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;

  const deltaX = stepX === 0 ? Infinity : Math.abs(1 / dir.x);
  const deltaY = stepY === 0 ? Infinity : Math.abs(1 / dir.y);
  const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dir.z);

  let maxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * deltaX;
  let maxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * deltaY;
  let maxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * deltaZ;

  let nx = 0, ny = 0, nz = 0;
  let distance = 0;

  for (let step = 0; step < 256 && distance <= maxDistance; step++) {
    const id = world.getBlock(x, y, z);
    if (id !== 0) return { x, y, z, id, nx, ny, nz };
    if (maxX < maxY && maxX < maxZ) {
      x += stepX;
      distance = maxX;
      maxX += deltaX;
      nx = -stepX;
      ny = 0;
      nz = 0;
    } else if (maxY < maxZ) {
      y += stepY;
      distance = maxY;
      maxY += deltaY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      z += stepZ;
      distance = maxZ;
      maxZ += deltaZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }
  }
  return null;
}

