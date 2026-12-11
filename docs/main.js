import { FlightSession, practiceSections } from "./session.js?v=campaign-1";
import { FlightMusic } from "./music.js?v=campaign-1";
import { FlightSound } from "./sound.js";
import { GameDisplay } from "./render.js?v=campaign-1";

const gamePage = document.querySelector("main");
const canvas = document.querySelector("#screen");
const status = document.querySelector("#status");
const instructions = document.querySelector("#instructions");
const sound = new FlightSound();
const mute = document.querySelector("#mute");
const play = document.querySelector("#play");
const practice = document.querySelector("#practice");
const settings = document.querySelector("#practice-settings");
const pause = document.querySelector("#pause");
const overlay = document.querySelector("#flight-overlay");
const result = document.querySelector("#flight-result");
const resultScore = document.querySelector("#result-score");
const continueFlight = document.querySelector("#continue-flight");
const returnTitle = document.querySelector("#return-title");
const score = document.querySelector("#score");
const scoreBox = document.querySelector("#score-box");
const best = document.querySelector("#best");
const objective = document.querySelector("#objective");
const flightMode = document.querySelector("#flight-mode");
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
  if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return;
  const control = keyMap[event.code];
  if (!control || (event.target instanceof HTMLButtonElement &&
      (event.code === "Space" || event.code === "Enter"))) return;
  event.preventDefault();
  sound.unlock();
  keyboard.add(event.code);
  if (!event.repeat) pending.add(control);
});
window.addEventListener("keyup", event => keyboard.delete(event.code));

for (const button of document.querySelectorAll("[data-control]")) {
  button.addEventListener("pointerdown", event => {
    event.preventDefault();
    sound.unlock();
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

function showMute() {
  mute.textContent = sound.muted ? "Sound off" : "Sound on";
  mute.setAttribute("aria-pressed", String(sound.muted));
}
showMute();
mute.addEventListener("click", () => {
  sound.toggle();
  showMute();
  mute.blur();
});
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
  const session = new FlightSession(program, initialMemory, event => sound.play(event));
  const display = new GameDisplay(canvas, session.game);
  let lastTime;
  let elapsed = 0;
  let paused = false;
  let previousView;
  let needsDraw = true;
  const music = new FlightMusic();
  const musicButton = document.querySelector("#music");

  function syncMusic() {
    musicButton.textContent = music.enabled ? "Music on" : "Music off";
    musicButton.setAttribute("aria-pressed", String(music.enabled));
    music.update(session.level.track, session.phase === "flight" && !paused);
  }
  musicButton.addEventListener("click", () => {
    music.toggle();
    syncMusic();
    musicButton.blur();
  });
  syncMusic();
  let lastScore;
  let lastBest;
  let lastObjective;
  const tick = 1000 / 128;

  for (const [key, section] of Object.entries(practiceSections)) {
    settings.elements.section.add(new Option(section.label, key));
  }

  function syncView() {
    const title = session.mode === "title";
    const finished = session.phase === "crashed" || session.phase === "cleared";
    const view = `${session.mode}:${session.levelIndex}:${session.section}:${session.phase}:${paused}:${session.slow}`;
    if (view !== previousView) {
      play.hidden = practice.hidden = !title;
      pause.hidden = restart.hidden = title;
      pause.disabled = finished;
      pause.textContent = paused ? "Resume" : "Pause";
      overlay.hidden = !paused && !finished;
      result.textContent = paused ? "Paused" : session.phase === "cleared"
        ? session.mode === "arcade" && !session.hasNextLevel ? "Campaign cleared" : "Level cleared"
        : "Ship lost";
      resultScore.hidden = paused || session.mode !== "arcade";
      resultScore.textContent = `Final score ${session.score.toLocaleString()}`;
      continueFlight.textContent = paused ? "Resume flight" : finished && session.phase === "cleared" && session.hasNextLevel
        ? "Next level" : "Fly again";
      scoreBox.hidden = session.mode === "practice";
      flightMode.textContent = session.mode === "practice"
        ? `Practice · ${practiceSections[session.section].label}${session.slow ? " · Half speed" : ""}`
        : title ? "Arcade" : `Arcade · ${session.level.label}`;
      instructions.innerHTML = title
        ? "<span><kbd>←</kbd> <kbd>→</kbd> Change ship</span><span><kbd>Space</kbd> Start</span>"
        : "<span><kbd>WASD</kbd> / <kbd>↑↓←→</kbd> Fly</span><span><kbd>Space</kbd> / <kbd>Z</kbd> Fire</span><span><kbd>P</kbd> Pause</span><span><kbd>R</kbd> Retry</span>";
      if (!title) settings.hidden = true;
      practice.setAttribute("aria-expanded", String(!settings.hidden));
      previousView = view;
      syncMusic();
    }
    const goal = session.objective;
    if (goal !== lastObjective) {
      objective.hidden = !goal;
      objective.textContent = goal;
      lastObjective = goal;
    }
    if (lastScore !== session.score) {
      score.textContent = session.score.toLocaleString();
      lastScore = session.score;
    }
    if (lastBest !== session.best) {
      best.textContent = session.best.toLocaleString();
      lastBest = session.best;
    }
  }

  function resetInput() {
    lastTime = undefined;
    elapsed = 0;
    clearInput();
  }

  function changeFlight(action) {
    action();
    display.game = session.game;
    needsDraw = true;
    paused = false;
    resetInput();
    syncView();
  }

  function togglePause() {
    if (session.phase !== "flight") return;
    paused = !paused;
    resetInput();
    syncView();
  }

  play.disabled = practice.disabled = false;
  play.addEventListener("click", () => {
    sound.unlock();
    changeFlight(() => session.begin("arcade"));
    play.blur();
  });
  practice.addEventListener("click", () => {
    settings.hidden = !settings.hidden;
    practice.setAttribute("aria-expanded", String(!settings.hidden));
    if (!settings.hidden) settings.elements.section.focus();
  });
  settings.addEventListener("submit", event => {
    event.preventDefault();
    sound.unlock();
    const { section, slow, unlimited } = settings.elements;
    changeFlight(() => session.begin("practice", section.value, slow.checked, unlimited.checked));
  });
  pause.addEventListener("click", () => { togglePause(); pause.blur(); });
  restart.addEventListener("click", () => {
    sound.unlock();
    changeFlight(() => session.retry());
    restart.blur();
  });
  continueFlight.addEventListener("click", () => {
    sound.unlock();
    if (paused) togglePause();
    else if (session.phase === "cleared" && session.hasNextLevel) changeFlight(() => session.nextLevel());
    else changeFlight(() => session.retry());
    continueFlight.blur();
  });
  returnTitle.addEventListener("click", () => changeFlight(() => session.title()));

  window.addEventListener("keydown", event => {
    if (event.repeat || session.mode === "title") return;
    if (event.code === "KeyP" || event.code === "Escape") {
      if (event.code === "Escape" && document.fullscreenElement) return;
      event.preventDefault();
      togglePause();
    }
    if (event.code === "KeyR") {
      event.preventDefault();
      changeFlight(() => session.retry());
    }
  });

  function suspendFlight() {
    if (session.phase === "flight" && !paused) togglePause();
    else resetInput();
  }

  window.addEventListener("blur", suspendFlight);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) suspendFlight();
    else resetInput();
  });

  function frame(now) {
    try {
      const activeTick = session.mode === "practice" && session.slow ? tick * 2 : tick;
      if (!paused && (session.phase === "title" || session.phase === "flight")) elapsed += Math.min(now - (lastTime ?? now), 64);
      lastTime = now;
      if (elapsed >= activeTick && (session.phase === "title" || session.phase === "flight")) {
        needsDraw = true;
        const keys = Object.fromEntries([
          ...[...keyboard].map(key => keyMap[key]), ...touches.values(), ...pending,
        ].map(control => [control, true]));
        pending.clear();
        while (elapsed >= activeTick) {
          session.step(keys);
          elapsed -= activeTick;
        }
      }
      display.game = session.game;
      syncView();
      if (needsDraw) {
        display.draw();
        needsDraw = false;
      }
      requestAnimationFrame(frame);
    } catch (error) {
      showError(error);
    }
  }

  status.hidden = true;
  requestAnimationFrame(frame);
}

start().catch(showError);
