export class FlightMusic {
  constructor() {
    this.audio = document.querySelector("#soundtrack");
    this.track = 0;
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
    if (!this.enabled || !playing) {
      this.audio.pause();
      return;
    }
    if (track !== this.track) {
      this.track = track;
      this.audio.src = `./track-${track}.mp3`;
      this.audio.volume = 0.35;
    }
    if (this.audio.paused) this.audio.play().catch(() => {});
  }
}
