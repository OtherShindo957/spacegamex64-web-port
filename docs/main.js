import { FlightParticles, skins } from "./visuals.js?v=flight-deck-1";
import { FlightSession, practiceSections } from "./session.js?v=mission-menu-1";
import { FlightMusic } from "./music.js?v=rescue-1";
import { FlightSound } from "./sound.js?v=rescue-1";
import { GameDisplay } from "./render.js?v=mission-menu-1";

const gamePage = document.querySelector("main");
const cabinet = document.querySelector("#cabinet");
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
const mainMenu = document.querySelector("#main-menu");
const livesStatus = document.querySelector("#lives");
const pilotStatus = document.querySelector("#pilot-status");
const objective = document.querySelector("#objective");
const flightMode = document.querySelector("#flight-mode");
const restart = document.querySelector("#restart");
const fullscreen = document.querySelector("#fullscreen");
const keyMap = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  Space: "fire", KeyZ: "fire", Enter: "fire",
};
const coop = document.querySelector("#coop");
const coopKeys = {
  ArrowUp: "p2up", ArrowDown: "p2down", ArrowLeft: "p2left", ArrowRight: "p2right", ShiftRight: "p2fire", Slash: "p2fire",
};
let coOpActive = false;
const controlFor = code => (coOpActive && coopKeys[code]) || keyMap[code];
const keyboard = new Set();
const touches = new Map();
const pending = new Set();

window.addEventListener("keydown", event => {
  if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return;
  const control = controlFor(event.code);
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

const joystick = document.querySelector("#joystick");
const knob = document.querySelector("#joystick-knob");
const steering = new Set();
let steeringPointer = null;

function resetSteering() {
  steering.clear();
  steeringPointer = null;
  knob.style.transform = "";
}

function moveStick(event) {
  if (event.pointerId !== steeringPointer) return;
  const rect = joystick.getBoundingClientRect();
  const x = event.clientX - rect.left - rect.width / 2;
  const y = event.clientY - rect.top - rect.height / 2;
  const radius = rect.width / 3;
  const scale = Math.min(1, radius / (Math.hypot(x, y) || 1));
  knob.style.transform = `translate(${x * scale}px, ${y * scale}px)`;
  steering.clear();
  if (Math.abs(x) > 10) steering.add(x < 0 ? "left" : "right");
  if (Math.abs(y) > 10) steering.add(y < 0 ? "up" : "down");
}

joystick.addEventListener("pointerdown", event => {
  if (steeringPointer !== null) return;
  event.preventDefault();
  steeringPointer = event.pointerId;
  joystick.setPointerCapture(event.pointerId);
  moveStick(event);
});
joystick.addEventListener("pointermove", moveStick);
for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
  joystick.addEventListener(event, pointer => {
    if (steeringPointer === pointer.pointerId) resetSteering();
  });
}

function clearInput() {
  keyboard.clear();
  touches.clear();
  pending.clear();
  resetSteering();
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
    fetchFile("./program.bin?v=flight-deck-1"), fetchFile("./memory.bin"),
  ]);
  const [program, initialMemory] = await Promise.all([
    new Response(programFile.body.pipeThrough(new DecompressionStream("gzip"))).json(),
    new Response(memoryFile.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(),
  ]);
  const particles = new FlightParticles();
  const session = new FlightSession(program, initialMemory, (event, x, y) => {
    sound.play(event);
    particles.emit(event, x, y);
  });
  const display = new GameDisplay(canvas, session.game);
  display.particles = particles;
  const options = document.querySelector("#options");
  const preferences = document.querySelector("#preferences");
  const skinPicker = document.querySelector("#skin");
  const touchPicker = document.querySelector("#touch-style");
  const effects = document.querySelector("#effects");
  const debug = document.querySelector("#debug");
  const ghost = document.querySelector("#ghost");
  const aim = document.querySelector("#aim-guide");
  const musicVolume = document.querySelector("#music-volume");
  const effectsVolume = document.querySelector("#effects-volume");
  const modeButtons = ["tutorial", "survival", "rush", "boss-guide"].map(id => document.getElementById(id));
  const debugHud = document.querySelector("#debug-hud");
  const bossHud = document.querySelector("#boss-hud");
  const bossHealth = document.querySelector("#boss-health");
  let lastHealth;
  let lastPilotStatus;
  let lastLives;
  let debugTime = 0;
  let debugFrames = 0;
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
    music.update(session.bossMode && session.levelIndex ? 3 : session.level.track, session.phase === "flight" && !paused);
  }
  musicButton.addEventListener("click", () => {
    music.toggle();
    syncMusic();
    musicButton.blur();
  });
  syncMusic();

  for (const [id, skin] of Object.entries(skins)) skinPicker.add(new Option(skin.name, id));
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("spacegame.settings") ?? "{}") ?? {}; } catch {}
  skinPicker.value = Object.hasOwn(skins, saved.skin) ? saved.skin : "classic";
  touchPicker.value = saved.touch === "stick" ? "stick" : "pad";
  effects.checked = saved.particles !== false;
  debug.checked = saved.debug === true;
  ghost.checked = saved.ghost === true;
  aim.checked = saved.aim === true;
  musicVolume.value = Number.isFinite(saved.musicVolume) ? saved.musicVolume : 35;
  effectsVolume.value = Number.isFinite(saved.effectsVolume) ? saved.effectsVolume : 100;

  function applySettings(persist) {
    display.skin = skinPicker.value;
    music.volume = music.audio.volume = Number(musicVolume.value) / 100;
    sound.volume = Number(effectsVolume.value) / 100;
    gamePage.dataset.skin = skinPicker.value;
    joystick.hidden = touchPicker.value !== "stick";
    document.querySelector(".direction-pad").hidden = !joystick.hidden;
    particles.enabled = effects.checked;
    if (!particles.enabled) particles.items.length = 0;
    debugHud.hidden = !debug.checked;
    needsDraw = true;
    if (persist) {
      try {
        localStorage.setItem("spacegame.settings", JSON.stringify({
          skin: skinPicker.value, touch: touchPicker.value, particles: effects.checked, debug: debug.checked,
          ghost: ghost.checked, aim: aim.checked, musicVolume: Number(musicVolume.value), effectsVolume: Number(effectsVolume.value),
        }));
      } catch {}
    }
  }
  applySettings(false);
  preferences.addEventListener("change", () => {
    clearInput();
    applySettings(true);
  });
  options.addEventListener("click", () => {
    preferences.hidden = !preferences.hidden;
    options.setAttribute("aria-expanded", String(!preferences.hidden));
    if (!preferences.hidden && session.phase === "flight" && !paused) togglePause();
    options.blur();
  });
  let lastScore;
  let lastBest;
  let lastObjective;
  const tick = 1000 / 128;

  for (const [key, section] of Object.entries(practiceSections)) {
    settings.elements.section.add(new Option(section.label, key));
  }

  for (const key of ["launch", "orbital", "foundry"]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = key === "launch" ? "Original Mission" : practiceSections[key].label;
    button.addEventListener("click", () => {
      settings.elements.section.value = key;
      settings.elements.section.focus();
    });
    document.querySelector("#mission-buttons").append(button);
  }

  let wasTitle = true;

  function syncView() {
    const title = session.mode === "title";
    const finished = session.phase === "crashed" || session.phase === "cleared";
    const view = `${session.mode}:${session.levelIndex}:${session.section}:${session.phase}:${paused}:${session.slow}`;
    if (view !== previousView) {
      mainMenu.hidden = !title;
      coOpActive = session.mode === "coop";
      gamePage.classList.toggle("on-title", title);
      pause.hidden = restart.hidden = title;
      pause.disabled = finished;
      pause.textContent = paused ? "Resume" : "Pause";
      overlay.hidden = !paused && !finished;
      result.textContent = paused ? "Paused" : session.phase === "cleared"
        ? session.mode === "tutorial" ? "Flight training complete"
          : session.ranked && !session.hasNextLevel ? "Campaign cleared" : "Level cleared"
        : "Game over";
      resultScore.hidden = paused || !session.ranked;
      resultScore.textContent = `Final score ${session.score.toLocaleString()}`;
      continueFlight.textContent = paused ? "Resume flight"
        : session.phase === "cleared" && session.mode === "tutorial" ? "Play arcade"
        : session.phase === "cleared" && session.mode === "boss-guide" && !session.hasNextLevel ? "Start Boss Rush"
        : session.phase === "cleared" && session.hasNextLevel ? "Next level" : "Fly again";
      scoreBox.hidden = title || !session.ranked;
      flightMode.textContent = session.mode === "practice"
        ? `Practice · ${practiceSections[session.section].label}${session.slow ? " · Half speed" : ""}`
        : title ? "Arcade" : {
          tutorial: "Flight tutorial",
          survival: "Endless Survival",
          rush: "Boss Rush",
          "boss-guide": "Boss Rush tutorial",
        }[session.mode] ?? `${coOpActive ? "Local co-op" : "Arcade"} · ${session.level.label}`;
      instructions.innerHTML = title
        ? "<span><kbd>←</kbd> <kbd>→</kbd> Change ship</span><span><kbd>Space</kbd> Start</span>"
        : coOpActive ? "<span>P1 <kbd>WASD</kbd> + <kbd>Z</kbd></span><span>P2 <kbd>↑↓←→</kbd> + <kbd>Right Shift</kbd> / <kbd>/</kbd></span><span><kbd>P</kbd> Pause</span>"
        : "<span><kbd>WASD</kbd> / <kbd>↑↓←→</kbd> Fly</span><span><kbd>Space</kbd> / <kbd>Z</kbd> Fire</span><span><kbd>P</kbd> Pause</span><span><kbd>R</kbd> Retry</span>";
      if (!title) settings.hidden = true;
      practice.setAttribute("aria-expanded", String(!settings.hidden));
      previousView = view;
      if (wasTitle !== title) {
        if (title) {
          document.querySelector("#more-modes").open = false;
          play.focus();
          gamePage.scrollIntoView({block: "start"});
        } else {
          preferences.hidden = true;
          options.setAttribute("aria-expanded", "false");
          cabinet.focus({preventScroll: true});
          if (cabinet.getBoundingClientRect().bottom > window.innerHeight ||
              cabinet.getBoundingClientRect().top < 0) {
            cabinet.scrollIntoView({block: "center"});
          }
        }
        wasTitle = title;
      }
      syncMusic();
    }
    const pilots = coOpActive
      ? session.pilotAlive.map((alive, i) => `P${i + 1} ${alive ? "active" : "down"}`).join(" · ")
      : "";
    if (pilots !== lastPilotStatus) {
      pilotStatus.hidden = !pilots;
      pilotStatus.textContent = pilots;
      lastPilotStatus = pilots;
    }
    const showLives = !title && session.mode !== "tutorial" && session.mode !== "boss-guide";
    const count = !showLives ? "" : coOpActive
      ? `Lives · P1 ${session.lives[0]} / P2 ${session.lives[1]}`
      : `Lives · ${session.lives[0]}`;
    if (count !== lastLives) {
      livesStatus.hidden = !count;
      livesStatus.textContent = count;
      lastLives = count;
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
    const health = session.bossHealth;
    if (lastHealth !== health) {
      bossHud.hidden = !health;
      bossHealth.max = session.bossMode && session.levelIndex ? 8 : 6;
      bossHealth.value = health;
      lastHealth = health;
    }
    if (lastBest !== session.bestScore) {
      best.textContent = session.bestScore.toLocaleString();
      lastBest = session.bestScore;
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
    particles.items.length = 0;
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

  play.disabled = practice.disabled = coop.disabled = false;
  for (const button of modeButtons) {
    button.disabled = false;
    button.addEventListener("click", () => {
      sound.unlock();
      changeFlight(() => session.begin(button.id));
      button.blur();
    });
  }
  coop.addEventListener("click", () => {
    sound.unlock();
    changeFlight(() => session.begin("coop"));
    coop.blur();
  });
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
    else if (session.phase === "cleared" && session.mode === "tutorial") changeFlight(() => session.begin("arcade"));
    else if (session.phase === "cleared" && session.hasNextLevel) changeFlight(() => session.nextLevel());
    else if (session.phase === "cleared" && session.mode === "boss-guide") changeFlight(() => session.begin("rush"));
    else changeFlight(() => session.retry());
    continueFlight.blur();
  });
  returnTitle.addEventListener("click", () => changeFlight(() => session.title()));

  window.addEventListener("keydown", event => {
    if (event.repeat) return;
    if (event.code === "F3") {
      event.preventDefault();
      debug.checked = !debug.checked;
      applySettings(true);
      return;
    }
    if (session.mode === "title") return;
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
          ...[...keyboard].map(controlFor), ...touches.values(), ...steering, ...pending,
        ].map(control => [control, true]));
        pending.clear();
        while (elapsed >= activeTick) {
          session.step(keys);
          particles.step();
          elapsed -= activeTick;
        }
      }
      display.game = session.game;
      display.wingman = session.wingman;
      display.leadPilot = session.leadPilot;
      display.protection = session.protection;
      display.ghost = ghost.checked && session.mode === "arcade" ? session.ghost.position(session.levelIndex) : null;
      display.aimGuide = session.mode !== "title" && (aim.checked || session.mode === "boss-guide");
      display.rescue = session.rescue;
      syncView();
      if (debug.checked) {
        debugFrames += Number(needsDraw);
        if (!debugTime) debugTime = now;
        if (now - debugTime >= 500) {
          const { memory, symbols } = session.game;
          const fps = Math.round(debugFrames * 1000 / (now - debugTime));
          debugHud.textContent = `${fps} renders/s · Column ${memory.getUint8(symbols.COLUMNTICK)} · Alt ${memory.getUint8(symbols.SHIPALT)} · Fuel ${memory.getUint8(symbols.SHIPFUEL)}`;
          debugTime = now;
          debugFrames = 0;
        }
      }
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
