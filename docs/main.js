import { SpaceGame } from "./engine.js";
import { GameDisplay } from "./render.js";

const gamePage = document.querySelector("main");
const canvas = document.querySelector("#screen");
const status = document.querySelector("#status");
const instructions = document.querySelector("#instructions");
const restart = document.querySelector("#restart");
const fullscreen = document.querySelector("#fullscreen");
const keyMap = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  Space: "fire", KeyZ: "fire", Enter: "fire",
};
const keyboard = new Set();
const touches = new Map();
const pending = new Set();

window.addEventListener("keydown", event => {
  const control = keyMap[event.code];
  if (!control || (event.target instanceof HTMLButtonElement &&
      (event.code === "Space" || event.code === "Enter"))) return;
  event.preventDefault();
  keyboard.add(event.code);
  if (!event.repeat) pending.add(control);
});
window.addEventListener("keyup", event => keyboard.delete(event.code));

for (const button of document.querySelectorAll("[data-control]")) {
  button.addEventListener("pointerdown", event => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    touches.set(event.pointerId, button.dataset.control);
    pending.add(button.dataset.control);
  });
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
    button.addEventListener(event, pointer => touches.delete(pointer.pointerId));
  }
}

function clearInput() {
  keyboard.clear();
  touches.clear();
  pending.clear();
}

window.addEventListener("blur", clearInput);
fullscreen.hidden = typeof gamePage.requestFullscreen !== "function";
fullscreen.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await gamePage.requestFullscreen();
  } catch (error) {
    // Keep the embedded game available if the browser denies fullscreen.
    console.warn("Fullscreen unavailable", error);
  }
  fullscreen.blur();
});

async function fetchFile(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path} (HTTP ${response.status}).`);
  return response;
}

function showError(error) {
  status.hidden = false;
  status.textContent = `Game stopped. ${error.message}`;
  console.error(error);
}

async function start() {
  const [programFile, memoryFile] = await Promise.all([
    fetchFile("./program.json"), fetchFile("./memory.bin"),
  ]);
  const [program, initialMemory] = await Promise.all([
    programFile.json(),
    new Response(memoryFile.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(),
  ]);
  let game = new SpaceGame(program, initialMemory.slice(0));
  const display = new GameDisplay(canvas, game);
  let lastTime;
  let elapsed = 0;
  let previousScreen;
  const tick = 1000 / 128; // The original UEFI game runs 128 logic ticks per second.

  restart.disabled = false;
  restart.addEventListener("click", () => {
    game = new SpaceGame(program, initialMemory.slice(0));
    display.game = game;
    clearInput();
    restart.blur();
  });

  document.addEventListener("visibilitychange", () => {
    lastTime = undefined;
    elapsed = 0;
    clearInput();
  });

  function frame(now) {
    try {
      elapsed += Math.min(now - (lastTime ?? now), 64);
      lastTime = now;
      if (elapsed >= tick) {
        const keys = Object.fromEntries([
          ...[...keyboard].map(key => keyMap[key]), ...touches.values(), ...pending,
        ].map(control => [control, true]));
        pending.clear();
        while (elapsed >= tick) {
          game.step(keys);
          elapsed -= tick;
        }
      }
      if (game.title !== previousScreen) {
        instructions.innerHTML = game.title
          ? "<span><kbd>←</kbd> <kbd>→</kbd> Change ship</span><span><kbd>Space</kbd> Start</span>"
          : "<span><kbd>WASD</kbd> / <kbd>↑↓←→</kbd> Fly</span><span><kbd>Space</kbd> / <kbd>Z</kbd> Fire</span>";
        previousScreen = game.title;
      }
      display.draw();
      requestAnimationFrame(frame);
    } catch (error) {
      showError(error);
    }
  }

  status.hidden = true;
  requestAnimationFrame(frame);
}

start().catch(showError);
