#!/usr/bin/env node
// Verifies every *.noslop.json plan in the repository matches its generated sibling *.md file.
// Runs in pnpm check:static, pnpm check, .githooks/pre-push, and CI without external dependencies.
//   node tools/checks/readme-sync.mjs [--cwd <dir>]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'out', 'build', '.factorio-ui-kit-cache']);
const MARK_TEMPLATE = '<!-- Built by noslop from {plan}. Edit the plan, then run: readme build {plan} -->';

function cell(text) {
  return String(text).replace(/\|/g, '\\|').replace(/\n/g, ' ').trim();
}

function collapsed(block, body) {
  return block.collapsed
    ? `<details>\n<summary>${String(block.collapsed).trim()}</summary>\n\n${body}\n\n</details>`
    : body;
}

function packageName(rootDir) {
  if (!rootDir) return null;
  const pkgPath = join(rootDir, 'package.json');
  if (!existsSync(pkgPath)) return null;
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    return typeof pkg.name === 'string' && pkg.name ? pkg.name : null;
  } catch {
    return null;
  }
}

function normalizeCode(code) {
  const expanded = String(code).replace(/\t/g, '    ').replace(/\r\n/g, '\n');
  const rawLines = expanded.split('\n');
  const indents = rawLines.filter((l) => l.trim().length > 0).map((l) => l.match(/^[ ]*/)[0].length);
  const minIndent = indents.length > 0 ? Math.min(...indents) : 0;
  const lines = rawLines.map((l) => (l.length >= minIndent ? l.slice(minIndent) : l));
  while (lines.length > 0 && !lines[0].trim()) lines.shift();
  while (lines.length > 0 && !lines[lines.length - 1].trim()) lines.pop();
  return lines.map((l) => l.replace(/[ \t]+$/, ''));
}

function diagramMd(block) {
  const quote = (text) => `"${String(text).replace(/"/g, "'")}"`;
  const key = (id) => `n_${String(id).replace(/[^A-Za-z0-9]/g, '_')}`;
  const node = (n) => `${key(n.id)}[${quote(n.label || n.id)}]`;
  const out = [`flowchart ${block.direction || 'TD'}`];
  const grouped = new Map();
  for (const n of block.nodes) {
    const g = n.group ?? null;
    if (!grouped.has(g)) grouped.set(g, []);
    grouped.get(g).push(n);
  }
  for (const [group, nodes] of grouped.entries()) {
    if (group === null) {
      for (const n of nodes) out.push(`  ${node(n)}`);
    } else {
      out.push(`  subgraph g_${String(group).replace(/[^A-Za-z0-9]/g, '_')}[${quote(group)}]`);
      for (const n of nodes) out.push(`    ${node(n)}`);
      out.push('  end');
    }
  }
  for (const e of block.edges) {
    const label = e.label ? `|${quote(e.label)}|` : '';
    out.push(`  ${key(e.from)} -->${label} ${key(e.to)}`);
  }
  return `${String(block.caption).trim()}\n\n\`\`\`mermaid\n${out.join('\n')}\n\`\`\``;
}

function blockMd(block, rootDir = null) {
  const t = block.type;
  if (t === 'install') {
    const name = packageName(rootDir);
    const setup = block.setup ? `\n\n${String(block.setup).trim()}` : '';
    const also = (block.also || []).map((x) => ` ${x}`).join('');
    return `\`\`\`bash\npnpm add ${block.dev ? '-D ' : ''}${name || '<package>'}${also}\n\`\`\`${setup}`;
  }
  if (t === 'text') {
    return String(block.text).trim();
  }
  if (t === 'note') {
    return `> [!NOTE]\n> ${String(block.text).trim()}`;
  }
  if (t === 'list') {
    return collapsed(
      block,
      block.items.map((i) => `- **${String(i.name).trim()}:** ${String(i.says).trim()}`).join('\n'),
    );
  }
  if (t === 'steps') {
    return block.items
      .map((i, idx) => {
        const head = `${idx + 1}. ${String(i.do).trim()}`;
        return i.detail ? `${head}\n   ${String(i.detail).trim()}` : head;
      })
      .join('\n');
  }
  if (t === 'links') {
    return collapsed(
      block,
      block.items.map((i) => `- [${String(i.title).trim()}](${i.to}): ${String(i.for).trim()}`).join('\n'),
    );
  }
  if (t === 'commands') {
    const width = Math.max(...block.lines.map((line) => String(line.run).length));
    const body = block.lines
      .map((line) => (line.does ? `${String(line.run).padEnd(width)}   # ${String(line.does).trim()}` : String(line.run)))
      .join('\n');
    return collapsed(block, `\`\`\`${block.lang || 'bash'}\n${body}\n\`\`\``);
  }
  if (t === 'table') {
    const cols = block.columns;
    const out = [
      `| ${cols.map(cell).join(' | ')} |`,
      `| ${cols.map(() => '---').join(' | ')} |`,
    ];
    const groups = block.groups || [{ rows: block.rows }];
    for (const g of groups) {
      if (g.name) {
        out.push(`| ${[`${`**${cell(g.name)}**`}`, ...Array(cols.length - 1).fill('')].join(' | ')} |`);
      }
      for (const r of g.rows) {
        out.push(`| ${r.map(cell).join(' | ')} |`);
      }
    }
    return collapsed(block, out.join('\n'));
  }
  if (t === 'exports') {
    const rows = block.items.map((i) => `| \`${i.name}\` | ${cell(i.says)} |`).join('\n');
    return collapsed(block, `| Export | What it is |\n| --- | --- |\n${rows}`);
  }
  if (t === 'more') {
    const body = block.text
      ? block.text.map((x) => String(x).trim()).join('\n\n')
      : block.items.map((i) => `- **${String(i.name).trim()}:** ${String(i.says).trim()}`).join('\n');
    return `<details>\n<summary>${String(block.summary).trim()}</summary>\n\n${body}\n\n</details>`;
  }
  if (t === 'diagram') {
    return diagramMd(block);
  }
  const lang = String(block.lang || '').toLowerCase() || block.lang;
  return `${String(block.caption).trim()}\n\n\`\`\`${lang}\n${normalizeCode(block.code).join('\n')}\n\`\`\``;
}

export function renderNoslopReadme(plan, planName, rootDir = null) {
  const top = [`# ${String(plan.name).trim()}`, String(plan.what).trim(), String(plan.for).trim()];
  const routes = (plan.elsewhere || []).map(
    (r) => `- **${String(r.if).trim().replace(/:+$/, '')}:** ${String(r.go).trim()}`,
  );
  if (plan.agents) {
    routes.push(`- **You are a coding agent:** read [${plan.agents}](${plan.agents}) instead.`);
  }
  if (routes.length > 0) {
    top.push(routes.join('\n'));
  }
  const parts = [...top];
  for (const s of plan.sections || []) {
    parts.push(`## ${String(s.heading).trim()}`, String(s.lead).trim());
    for (const b of s.blocks || []) {
      parts.push(blockMd(b, rootDir));
    }
  }
  return `${parts.join('\n\n')}\n\n${MARK_TEMPLATE.replace(/\{plan\}/g, planName)}\n`;
}

function findPlanFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      findPlanFiles(join(dir, entry.name), out);
    } else if (entry.isFile() && entry.name.endsWith('.noslop.json')) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

export function checkReadmeSync({ cwd = REPO } = {}) {
  const plans = findPlanFiles(cwd).sort();
  const errors = [];
  for (const planPath of plans) {
    const relPlan = relative(cwd, planPath);
    const planName = basename(planPath);
    const mdPath = planPath.slice(0, -'.noslop.json'.length) + '.md';
    const relMd = relative(cwd, mdPath);
    let plan;
    try {
      plan = JSON.parse(readFileSync(planPath, 'utf8'));
    } catch (err) {
      errors.push(`readme-sync: ${relPlan}: invalid JSON (${err.message})`);
      continue;
    }
    const rootDir = resolve(dirname(planPath), plan.repo || '.');
    const expected = renderNoslopReadme(plan, planName, rootDir);
    if (!existsSync(mdPath)) {
      errors.push(`readme-sync: ${relMd} is missing (expected output of ${relPlan}; run: readme build ${relPlan})`);
      continue;
    }
    const actual = readFileSync(mdPath, 'utf8');
    if (actual !== expected) {
      errors.push(`readme-sync: ${relMd} does not match ${relPlan} (edit ${relPlan} and run: readme build ${relPlan})`);
    }
  }
  return { ok: errors.length === 0, checked: plans.length, errors };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const cwdIdx = process.argv.indexOf('--cwd');
  const cliCwd = cwdIdx !== -1 && process.argv[cwdIdx + 1] ? resolve(process.argv[cwdIdx + 1]) : REPO;
  const res = checkReadmeSync({ cwd: cliCwd });
  for (const err of res.errors) console.error(err);
  if (!res.ok) process.exit(1);
  console.log(`readme-sync: ok (${res.checked} noslop plan(s) match their README.md)`);
}
