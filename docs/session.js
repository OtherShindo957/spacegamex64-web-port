import { ArcadeGhost } from "./ghost.js?v=rescue-1";
import { Wingman } from "./wingman.js?v=mission-menu-1";
import { SpaceGame } from "./engine.js?v=campaign-1";
import { levels } from "./levels.js?v=campaign-1";

export const STARTING_LIVES = 3;
const respawnProtection = 192;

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
    this.best = readBest("spacegame.best");
    this.ghost = new ArcadeGhost();
    this.survivalBest = readBest("spacegame.survivalBest");
    this.rushBest = readBest("spacegame.rushBest");
    this.coopBest = readBest("spacegame.coopBest");
    this.game = this.freshGame(0);
    this.mode = "title";
    this.wingman = null;
    this.score = 0;
    this.phase = "title";
    this.sections = new Map();
    this.levelIndex = 0;
  }

  freshGame(version) {
    const game = new SpaceGame(this.program, this.memory.slice(0));
    const { memory, symbols } = game;
    memory.setUint8(symbols.SPRITEVERSION, version);
    game.onEvent = (event, x, y) => this.handleEvent(event, x, y);
    return game;
  }

  get level() {
    return levels[this.levelIndex];
  }

  get bossMode() {
    return this.mode === "rush" || this.mode === "boss-guide";
  }

  get bossAltitude() {
    return this.game.memory.getUint8(this.game.symbols.ENEMY + 12);
  }

  get objective() {
    if (this.phase !== "flight") return "";
    if (this.mode === "tutorial") {
      return [
        "1 / 4 · Fly right with D, →, or touch steering",
        "2 / 4 · Descend with S or ↓. Down lowers your altitude",
        "3 / 4 · Climb with W or ↑ to gain altitude again",
        "4 / 4 · Hold Space, Z, or Fire to launch a bolt",
      ][this.lesson];
    }
    if (this.mode === "survival") return `Wave ${this.wave || 1} · Destroy fuel tanks to stay in the fight`;
    if (this.mode === "boss-guide") {
      if (!this.bossHealth) return "Boss defeated";
      const altitude = this.game.memory.getUint8(this.game.symbols.SHIPALT);
      if (altitude !== this.bossAltitude) return `Match altitude ${this.bossAltitude} · ${altitude > this.bossAltitude ? "Descend with S or ↓" : "Climb with W or ↑"}`;
      return "Altitude matched · Aim the dotted shot line through the boss and fire";
    }
    if (this.mode === "rush") return `Boss ${this.levelIndex ? "2" : "1"} / 2 · Target altitude ${this.bossAltitude}`;
    if (this.mode === "coop" && this.pilotAlive.some(alive => !alive)) {
      if (this.rescue) return this.rescue.pod ? "Fly through the rescue pod" : "Destroy the rescue carrier";
      return this.rescueCount ? "Rescue used for this mission" : "Watch for the rescue carrier";
    }
    if (this.phase !== "flight" || this.levelIndex === 0) return "";
    const { memory, symbols } = this.game;
    const distance = memory.getUint8(symbols.COLUMNTICK) - this.level.start;
    if (this.level.boss) {
      return distance < this.level.boss ? "Reach the foundry boss" : "Defeat the foundry boss";
    }
    return `Survive ${Math.min(distance, this.level.finish)} / ${this.level.finish}`;
  }

  get hasNextLevel() {
    if (this.bossMode) return this.levelIndex === 0;
    return (this.mode === "arcade" || this.mode === "coop") && this.levelIndex + 1 < levels.length;
  }

  get ranked() {
    return ["arcade", "coop", "survival", "rush"].includes(this.mode);
  }

  get bestField() {
    return {coop: "coopBest", survival: "survivalBest", rush: "rushBest"}[this.mode] ?? "best";
  }

  get bestScore() {
    return this[this.bestField];
  }

  get bossHealth() {
    if (this.phase !== "flight") return 0;
    const { memory, symbols } = this.game;
    return memory.getUint8(symbols.ENEMY + 2) === 0x34 && memory.getUint8(symbols.ENEMY)
      ? memory.getUint8(symbols.ENEMY + 1) >> 2 : 0;
  }

  begin(mode, section = "launch", slow = false, unlimited = false, levelIndex = 0, score = 0, lives = [STARTING_LIVES, mode === "coop" ? STARTING_LIVES : 0]) {
    this.saveGhost();
    if (mode === "arcade" && (!levelIndex || this.mode !== "arcade")) this.ghost.start();
    this.game = this.freshGame(this.game.spriteVersion);
    this.game.run("RESETGAME");
    this.game.memory.setUint8(this.game.symbols.TITLEON, 0);
    this.mode = mode;
    this.wingman = mode === "coop" ? new Wingman() : null;
    this.leadPilot = 1;
    this.lives = [...lives];
    this.entryLives = [...lives];
    this.protection = [0, 0];
    this.pilotAlive = lives.map(Boolean);
    this.rescue = null;
    this.rescueCount = 0;
    this.rescueDelay = 192;
    this.lesson = 0;
    this.wave = 0;
    this.section = section;
    this.slow = slow;
    this.unlimited = unlimited;
    this.levelIndex = mode === "practice" ? practiceSections[section].level ?? 0 : levelIndex;
    this.entryScore = this.score = score;
    this.ghostEntry = this.ghost.tick;
    this.phase = "flight";

    const target = this.bossMode ? (levelIndex ? 0xc2 : 0xf6)
      : mode === "survival" ? 0x6f
      : this.level.start ?? (mode === "practice" ? practiceSections[section].column : 0);
    if (target) this.loadSection(target);
    if (this.levelIndex || this.bossMode || mode === "survival") {
      const { memory, symbols, constants } = this.game;
      const length = constants.NUMBEROFENEMY * constants.ENEMYOBJSIZE;
      new Uint8Array(memory.buffer, symbols.ENEMY, length).fill(0);
      this.game.onColumn = () => this.spawnWave();
    }
    const { memory, symbols } = this.game;
    if (mode === "tutorial" || this.bossMode) memory.setUint8(symbols.PAUSESCROLL, 1);
    if (this.bossMode) {
      this.spawn([4, 172, levelIndex ? 83 : 66, 2]);
      if (levelIndex) {
        memory.setUint8(symbols.ENEMY + 1, 32);
        memory.setUint8(symbols.ENEMY + 12, 1);
      }
    }
    if (mode === "coop" && !this.pilotAlive[0]) {
      this.wingman.takeLead(this.game);
      this.wingman = null;
      this.leadPilot = 2;
    } else if (!this.pilotAlive[1]) {
      this.wingman = null;
    }
    if (mode === "survival") {
      const loopOffset = memory.getBigUint64(symbols.GAMEMAPOFFSET, true);
      let columns = 0;
      this.game.onColumn = () => {
        if (++columns % 32 === 0) memory.setBigUint64(symbols.GAMEMAPOFFSET, loopOffset, true);
        if (columns % 24 === 0) this.spawn([0x25, 226, 102, 1]);
        if (columns % Math.max(2, 7 - Math.floor(columns / 42)) !== 0) return;
        this.wave++;
        const count = Math.min(5, 1 + Math.floor(this.wave / 4));
        for (let i = 0; i < count; i++) {
          this.spawn([i === 0 && this.wave % 3 === 0 ? 0x11 : 0x19,
            229 + i * 3, 38 + (this.wave * 13 + i * 24) % 90, (this.wave + i) % 4]);
        }
      };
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

  saveGhost() {
    if (this.mode === "arcade") this.ghost.save(this.score, this.best);
  }

  title() {
    this.saveGhost();
    this.game = this.freshGame(this.game.spriteVersion);
    this.mode = "title";
    this.wingman = null;
    this.rescue = null;
    this.phase = "title";
    this.levelIndex = 0;
    this.score = 0;
  }

  retry() {
    if ((this.phase === "crashed" && this.ranked) ||
        (this.phase === "cleared" && !this.hasNextLevel && (this.ranked || this.bossMode))) {
      this.begin(this.mode);
      return;
    }
    if (this.mode === "arcade" && this.levelIndex) {
      this.saveGhost();
      this.ghost.rewind(this.ghostEntry);
    }
    this.begin(this.mode, this.section, this.slow, this.unlimited, this.levelIndex, this.entryScore, this.entryLives);
  }

  nextLevel() {
    if (this.phase === "cleared" && this.hasNextLevel) {
      this.begin(this.mode, "launch", false, false, this.levelIndex + 1, this.score, this.lives);
    }
  }

  addScore(points) {
    if (!this.ranked) return;
    this.score += points;
    if (this.score > this.bestScore) {
      this[this.bestField] = this.score;
      try {
        localStorage.setItem(`spacegame.${this.bestField}`, String(this.score));
      } catch {
        // The score still works for this page if storage is disabled.
      }
    }
  }

  handleEvent(event, x, y) {
    if (event === "crash-complete") {
      this.phase = "crashed";
      return;
    }
    if (event === "fire" && this.mode === "tutorial" && this.lesson === 3) this.phase = "cleared";
    if (event === "enemy") {
      this.addScore(100);
      const address = Number(this.game.registers[3]);
      if (this.rescue?.address === address) {
        const { memory } = this.game;
        this.rescue = { pod: true, x: memory.getUint8(address + 4) + 15,
          y: memory.getUint8(address + 6) + 14, ticks: 1400 };
      }
    }
    const { memory, symbols, registers } = this.game;
    const address = event === "enemy" ? Number(registers[3]) : symbols.SPRITES;
    this.notify(event, x ?? memory.getUint8(address + 4) + 16, y ?? memory.getUint8(address + 6) + 16);
  }

  updateRescue() {
    if (this.pilotAlive.every(Boolean) || this.pilotAlive.every(alive => !alive) || this.rescueCount) return;
    const { memory, symbols, constants } = this.game;
    const x = memory.getUint8(symbols.SPRITES + 4) + 15;
    const y = memory.getUint8(symbols.SPRITES + 6) + 14;
    if (this.rescue?.pod) {
      const pod = this.rescue;
      pod.x = Math.max(28, pod.x - 0.18);
      if (Math.abs(x - pod.x) < 17 && Math.abs(y - pod.y) < 17) {
        const revived = this.leadPilot === 1 ? new Wingman() : Wingman.fromLead(this.game);
        if (this.leadPilot === 2) {
          const replacement = new Wingman();
          replacement.x = Math.max(0, revived.x - 24);
          replacement.y = revived.y;
          replacement.fuel = 128;
          replacement.takeLead(this.game);
          this.leadPilot = 1;
        } else {
          revived.x = Math.max(0, x - 54);
          revived.y = memory.getUint8(symbols.SHIPY);
          revived.fuel = 128;
        }
        this.wingman = revived;
        const revivedIndex = this.pilotAlive.indexOf(false);
        this.lives[revivedIndex] = 1;
        this.protection[revivedIndex] = respawnProtection;
        this.pilotAlive[revivedIndex] = true;
        this.rescueCount++;
        this.rescue = null;
        this.notify("clear", x, y);
      } else if (--pod.ticks <= 0) {
        this.rescue = null;
      }
      return;
    }
    if (this.rescue && memory.getUint8(this.rescue.address)) return;
    this.rescue = null;
    if (--this.rescueDelay > 0) return;
    this.rescueDelay = 360;
    for (let i = 4; i < constants.NUMBEROFENEMY; i++) {
      const address = symbols.ENEMY + i * constants.ENEMYOBJSIZE;
      if (memory.getUint8(address)) continue;
      // Give the carrier a native enemy hitbox so either pilot's bolts can shoot it.
      const carrierX = 199;
      const carrierY = Math.max(24, y - Math.floor((carrierX - x) / 2));
      memory.setUint16(address, 1, true);
      memory.setUint16(address + 2, 0x19, true);
      memory.setUint16(address + 4, carrierX, true);
      memory.setUint16(address + 6, carrierY, true);
      memory.setUint32(address + 8, 0x0e190804, true);
      memory.setUint16(address + 12, memory.getUint8(symbols.SHIPALT), true);
      this.rescue = {address};
      break;
    }
  }

  stepCoop(keys) {
    const { memory, symbols } = this.game;
    const stage = memory.getUint8(symbols.STAGE);
    const previousFuel = memory.getUint8(symbols.SHIPFUEL);
    const activeKeys = this.leadPilot === 2
      ? { left: keys.p2left, right: keys.p2right, up: keys.p2up, down: keys.p2down, fire: keys.p2fire }
      : keys;
    this.game.step(activeKeys);
    if (this.phase !== "flight" || this.game.title) return;

    if (this.wingman) {
      const fuelGain = memory.getUint8(symbols.SHIPFUEL) - previousFuel;
      if (fuelGain > 0) this.wingman.fuel = Math.min(255, this.wingman.fuel + fuelGain);
      this.wingman.step(this.game, keys);
      if (!this.wingman.fuel || (!this.protection[1] && this.wingman.collided(this.game))) {
        this.notify("crash", this.wingman.screenX + 16, this.wingman.screenY + 16);
        if (this.loseLife(1)) {
          this.wingman.fuel ||= 128;
        } else {
          this.wingman = null;
        }
      }
    }

    this.checkLeadDamage(stage);
  }

  loseLife(index) {
    this.lives[index]--;
    this.pilotAlive[index] = this.lives[index] > 0;
    if (this.pilotAlive[index]) this.protection[index] = respawnProtection;
    return this.pilotAlive[index];
  }

  resetLeadDamage(stage) {
    const { memory, symbols } = this.game;
    for (const name of ["HIT", "NOFUEL", "EXPLODETIMER", "EXPLODEDELAYTIMER", "EXPLODEFRAMERULEC", "RESET"]) {
      memory.setBigUint64(symbols[name], 0n, true);
    }
    if (memory.getUint8(symbols.STAGE) > 2) memory.setBigUint64(symbols.STAGE, BigInt(stage), true);
  }

  checkLeadDamage(stage) {
    const { memory, symbols } = this.game;
    const index = this.leadPilot - 1;
    const empty = Boolean(memory.getUint8(symbols.NOFUEL));
    if (!empty && !memory.getUint8(symbols.HIT)) return;
    if (!this.pilotAlive[index]) return;

    if (!empty && this.protection[index]) {
      this.resetLeadDamage(stage);
      return;
    }
    this.handleEvent("crash");
    if (this.loseLife(index)) {
      if (empty) memory.setUint8(symbols.SHIPFUEL, 128);
      this.resetLeadDamage(stage);
      return;
    }
    if (!this.wingman) {
      memory.setBigUint64(symbols.HIT, 1n, true);
      return;
    }

    // Place the surviving pilot in the engine's primary slot and preserve the run.
    this.wingman.takeLead(this.game);
    this.wingman = null;
    this.leadPilot = 2;
    this.resetLeadDamage(stage);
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
    const stage = memory.getUint8(symbols.STAGE);
    for (let i = 0; i < this.protection.length; i++) {
      if (this.protection[i]) this.protection[i]--;
    }
    const winning = memory.getUint8(symbols.WINTIMER) > 0;
    if (this.mode === "tutorial" || this.mode === "boss-guide" || (this.unlimited && this.mode === "practice")) memory.setUint8(symbols.SHIPFUEL, 255);
    if (this.mode === "coop") this.stepCoop(keys);
    else {
      this.game.step(keys);
      if (this.mode !== "tutorial" && this.mode !== "boss-guide" && this.phase === "flight" && !this.game.title) {
        this.checkLeadDamage(stage);
      }
    }

    const nextColumn = memory.getUint8(symbols.COLUMNTICK);
    if (this.mode === "coop" && !memory.getUint8(symbols.HIT) && !this.game.title) this.updateRescue();
    if (this.mode === "tutorial") {
      const x = memory.getUint8(symbols.SHIPX);
      const y = memory.getUint8(symbols.SHIPY);
      if (this.lesson === 0 && x >= 8) this.lesson = 1;
      if (this.lesson === 1 && y >= 30) this.lesson = 2;
      if (this.lesson === 2 && y <= 26) this.lesson = 3;
    }
    if (this.mode === "boss-guide") memory.setUint8(symbols.HIT, 0);
    if (this.mode === "arcade" && !this.game.title && this.phase === "flight") {
      const sprite = symbols.SPRITES;
      this.ghost.step(this.levelIndex, memory.getUint8(sprite + 4), memory.getUint8(sprite + 6),
        memory.getUint8(sprite + 2));
    }
    if (this.mode === "survival" && nextColumn < column) this.addScore(10);
    if (nextColumn > column) this.addScore((nextColumn - column) * 10);
    if (!winning && memory.getUint8(symbols.WINTIMER)) {
      this.addScore(1000);
      this.handleEvent("clear");
    }
    if (this.game.title) this.phase = "cleared";
    if (!memory.getUint8(symbols.HIT) && nextColumn === this.level.start + this.level.finish) {
      this.phase = "cleared";
      this.addScore(500);
      this.handleEvent("clear");
    }
    if (this.phase !== "flight") this.saveGhost();
  }
}

function readBest(key) {
  try {
    const stored = Number(localStorage.getItem(key));
    return Number.isSafeInteger(stored) && stored > 0 ? stored : 0;
  } catch {
    return 0;
  }
}
