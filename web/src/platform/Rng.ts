/**
 * Deterministic LCG PRNG matching standard Java java.util.Random-like repeatability
 * for reproducible headless verification tests and world respawns.
 */
export class DeterministicRng {
  private seed: number;

  constructor(seed = 0x5f3759df) {
    this.seed = seed >>> 0;
  }

  nextUint(): number {
    // Numerical Recipes LCG constants
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed;
  }

  nextFloat(): number {
    return this.nextUint() / 0x100000000;
  }

  nextInt(maxExclusive: number): number {
    if (maxExclusive <= 0) return 0;
    return this.nextUint() % maxExclusive;
  }

  getSeed(): number {
    return this.seed;
  }

  setSeed(seed: number): void {
    this.seed = seed >>> 0;
  }
}
