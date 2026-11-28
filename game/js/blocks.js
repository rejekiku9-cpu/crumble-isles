// ---------------------------------------------------------------------------
// blocks.js — the block catalogue for Crumble Isles.
// One job: say what each block is (its name, its three face colours, whether it
// glows) and hand out those colours. World meshing, mining and the HUD all read
// from this table so a block only has to be defined once.
// ---------------------------------------------------------------------------

export const AIR = 0;
export const DIRT = 1;
export const STONE = 2;
export const WOOD = 3;
export const LEAF = 4;
export const GLOWSTONE = 5;
export const GRASS = 6;
export const CRYSTAL = 7;

// top / side / bottom are hex colours; `glow` blocks are drawn unlit and bright.
export const BLOCKS = {
  [DIRT]:      { name: 'Dirt',      top: 0x8a6340, side: 0x7a5634, bottom: 0x5f4327, glow: false },
  [STONE]:     { name: 'Stone',     top: 0xa6aeb6, side: 0x949da6, bottom: 0x7b848d, glow: false },
  [WOOD]:      { name: 'Wood',      top: 0xb58c60, side: 0x71543a, bottom: 0x5b442d, glow: false },
  [LEAF]:      { name: 'Leaf',      top: 0x69bd58, side: 0x58a94b, bottom: 0x478f3f, glow: false },
  [GLOWSTONE]: { name: 'Glowstone', top: 0xffeaa6, side: 0xffd469, bottom: 0xf2b741, glow: true },
  [GRASS]:     { name: 'Grass',     top: 0x6cc153, side: 0x7a5634, bottom: 0x5f4327, glow: false },
  [CRYSTAL]:   { name: 'Crystal',   top: 0xd8feff, side: 0x8ef0ff, bottom: 0x69d4ee, glow: true },
};

// The five blocks the player can place, in hotbar order (keys 1-5).
export const PALETTE = [DIRT, STONE, WOOD, LEAF, GLOWSTONE];

// Face order matches world.js: +X, -X, +Y (top), -Y (bottom), +Z, -Z.
const colourCache = new Map();

export function faceColor(id, face) {
  const key = id * 8 + face;
  const cached = colourCache.get(key);
  if (cached) return cached;
  const def = BLOCKS[id];
  let hex = def.side;
  if (face === 2) hex = def.top;
  else if (face === 3) hex = def.bottom;
  const rgb = [
    ((hex >> 16) & 255) / 255,
    ((hex >> 8) & 255) / 255,
    (hex & 255) / 255,
  ];
  colourCache.set(key, rgb);
  return rgb;
}

export function blockName(id) {
  const def = BLOCKS[id];
  return def ? def.name : 'Air';
}

export function blockColorHex(id) {
  const def = BLOCKS[id];
  return def ? def.top : 0x000000;
}

export function isPlaceable(id) {
  return PALETTE.indexOf(id) !== -1;
}
