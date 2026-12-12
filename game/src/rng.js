// Seeded randomness for Lentera: every maze tonight can be replayed from its seed.

/** mulberry32: a tiny fast seeded generator, good enough for hedges and fireflies. */
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A whole number in [0, n). */
export function randInt(rng, n) {
  return Math.floor(rng() * n);
}

/** One element of a list, chosen by the generator. */
export function pick(rng, list) {
  return list[randInt(rng, list.length)];
}

/** Fisher-Yates shuffle, in place, driven by the generator. */
export function shuffle(rng, list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

/** A stable 0..1 hash of a cell coordinate, for texture that never flickers. */
export function cellHash(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
