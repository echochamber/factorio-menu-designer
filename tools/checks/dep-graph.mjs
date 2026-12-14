// Single source of truth for the directed zone and workspace-package dependency DAG.
// Any new workspace package or top-level source directory fails closed until declared here.

const zone = (spec) =>
  Object.freeze({
    ...spec,
    allow: Object.freeze([...spec.allow]),
    ...(spec.pkg ? { pkg: Object.freeze({ ...spec.pkg }) } : {}),
  });

export const ZONES = Object.freeze({
  'packages/designer': zone({
    layer: 0,
    env: 'pure',
    allow: [],
    pkg: { name: '@echochamber/factorio-menu-designer', dir: 'packages/designer', src: 'src', publishable: true },
  }),

  'packages/kit': zone({
    layer: 1,
    env: 'node',
    allow: ['packages/designer'],
    pkg: { name: '@echochamber/factorio-menu-designer-kit', dir: 'packages/kit', src: 'src', publishable: true },
  }),

  'packages/editor-core': zone({
    layer: 1,
    env: 'pure',
    allow: ['packages/designer'],
    pkg: { name: '@factorio-menu-designer/editor-core', dir: 'packages/editor-core', src: 'src', publishable: false },
  }),

  'packages/workbench-ui': zone({
    layer: 2,
    env: 'portable-dom',
    allow: ['packages/designer', 'packages/editor-core'],
    pkg: { name: '@factorio-menu-designer/workbench-ui', dir: 'packages/workbench-ui', src: 'src', publishable: false },
  }),

  'apps/playground': zone({
    layer: 3,
    env: 'browser-dom',
    allow: ['packages/designer', 'packages/editor-core', 'packages/workbench-ui'],
    pkg: { name: '@factorio-menu-designer/playground', dir: 'apps/playground', src: 'src', publishable: false },
  }),

  // VS Code extension workspace manifest + strictly isolated runtime zones (ext vs webview).
  'apps/vscode': zone({
    layer: 3,
    env: 'node',
    allow: ['packages/designer', 'packages/kit', 'packages/editor-core', 'packages/workbench-ui'],
    pkg: { name: '@factorio-menu-designer/vscode', dir: 'apps/vscode', publishable: false },
  }),

  'apps/vscode/ext': zone({
    layer: 3,
    env: 'vscode-node',
    allow: ['packages/designer', 'packages/editor-core'],
  }),

  'apps/vscode/webview': zone({
    layer: 3,
    env: 'portable-dom',
    allow: ['packages/designer', 'packages/editor-core', 'packages/workbench-ui'],
  }),

  tools: zone({
    layer: 4,
    env: 'node',
    allow: ['packages/designer', 'packages/kit', 'packages/editor-core'],
  }),
});

/** Classify a repo-relative file path into its declared zone (fail-closed: returns null when unmapped). */
export function classifyZone(relPath, zones = ZONES) {
  if (!relPath) return null;
  const norm = relPath.replaceAll('\\', '/');
  if (norm.startsWith('packages/')) {
    const parts = norm.split('/');
    if (parts.length < 3 || !parts[1]) return null;
    const z = `packages/${parts[1]}`;
    return zones[z] ? { zone: z } : null;
  }
  if (norm.startsWith('apps/vscode/')) {
    if (norm.startsWith('apps/vscode/ext/')) {
      return zones['apps/vscode/ext'] ? { zone: 'apps/vscode/ext' } : null;
    }
    if (norm.startsWith('apps/vscode/webview/')) {
      return zones['apps/vscode/webview'] ? { zone: 'apps/vscode/webview' } : null;
    }
    return null;
  }
  if (norm.startsWith('apps/')) {
    const parts = norm.split('/');
    if (parts.length < 3 || !parts[1]) return null;
    const z = `apps/${parts[1]}`;
    return zones[z] ? { zone: z } : null;
  }
  if (norm.startsWith('tools/')) {
    return zones.tools ? { zone: 'tools' } : null;
  }
  return null;
}

/** Return true iff importing `toPath` from `fromPath` is permitted by `zones`. */
export function isAllowedEdge(fromPath, toPath, zones = ZONES) {
  const from = classifyZone(fromPath, zones);
  const to = classifyZone(toPath, zones);
  if (!from || !to) return false;
  if (from.zone === to.zone) return true;
  return Boolean(zones[from.zone]?.allow?.includes(to.zone));
}

/** Verify that `zones` itself forms a closed acyclic dependency graph. */
export function validateArchitecture(zones = ZONES) {
  const errors = [];
  const names = Object.keys(zones).sort();
  for (const z of names) {
    for (const dep of zones[z]?.allow ?? []) {
      if (!zones[dep]) errors.push(`unknown target zone in ${z}: ${dep}`);
      else if (dep === z) errors.push(`self-dependency in zone ${z}`);
    }
  }

  const state = new Map();
  const seenCycles = new Set();
  const stack = [];
  const visit = (z) => {
    state.set(z, 1);
    stack.push(z);
    for (const dep of zones[z]?.allow ?? []) {
      if (!zones[dep] || dep === z) continue;
      if (state.get(dep) === 1) {
        const start = stack.indexOf(dep);
        const cyc = [...stack.slice(start), dep].join(' -> ');
        if (!seenCycles.has(cyc)) {
          seenCycles.add(cyc);
          errors.push(`zone cycle: ${cyc}`);
        }
      } else if (!state.has(dep)) {
        visit(dep);
      }
    }
    stack.pop();
    state.set(z, 2);
  };
  for (const z of names) {
    if (!state.has(z)) visit(z);
  }
  return errors.sort();
}

/** Validate workspace directory coverage and internal package.json dependencies against `zones`. */
export function checkManifestDeps({ manifests = {}, workspaceDirs = [] } = {}, zones = ZONES) {
  const pkgNameToZone = new Map();
  const pkgDirToZone = new Map();
  for (const [z, spec] of Object.entries(zones)) {
    if (!spec?.pkg) continue;
    pkgNameToZone.set(spec.pkg.name, z);
    pkgDirToZone.set(spec.pkg.dir, z);
  }

  const errors = new Set();
  for (const dir of workspaceDirs) {
    if (!pkgDirToZone.has(dir)) {
      errors.add(`unmapped workspace directory in pnpm-workspace.yaml: ${dir}`);
    }
  }

  const entries = manifests instanceof Map ? [...manifests.entries()] : Object.entries(manifests);
  for (const [rawDir, pkgJson] of entries) {
    const dir = rawDir === '' ? '.' : rawDir;
    const fromZone = dir === '.' ? (zones.tools ? 'tools' : null) : pkgDirToZone.get(dir) ?? null;
    if (!fromZone) {
      errors.add(`unmapped package manifest: ${dir}/package.json`);
      continue;
    }

    const expectedSpec = zones[fromZone]?.pkg;
    if (expectedSpec && expectedSpec.publishable === false && pkgJson?.private !== true) {
      errors.add(`${dir}/package.json must set "private": true for internal zone ${fromZone}`);
    }
    if (expectedSpec && expectedSpec.publishable === true && pkgJson?.private === true) {
      errors.add(`${dir}/package.json must not set "private": true for publishable zone ${fromZone}`);
    }

    const allDepMaps = [
      ['dependencies', pkgJson?.dependencies],
      ['optionalDependencies', pkgJson?.optionalDependencies],
      ['peerDependencies', pkgJson?.peerDependencies],
      ['devDependencies', pkgJson?.devDependencies],
    ];
    for (const [section, depMap] of allDepMaps) {
      if (!depMap || typeof depMap !== 'object') continue;
      for (const [depName, depVersion] of Object.entries(depMap)) {
        const toZone = pkgNameToZone.get(depName);
        if (!toZone) continue;
        if (toZone !== fromZone && !zones[fromZone]?.allow?.includes(toZone)) {
          errors.add(`${dir}/package.json (${fromZone}) -> ${depName} (${toZone})`);
        }
        if (String(depVersion) !== 'workspace:*') {
          errors.add(`${dir}/package.json ${section}.${depName} must use "workspace:*" (got ${String(depVersion)})`);
        }
      }
    }
  }

  return [...errors].sort();
}
