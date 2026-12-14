// Pure line-level LCS diff and HTML renderer for comparing generated control.lua / data.lua against a checkpoint.

export interface DiffLine {
  kind: 'same' | 'add' | 'del';
  text: string;
  oldLine?: number;
  newLine?: number;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function diffLines(before: string, after: string): DiffLine[] {
  const a = before === '' ? [] : before.replace(/\r\n/g, '\n').split('\n');
  const b = after === '' ? [] : after.replace(/\r\n/g, '\n').split('\n');

  // Trim identical prefix and suffix to keep DP small and fast.
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }

  const out: DiffLine[] = [];
  for (let i = 0; i < prefix; i++) {
    out.push({ kind: 'same', text: a[i]!, oldLine: i + 1, newLine: i + 1 });
  }

  const midA = a.slice(prefix, a.length - suffix);
  const midB = b.slice(prefix, b.length - suffix);
  const m = midA.length;
  const n = midB.length;

  if (m > 0 && n > 0 && m * n <= 250_000) {
    const dp = new Uint32Array((m + 1) * (n + 1));
    const stride = n + 1;
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (midA[i] === midB[j]) {
          dp[i * stride + j] = dp[(i + 1) * stride + (j + 1)]! + 1;
        } else {
          const down = dp[(i + 1) * stride + j]!;
          const right = dp[i * stride + (j + 1)]!;
          dp[i * stride + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        out.push({ kind: 'same', text: midA[i]!, oldLine: prefix + i + 1, newLine: prefix + j + 1 });
        i++;
        j++;
      } else if (dp[(i + 1) * stride + j]! >= dp[i * stride + (j + 1)]!) {
        out.push({ kind: 'del', text: midA[i]!, oldLine: prefix + i + 1 });
        i++;
      } else {
        out.push({ kind: 'add', text: midB[j]!, newLine: prefix + j + 1 });
        j++;
      }
    }
    while (i < m) {
      out.push({ kind: 'del', text: midA[i]!, oldLine: prefix + i + 1 });
      i++;
    }
    while (j < n) {
      out.push({ kind: 'add', text: midB[j]!, newLine: prefix + j + 1 });
      j++;
    }
  } else {
    for (let i = 0; i < m; i++) {
      out.push({ kind: 'del', text: midA[i]!, oldLine: prefix + i + 1 });
    }
    for (let j = 0; j < n; j++) {
      out.push({ kind: 'add', text: midB[j]!, newLine: prefix + j + 1 });
    }
  }

  for (let s = 0; s < suffix; s++) {
    const oldIdx = a.length - suffix + s;
    const newIdx = b.length - suffix + s;
    out.push({ kind: 'same', text: a[oldIdx]!, oldLine: oldIdx + 1, newLine: newIdx + 1 });
  }

  return out;
}

export function renderDiffHtml(before: string, after: string): {
  html: string;
  added: number;
  removed: number;
} {
  const lines = diffLines(before, after);
  let added = 0;
  let removed = 0;
  const parts: string[] = [];

  for (const line of lines) {
    if (line.kind === 'add') added++;
    else if (line.kind === 'del') removed++;
    const sign = line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' ';
    const oldNum = line.oldLine !== undefined ? String(line.oldLine) : '';
    const newNum = line.newLine !== undefined ? String(line.newLine) : '';
    parts.push(
      `<div class="diff-line diff-line-${line.kind}">` +
        `<span class="diff-gutter">${oldNum}</span>` +
        `<span class="diff-gutter">${newNum}</span>` +
        `<span class="diff-sign">${sign}</span>` +
        `<span class="diff-text">${escapeHtml(line.text) || ' '}</span>` +
      `</div>`,
    );
  }

  return { html: parts.join(''), added, removed };
}
