// main.ts — the hand-in for Crumble Isles.
//
// The entry is this repository's game/ folder: plain static files a desktop
// browser can open offline (game/index.html plus its ES modules and the
// vendored three.min.js), with no build step and no network request. This
// program does the hand-in: it copies game/ and screenshots/ next to this file
// into the output directory, then writes the dossier the judge reads, built by
// the vendored make.fun library.
//
// /output is the grader's path; MAKEFUN_OUTPUT_DIR stands in for it locally:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// To play it locally, serve game/ on http://localhost:8080 with `node serve.ts`
// (or any static server) and open that URL in a desktop browser.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// 1. Lay out the entry: the game first (it is the entry), then the screenshots.
mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });

mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// 2. Write the dossier. The caps below are the scorer's own limits: only
// text_max_bytes trims the dossier text, while the rest refuse an entry the
// scorer would refuse rather than shipping one that gets rejected.
//   screenshots         at most 4 images, each at most 256 KiB
//   game_max_files      993 entries under game/, leaving room under /output's 1000
//   game_max_bytes      at most 48 MiB of files under game/
//   game_path_max_bytes every path under game/ at most 1000 bytes
// buildDossier also insists that game/index.html exists, which it must: that is
// the page the browser opens offline.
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
