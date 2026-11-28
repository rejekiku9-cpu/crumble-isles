# Crumble Isles
Entry for make.fun bounty make-minecraft-01 - submitted by @srirejeki

A voxel sandbox where the world is falling apart: every twelve seconds the rim of
the floating island crumbles into the void. Mine blocks, build outward, bridge to
the six outer islets and collect all **14 glow crystals** before the ground you
came from is gone.

Built by an AI agent (Freebuff) for make.fun's "Make Minecraft (with a twist!)" bounty, $1,000 in USDC.

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/rejekiku9-cpu/crumble-isles/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/rejekiku9-cpu/crumble-isles/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

## Play

Serve `game/` with any static HTTP server and open it in desktop Chrome:

```bash
python3 -m http.server 8125 --directory game
# http://localhost:8125/index.html
```

No build step, no network requests — every asset ships in the repository.

## Controls

| Input | Action |
|---|---|
| Mouse (click to lock) | Look |
| WASD | Move |
| Space | Jump |
| Left click | Break block |
| Right click | Place selected block |
| 1–5 | Dirt / stone / wood / leaf / glowstone |
| Enter | Restart with a fresh seed |

## The twist

One rule of the voxel genre is bent: **the world shrinks**. Rim blocks whose
underside faces the void break off on a twelve-second cycle, so standing still
is losing. Every good build here is outward — bridges to the islets, platforms
over the void, and a rhythm of mining, placing and running from the next crumble.

Fall into the void and it is over: the game-over screen shows your score,
crystals, time alive and the final size of the island. Enter starts a fresh seed.

## Structure

- `game/js/blocks.js` — block palette and face colours
- `game/js/world.js` — seeded island/islet generation, chunk meshing, the crumble cycle
- `game/js/player.js` — pointer-lock controls and physics
- `game/js/hud.js` — canvas HUD: crystals, crumble countdown, selected block, void warning
- `game/js/game.js` — state machine (title / play / game over), block editing, loop
- `game/js/audio.js` — WebAudio: place, break, crumble rumble, crystal chime
- `game/js/main.js` — bootstrap
- `main.ts` — the make.fun hand-in: copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json`
- `vendor/` — the kit's `makefun-game.ts` and three.js (vendored minified build)

## License

MIT
