import { SpaceGame } from "./engine.js?v=campaign-1";
import { levels } from "./levels.js?v=campaign-1";

export const practiceSections = {
  launch: { label: "Opening flyover", column: 0 },
  space: { label: "Space combat", column: 0x6f },
  approach: { label: "Second flyover", column: 0x9c },
  boss: { label: "Boss fight", column: 0xf6 },
  orbital: { label: levels[1].label, column: levels[1].start, level: 1 },
  foundry: { label: levels[2].label, column: levels[2].start, level: 2 },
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
    this.levelIndex = 0;
  }

  freshGame(version) {
    const game = new SpaceGame(this.program, this.memory.slice(0));
    const { memory, symbols } = game;
    memory.setUint8(symbols.SPRITEVERSION, version);
    game.onEvent = event => this.handleEvent(event);
    return game;
  }

  get level() {
    return levels[this.levelIndex];
  }

  get objective() {
    if (this.phase !== "flight" || this.levelIndex === 0) return "";
    const { memory, symbols } = this.game;
    const distance = memory.getUint8(symbols.COLUMNTICK) - this.level.start;
    if (this.level.boss) {
      return distance < this.level.boss ? "Reach the foundry boss" : "Defeat the foundry boss";
    }
    return `Survive ${Math.min(distance, this.level.finish)} / ${this.level.finish}`;
  }

  get hasNextLevel() {
    return this.mode === "arcade" && this.levelIndex + 1 < levels.length;
  }

  begin(mode, section = "launch", slow = false, unlimited = false, levelIndex = 0, score = 0) {
    this.game = this.freshGame(this.game.spriteVersion);
    this.game.run("RESETGAME");
    this.game.memory.setUint8(this.game.symbols.TITLEON, 0);
    this.mode = mode;
    this.section = section;
    this.slow = slow;
    this.unlimited = unlimited;
    this.levelIndex = mode === "practice" ? practiceSections[section].level ?? 0 : levelIndex;
    this.entryScore = this.score = score;
    this.phase = "flight";

    const target = this.level.start ?? (mode === "practice" ? practiceSections[section].column : 0);
    if (target) this.loadSection(target);
    if (this.levelIndex) {
      const { memory, symbols, constants } = this.game;
      const length = constants.NUMBEROFENEMY * constants.ENEMYOBJSIZE;
      new Uint8Array(memory.buffer, symbols.ENEMY, length).fill(0);
      this.game.onColumn = () => this.spawnWave();
    }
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

  spawnWave() {
    const { game, level } = this;
    const { memory, symbols } = game;
    const distance = memory.getUint8(symbols.COLUMNTICK) - level.start;
    const wave = level.waves[distance];
    if (wave) {
      for (const enemy of wave) this.spawn(enemy);
    }
    if (distance === level.boss) {
      memory.setUint8(symbols.PAUSESCROLL, 1);
      this.spawn([4, 172, 66, 2]);
    }
  }

  spawn([type, x, y, altitude]) {
    this.game.registers[8] = BigInt(type);
    this.game.run("SPAWNENEMY", [() => BigInt(x), () => BigInt(y), () => BigInt(altitude)]);
  }

  title() {
    this.game = this.freshGame(this.game.spriteVersion);
    this.mode = "title";
    this.phase = "title";
    this.levelIndex = 0;
    this.score = 0;
  }

  retry() {
    if (this.phase === "cleared" && !this.hasNextLevel && this.mode === "arcade") {
      this.begin("arcade");
      return;
    }
    this.begin(this.mode, this.section, this.slow, this.unlimited, this.levelIndex, this.entryScore);
  }

  nextLevel() {
    if (this.phase === "cleared" && this.hasNextLevel) {
      this.begin("arcade", "launch", false, false, this.levelIndex + 1, this.score);
    }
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
    if (!memory.getUint8(symbols.HIT) && nextColumn === this.level.start + this.level.finish) {
      this.phase = "cleared";
      this.addScore(500);
      this.notify("clear");
    }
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
