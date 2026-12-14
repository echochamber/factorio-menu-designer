#!/usr/bin/env node
// Standalone CLI: `factorio-menu-designer [stage] [options]`
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { formatResult } from './cli.js';
import { DEFAULT_ICON_CATEGORIES, ICON_CATEGORIES, type IconCategory } from './extract.js';
import { findFactorio, runFactorioHeadless } from './factorio.js';
import { type KitConfig, runKit } from './kit.js';
import { type IconMode } from './pack.js';
import { STAGES, type StageName } from './stage.js';

const HELP = `Usage: factorio-menu-designer [stage] [options]

Extract Factorio UI styles, sprites, fonts, and icons from your local Factorio install.

Stages:
  all (default)   Run extract, normalise, compile, pack, check, page
  extract         Run Factorio --dump-data and copy referenced assets
  normalise       Fold style inheritance and font definitions
  compile         Compile Factorio styles to CSS rules
  pack            Emit kit.css, icons, sprites, fonts, and pack.json
  check           Write parity.json
  page            Write parity.html

Options:
  -o, --out <dir>              Output directory (default: ./factorio-ui-kit)
  --cache <dir>                Cache directory (default: ./.factorio-ui-kit-cache)
  --factorio <path>            Path to Factorio binary (default: FACTORIO_BIN or auto-detect)
  --data-dir <path>            Path to Factorio data directory (default: FACTORIO_DATA or auto-detect)
  --all-icons                  Extract all icons from the game (default when no --icon is passed)
  --no-all-icons               Only extract icons explicitly passed with --icon
  --icon-categories <list>     Comma-separated categories for --all-icons
                               (default: ${DEFAULT_ICON_CATEGORIES.join(',')})
                               (available: ${ICON_CATEGORIES.join(',')})
  --icon <path>                Extract a specific icon path, e.g. item/iron-plate (repeatable)
  --mod <name=path>            Include a local mod folder (repeatable)
  --prefix <str>               Style name prefix treated as "ours" (default: none)
  --external                   Write icons as individual PNGs + icons.css (default with --all-icons)
  --inline                     Inline icons.png as a data URI in kit.css (default with explicit --icon)
  --locale <code>              Locale for font table (default: en)
  --force                      Bypass stage caches
  --json                       Print JSON summary
  -h, --help                   Show this help
`;

function nextVal(argv: string[], i: number, flag: string): string {
  const v = argv[i + 1];
  if (!v || v.startsWith('-')) {
    console.error(`Missing value for ${flag}`);
    process.exit(2);
  }
  return v;
}

function parseArgs(argv: string[]) {
  let stage: string = 'all';
  let stageSet = false;
  let outDir = './factorio-ui-kit';
  let cacheDir = './.factorio-ui-kit-cache';
  let binary: string | undefined;
  let dataDir: string | undefined;
  let allIconsFlag: boolean | undefined;
  let categories: IconCategory[] | undefined;
  const icons: string[] = [];
  const mods: Record<string, string> = {};
  let prefix = '';
  let iconMode: IconMode | undefined;
  let locale = 'en';
  let force = false;
  let json = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '-h' || arg === '--help') {
      console.log(HELP);
      process.exit(0);
    } else if (arg === '-o' || arg === '--out') {
      outDir = nextVal(argv, i++, arg);
    } else if (arg === '--cache') {
      cacheDir = nextVal(argv, i++, arg);
    } else if (arg === '--factorio') {
      binary = nextVal(argv, i++, arg);
    } else if (arg === '--data-dir') {
      dataDir = nextVal(argv, i++, arg);
    } else if (arg === '--all-icons') {
      allIconsFlag = true;
    } else if (arg === '--no-all-icons') {
      allIconsFlag = false;
    } else if (arg === '--icon-categories') {
      const raw = nextVal(argv, i++, arg).split(',').map((s) => s.trim()).filter(Boolean);
      const bad = raw.filter((c) => !(ICON_CATEGORIES as readonly string[]).includes(c));
      if (bad.length) {
        console.error(`Unknown icon categories: ${bad.join(', ')}\nAvailable: ${ICON_CATEGORIES.join(', ')}`);
        process.exit(2);
      }
      categories = raw as IconCategory[];
      allIconsFlag ??= true;
    } else if (arg === '--icon') {
      icons.push(nextVal(argv, i++, arg));
    } else if (arg === '--mod') {
      const pair = nextVal(argv, i++, arg);
      const eq = pair.indexOf('=');
      if (eq <= 0 || eq === pair.length - 1) {
        console.error(`Invalid --mod value "${pair}": expected <name>=<path>`);
        process.exit(2);
      }
      mods[pair.slice(0, eq)] = resolve(pair.slice(eq + 1));
    } else if (arg === '--prefix') {
      prefix = nextVal(argv, i++, arg);
    } else if (arg === '--external') {
      iconMode = 'external';
    } else if (arg === '--inline') {
      iconMode = 'inline';
    } else if (arg === '--locale') {
      locale = nextVal(argv, i++, arg);
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--json') {
      json = true;
    } else if (arg.startsWith('-')) {
      console.error(`Unknown option: ${arg}\nRun with --help for usage.`);
      process.exit(2);
    } else {
      if (stageSet || (arg !== 'all' && !(STAGES as string[]).includes(arg))) {
        console.error(`Unknown stage: ${arg}\nRun with --help for usage.`);
        process.exit(2);
      }
      stage = arg;
      stageSet = true;
    }
  }

  const allIcons = allIconsFlag ?? icons.length === 0;
  const resolvedIconMode: IconMode = iconMode ?? (allIcons ? 'external' : 'inline');

  return {
    stage,
    outDir: resolve(outDir),
    cacheDir: resolve(cacheDir),
    binary,
    dataDir,
    allIcons,
    categories,
    icons,
    mods,
    prefix,
    iconMode: resolvedIconMode,
    locale,
    force,
    json,
  };
}

const opts = parseArgs(process.argv.slice(2));

let install;
try {
  install = findFactorio({ binary: opts.binary, dataDir: opts.dataDir });
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

const parityPath = join(opts.outDir, 'parity.json');
const config: KitConfig = {
  extract: {
    dataDir: install.dataDir,
    binary: install.binary,
    run: (args, wd) => runFactorioHeadless(install.binary, args, wd),
    mods: opts.mods,
    icons: opts.icons,
    allIcons: opts.allIcons ? (opts.categories ?? true) : false,
    scratchDir: join(opts.cacheDir, 'scratch'),
    locale: opts.locale,
  },
  ours: { prefix: opts.prefix },
  cacheDir: opts.cacheDir,
  packDir: opts.outDir,
  iconMode: opts.iconMode,
  pages: [],
  previousReport: () => (existsSync(parityPath) ? readFileSync(parityPath, 'utf8') : null),
  displayRoot: process.cwd(),
};

const stages: StageName[] = opts.stage === 'all' ? STAGES : [opts.stage as StageName];
const results = runKit(config, stages, { force: opts.force });
const failed = results.some((r) => r.status === 'failed');
const alarm = results.some((r) => r.alarm);

if (opts.json) {
  console.log(JSON.stringify({ outDir: opts.outDir, report: parityPath, ok: !failed && !alarm, stages: results }));
} else {
  for (const r of results) console.log(formatResult(r));
}

process.exitCode = failed || alarm ? 1 : 0;
