// Locates a local Factorio install and runs it headless with an isolated write-data directory.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { KitError } from './stage.js';

export interface FactorioInstall {
  binary: string;
  dataDir: string;
}

function candidateBinaries(): string[] {
  const home = homedir();
  const os = platform();
  if (os === 'darwin') {
    return [
      join(home, 'Library/Application Support/Steam/steamapps/common/Factorio/factorio.app/Contents/MacOS/factorio'),
      '/Applications/factorio.app/Contents/MacOS/factorio',
    ];
  }
  if (os === 'win32') {
    return [
      'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Factorio\\bin\\x64\\factorio.exe',
      'C:\\Program Files\\Factorio\\bin\\x64\\factorio.exe',
    ];
  }
  return [
    join(home, '.local/share/Steam/steamapps/common/Factorio/bin/x64/factorio'),
    join(home, '.steam/steam/steamapps/common/Factorio/bin/x64/factorio'),
    '/usr/games/factorio',
    '/opt/factorio/bin/x64/factorio',
  ];
}

function inferDataDir(binary: string): string {
  const dir = dirname(binary);
  // macOS app bundle: .../factorio.app/Contents/MacOS/factorio -> .../Contents/data
  const macData = resolve(dir, '..', 'data');
  if (existsSync(join(macData, 'base', 'info.json'))) return macData;
  // Linux / Windows standalone or Steam: .../bin/x64/factorio -> .../data
  const binData = resolve(dir, '..', '..', 'data');
  if (existsSync(join(binData, 'base', 'info.json'))) return binData;
  return macData;
}

/** Finds a local Factorio binary and its read-data directory. */
export function findFactorio(opts: { binary?: string; dataDir?: string } = {}): FactorioInstall {
  const envBin = opts.binary ?? process.env.FACTORIO_BIN;
  let binary: string | undefined;
  if (envBin) {
    binary = resolve(envBin);
    if (!existsSync(binary)) {
      throw new KitError(`Factorio binary not found at ${binary} (check --factorio or FACTORIO_BIN)`);
    }
  } else {
    binary = candidateBinaries().find((p) => existsSync(p));
    if (!binary) {
      throw new KitError('Factorio binary not found in standard locations: install Factorio or set FACTORIO_BIN / --factorio');
    }
  }
  const dataDir = resolve(opts.dataDir ?? process.env.FACTORIO_DATA ?? inferDataDir(binary));
  if (!existsSync(join(dataDir, 'base', 'info.json'))) {
    throw new KitError(`Factorio data directory not found at ${dataDir} (no base/info.json): set FACTORIO_DATA or --data-dir`);
  }
  return { binary, dataDir };
}

/** Runs Factorio headless with an isolated write-data directory and crash uploading disabled. */
export function runFactorioHeadless(binary: string, args: string[], writeDataDir: string): void {
  const wd = resolve(writeDataDir);
  mkdirSync(wd, { recursive: true });
  const cfgPath = join(wd, 'config.ini');
  const expectedLine = `write-data=${wd}`;
  const hasLine = existsSync(cfgPath) && readFileSync(cfgPath, 'utf8').split(/\r?\n/).includes(expectedLine);
  if (!hasLine) {
    writeFileSync(
      cfgPath,
      `[path]\nread-data=__PATH__system-read-data__\n${expectedLine}\n\n[other]\nenable-crash-log-uploading=false\n`,
      'utf8',
    );
  }
  execFileSync(binary, ['--config', cfgPath, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
}
