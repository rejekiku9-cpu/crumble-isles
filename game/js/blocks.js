// Block kinds, their faces, and the hand-painted pixel atlas the voxel mesher samples.
// Everything here is generated in code: no image files, no network.

const THREE = window.THREE;

const TILE = 16;
const ATLAS_COLS = 4;

export const BLOCK = {
  AIR: 0,
  DIRT: 1,
  STONE: 2,
  TIMBER: 3,
  CANOPY: 4,
  LUMEN: 5,
};

// top / side / bottom index into the atlas, plus a tint and a debris colour.
export const BLOCK_DEFS = {
  0: null,
  1: {
    id: 1, name: 'Dirt', short: 'DIRT', tile: { top: 0, side: 0, bottom: 0 },
    tint: [1.0, 0.98, 0.95], debris: 0x7a5335,
  },
  2: {
    id: 2, name: 'Stone', short: 'STONE', tile: { top: 1, side: 1, bottom: 1 },
    tint: [1.0, 1.0, 1.02], debris: 0x8b9096,
  },
  3: {
    id: 3, name: 'Timber', short: 'TIMBER', tile: { top: 3, side: 2, bottom: 3 },
    tint: [1.02, 0.96, 0.92], debris: 0x6b4a2b,
  },
  4: {
    id: 4, name: 'Canopy', short: 'CANOPY', tile: { top: 4, side: 4, bottom: 4 },
    tint: [1.0, 1.05, 0.98], debris: 0x3f7d3a,
  },
  5: {
    id: 5, name: 'Lumen', short: 'LUMEN', tile: { top: 5, side: 5, bottom: 5 },
    tint: [1.18, 1.18, 1.18], debris: 0x57d9c0,
  },
};

// The hotbar order the player cycles with 1..5.
export const HOTBAR = [
  { id: BLOCK.DIRT, key: '1', swatch: '#8a6238', hint: 'cheap fill, digs fast' },
  { id: BLOCK.STONE, key: '2', swatch: '#9aa0a6', hint: 'heavy, holds a pillar' },
  { id: BLOCK.TIMBER, key: '3', swatch: '#8a6238', hint: 'trunks and scaffolds' },
  { id: BLOCK.CANOPY, key: '4', swatch: '#4f9b45', hint: 'light, leafy, quick' },
  { id: BLOCK.LUMEN, key: '5', swatch: '#57d9c0', hint: 'glows, marks the way' },
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function px(ctx, x, y, w, h, colour) {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w, h);
}

function speckle(ctx, rand, colours, count) {
  for (let i = 0; i < count; i++) {
    const x = Math.floor(rand() * TILE);
    const y = Math.floor(rand() * TILE);
    ctx.fillStyle = colours[Math.floor(rand() * colours.length)];
    ctx.fillRect(x, y, 1, 1);
  }
}

// One painter per atlas tile. Each is drawn inside its own 16x16 cell.
const PAINTERS = [
  // 0: dirt
  function dirt(ctx, rand) {
    px(ctx, 0, 0, 16, 16, '#7a5335');
    speckle(ctx, rand, ['#5d3c25', '#6a452c', '#8a5f3c', '#93694a'], 150);
    px(ctx, 3, 4, 2, 1, '#a67c52');
    px(ctx, 11, 10, 2, 2, '#55361f');
    px(ctx, 7, 1, 1, 2, '#8a5f3c');
  },
  // 1: stone
  function stone(ctx, rand) {
    px(ctx, 0, 0, 16, 16, '#8b9096');
    speckle(ctx, rand, ['#7a8086', '#9aa1a7', '#6f757b', '#a4abb1'], 150);
    px(ctx, 2, 12, 5, 1, '#6a7076');
    px(ctx, 9, 3, 1, 5, '#6a7076');
    px(ctx, 12, 9, 3, 1, '#a4abb1');
    px(ctx, 4, 5, 2, 1, '#5f656b');
  },
  // 2: timber, side grain
  function timberSide(ctx, rand) {
    px(ctx, 0, 0, 16, 16, '#6b4a2b');
    for (let x = 0; x < 16; x += 4) px(ctx, x, 0, 1, 16, '#573a20');
    speckle(ctx, rand, ['#7d5833', '#5b3d22', '#8a6238'], 40);
    px(ctx, 6, 5, 2, 4, '#4a3119');
    px(ctx, 6, 9, 2, 1, '#8a6238');
    px(ctx, 13, 2, 1, 3, '#7d5833');
  },
  // 3: timber, cut end
  function timberTop(ctx, rand) {
    px(ctx, 0, 0, 16, 16, '#9a7444');
    px(ctx, 0, 0, 16, 1, '#7d5833');
    px(ctx, 0, 15, 16, 1, '#7d5833');
    px(ctx, 0, 0, 1, 16, '#7d5833');
    px(ctx, 15, 0, 1, 16, '#7d5833');
    px(ctx, 3, 3, 10, 10, '#87613a');
    px(ctx, 5, 5, 6, 6, '#9a7444');
    px(ctx, 7, 7, 2, 2, '#573a20');
    speckle(ctx, rand, ['#87613a', '#a87f4d'], 20);
  },
  // 4: canopy
  function canopy(ctx, rand) {
    px(ctx, 0, 0, 16, 16, '#3f7d3a');
    for (let i = 0; i < 26; i++) {
      const x = Math.floor(rand() * 14);
      const y = Math.floor(rand() * 14);
      ctx.fillStyle = rand() < 0.5 ? '#4f9b45' : '#356b31';
      ctx.fillRect(x, y, 2, 2);
    }
    speckle(ctx, rand, ['#2c5a29', '#62b054', '#3f7d3a'], 70);
    px(ctx, 2, 3, 1, 1, '#1f4420');
    px(ctx, 11, 12, 1, 1, '#1f4420');
  },
  // 5: lumen
  function lumen(ctx, rand) {
    px(ctx, 0, 0, 16, 16, '#2f6f74');
    speckle(ctx, rand, ['#3b8a8a', '#57d9c0', '#8ff2e0', '#24605f'], 120);
    px(ctx, 6, 5, 4, 4, '#b8fff2');
    px(ctx, 7, 6, 2, 2, '#ffffff');
    px(ctx, 1, 1, 2, 2, '#8ff2e0');
    px(ctx, 13, 12, 2, 2, '#8ff2e0');
    px(ctx, 0, 0, 16, 1, '#24605f');
    px(ctx, 0, 15, 16, 1, '#24605f');
  },
];

// Draws the atlas once and returns a THREE texture with nearest-neighbour sampling.
export function buildAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = TILE * ATLAS_COLS;
  canvas.height = TILE * ATLAS_COLS;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  PAINTERS.forEach((paint, index) => {
    const col = index % ATLAS_COLS;
    const row = Math.floor(index / ATLAS_COLS);
    ctx.save();
    ctx.translate(col * TILE, row * TILE);
    ctx.beginPath();
    ctx.rect(0, 0, TILE, TILE);
    ctx.clip();
    paint(ctx, mulberry32(index * 7919 + 13));
    ctx.restore();
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  if ('colorSpace' in texture) texture.colorSpace = THREE.SRGBColorSpace;
  else if ('encoding' in texture) texture.encoding = THREE.sRGBEncoding;
  texture.needsUpdate = true;
  return texture;
}

// UV rect for one tile, with a half-texel inset so faces never bleed into neighbours.
export function tileUV(index) {
  const size = TILE * ATLAS_COLS;
  const col = index % ATLAS_COLS;
  const row = Math.floor(index / ATLAS_COLS);
  const inset = 0.5 / size;
  return {
    u0: (col * TILE) / size + inset,
    u1: ((col + 1) * TILE) / size - inset,
    v0: 1 - ((row + 1) * TILE) / size + inset,
    v1: 1 - (row * TILE) / size - inset,
  };
}
