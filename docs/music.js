export class FlightMusic {
  constructor() {
    this.audio = document.querySelector("#soundtrack");
    this.track = 0;
    this.volume = 0.35;
    const opus = this.audio.canPlayType('audio/ogg; codecs="opus"');
    this.extension = opus ? "ogg" : "mp3";
    this.audio.addEventListener("error", () => {
      if (this.extension !== "ogg" || !this.track) return;
      this.extension = "mp3";
      this.audio.src = `./track-${this.track}.mp3`;
      if (this.enabled && this.playing) this.audio.play().catch(() => {});
    });
    this.enabled = true;
    try {
      this.enabled = localStorage.getItem("spacegame.music") !== "off";
    } catch {
      // The setting still works for this page.
    }
  }

  toggle() {
    this.enabled = !this.enabled;
    try {
      localStorage.setItem("spacegame.music", this.enabled ? "on" : "off");
    } catch {
      // The setting still works for this page.
    }
  }

  update(track, playing) {
    this.playing = playing;
    if (!this.enabled || !playing) {
      this.audio.pause();
      return;
    }
    if (track !== this.track) {
      this.track = track;
      this.audio.src = `./track-${track}.${this.extension}`;
      this.audio.volume = this.volume;
    }
    if (this.audio.paused) this.audio.play().catch(() => {});
  }
}
