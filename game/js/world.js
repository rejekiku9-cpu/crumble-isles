// ---------------------------------------------------------------------------
// world.js — the voxel world: seeded generation, block storage, chunked meshes,
// raycasting for mining/building, and the crumbling rim that is the twist.
// One job: own the blocks and everything the game asks of them.
// ---------------------------------------------------------------------------

import * as B from './blocks.js';

const CHUNK = 16;
const MIN_BUILD_Y = -14;
const MAX_BUILD_Y = 24;

// Face order: +X, -X, +Y (top), -Y (bottom), +Z, -Z.
// Corners are counter-clockwise seen from outside, so the cross product points out.
const FACES = [
  { dir: [1, 0, 0],  shade: 0.84, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { dir: [-1, 0, 0], shade: 0.76, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { dir: [0, 1, 0],  shade: 1.00, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { dir: [0, -1, 0], shade: 0.50, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { dir: [0, 0, 1],  shade: 0.92, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { dir: [0, 0, -1], shade: 0.68, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

// Small, fast, seedable PRNG (mulberry32) so a seed always rebuilds the same isles.
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class World {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.rand = mulberry32(this.seed);
    this.blocks = new Map();      // "x,y,z" -> block id
    this.columns = new Map();     // "x,z" -> island index (generated ground)
    this.islands = [];            // { cx, cz, radius, kind }
    this.chunks = new Map();      // "cx,cz" -> { solid?, glow? }
    this.dirty = new Set();
    this.debris = [];
    this.solidTotal = 0;
    this.originalTotal = 0;
    this.crystalTotal = 0;

    this.group = new THREE.Group();
    this.debrisGeo = new THREE.BoxGeometry(0.92, 0.92, 0.92);
    this.debrisMats = new Map();
    this.matOpaque = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.matGlow = new THREE.MeshBasicMaterial({ vertexColors: true });

    this.generate();
    this.buildAll();
    this.originalTotal = this.solidTotal;
  }

  // ---------------------------------------------------------------- generation

  generate() {
    this.addIsland(0, 0, 12, 'main');
    // Six islets on a ring; 14 crystals split 3/2/2/2/2/3 between them.
    const plan = [3, 2, 2, 2, 2, 3];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i + 0.28;
      const cx = Math.cos(a) * 20;
      const cz = Math.sin(a) * 20;
      const idx = this.addIsland(cx, cz, 2.9, 'islet');
      this.plantCrystals(idx, plan[i]);
    }
    this.plantTrees(5);
  }

  addIsland(cx, cz, radius, kind) {
    const idx = this.islands.length;
    this.islands.push({ cx, cz, radius, kind });
    const phase = this.rand() * Math.PI * 2;
    const reach = Math.ceil(radius) + 1;
    for (let x = Math.floor(cx - reach); x <= Math.ceil(cx + reach); x++) {
      for (let z = Math.floor(cz - reach); z <= Math.ceil(cz + reach); z++) {
        const dx = x + 0.5 - cx;
        const dz = z + 0.5 - cz;
        const d = Math.hypot(dx, dz);
        const ang = Math.atan2(dz, dx);
        // A gently lobed coastline so the rim is never a perfect circle.
        const wobble = 1 + 0.07 * Math.sin(ang * 4 + phase) + 0.05 * Math.sin(ang * 7 - phase * 1.7);
        if (d > radius * wobble) continue;

        const stoneLayers = 2 + Math.floor(this.rand() * 3);
        this.setRaw(x, 0, z, B.GRASS);
        this.setRaw(x, -1, z, B.DIRT);
        this.setRaw(x, -2, z, B.DIRT);
        for (let y = -3; y >= -3 - stoneLayers + 1; y--) this.setRaw(x, y, z, B.STONE);
        this.columns.set(x + ',' + z, idx);
      }
    }
    return idx;
  }

  plantCrystals(idx, count) {
    const isl = this.islands[idx];
    const cx = Math.round(isl.cx - 0.5);
    const cz = Math.round(isl.cz - 0.5);
    const offsets = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
    for (let i = offsets.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      const tmp = offsets[i];
      offsets[i] = offsets[j];
      offsets[j] = tmp;
    }
    let placed = 0;
    for (const [ox, oz] of offsets) {
      if (placed >= count) break;
      const x = cx + ox;
      const z = cz + oz;
      if (this.get(x, 0, z) !== B.GRASS) continue;
      this.setRaw(x, 1, z, B.STONE);
      this.setRaw(x, 2, z, B.CRYSTAL);
      placed++;
      this.crystalTotal++;
    }
  }

  plantTrees(count) {
    let planted = 0;
    let guard = 0;
    while (planted < count && guard++ < 300) {
      const x = Math.floor(this.rand() * 17) - 8;
      const z = Math.floor(this.rand() * 17) - 8;
      if (Math.hypot(x + 0.5, z + 0.5) < 4.5) continue; // keep the spawn clear
      if (this.get(x, 0, z) !== B.GRASS) continue;
      const trunk = 3 + Math.floor(this.rand() * 2);
      for (let y = 1; y <= trunk; y++) this.setRaw(x, y, z, B.WOOD);
      for (let dy = -1; dy <= 1; dy++) {
        const r = dy === 1 ? 1 : 2;
        for (let ox = -r; ox <= r; ox++) {
          for (let oz = -r; oz <= r; oz++) {
            if (Math.abs(ox) === r && Math.abs(oz) === r) continue;
            const y = trunk + dy;
            if (this.get(x + ox, y, z + oz) === 0) this.setRaw(x + ox, y, z + oz, B.LEAF);
          }
        }
      }
      planted++;
    }
  }

  setRaw(x, y, z, id) {
    const key = x + ',' + y + ',' + z;
    if (this.blocks.has(key)) return;
    this.blocks.set(key, id);
    this.solidTotal++;
  }

  // ------------------------------------------------------------- block access

  get(x, y, z) {
    const id = this.blocks.get(x + ',' + y + ',' + z);
    return id === undefined ? 0 : id;
  }

  isSolid(x, y, z) {
    return this.blocks.has(x + ',' + y + ',' + z);
  }

  setBlock(x, y, z, id) {
    if (y < MIN_BUILD_Y || y > MAX_BUILD_Y) return false;
    const key = x + ',' + y + ',' + z;
    const current = this.blocks.get(key);
    if (id === 0) {
      if (current === undefined) return false;
      this.blocks.delete(key);
      this.solidTotal--;
    } else {
      if (current === id) return false;
      if (current === undefined) this.solidTotal++;
      this.blocks.set(key, id);
    }
    this.markDirty(x, z);
    return true;
  }

  markDirty(x, z) {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    this.dirty.add(cx + ',' + cz);
    const lx = ((x % CHUNK) + CHUNK) % CHUNK;
    const lz = ((z % CHUNK) + CHUNK) % CHUNK;
    if (lx === 0) this.dirty.add((cx - 1) + ',' + cz);
    if (lx === CHUNK - 1) this.dirty.add((cx + 1) + ',' + cz);
    if (lz === 0) this.dirty.add(cx + ',' + (cz - 1));
    if (lz === CHUNK - 1) this.dirty.add(cx + ',' + (cz + 1));
  }

  // ------------------------------------------------------------- chunk meshes

  buildAll() {
    for (const key of this.blocks.keys()) {
      const parts = key.split(',');
      const cx = Math.floor(Number(parts[0]) / CHUNK);
      const cz = Math.floor(Number(parts[2]) / CHUNK);
      this.dirty.add(cx + ',' + cz);
    }
    this.flush();
  }

  flush() {
    if (this.dirty.size === 0) return;
    for (const key of this.dirty) {
      const parts = key.split(',');
      this.buildChunk(Number(parts[0]), Number(parts[1]));
    }
    this.dirty.clear();
  }

  buildChunk(cx, cz) {
    const key = cx + ',' + cz;
    const old = this.chunks.get(key);
    if (old) {
      if (old.solid) {
        this.group.remove(old.solid);
        old.solid.geometry.dispose();
      }
      if (old.glow) {
        this.group.remove(old.glow);
        old.glow.geometry.dispose();
      }
      this.chunks.delete(key);
    }

    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;
    const pos = [];
    const col = [];
    const glowPos = [];
    const glowCol = [];

    for (const [blockKey, id] of this.blocks) {
      const parts = blockKey.split(',');
      const x = Number(parts[0]);
      const y = Number(parts[1]);
      const z = Number(parts[2]);
      if (x < x0 || x >= x0 + CHUNK || z < z0 || z >= z0 + CHUNK) continue;

      const def = B.BLOCKS[id];
      if (!def) continue;
      const glowing = def.glow;
      const outPos = glowing ? glowPos : pos;
      const outCol = glowing ? glowCol : col;

      for (let f = 0; f < 6; f++) {
        const face = FACES[f];
        if (this.get(x + face.dir[0], y + face.dir[1], z + face.dir[2]) !== 0) continue;
        const rgb = B.faceColor(id, f);
        const shade = face.shade;
        for (const i of [0, 1, 2, 0, 2, 3]) {
          const corner = face.corners[i];
          outPos.push(x + corner[0], y + corner[1], z + corner[2]);
          outCol.push(rgb[0] * shade, rgb[1] * shade, rgb[2] * shade);
        }
      }
    }

    const record = {};
    if (pos.length) record.solid = this.makeMesh(pos, col, this.matOpaque);
    if (glowPos.length) record.glow = this.makeMesh(glowPos, glowCol, this.matGlow);
    if (record.solid || record.glow) this.chunks.set(key, record);
  }

  makeMesh(positions, colors, material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    return mesh;
  }

  // ------------------------------------------------------------------ queries

  topSolidY(x, z) {
    for (let y = MAX_BUILD_Y; y >= MIN_BUILD_Y; y--) {
      if (this.isSolid(x, y, z)) return y;
    }
    return null;
  }

  // How far the drop below a point is, in blocks, or null when it is the void.
  dropBelow(x, y, z) {
    for (let dy = 0; dy <= 40; dy++) {
      const yy = Math.floor(y) - dy;
      if (yy < MIN_BUILD_Y) break;
      if (this.isSolid(x, yy, z)) return dy;
    }
    return null;
  }

  // Step along a ray in small samples and return the first solid block plus the
  // empty cell just before it (where a new block would go).
  raycast(origin, dir, maxDist) {
    const step = 0.04;
    let prev = null;
    for (let t = 0; t <= maxDist; t += step) {
      const x = Math.floor(origin.x + dir.x * t);
      const y = Math.floor(origin.y + dir.y * t);
      const z = Math.floor(origin.z + dir.z * t);
      if (this.isSolid(x, y, z)) {
        return { x, y, z, prev };
      }
      prev = { x, y, z };
    }
    return null;
  }

  // ------------------------------------------------------------------ crumble

  columnHasCrystal(x, z) {
    for (let y = 0; y <= 8; y++) if (this.get(x, y, z) === B.CRYSTAL) return true;
    return false;
  }

  // The rim: generated ground columns on an island's outer edge. Removing a whole
  // rim column is what makes an isle visibly break apart and shrink.
  crumble() {
    const removed = [];
    const perIsland = this.islands.map(() => []);
    for (const [key, idx] of this.columns) {
      const parts = key.split(',');
      perIsland[idx].push([Number(parts[0]), Number(parts[1])]);
    }

    for (let i = 0; i < this.islands.length; i++) {
      const cells = perIsland[i];
      if (cells.length === 0) continue;
      const isl = this.islands[i];
      const present = new Set();
      for (const [x, z] of cells) present.add(x + ',' + z);

      const perimeter = [];
      for (const [x, z] of cells) {
        const edge = !present.has((x + 1) + ',' + z) ||
                     !present.has((x - 1) + ',' + z) ||
                     !present.has(x + ',' + (z + 1)) ||
                     !present.has(x + ',' + (z - 1));
        if (!edge) continue;
        if (this.columnHasCrystal(x, z)) continue;
        const d = Math.hypot(x + 0.5 - isl.cx, z + 0.5 - isl.cz);
        perimeter.push({ x, z, d: d * (0.85 + this.rand() * 0.3) });
      }
      if (perimeter.length === 0) continue;
      perimeter.sort((a, b) => b.d - a.d);
      const quota = isl.kind === 'main' ? 6 : 1;
      const take = Math.min(quota, perimeter.length);
      for (let k = 0; k < take; k++) this.removeColumn(perimeter[k].x, perimeter[k].z, removed);
    }

    // Unsupported lips: blocks with air beneath and an open side that are not
    // generated ground (the perimeter pass owns those). This is what eats the
    // player's bridges, which is what makes building outward a gamble.
    const lips = [];
    for (const [key, id] of this.blocks) {
      if (id === B.CRYSTAL) continue;
      const parts = key.split(',');
      const x = Number(parts[0]);
      const y = Number(parts[1]);
      const z = Number(parts[2]);
      if (this.columns.has(x + ',' + z)) continue;
      if (this.get(x, y - 1, z) !== 0) continue;
      const open = this.get(x + 1, y, z) === 0 || this.get(x - 1, y, z) === 0 ||
                   this.get(x, y, z + 1) === 0 || this.get(x, y, z - 1) === 0;
      if (open) lips.push([x, y, z, id]);
    }
    if (lips.length) {
      for (let i = lips.length - 1; i > 0; i--) {
        const j = Math.floor(this.rand() * (i + 1));
        const tmp = lips[i];
        lips[i] = lips[j];
        lips[j] = tmp;
      }
      const count = Math.min(4, lips.length);
      for (let i = 0; i < count; i++) {
        const [x, y, z, id] = lips[i];
        this.setBlock(x, y, z, 0);
        removed.push({ x, y, z, id });
      }
    }

    for (const r of removed) this.spawnDebris(r.x, r.y, r.z, r.id);
    return removed;
  }

  removeColumn(x, z, removed) {
    let any = false;
    for (let y = MAX_BUILD_Y; y >= MIN_BUILD_Y; y--) {
      const id = this.get(x, y, z);
      if (id === 0) continue;
      if (id === B.CRYSTAL) continue;
      this.blocks.delete(x + ',' + y + ',' + z);
      this.solidTotal--;
      this.markDirty(x, z);
      removed.push({ x, y, z, id });
      any = true;
    }
    if (any) this.columns.delete(x + ',' + z);
  }

  // ------------------------------------------------------------------- debris

  spawnDebris(x, y, z, id) {
    if (this.debris.length >= 140) return;
    let mat = this.debrisMats.get(id);
    if (!mat) {
      mat = new THREE.MeshLambertMaterial({ color: B.blockColorHex(id) });
      this.debrisMats.set(id, mat);
    }
    const mesh = new THREE.Mesh(this.debrisGeo, mat);
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    this.group.add(mesh);
    this.debris.push({
      mesh,
      vx: (Math.random() - 0.5) * 2.4,
      vy: Math.random() * 1.5,
      vz: (Math.random() - 0.5) * 2.4,
      spin: (Math.random() - 0.5) * 4,
    });
  }

  updateDebris(dt) {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.vy -= 21 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.rotation.x += d.spin * dt;
      d.mesh.rotation.z += d.spin * 0.7 * dt;
      if (d.mesh.position.y < -34) {
        this.group.remove(d.mesh);
        this.debris.splice(i, 1);
      }
    }
  }

  islandSize() {
    return this.solidTotal;
  }
}
