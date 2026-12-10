/** mulberry32: tiny, fast, seedable PRNG. Same seed, same sequence, on every JS engine. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [lo, hi] inclusive. */
export const randInt = (rng: () => number, lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));

/** FNV-1a over 32-bit words; used for determinism state hashes. */
export class Hasher {
  private h = 0x811c9dc5;
  private f64 = new Float64Array(1);
  private u32 = new Uint32Array(this.f64.buffer);
  int(v: number): this {
    this.h ^= v >>> 0;
    this.h = Math.imul(this.h, 0x01000193) >>> 0;
    return this;
  }
  float(v: number): this {
    this.f64[0] = v;
    return this.int(this.u32[0]).int(this.u32[1]);
  }
  digest(): string {
    return this.h.toString(16).padStart(8, '0');
  }
}
