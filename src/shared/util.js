// Общие мелочи: ГПСЧ и константы, нужные и воркеру, и рендеру.
export function makeRng(seed = 1) {
  let s = seed >>> 0 || 1;
  const r = () => { // mulberry32
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (a, b) => a + (b - a) * r();
  r.int = (a, b) => a + Math.floor(r() * (b - a + 1));
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  return r;
}
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;

export const MAX_CHUNKS = 32768;

// Слои текстурного массива (процедурно рисуются в render/textures.js)
export const L = {
  CONCRETE: 0, CONCRETE_RAW: 1, BRICK: 2, BRICK_RAW: 3, PLASTER: 4, SIDING: 5,
  WOOD_RAW: 6, PARQUET: 7, SHINGLE: 8, TILE: 9, PAVING: 10, ASPHALT: 11,
  METAL: 12, BITUMEN: 13, GRASS: 14, SOIL: 15, WALLPAPER: 16, GLASS: 17, BARK: 18, FABRIC: 19, STUCCO: 20, MOSAIC: 21, RIBBED: 22,
  BRICK2: 23, LAMINATE: 24, ASPHALT2: 25, CARPET: 26, PLASTER_OLD: 27, SLABS: 28, LEAVES: 29,
};
export const LAYERS = 30;
// Сколько метров покрывает один повтор текстуры (остальные слои — 2 м)
export const TILE_M = [3, 1.6, 2.1, 1.5, 2.4, 1.05, 1.2, 1.7, 2.2, 1.7, 1.5, 3, 2, 3.2, 2.5, 2.2, 2, 2, 1.6, .5, 2, 1, 1.1, 1.25, 2.2, 3.2, 1.2, 2.6, 2.2, 2];
export const F_FRACT = 64;    // грань появилась при разломе
export const F_INSIDE = 128;  // грань смотрит внутрь здания (меньше света неба)
