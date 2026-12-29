/**
 * Lightweight Web Audio synthesizer for tactile UI & survival SFX.
 * Uses a single shared AudioContext with safe browser-autoplay unlocking.
 * The original J2ME JAR ships without audio files, so SFX are subtle & toggleable.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === "undefined") return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType = "triangle",
    gainPeak = 0.08,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playPickup(): void {
    this.tone(440, 740, 0.11, "triangle", 0.08);
    setTimeout(() => this.tone(660, 990, 0.12, "sine", 0.06), 55);
  }

  playCraft(): void {
    this.tone(330, 520, 0.12, "square", 0.05);
    setTimeout(() => this.tone(495, 660, 0.12, "triangle", 0.07), 85);
    setTimeout(() => this.tone(660, 880, 0.18, "triangle", 0.08), 170);
  }

  playEat(): void {
    this.tone(260, 380, 0.08, "sine", 0.07);
    setTimeout(() => this.tone(320, 440, 0.09, "sine", 0.06), 90);
  }

  playError(): void {
    this.tone(210, 140, 0.14, "sawtooth", 0.05);
  }

  playThrow(): void {
    this.tone(280, 540, 0.14, "sine", 0.06);
  }

  playHit(): void {
    this.tone(520, 180, 0.11, "triangle", 0.09);
  }

  playWin(): void {
    [523, 659, 784, 1046].forEach((f, idx) => {
      setTimeout(() => this.tone(f, f * 1.02, 0.22, "triangle", 0.08), idx * 120);
    });
  }
}

export const sound = new SoundEngine();
