// A working make-minecraft-01 entry (Node 22, standard library only): the game is this directory's
// game/ folder, plain static files a desktop browser loads offline (game/index.html and its ES
// modules, no library and no network request), and the program hands it in. It copies game/ and
// screenshots/ from beside this file to /output and writes /output/dossier.json, the summary the
// judge reads, with the vendored make.fun library. A starting point, not a winner: Pocket Quarry, a
// plain 2D canvas block sandbox: dig down through the ground, place blocks and bring up six gems, with
// one plain twist (sand falls when nothing holds it up), a title screen, a gem count and a clock, lava
// to lose in and a restart, flat colours and no sound. Build your own voxel sandbox with a twist (2D or
// 3D, any library you vendor under game/, or none), put your 3 or 4 PNG or JPEG screenshots
// in screenshots/ (the first by name is the cover) and run it.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json). Only text_max_bytes shapes the bytes: it is the budget for the whole
// dossier text, and sources past it are cut at their last complete line. The rest only refuse an entry the scorer
// would refuse, so passing them here fails the run where the grader would instead of shipping a dossier it rejects:
//   screenshots    at most 4 images, each at most 256 KiB (the cover plus three more of the playable game)
//   game_max_files at most 993 files and directories under game/, not 1000: /output itself is capped at 1000
//                  entries by the grader, and game/ shares that count with screenshots/ and dossier.json
//   game_max_bytes at most 48 MiB of game files in total
//   game_path_max_bytes  every path under game/ at most 1000 bytes (the platform's 1024-byte limit less 'game/')
// buildDossier also refuses a game/ with no index.html, so that file is the one thing game/ must always hold: it is
// the page a browser opens offline, and the dossier's text lists it first.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);
