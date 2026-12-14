// Stage 5: the parity report. What each style compiled to, which properties have no adapter yet, what no schema
// knows (new on the game's side), and what changed since the previous report (the one on main).
import type { StyleName } from './brand.js';
import { adapterFor } from './compile.js';
import { compareStrings, hashValue } from './json.js';
import type { CompiledKit, ExtractManifest, NormalisedStyles, ParityReport, StyleStatus } from './schemas.js';

export function buildReport(
  norm: NormalisedStyles,
  compiled: CompiledKit,
  extract: ExtractManifest,
  previous: ParityReport | null,
): Omit<ParityReport, 'schema' | 'made_from' | 'key'> {
  const styles: ParityReport['styles'] = {};
  const properties: ParityReport['properties'] = {};
  const unknown: Record<string, { styles: StyleName[]; reason: 'unknown' | 'invalid' }> = {};
  const counts = { theirs: 0, ours: 0, other: 0 };
  const status = { ours: tally(), theirs: tally() };
  const changes = { added: 0, removed: 0, changed: 0 };
  for (const name of Object.keys(norm.styles).sort(compareStrings) as StyleName[]) {
    const s = norm.styles[name]!;
    const c = compiled.classes[name]!;
    counts[s.origin]++;
    if (s.origin !== 'other') bump(status[s.origin], c.status);
    const hashes: Record<string, string> = {};
    for (const p of Object.keys(s.properties).sort(compareStrings)) {
      if (p === 'type') continue;
      hashes[p] = hashValue(s.properties[p]).slice(0, 12);
      const row = (properties[`${s.type}.${p}`] ??= { adapter: adapterFor(s.type, p)?.id ?? null, styles: 0 });
      row.styles++;
    }
    for (const p of s.unknown) (unknown[`${s.type}.${p}`] ??= { styles: [], reason: 'unknown' }).styles.push(name);
    for (const p of Object.keys(s.invalid)) (unknown[`${s.type}.${p}`] ??= { styles: [], reason: 'invalid' }).styles.push(name);
    let changed: ParityReport['styles'][StyleName]['changed'] = null;
    if (previous) {
      const before = previous.styles[name];
      if (!before) { changed = { kind: 'added' }; changes.added++; }
      else {
        const a = Object.keys(hashes).filter((p) => !(p in before.property_hashes));
        const r = Object.keys(before.property_hashes).filter((p) => !(p in hashes));
        const ch = Object.keys(hashes).filter((p) => p in before.property_hashes && before.property_hashes[p] !== hashes[p]);
        if (a.length || r.length || ch.length) {
          changed = { kind: 'changed', ...(a.length ? { properties_added: a } : {}), ...(r.length ? { properties_removed: r } : {}), ...(ch.length ? { properties_changed: ch } : {}) };
          changes.changed++;
        }
      }
    }
    styles[name] = { type: s.type, origin: s.origin, status: c.status, missed: c.missed, changed, property_hashes: hashes };
  }
  if (previous) for (const name of Object.keys(previous.styles) as StyleName[]) {
    if (styles[name]) continue;
    const b = previous.styles[name]!;
    styles[name] = { type: b.type, origin: b.origin, status: b.status, missed: [], changed: { kind: 'removed' }, property_hashes: {} };
    changes.removed++;
  }
  const files: Record<string, ParityReport['files'][string]> = {};
  for (const p of Object.keys(extract.files).sort(compareStrings)) files[p] = extract.files[p]!.sha256;
  const filesChanged = previous
    ? [...new Set([...Object.keys(files), ...Object.keys(previous.files)])].filter((p) => files[p] !== previous.files[p]).sort(compareStrings)
    : [];
  const game = { version: norm.made_from.game_version, mods: norm.made_from.mods };
  const theirsChanged = previous
    ? Object.values(styles).some((s) => s.origin === 'theirs' && s.changed !== null)
    : false;
  const gameChanged = !!previous && (previous.game.version !== game.version || previous.game.mods.join() !== game.mods.join() || theirsChanged);
  const sortedUnknown: ParityReport['unknown'] = {};
  for (const k of Object.keys(unknown).sort(compareStrings)) sortedUnknown[k] = unknown[k]!;
  const sortedProps: ParityReport['properties'] = {};
  for (const k of Object.keys(properties).sort(compareStrings)) sortedProps[k] = properties[k]!;
  return {
    game,
    previous: previous ? { game_version: previous.game.version, sha256: hashValue(previous) } : null,
    styles,
    properties: sortedProps,
    unknown: sortedUnknown,
    files: files as ParityReport['files'],
    files_changed: filesChanged,
    summary: {
      styles: counts,
      ours: status.ours,
      theirs: status.theirs,
      unknown_properties: Object.keys(unknown).length,
      properties_without_adapter: Object.values(properties).filter((r) => r.adapter === null).length,
      changes,
      files_changed: filesChanged.length,
      game_changed: gameChanged,
    },
  };
}

const tally = () => ({ full: 0, partial: 0, no_adapter: 0 });
function bump(t: ReturnType<typeof tally>, s: StyleStatus): void {
  if (s === 'full') t.full++;
  else if (s === 'partial') t.partial++;
  else t.no_adapter++;
}

/** The alarm `check` exits 1 on: one of ours not fully compiled, or the game changed since the previous report. */
export function alarmOf(report: Pick<ParityReport, 'summary'>): string | null {
  const s = report.summary;
  const reasons: string[] = [];
  if (s.ours.partial + s.ours.no_adapter > 0) reasons.push(`${s.ours.partial + s.ours.no_adapter} of ours not fully compiled`);
  if (s.game_changed) reasons.push('the game changed since the previous report');
  return reasons.length ? reasons.join('; ') : null;
}
