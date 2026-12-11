export const skins = {
  classic: { name: "Classic", tint: null },
  cobalt: { name: "Cobalt", tint: [66, 166, 255] },
  ember: { name: "Ember", tint: [255, 103, 55] },
  jade: { name: "Jade", tint: [62, 255, 164] },
  violet: { name: "Violet", tint: [205, 115, 255] },
  aurora: { name: "Aurora", tint: [255, 218, 110] },
};

export class FlightParticles {
  constructor() {
    this.items = [];
    this.enabled = true;
  }

  emit(event, x, y) {
    if (!this.enabled) return;
    const spec = {
      fire: [4, 12, "#85edff"],
      enemy: [10, 20, "#ffc266"],
      crash: [24, 36, "#ff764e"],
      clear: [30, 42, "#a7ffe1"],
    }[event];
    if (!spec) return;
    const [count, life, color] = spec;
    for (let i = 0; i < count && this.items.length < 120; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.35 + Math.random() * 1.4;
      this.items.push({x, y, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed, life, max: life, color});
    }
  }

  step() {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const particle = this.items[i];
      if (--particle.life <= 0) {
        this.items[i] = this.items.at(-1);
        this.items.pop();
      } else {
        particle.x += particle.dx;
        particle.y += particle.dy;
      }
    }
  }

  draw(context) {
    for (const {x, y, life, max, color} of this.items) {
      context.globalAlpha = life / max;
      context.fillStyle = color;
      context.fillRect(x | 0, y | 0, life > max / 2 ? 2 : 1, 2);
    }
    context.globalAlpha = 1;
  }
}
