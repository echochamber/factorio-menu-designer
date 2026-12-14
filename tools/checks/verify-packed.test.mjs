// Verifies publishable @echochamber/* packages pack cleanly via pnpm pack with zero private/workspace/asset leaks
// and that every declared export subpath executes in an isolated Node module process.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { findAssetViolations } from './asset-guard.mjs';

const REPO = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');

function packToDir(dirName) {
  const pkgDir = join(REPO, 'packages', dirName);
  const workDir = mkdtempSync(join(tmpdir(), `fui-pack-${dirName}-`));
  const out = execFileSync('pnpm', ['--dir', pkgDir, 'pack', '--pack-destination', workDir], {
    encoding: 'utf8',
  }).trim();
  const tgz = out.split('\n').at(-1);
  assert.ok(tgz && tgz.endsWith('.tgz'), `expected tarball path from pnpm pack, got: ${out}`);

  const extractDir = join(workDir, 'unpacked');
  mkdirSync(extractDir, { recursive: true });
  execFileSync('tar', ['-xzf', tgz, '-C', extractDir]);

  const list = execFileSync('tar', ['-tzf', tgz], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
    .map((p) => p.replace(/^package\//, ''));
  assert.deepEqual(findAssetViolations(list), [], `tarball ${dirName} must not contain game assets`);

  return { workDir, pkgDir, root: join(extractDir, 'package') };
}

function verifyTarballMetadata(root, pkgJsonExpectedName) {
  const pkgJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(pkgJson.name, pkgJsonExpectedName);
  assert.equal(pkgJson.private, undefined);
  assert.equal(pkgJson.license, 'MIT');
  assert.equal(pkgJson.publishConfig?.access, 'public');
  assert.equal(pkgJson.publishConfig?.registry, undefined, 'publishable package must not pin a private registry URL');

  for (const section of [pkgJson.dependencies, pkgJson.peerDependencies, pkgJson.optionalDependencies]) {
    if (!section) continue;
    for (const [dep, spec] of Object.entries(section)) {
      assert.equal(String(spec).startsWith('workspace:'), false, `${dep} must not contain workspace: spec in packed manifest`);
      assert.equal(dep.startsWith('@factorio-menu-designer/'), false, `publishable tarball must not depend on private ${dep}`);
    }
  }

  for (const [sub, target] of Object.entries(pkgJson.exports ?? {})) {
    assert.ok(typeof target === 'object' && target.default && target.types, `export ${sub} must declare default and types`);
    const resolved = join(root, target.default);
    assert.equal(existsSync(resolved), true, `missing packed export target ${target.default}`);
    const js = readFileSync(resolved, 'utf8');
    assert.doesNotMatch(js, /\.\.\/\.\.\//, `${sub} must not escape packed package root`);
  }
  return pkgJson;
}

test('publishable @echochamber/* packages pack cleanly and resolve all declared subpaths', () => {
  const designer = packToDir('designer');
  const kit = packToDir('kit');

  try {
    verifyTarballMetadata(designer.root, '@echochamber/factorio-menu-designer');
    const designerMods = join(designer.root, 'node_modules');
    mkdirSync(designerMods, { recursive: true });
    symlinkSync(join(designer.pkgDir, 'node_modules', 'yaml'), join(designerMods, 'yaml'));
    symlinkSync(join(designer.pkgDir, 'node_modules', 'zod'), join(designerMods, 'zod'));

    const designerCheck = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
        import * as rootPkg from ${JSON.stringify(pathToFileURL(join(designer.root, 'dist', 'index.js')).href)};
        import * as stylePkg from ${JSON.stringify(pathToFileURL(join(designer.root, 'dist', 'style-types.js')).href)};
        if (
          !rootPkg.parseBlueprintAuto ||
          !rootPkg.validateBlueprint ||
          !rootPkg.emitControlLua ||
          !stylePkg.TYPE_PROPERTIES ||
          !stylePkg.isKnown ||
          !stylePkg.valueSchema
        ) {
          throw new Error('missing expected designer exports');
        }
        const doc = rootPkg.parseBlueprintAuto('<fui-frame name="w"><fui-button>Ok</fui-button></fui-frame>');
        if (doc.roots.length !== 1) throw new Error('failed parse in packed designer');
      `,
      ],
      { cwd: designer.root, encoding: 'utf8' },
    );
    assert.equal(designerCheck, '');

    verifyTarballMetadata(kit.root, '@echochamber/factorio-menu-designer-kit');
    const kitMods = join(kit.root, 'node_modules');
    const kitScopeDir = join(kitMods, '@echochamber');
    mkdirSync(kitScopeDir, { recursive: true });
    symlinkSync(join(kit.pkgDir, 'node_modules', 'zod'), join(kitMods, 'zod'));
    symlinkSync(designer.root, join(kitScopeDir, 'factorio-menu-designer'));

    const kitCheck = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
        import * as kitPkg from ${JSON.stringify(pathToFileURL(join(kit.root, 'dist', 'index.js')).href)};
        import * as stylePkg from ${JSON.stringify(pathToFileURL(join(kit.root, 'dist', 'style-types.js')).href)};
        if (
          !kitPkg.compileKit ||
          !kitPkg.pack ||
          !kitPkg.runKit ||
          !kitPkg.TYPE_PROPERTIES ||
          !stylePkg.TYPE_PROPERTIES ||
          !stylePkg.SHORTHANDS ||
          !stylePkg.isKnown
        ) {
          throw new Error('missing expected kit exports');
        }
      `,
      ],
      { cwd: kit.root, encoding: 'utf8' },
    );
    assert.equal(kitCheck, '');
  } finally {
    rmSync(designer.workDir, { recursive: true, force: true });
    rmSync(kit.workDir, { recursive: true, force: true });
  }
});
