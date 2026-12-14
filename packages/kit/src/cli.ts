// The command line: `kit [extract|normalise|compile|pack|check|page|all] [--json] [--force]`, one line per stage.
import { join } from 'node:path';
import { type KitConfig, runKit } from './kit.js';
import { STAGES, type StageName, type StageResult } from './stage.js';

export const USAGE = 'usage: kit [extract|normalise|compile|pack|check|page|all] [--json] [--force]';

export function formatResult(r: StageResult): string {
  return `${r.stage.padEnd(10)} ${r.status.padEnd(11)} ${r.detail}`;
}

/** Runs the command line; returns the exit code (1 on a failure or check's alarm, 2 on bad usage). */
export function main(argv: string[], config: KitConfig, print: (line: string) => void = console.log): number {
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const words = argv.filter((a) => !a.startsWith('--'));
  const bad = [...flags].filter((f) => f !== '--json' && f !== '--force');
  const word = words[0] ?? 'all';
  if (bad.length || words.length > 1 || (word !== 'all' && !(STAGES as string[]).includes(word))) {
    print(USAGE);
    return 2;
  }
  const stages: StageName[] = word === 'all' ? STAGES : [word as StageName];
  const results = runKit(config, stages, { force: flags.has('--force') });
  const failed = results.some((r) => r.status === 'failed');
  const alarm = results.some((r) => r.alarm);
  if (flags.has('--json')) {
    print(JSON.stringify({ report: join(config.packDir, 'parity.json'), ok: !failed && !alarm, stages: results }));
  } else for (const r of results) print(formatResult(r));
  return failed || alarm ? 1 : 0;
}
