const effects = {
  fire: ["square", 510, 220, 0.065, 0.035],
  enemy: ["triangle", 195, 48, 0.20, 0.10],
  crash: ["sawtooth", 110, 24, 0.48, 0.085],
  clear: ["triangle", 392, 784, 0.40, 0.09],
};

export class FlightSound {
  constructor() {
    this.context = null;
    this.volume = 1;
    this.muted = false;
    try {
      this.muted = localStorage.getItem("spacegame.muted") === "true";
    } catch {
      // Sound can still be toggled for this page.
    }
  }

  unlock() {
    if (this.muted) return;
    try {
      this.context ??= new AudioContext();
      if (this.context.state === "suspended") this.context.resume().catch(() => {});
    } catch {
      // Play remains available on browsers without Web Audio.
    }
  }

  toggle() {
    this.muted = !this.muted;
    if (this.muted) this.context?.suspend().catch(() => {});
    else this.unlock();
    try {
      localStorage.setItem("spacegame.muted", String(this.muted));
    } catch {
      // The toggle still works for this page.
    }
  }

  play(event) {
    if (this.muted || this.context?.state !== "running" || !effects[event]) return;
    if (this.volume === 0) return;
    const [waveform, start, end, duration, volume] = effects[event];
    const { context } = this;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;
    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(start, now);
    oscillator.frequency.exponentialRampToValueAtTime(end, now + duration);
    gain.gain.setValueAtTime(Math.max(0.001, volume * this.volume), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }
}
