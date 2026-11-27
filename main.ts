// ROTOR RUSH hands itself in. This program is the entrypoint the bounty names:
// it gathers the playable game and the screenshots from beside this file,
// puts them under the output directory the grader provides, and writes the
// dossier the judge reads, using the vendored make.fun library for that part.
//
// Nothing here is built or bundled: game/ is plain static files, and the only
// thing this program does is copy them and summarise them.
//
// Run it outside the grader with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const destination = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameDir = join(repoRoot, 'game');
const shotsDir = join(repoRoot, 'screenshots');

if (!existsSync(join(gameDir, 'index.html'))) {
  throw new Error('game/index.html is missing: there is no game to hand in');
}

mkdirSync(destination, { recursive: true });
cpSync(gameDir, join(destination, 'game'), { recursive: true });
mkdirSync(join(destination, 'screenshots'), { recursive: true });
if (existsSync(shotsDir)) {
  cpSync(shotsDir, join(destination, 'screenshots'), { recursive: true });
}

// The caps come from the competition's own gate (reference/gate.json): the
// text cap shapes the dossier's bytes; the others refuse an entry the scorer
// would refuse — too many screenshots, one too large, or too much game.
const dossier = buildDossier(destination, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(destination, 'dossier.json'), dossier);
