#!/usr/bin/env node
// Fast static build-hygiene check: verifies workspace dist outputs, publishable package cleanliness,
// and ensures published tarballs never reference workspace:* or private @factorio-menu-designer/* packages.
//   node tools/checks/build-hygiene.mjs [--cwd <dir>] [--require-dist]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZONES } from './dep-graph.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const EXPORT_CONDITIONS = ['import', 'default', 'types'];

const isFile = (p) => Boolean(statSync(p, { throwIfNoEntry: false })?.isFile());
const isDir = (p) => Boolean(statSync(p, { throwIfNoEntry: false })?.isDirectory());

const isInsideDir = (parentDir, targetPath) => {
  const rel = relative(parentDir, targetPath);
  return Boolean(rel) && !rel.startsWith('..') && !isAbsolute(rel);
};

function walkFiles(dir, predicate, out = []) {
  if (!isDir(dir)) return out;
  for (const dirent of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, dirent.name);
    if (dirent.isDirectory()) walkFiles(full, predicate, out);
    else if (dirent.isFile() && predicate(dirent.name)) out.push({ path: full, mtimeMs: statSync(full).mtimeMs });
  }
  return out;
}

function collectExportTargets(val, out = []) {
  if (typeof val === 'string') {
    out.push(val);
    return out;
  }
  if (!val || typeof val !== 'object') return out;
  for (const key of EXPORT_CONDITIONS) {
    if (key in val) collectExportTargets(val[key], out);
  }
  if (!EXPORT_CONDITIONS.some((k) => k in val)) {
    for (const child of Object.values(val)) collectExportTargets(child, out);
  }
  return out;
}

export function checkBuildHygiene({ cwd = REPO, requireDist = false } = {}) {
  const errors = [];
  if (!requireDist && !isDir(join(cwd, 'node_modules'))) {
    return { ok: true, errors };
  }

  for (const [zoneName, spec] of Object.entries(ZONES)) {
    if (!spec?.pkg) continue;
    const pkgDir = join(cwd, spec.pkg.dir);
    const pkgJsonPath = join(pkgDir, 'package.json');
    if (!isFile(pkgJsonPath)) {
      errors.push(`build-hygiene: missing ${spec.pkg.dir}/package.json`);
      continue;
    }

    const pkgJson = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
    const pkgName = pkgJson.name ?? zoneName;
    const srcDir = join(pkgDir, spec.pkg.src ?? 'src');
    const exportTargets = collectExportTargets(pkgJson.exports);

    for (const relTarget of exportTargets) {
      if (!relTarget.startsWith('./')) continue;
      const target = resolve(pkgDir, relTarget);
      if (!isInsideDir(pkgDir, target) || !isFile(target)) {
        errors.push(`build-hygiene: ${spec.pkg.dir} missing exported target ${relTarget} (run pnpm build)`);
      }
    }

    if (spec.pkg.publishable) {
      for (const section of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
        const map = pkgJson[section];
        if (!map || typeof map !== 'object') continue;
        for (const dep of Object.keys(map)) {
          if (dep.startsWith('@factorio-menu-designer/')) {
            errors.push(`publishable package ${pkgName} must not depend on private workspace package ${dep}`);
          }
        }
      }
    }

    const distTargets = exportTargets.filter((t) => t.startsWith('./dist/'));
    if (distTargets.length > 0 && isDir(srcDir)) {
      const srcFiles = walkFiles(srcDir, (n) => (n.endsWith('.ts') && !n.endsWith('.d.ts')) || n.endsWith('.mts'))
        .filter((f) => !/\.test\.ts$/.test(f.path));
      const distFiles = walkFiles(join(pkgDir, 'dist'), (n) => /\.(?:js|mjs|d\.ts)$/.test(n));
      if (srcFiles.length > 0 && distFiles.length === 0) {
        errors.push(`build-hygiene: ${spec.pkg.dir}/dist is empty (run pnpm --filter ${pkgName} build)`);
        continue;
      }
      if (srcFiles.length > 0 && distFiles.length > 0) {
        const newestSrc = Math.max(...srcFiles.map((f) => f.mtimeMs));
        const record = join(pkgDir, 'tsconfig.tsbuildinfo');
        const newestDist = Math.max(
          ...distFiles.map((f) => f.mtimeMs),
          isFile(record) ? statSync(record).mtimeMs : 0,
        );
        if (newestSrc > newestDist + 1000) {
          errors.push(`build-hygiene: ${spec.pkg.dir}/dist is stale (run pnpm --filter ${pkgName} build)`);
        }
      }

      if (spec.pkg.publishable) {
        for (const f of distFiles) {
          const text = readFileSync(f.path, 'utf8');
          if (text.includes('workspace:')) {
            errors.push(`build-hygiene: ${relative(cwd, f.path)} leaks workspace: spec`);
          }
          if (/@factorio-menu-designer\//.test(text)) {
            errors.push(`build-hygiene: ${relative(cwd, f.path)} references private @factorio-menu-designer/* package`);
          }
          if (/\.\.\/\.\.\//.test(text)) {
            errors.push(`build-hygiene: ${relative(cwd, f.path)} escapes package root via ../../`);
          }
        }
      }
    }

    if (zoneName === 'apps/vscode' && requireDist) {
      const requiredOutputs = [
        'dist/extension.cjs',
        'dist/icon.png',
        'dist/kit-cli/bin.js',
        'dist/kit-cli/package.json',
        'dist/webview/webview.js',
        'dist/webview/webview.css',
        'dist/webview/glue.wasm',
      ];
      const missing = requiredOutputs.filter((rel) => !isFile(join(pkgDir, rel)));
      for (const rel of missing) {
        errors.push(`build-hygiene: apps/vscode missing built artifact ${rel} (run pnpm --filter ${pkgName} build)`);
      }
      if (missing.length === 0) {
        const extSrc = walkFiles(join(pkgDir, 'ext/src'), (n) => (n.endsWith('.ts') && !n.endsWith('.d.ts')) || n.endsWith('.mts'))
          .filter((f) => !/\.test\.ts$/.test(f.path));
        const wvSrc = walkFiles(join(pkgDir, 'webview/src'), (n) => (n.endsWith('.ts') && !n.endsWith('.d.ts')) || n.endsWith('.css'))
          .filter((f) => !/\.test\.ts$/.test(f.path));
        const allSrc = [...extSrc, ...wvSrc];
        if (allSrc.length > 0) {
          const newestSrc = Math.max(...allSrc.map((f) => f.mtimeMs));
          const compiledRel = [
            'dist/extension.cjs',
            'dist/kit-cli/bin.js',
            'dist/webview/webview.js',
            'dist/webview/webview.css',
          ];
          const oldestCompiled = Math.min(...compiledRel.map((rel) => statSync(join(pkgDir, rel)).mtimeMs));
          if (newestSrc > oldestCompiled + 1000) {
            errors.push(`build-hygiene: apps/vscode/dist is stale (run pnpm --filter ${pkgName} build)`);
          }
        }
        const extBundle = readFileSync(join(pkgDir, 'dist/extension.cjs'), 'utf8');
        if (extBundle.includes('@factorio-menu-designer/workbench-ui')) {
          errors.push('build-hygiene: apps/vscode/dist/extension.cjs must not reference @factorio-menu-designer/workbench-ui');
        }
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export function hasStaleTsDist(cwd = REPO) {
  return !checkBuildHygiene({ cwd, requireDist: true }).ok;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const cwdIdx = process.argv.indexOf('--cwd');
  const cliCwd = cwdIdx !== -1 && process.argv[cwdIdx + 1] ? resolve(process.argv[cwdIdx + 1]) : REPO;
  const requireDist = process.argv.includes('--require-dist');
  const res = checkBuildHygiene({ cwd: cliCwd, requireDist });
  for (const e of res.errors) console.error(e);
  if (!res.ok) process.exit(1);
  console.log('build-hygiene: ok');
}
