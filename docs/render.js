import { skins } from "./visuals.js?v=flight-deck-1";

// Draw the original BGRX tiles in the same layer order as RENDERGRAPHICS.
export class GameDisplay {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.game = game;
    this.context = canvas.getContext("2d", { alpha: false });
    this.frame = this.context.createImageData(256, 256);
    this.framePixels = new Uint32Array(this.frame.data.buffer);
    this.titleFrames = [];
    // The native sprite blitter can spill into rows below the visible framebuffer.
    this.pixels = new Uint32Array(256 * 289);
    this.activeTitle = null;
  }

  makeTitle(version) {
    const { memory, symbols } = this.game;
    const width = 1280;
    const image = this.context.createImageData(width, 1024);
    const destination = new Uint32Array(image.data.buffer);
    for (let i = 0; i < destination.length; i++) {
      destination[i] = rgba(memory.getUint32(symbols.LOADTITLEIMGBIN + i * 4, true));
    }
    const shipWidth = 230;
    const shipHeight = 140;
    const source = symbols.SHIPIMG + version * shipWidth * shipHeight * 4;
    for (let y = 0; y < shipHeight; y++) {
      for (let x = 0; x < shipWidth; x++) {
        destination[(477 + y) * width + 534 + x] =
          rgba(memory.getUint32(source + (y * shipWidth + x) * 4, true));
      }
    }
    return image;
  }

  drawTilemap(address, transparent, offsetX, offsetY) {
    const { memory, symbols } = this.game;
    for (let index = 0; index < 1024; index++) {
      const tile = memory.getUint16(address + index * 2, true);
      if (transparent && tile === 0) continue;
      const source = symbols.BGTILES + tile * 256;
      const x = (index % 32) * 8 + offsetX;
      const y = (index >> 5) * 8 + offsetY;
      for (let row = 0; row < 8; row++) {
        const line = ((y + row) & 255) * 256;
        for (let column = 0; column < 8; column++) {
          const pixel = memory.getUint32(source + (row * 8 + column) * 4, true);
          if (!transparent || pixel & 0xffffff) {
            this.pixels[line + ((x + column) & 255)] = pixel;
          }
        }
      }
    }
  }

  drawSprites() {
    const { memory, symbols, constants } = this.game;
    const atlas = this.game.spriteVersion ? symbols.SPRITETILES2 : symbols.SPRITETILES;
    for (let i = 127; i >= 0; i--) {
      let address = symbols.SPRITES + i * 8;
      if (i >= 16 && i < 24) address = symbols.BOLTS + (i - 16) * constants.BOLTOBJSIZE;
      if (i >= 24 && i < 24 + constants.NUMBEROFENEMY) {
        address = symbols.ENEMY + (i - 24) * constants.ENEMYOBJSIZE;
        if (memory.getUint8(address) & 4) continue;
      }
      if (!memory.getUint8(address) || address === this.rescue?.address) continue;
      if (i === 0 && this.blink(this.leadPilot - 1)) continue;
      this.drawSprite(atlas, memory.getUint16(address + 2, true),
        memory.getUint8(address + 4), memory.getUint8(address + 6),
        i === 0 ? (this.leadPilot === 2 ? skins.jade.tint : skins[this.skin]?.tint) : null);
    }
  }

  drawSprite(atlas, frame, x, y, tint) {
    const { memory } = this.game;
    const source = atlas + frame * 4096;
    for (let row = 0; row < 32; row++) {
      const line = (y + row) * 256 + x;
      for (let column = 0; column < 32; column++) {
        const pixel = memory.getUint32(source + (row * 32 + column) * 4, true);
        if (pixel) this.pixels[line + column] = tint ? tintPixel(pixel, tint) : pixel;
      }
    }
  }

  blink(index) {
    const ticks = this.protection?.[index] ?? 0;
    return ticks > 0 && (ticks & 8) !== 0;
  }

  draw() {
    const { canvas, context, game } = this;
    if (game.title) {
      const version = game.spriteVersion;
      if (this.activeTitle !== version) {
        canvas.width = 1280;
        canvas.height = 1024;
        context.putImageData(this.titleFrames[version] ??= this.makeTitle(version), 0, 0);
        this.activeTitle = version;
      }
      return;
    }
    if (canvas.width !== 256) {
      canvas.width = canvas.height = 256;
    }
    this.activeTitle = null;
    const { memory, symbols } = game;
    this.drawTilemap(symbols.TILEMAP0, false, memory.getUint8(symbols.TM0XOFFSET),
      memory.getUint8(symbols.TM0YOFFSET));
    if (this.wingman && !memory.getUint8(symbols.HIDESHADOW)) {
      const atlas = game.spriteVersion ? symbols.SPRITETILES2 : symbols.SPRITETILES;
      this.drawSprite(atlas, 12, this.wingman.screenX + 3, this.wingman.shadowY, null);
    }
    this.drawSprites();
    if (this.wingman && !this.blink(1)) {
      this.drawSprite(symbols.SPRITETILES2, this.wingman.frame, this.wingman.screenX,
        this.wingman.screenY, skins.jade.tint);
    }
    this.drawTilemap(symbols.TILEMAP1, true, 0, 0);
    for (let i = 0; i < this.framePixels.length; i++) {
      this.framePixels[i] = rgba(this.pixels[i]);
    }
    context.putImageData(this.frame, 0, 0);
    this.particles?.draw(context);
    if (this.ghost) {
      const [x, y] = this.ghost;
      context.globalAlpha = 0.55;
      context.strokeStyle = "#85e4ff";
      context.beginPath();
      context.moveTo(x + 9, y + 21);
      context.lineTo(x + 25, y + 13);
      context.lineTo(x + 13, y + 11);
      context.closePath();
      context.stroke();
      context.globalAlpha = 1;
    }
    if (this.aimGuide) {
      const sprite = symbols.SPRITES;
      const x = memory.getUint8(sprite + 4) + 26;
      const y = memory.getUint8(sprite + 6) + 7;
      context.fillStyle = "#8cefff91";
      for (let dx = 6; x + dx < 243 && y - dx / 2 > 8; dx += 8) {
        context.fillRect(x + dx, y - dx / 2, 2, 1);
      }
    }
    if (this.rescue?.pod) {
      const {x, y} = this.rescue;
      context.fillStyle = "#0d6476";
      context.fillRect(x - 7, y - 6, 14, 12);
      context.fillStyle = "#baffed";
      context.fillRect(x - 4, y - 1, 8, 2);
      context.fillRect(x - 1, y - 4, 2, 8);
    } else if (this.rescue) {
      const { address } = this.rescue;
      const x = memory.getUint8(address + 4);
      const y = memory.getUint8(address + 6);
      context.fillStyle = "#138d91";
      context.fillRect(x + 3, y + 12, 27, 9);
      context.fillRect(x + 10, y + 7, 11, 20);
      context.fillStyle = "#aaffdc";
      context.fillRect(x + 13, y + 13, 8, 6);
      context.fillStyle = "#effffb";
      context.font = "7px monospace";
      context.fillText("RESCUE", x + 1, y + 5);
    }
    if (this.wingman || this.leadPilot === 2) {
      context.fillStyle = "#c5ffe1";
      context.font = "8px monospace";
      const sprite = symbols.SPRITES;
      const x = this.wingman?.screenX ?? memory.getUint8(sprite + 4);
      const y = this.wingman?.screenY ?? memory.getUint8(sprite + 6);
      context.fillText("P2", x + 9, y + 3);
    }
  }
}

function rgba(pixel) {
  return 0xff000000 | ((pixel & 0xff) << 16) | (pixel & 0xff00) | ((pixel >>> 16) & 0xff);
}

function tintPixel(pixel, [red, green, blue]) {
  const light = Math.max((pixel >>> 16) & 255, (pixel >>> 8) & 255, pixel & 255);
  return ((red * light / 255) << 16) | ((green * light / 255) << 8) | (blue * light / 255);
}
