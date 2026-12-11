// Player two flies an escort ship and shares the main pilot's run and fuel.
export class Wingman {
  constructor() {
    this.x = 35;
    this.y = 54;
    this.cooldown = 0;
    this.frame = 0;
  }

  get screenY() {
    return Math.floor(83 + this.y / 2 + this.x / 2);
  }

  step(game, keys) {
    if (game.memory.getUint8(game.symbols.HIT)) return;
    const horizontal = Number(Boolean(keys.p2right)) - Number(Boolean(keys.p2left));
    const vertical = Number(Boolean(keys.p2down)) - Number(Boolean(keys.p2up));
    this.x = Math.max(12, Math.min(124, this.x + horizontal * 0.75));
    this.y = Math.max(0, Math.min(112, this.y + vertical * 1.5));
    this.frame = vertical < 0 ? 4 : vertical > 0 ? 8 : 0;
    this.cooldown = Math.max(0, this.cooldown - 1);
    if (keys.p2fire && !this.cooldown) this.fire(game);
  }

  fire(game) {
    const { memory, symbols, constants } = game;
    for (let index = 0; index < 8; index++) {
      const bolt = symbols.BOLTS + index * constants.BOLTOBJSIZE;
      if (memory.getUint8(bolt)) continue;
      memory.setUint16(bolt, 1, true);
      memory.setUint16(bolt + 2, 13, true);
      memory.setUint16(bolt + 4, this.x + 16, true);
      memory.setUint16(bolt + 6, this.screenY - 7, true);
      memory.setUint32(bolt + 8, 0x08100b08, true);
      memory.setUint16(bolt + 12, Math.min(3, Math.floor((112 - this.y) / 28)), true);
      this.cooldown = constants.BOLTCOOLDOWNFRAMES * 2;
      game.onEvent("fire", this.x + 32, this.screenY + 5);
      break;
    }
  }
}
