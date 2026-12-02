// Neon Reef Defender delivery step: stage the offline reef game beside its four captures,
// then ask the vendored make.fun helper to summarize that staged folder for judging.

import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const entryRoot = fileURLToPath(new URL('.', import.meta.url));
const outputRoot = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const reefCaps: DossierCaps = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 50_331_648,
  game_path_max_bytes: 1_000,
};

function stageFolder(folderName: 'game' | 'screenshots'): void {
  const sourcePath = path.join(entryRoot, folderName);
  const stagedPath = path.join(outputRoot, folderName);
  fs.mkdirSync(stagedPath, { recursive: true });
  if (fs.existsSync(sourcePath)) {
    fs.cpSync(sourcePath, stagedPath, { recursive: true });
  }
}

function writeReefDossier(): void {
  fs.mkdirSync(outputRoot, { recursive: true });
  stageFolder('game');
  stageFolder('screenshots');
  const dossierText = buildDossier(outputRoot, reefCaps);
  fs.writeFileSync(path.join(outputRoot, 'dossier.json'), dossierText);
}

try {
  writeReefDossier();
} catch (problem) {
  if (!(problem instanceof DossierError)) throw problem;
  console.error(`Neon Reef Defender dossier refused: ${problem.message}`);
  process.exitCode = 1;
}
