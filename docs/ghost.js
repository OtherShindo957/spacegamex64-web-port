const key = "spacegame.arcadeGhost";
const sampleTicks = 8;
const maxSamples = 12000;

export class ArcadeGhost {
  constructor() {
    this.saved = null;
    try {
      const replay = JSON.parse(localStorage.getItem(key));
      if (Number.isSafeInteger(replay?.score) && Array.isArray(replay.samples) &&
          replay.samples.length <= maxSamples) this.saved = replay;
    } catch {}
    this.start();
  }

  start() {
    this.playback = this.saved;
    this.samples = [];
    this.tick = 0;
  }

  step(level, x, y, frame) {
    if (this.tick++ % sampleTicks === 0 && this.samples.length < maxSamples) {
      this.samples.push([level, x, y, frame]);
    }
  }

  position(level) {
    const sample = this.playback?.samples[Math.floor(Math.max(0, this.tick - 1) / sampleTicks)];
    if (sample?.[0] === level && sample.slice(1).every(value =>
      Number.isInteger(value) && value >= 0 && value <= 255)) return sample.slice(1);
    return null;
  }

  rewind(tick) {
    this.tick = tick;
    this.samples.length = Math.min(this.samples.length, Math.ceil(tick / sampleTicks));
  }

  save(score, best) {
    if (!this.samples.length || !score || score < best || score <= (this.saved?.score ?? 0)) return;
    this.saved = {score, samples: this.samples.slice()};
    try { localStorage.setItem(key, JSON.stringify(this.saved)); } catch {}
  }
}
