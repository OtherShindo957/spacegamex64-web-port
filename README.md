# Space Game for x64 · Web Port

A browser port of Inkbox's x86-64 UEFI game. It uses the original graphics, map, enemy patterns, collision and fuel systems. The browser runs the gameplay macros in JavaScript at 128 ticks per second and renders the original tile and sprite layers on Canvas.

## Standalone download

Open [Space-Game-Standalone.html](Space-Game-Standalone.html) on GitHub, select **Download raw file**, then open the downloaded HTML in your browser. Gameplay works offline. The soundtrack streams from jsDelivr when you're online.

## Play locally

With Python 3 installed, run this from the repository root, then open [localhost:8000](http://localhost:8000/) in a modern browser.

```sh
python3 -m http.server 8000 --directory docs
```

- **Title screen** · Left or right switches ship graphics. Space, Z or Enter starts.
- **Flight** · Use WASD or the arrow keys. Hold Space or Z to fire.
- **Touch** · Use the on-screen direction pad and Fire button.
- **Pause and retry** · Press P or Escape to pause, and R to retry. You can return to the title from the pause or results screen.
- **Arcade scoring** · Earn 10 points per map column, 100 per enemy destroyed, and 1,000 for defeating the boss. Your best score is saved in this browser.
- **Campaign** · Finish Original Mission to unlock Orbital Ambush, then survive the ambush to reach Foundry Run. Advance from the results screen to carry your score into the next level.
- **Practice** · Jump to either new level or to the opening flyover, space combat, second flyover, or original boss. Half speed and unlimited fuel are optional. Practice leaves your arcade best alone.
- **Audio** · Each campaign level plays one of the three supplied RandomMusic tracks. The Music and Sound buttons control the soundtrack and effects separately.

- **Level select** · Pick any campaign mission or an original checkpoint in Practice. Both boss battles display their remaining hull.
- **Local co-op** · Select its own mode on the title screen. Player 1 flies with WASD and fires with Z or Space. Player 2 steers with the arrows and fires with Right Shift or /. Each pilot has their own fuel and can take hits. The surviving pilot continues the run with their existing controls. Co-op has its own local best score.
- **Settings** · Choose a ship skin, switch touch steering between D-pad and joystick, and toggle particles or the debug overlay. F3 also toggles the overlay.
- **Compressed downloads** · The game program and graphics ship as gzip-compressed binary files. Browsers that support Opus load the smaller soundtrack, with MP3 as a fallback.

## Lives

Start each run with three lives per pilot. A crash or running dry costs a life and briefly protects the respawning ship. Lives carry forward between missions. In co-op, a pilot who runs out can still receive one life from a rescue pod. The run ends when every pilot is out. Flight Tutorial and the Boss Rush guide are safe training modes.

## Training and challenge modes

- **Flight tutorial** · Practice steering, descending, climbing, and firing in a safe area. Follow the four prompts above the game.
- **Boss Rush** · Defeat two bosses in order. The original has six hull points at altitude 0. The Foundry boss has eight at altitude 1. Hold fire when your altitude matches and keep the shot path through the boss. The interactive **How to beat Boss Rush** mode shows your target altitude and aiming guide, with unlimited fuel and no collision deaths.
- **Co-op Rescue** · When one pilot is down, the survivor can shoot the teal rescue carrier and fly through its pod to revive their partner with half a tank. Each mission allows one successful rescue.
- **Endless Survival** · Fight increasingly dense formations, refuel by shooting tanks and chase a separate local best. Waves continue until you lose the ship or run out of fuel.
- **Personal-best ghost** · Enable it in Settings to see a trace of a saved solo Arcade run. Play a new or matching personal best after this update to create one. Settings also cover aim guidance and independent music and effects volume.

## GitHub Pages

In the repository's **Settings → Pages**, select **Deploy from a branch**, then select **main** and **/docs**. The game uses relative URLs so it also runs under a repository subpath.

## Bunny.net

Deploy the contents of `docs/` as a static site. This is the complete web build and includes `index.html`, the JavaScript and CSS, and the game data. It runs as-is from the site root or a subdirectory.

- **Bunny Sites CLI** · Set the deploy directory to `docs`. This folder already contains the built game.
- **Existing Bunny Storage + Pull Zone** · Upload the contents of `docs/` to the site folder, then open `index.html` through the Pull Zone or configure it as the default document. Keep the files together so their relative URLs resolve.
- If configuring headers manually, serve `.js` as JavaScript and `memory.bin` and `program.bin` as opaque binary files. The browser decompresses that asset itself, so don't set `Content-Encoding: gzip` merely because the stored bytes are gzipped.

## Rebuild

```sh
python3 tools/build.py
```

This regenerates the program and graphics bundle in `docs/` directly from the assembly and compressed graphics includes. The browser host handles timing, keyboard and touch input, and fullscreen. UEFI firmware and multiprocessor video output are replaced by Canvas rendering. See [the original README](README.uefi.md) for firmware build instructions.

The original project is credited to Inkbox and licensed under [GPLv3](COPYING). The browser port is distributed under the same license.
