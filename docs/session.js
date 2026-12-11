import { SpaceGame } from "./engine.js";

export const practiceSections = {
  launch: { label: "Opening flyover", column: 0 },
  space: { label: "Space combat", column: 0x6f },
  approach: { label: "Second flyover", column: 0x9c },
  boss: { label: "Boss fight", column: 0xf6 },
};

export class FlightSession {
  constructor(program, memory, notify) {
    this.program = program;
    this.memory = memory;
    this.notify = notify;
    this.best = readBest();
    this.game = this.freshGame(0);
    this.mode = "title";
    this.score = 0;
    this.phase = "title";
    this.sections = new Map();
  }

  freshGame(version) {
    const game = new SpaceGame(this.program, this.memory.slice(0));
    const { memory, symbols } = game;
    memory.setUint8(symbols.SPRITEVERSION, version);
    game.onEvent = event => this.handleEvent(event);
    return game;
  }

  begin(mode, section = "launch", slow = false, unlimited = false) {
    this.game = this.freshGame(this.game.spriteVersion);
    this.game.run("RESETGAME");
    this.game.memory.setUint8(this.game.symbols.TITLEON, 0);
    this.mode = mode;
    this.section = section;
    this.slow = slow;
    this.unlimited = unlimited;
    this.score = 0;
    this.phase = "flight";

    const target = practiceSections[section].column;
    if (mode === "practice" && target) this.loadSection(target);
  }

  loadSection(target) {
    const { game } = this;
    const { memory, symbols } = game;
    const cached = this.sections.get(target);
    if (cached) {
      const version = game.spriteVersion;
      new Uint8Array(memory.buffer, 0, cached.length).set(cached);
      memory.setUint8(symbols.SPRITEVERSION, version);
      return;
    }
    // Advance the real map and stage events without flight, fuel drain, or collisions.
    // Every column takes 16 pixels at one pixel per three logic ticks.
    for (let i = 0; i < target * 48; i++) game.run("MOVEBACKGROUND");
    const end = symbols.WINTIMER + 8;
    this.sections.set(target, new Uint8Array(memory.buffer.slice(0, end)));
  }

  title() {
    this.game = this.freshGame(this.game.spriteVersion);
    this.mode = "title";
    this.phase = "title";
    this.score = 0;
  }

  retry() {
    this.begin(this.mode, this.section, this.slow, this.unlimited);
  }

  addScore(points) {
    if (this.mode !== "arcade") return;
    this.score += points;
    if (this.score > this.best) {
      this.best = this.score;
      try {
        localStorage.setItem("spacegame.best", String(this.best));
      } catch {
        // The score still works for this page if storage is disabled.
      }
    }
  }

  handleEvent(event) {
    if (event === "crash-complete") {
      this.phase = "crashed";
      return;
    }
    if (event === "enemy") this.addScore(100);
    this.notify(event);
  }

  step(keys) {
    if (this.mode === "title") {
      // The browser title is interactive as soon as its assets are ready.
      if (keys.fire) {
        this.begin("arcade");
      } else {
        this.game.step(keys);
      }
      return;
    }
    if (this.phase !== "flight") return;

    const { memory, symbols } = this.game;
    const column = memory.getUint8(symbols.COLUMNTICK);
    const hit = memory.getUint8(symbols.HIT);
    const winning = memory.getUint8(symbols.WINTIMER) > 0;
    if (this.unlimited && this.mode === "practice") memory.setUint8(symbols.SHIPFUEL, 255);
    this.game.step(keys);

    const nextColumn = memory.getUint8(symbols.COLUMNTICK);
    if (nextColumn > column) this.addScore((nextColumn - column) * 10);
    if (!hit && memory.getUint8(symbols.HIT)) this.notify("crash");
    if (!winning && memory.getUint8(symbols.WINTIMER)) {
      this.addScore(1000);
      this.notify("clear");
    }
    if (this.game.title) this.phase = "cleared";
  }
}

function readBest() {
  try {
    const stored = Number(localStorage.getItem("spacegame.best"));
    return Number.isSafeInteger(stored) && stored > 0 ? stored : 0;
  } catch {
    return 0;
  }
}
