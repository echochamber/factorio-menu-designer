#!/usr/bin/env node
// Fast fail-closed directional dependency DAG, workspace manifest parity, and circular-dependency gate.
//   node tools/checks/code-health.mjs [--cwd <dir>]
// Architecture rules live in tools/checks/dep-graph.mjs. Zero cycles and zero layer violations allowed.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkManifestDeps, classifyZone, isAllowedEdge, validateArchitecture, ZONES } from './dep-graph.mjs';

export { ZONES, checkManifestDeps, classifyZone, isAllowedEdge, validateArchitecture };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const RUNTIME_SPEC_RE =
  /\b(?:import|export)\s+(?!type\b)(?:[^;'"`]*?\bfrom\s*)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)|\brequire\(\s*['"]([^'"]+)['"]\s*\)/g;
const STATIC_ONLY_SPEC_RE =
  /\b(?:import|export)\s+type\s+[^;'"`]*?\bfrom\s*['"]([^'"]+)['"]|\bnew URL\(\s*['"](\.{1,2}\/[^'"]*)['"]\s*,\s*import\.meta\.url/g;

const REGEX_PREV_KEYWORDS = new Set([
  'return', 'case', 'throw', 'in', 'of', 'typeof', 'void', 'delete', 'await', 'yield', 'new', 'else', 'do',
]);
const REGEX_PREV_CHARS = new Set([
  '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '~', '^', '+', '-', '*', '%', '<', '>', '/',
]);

export function stripComments(code, { stripStrings = false } = {}) {
  let out = '';
  let i = 0;
  const n = code.length;
  let prev = 'op';

  const scan = (stopOnBrace) => {
    let depth = 0;
    while (i < n) {
      const c = code[i];
      const next = code[i + 1];
      if (c === '/' && next === '/') {
        i += 2;
        while (i < n && code[i] !== '\n') i++;
      } else if (c === '/' && next === '*') {
        i += 2;
        while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
          if (code[i] === '\n') out += '\n';
          i++;
        }
        i += 2;
      } else if (c === '/' && prev === 'op') {
        out += '/';
        i++;
        let inClass = false;
        while (i < n && (inClass || code[i] !== '/') && code[i] !== '\n') {
          if (code[i] === '\\') {
            out += code[i + 1] === '\n' ? '\n' : '  ';
            i += 2;
          } else {
            if (code[i] === '[') inClass = true;
            else if (code[i] === ']') inClass = false;
            out += ' ';
            i++;
          }
        }
        if (i < n && code[i] === '/') {
          out += '/';
          i++;
        }
        prev = 'val';
      } else if (c === "'" || c === '"') {
        const q = c;
        out += c;
        i++;
        while (i < n && code[i] !== q) {
          if (code[i] === '\\') {
            out += stripStrings ? (code[i + 1] === '\n' ? '\n' : '  ') : code[i] + (code[i + 1] ?? '');
            i += 2;
          } else {
            out += stripStrings ? (code[i] === '\n' ? '\n' : ' ') : code[i];
            i++;
          }
        }
        if (i < n) {
          out += code[i];
          i++;
        }
        prev = 'val';
      } else if (c === '`') {
        out += '`';
        i++;
        while (i < n && code[i] !== '`') {
          if (code[i] === '\\') {
            out += code[i + 1] === '\n' ? '\n' : '  ';
            i += 2;
          } else if (code[i] === '$' && code[i + 1] === '{') {
            out += '${';
            i += 2;
            prev = 'op';
            scan(true);
          } else {
            out += code[i] === '\n' ? '\n' : ' ';
            i++;
          }
        }
        if (i < n) {
          out += '`';
          i++;
        }
        prev = 'val';
      } else if (stopOnBrace && c === '{') {
        depth++;
        out += c;
        i++;
        prev = 'op';
      } else if (stopOnBrace && c === '}') {
        out += c;
        i++;
        if (depth === 0) {
          prev = 'op';
          return;
        }
        depth--;
        prev = 'val';
      } else if (/[A-Za-z_$]/.test(c)) {
        const start = i;
        while (i < n && /[\w$]/.test(code[i])) i++;
        const word = code.slice(start, i);
        out += word;
        prev = REGEX_PREV_KEYWORDS.has(word) ? 'op' : 'val';
      } else if (/[0-9]/.test(c)) {
        while (i < n && /[\w.]/.test(code[i])) {
          out += code[i];
          i++;
        }
        prev = 'val';
      } else {
        out += c;
        i++;
        if (c === ')' || c === ']') prev = 'val';
        else if (REGEX_PREV_CHARS.has(c)) prev = 'op';
      }
    }
  };

  scan(false);
  return out;
}

export function scanSpecifiers(rawSource) {
  const clean = stripComments(rawSource);
  const runtime = new Set();
  const staticOnly = new Set();
  for (const m of clean.matchAll(RUNTIME_SPEC_RE)) {
    const spec = m[1] ?? m[2] ?? m[3];
    if (spec) runtime.add(spec);
  }
  for (const m of clean.matchAll(STATIC_ONLY_SPEC_RE)) {
    const spec = m[1] ?? m[2];
    if (spec) staticOnly.add(spec);
  }
  return { runtime: [...runtime], staticOnly: [...staticOnly] };
}

function extractExportTarget(entry) {
  if (typeof entry === 'string') return entry;
  if (!entry || typeof entry !== 'object') return null;
  for (const key of ['default', 'import', 'node', 'types']) {
    const found = extractExportTarget(entry[key]);
    if (found) return found;
  }
  return null;
}

function matchExportEntry(exportsMap, exportKey) {
  if (!exportsMap || typeof exportsMap !== 'object') return null;
  if (exportKey in exportsMap) return extractExportTarget(exportsMap[exportKey]);
  for (const [pattern, val] of Object.entries(exportsMap)) {
    const star = pattern.indexOf('*');
    if (star === -1) continue;
    const prefix = pattern.slice(0, star);
    const suffix = pattern.slice(star + 1);
    if (!exportKey.startsWith(prefix) || !exportKey.endsWith(suffix)) continue;
    const matched = exportKey.slice(prefix.length, exportKey.length - suffix.length);
    const target = extractExportTarget(val);
    if (target) return target.replaceAll('*', matched);
  }
  return null;
}

/** Build a specifier resolver driven by `zones` package metadata and optional on-disk `package.json` exports. */
export function createResolver({ cwd = null, zones = ZONES } = {}) {
  const pkgsByName = new Map();
  for (const spec of Object.values(zones)) {
    if (!spec?.pkg) continue;
    const info = { ...spec.pkg, exports: null, main: null, bin: null };
    if (cwd) {
      const pkgPath = join(cwd, info.dir, 'package.json');
      if (existsSync(pkgPath)) {
        try {
          const parsed = JSON.parse(readFileSync(pkgPath, 'utf8'));
          info.exports = parsed.exports ?? null;
          info.main = typeof parsed.main === 'string' ? parsed.main : null;
          if (typeof parsed.bin === 'string') info.bin = parsed.bin;
          else if (parsed.bin && typeof parsed.bin === 'object') info.bin = Object.values(parsed.bin)[0] ?? null;
        } catch {
          // Malformed manifests are caught elsewhere.
        }
      }
    }
    pkgsByName.set(info.name, info);
  }

  const firstExisting = (fileSet, candidates) => {
    for (const cand of candidates) {
      if (fileSet.has(cand)) return cand;
    }
    return null;
  };

  const targetCandidates = (pkg, relTarget) => {
    const joined = posix.normalize(posix.join(pkg.dir, relTarget));
    const cands = [joined];
    if (pkg.src) {
      const distPrefix = `${posix.normalize(posix.join(pkg.dir, 'dist'))}/`;
      if (joined.startsWith(distPrefix)) {
        const rel = joined.slice(distPrefix.length);
        const srcBase = posix.normalize(posix.join(pkg.dir, pkg.src, rel));
        cands.push(
          srcBase,
          srcBase.replace(/\.d\.ts$/, '.ts'),
          srcBase.replace(/\.js$/, '.ts'),
          srcBase.replace(/\.js$/, '.mts'),
          srcBase.replace(/\.js$/, '.mjs'),
        );
      }
    }
    cands.push(
      `${joined}.mjs`,
      `${joined}.js`,
      `${joined}.cjs`,
      `${joined}.ts`,
      `${joined}.mts`,
      joined.replace(/\.js$/, '.ts'),
      `${joined}/index.mjs`,
      `${joined}/index.ts`,
    );
    return cands;
  };

  return (fileSet, from, spec) => {
    if (spec.startsWith('.')) {
      const base = posix.normalize(posix.join(dirname(from), spec));
      return firstExisting(fileSet, [
        base,
        `${base}.mjs`,
        `${base}.js`,
        `${base}.cjs`,
        `${base}.ts`,
        `${base}.mts`,
        base.replace(/\.js$/, '.ts'),
        `${base}/index.mjs`,
        `${base}/index.ts`,
      ]);
    }
    if (spec.startsWith('node:') || spec.startsWith('/') || /^[a-z]+:/i.test(spec)) return null;

    const pkgName = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
    const pkg = pkgsByName.get(pkgName);
    if (!pkg) return null;

    const subpath = spec.slice(pkgName.length);
    const exportKey = subpath ? `.${subpath}` : '.';
    const mapped = matchExportEntry(pkg.exports, exportKey);
    if (mapped) {
      const hit = firstExisting(fileSet, targetCandidates(pkg, mapped));
      if (hit) return hit;
    }
    if (!subpath) {
      for (const fallbackEntry of [pkg.main, pkg.bin]) {
        if (!fallbackEntry) continue;
        const hit = firstExisting(fileSet, targetCandidates(pkg, fallbackEntry));
        if (hit) return hit;
      }
    }

    if (pkg.src) {
      const sub = subpath ? subpath.slice(1).replace(/\.js$/, '') : 'index';
      const base = posix.normalize(posix.join(pkg.dir, pkg.src, sub));
      return firstExisting(fileSet, [
        base,
        `${base}.ts`,
        `${base}.mts`,
        `${base}.mjs`,
        `${base}.js`,
        base.replace(/\.js$/, '.ts'),
        `${base}/index.ts`,
        `${base}/index.mjs`,
      ]);
    }

    const sub = subpath ? subpath.slice(1) : 'index';
    const base = posix.normalize(posix.join(pkg.dir, sub));
    return firstExisting(fileSet, [
      base,
      `${base}.mjs`,
      `${base}.js`,
      `${base}.cjs`,
      `${base}.ts`,
      `${base}.mts`,
      base.replace(/\.js$/, '.ts'),
      `${base}/index.mjs`,
      `${base}/index.ts`,
    ]);
  };
}

function tarjanSccs(nodes, adj) {
  let idx = 0;
  const index = new Map();
  const low = new Map();
  const onStack = new Set();
  const stack = [];
  const sccs = [];
  const visit = (v) => {
    index.set(v, idx);
    low.set(v, idx);
    idx++;
    stack.push(v);
    onStack.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!index.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v), index.get(w)));
      }
    }
    if (low.get(v) === index.get(v)) {
      const comp = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        comp.push(w);
      } while (w !== v);
      if (comp.length > 1) sccs.push(comp.sort());
    }
  };
  for (const v of nodes) if (!index.has(v)) visit(v);
  return sccs.sort((a, b) => a[0].localeCompare(b[0]));
}

export function analyzeGraph(
  files,
  { zones = ZONES, manifests = null, workspaceDirs = [], resolver = null } = {},
) {
  const entries = files instanceof Map ? [...files.entries()] : Object.entries(files);
  const fileSet = new Set(entries.map(([f]) => f));
  const resolveSpec = resolver ?? createResolver({ cwd: null, zones });

  const architectureErrors = validateArchitecture(zones);
  const classified = new Map();
  const unclassifiedFiles = [];
  for (const f of [...fileSet].sort()) {
    const z = classifyZone(f, zones);
    if (!z) unclassifiedFiles.push(f);
    else classified.set(f, z);
  }

  const runtimeAdj = new Map();
  const layerAdj = new Map();

  for (const [f, raw] of entries) {
    if (!/\.(?:mjs|js|cjs|ts|mts)$/.test(f)) continue;
    const { runtime, staticOnly } = scanSpecifiers(raw);
    const runtimeTargets = new Set();
    const allTargets = new Set();
    for (const spec of runtime) {
      const to = resolveSpec(fileSet, f, spec);
      if (to) {
        runtimeTargets.add(to);
        allTargets.add(to);
      }
    }
    for (const spec of staticOnly) {
      const to = resolveSpec(fileSet, f, spec);
      if (to) allTargets.add(to);
    }
    runtimeAdj.set(f, [...runtimeTargets].sort());
    layerAdj.set(f, [...allTargets].sort());
  }

  const layerViolations = [];
  for (const [from, tos] of layerAdj) {
    if (!classified.has(from)) continue;
    for (const to of tos) {
      if (!classified.has(to)) continue;
      if (!isAllowedEdge(from, to, zones)) layerViolations.push(`${from} -> ${to}`);
    }
  }
  layerViolations.sort();

  const cycles = tarjanSccs([...fileSet].sort(), runtimeAdj);
  const manifestViolations = manifests ? checkManifestDeps({ manifests, workspaceDirs }, zones) : [];

  return {
    ok:
      architectureErrors.length === 0 &&
      unclassifiedFiles.length === 0 &&
      manifestViolations.length === 0 &&
      layerViolations.length === 0 &&
      cycles.length === 0,
    files: entries.length,
    architectureErrors,
    unclassifiedFiles,
    manifestViolations,
    layerViolations,
    cycles,
  };
}

/** Read `pnpm-workspace.yaml` directory list and package.json manifests across packages/* and apps/*. */
export function readWorkspaceManifests(cwd) {
  const wsPath = join(cwd, 'pnpm-workspace.yaml');
  if (!existsSync(wsPath)) return { manifests: null, workspaceDirs: [] };

  const patterns = [];
  let inPackages = false;
  for (const rawLine of readFileSync(wsPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trimEnd();
    if (!line.trim()) continue;
    if (/^packages\s*:/.test(line)) {
      inPackages = true;
      continue;
    }
    if (inPackages) {
      if (/^\S/.test(line)) {
        inPackages = false;
        continue;
      }
      const m = line.match(/^\s*-\s*(.+?)\s*$/);
      if (m) {
        const val = m[1].replace(/^['"]|['"]$/g, '').replace(/\/+$/, '');
        if (val) patterns.push(val);
      }
    }
  }

  const workspaceDirs = [];
  for (const pat of patterns) {
    if (pat.endsWith('/*')) {
      const parent = pat.slice(0, -2);
      const fullParent = join(cwd, parent);
      if (!existsSync(fullParent)) continue;
      for (const entry of readdirSync(fullParent, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
        if (existsSync(join(fullParent, entry.name, 'package.json'))) {
          workspaceDirs.push(`${parent}/${entry.name}`);
        }
      }
    } else if (!pat.startsWith('!')) {
      workspaceDirs.push(pat);
    }
  }

  const manifests = new Map();
  const rootPkg = join(cwd, 'package.json');
  if (existsSync(rootPkg)) {
    manifests.set('.', JSON.parse(readFileSync(rootPkg, 'utf8')));
  }
  for (const dir of workspaceDirs) {
    const pkgPath = join(cwd, dir, 'package.json');
    if (existsSync(pkgPath)) manifests.set(dir, JSON.parse(readFileSync(pkgPath, 'utf8')));
  }
  return { manifests, workspaceDirs: [...new Set(workspaceDirs)].sort() };
}

export function listRepoSourceFiles(cwd = REPO) {
  return execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '*.mjs', '*.js', '*.cjs', '*.ts', '*.mts', '*.css'],
    { cwd, encoding: 'utf8' },
  )
    .split('\0')
    .filter(
      (f) =>
        f &&
        !f.includes('node_modules/') &&
        !f.includes('/dist/') &&
        !f.startsWith('examples/') &&
        !/\.config\.(?:ts|mjs|js)$/.test(f) &&
        !/\.test\.(?:ts|mts|mjs|js)$/.test(f) &&
        !/vite-env\.d\.ts$/.test(f),
    )
    .sort();
}

export function checkRepoHealth({ cwd = REPO } = {}) {
  const sourcePaths = listRepoSourceFiles(cwd);
  const files = new Map();
  for (const f of sourcePaths) {
    const full = join(cwd, f);
    try {
      if (!lstatSync(full).isFile()) continue;
    } catch {
      continue;
    }
    files.set(f, readFileSync(full, 'utf8'));
  }
  const { manifests, workspaceDirs } = readWorkspaceManifests(cwd);
  const resolver = createResolver({ cwd });
  return analyzeGraph(files, { manifests, workspaceDirs, resolver });
}

export function formatHealthErrors(res) {
  const lines = [];
  for (const e of res.architectureErrors) lines.push(`code-health: invalid architecture config: ${e}`);
  for (const f of res.unclassifiedFiles) lines.push(`code-health: unclassified source file (add to tools/checks/dep-graph.mjs): ${f}`);
  for (const m of res.manifestViolations) lines.push(`code-health: forbidden package.json dependency: ${m}`);
  for (const v of res.layerViolations) lines.push(`code-health: forbidden upward/cross-layer import: ${v}`);
  for (const c of res.cycles) lines.push(`code-health: import cycle (${c.length} files): ${c.join(', ')}`);
  return lines;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const cwdIdx = process.argv.indexOf('--cwd');
  const cliCwd = cwdIdx !== -1 && process.argv[cwdIdx + 1] ? resolve(process.argv[cwdIdx + 1]) : REPO;
  const res = checkRepoHealth({ cwd: cliCwd });
  if (!res.ok) {
    for (const line of formatHealthErrors(res)) console.error(line);
    process.exit(1);
  }
  console.log(`code-health: ok (${res.files} files, 0 layer violations, 0 cycles)`);
}
