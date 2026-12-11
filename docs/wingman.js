// The second pilot uses the same coordinate, altitude, and bolt tables as the main pilot.
export class Wingman {
  constructor() {
    this.x = 32;
    this.y = 28;
    this.fuel = 255;
    this.fuelTicks = 0;
    this.cooldown = 0;
    this.frame = 0;
  }

  static fromLead(game) {
    const { memory, symbols } = game;
    const pilot = new Wingman();
    pilot.x = memory.getUint8(symbols.SHIPX);
    pilot.y = memory.getUint8(symbols.SHIPY);
    pilot.fuel = memory.getUint8(symbols.SHIPFUEL);
    pilot.fuelTicks = memory.getUint8(symbols.FUELFRAMERULEC) * 2;
    pilot.cooldown = memory.getUint8(symbols.BOLTCOOLDOWN) * 2;
    return pilot;
  }

  get screenX() {
    return 12 + (this.x | 0);
  }

  get screenY() {
    return 70 + (this.y >> 1) + (this.x >> 1);
  }

  get shadowY() {
    return 129 + (this.x >> 1);
  }

  get altitude() {
    return Math.min(3, Math.floor((112 - this.y) / 28));
  }

  step(game, keys) {
    const horizontal = Number(Boolean(keys.p2right)) - Number(Boolean(keys.p2left));
    const vertical = Number(Boolean(keys.p2down)) - Number(Boolean(keys.p2up));
    this.x = Math.max(0, Math.min(112, this.x + horizontal * 0.5));
    this.y = Math.max(0, Math.min(112, this.y + vertical));
    this.frame = vertical < 0 ? 4 : vertical > 0 ? 8 : 0;
    this.cooldown = Math.max(0, this.cooldown - 1);
    if (++this.fuelTicks === 40) {
      this.fuelTicks = 0;
      this.fuel = Math.max(0, this.fuel - 1);
    }
    if (this.fuel && keys.p2fire && !this.cooldown) this.fire(game);
  }

  collided(game) {
    const { memory, symbols, constants } = game;
    const x = this.screenX + 11;
    const y = this.screenY + 12;
    for (let index = 0; index < constants.NUMBEROFENEMY; index++) {
      const enemy = symbols.ENEMY + index * constants.ENEMYOBJSIZE;
      const mode = memory.getUint8(enemy);
      if (!mode || memory.getUint8(enemy + 13)) continue;
      const altitude = memory.getUint8(enemy + 12);
      if (mode & 8) {
        if (!memory.getUint8(symbols.HIDESHADOW) || this.altitude > altitude) continue;
      } else if ((mode & 64) || this.altitude !== altitude) {
        continue;
      }
      const enemyX = (memory.getUint8(enemy + 4) + memory.getUint8(enemy + 8)) & 255;
      const enemyY = (memory.getUint8(enemy + 6) + memory.getUint8(enemy + 9)) & 255;
      const right = (enemyX + memory.getUint8(enemy + 10)) & 255;
      const bottom = (enemyY + memory.getUint8(enemy + 11)) & 255;
      if (x + 12 >= enemyX && x <= right && y + 8 >= enemyY && y <= bottom) return true;
    }
    return false;
  }

  takeLead(game) {
    const { memory, symbols } = game;
    memory.setBigUint64(symbols.SHIPX, BigInt(this.x | 0), true);
    memory.setBigUint64(symbols.SHIPY, BigInt(this.y & ~1), true);
    memory.setBigUint64(symbols.SHIPTILTY, BigInt(this.x >> 1), true);
    memory.setBigUint64(symbols.BOLTCOOLDOWN, BigInt(Math.ceil(this.cooldown / 2)), true);
    memory.setBigUint64(symbols.FUELFRAMERULEC, BigInt(this.fuelTicks >> 1), true);
    memory.setUint8(symbols.SHIPALT, this.altitude);
    memory.setUint8(symbols.SHIPFUEL, this.fuel);
    memory.setUint8(symbols.SPRITES + 2, this.frame);
    memory.setUint16(symbols.SPRITES + 4, this.screenX, true);
    memory.setUint16(symbols.SPRITES + 6, this.screenY, true);
  }

  fire(game) {
    const { memory, symbols, constants } = game;
    for (let index = 0; index < 8; index++) {
      const bolt = symbols.BOLTS + index * constants.BOLTOBJSIZE;
      if (memory.getUint8(bolt)) continue;
      memory.setUint16(bolt, 1, true);
      memory.setUint16(bolt + 2, 13, true);
      memory.setUint16(bolt + 4, this.screenX + 16, true);
      memory.setUint16(bolt + 6, this.screenY - 7, true);
      memory.setUint32(bolt + 8, 0x08100b08, true);
      memory.setUint16(bolt + 12, this.altitude, true);
      this.cooldown = constants.BOLTCOOLDOWNFRAMES * 2;
      game.onEvent("fire", this.screenX + 32, this.screenY + 5);
      break;
    }
  }
}
