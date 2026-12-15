// Brief stepped fade-out highlight in the active VS Code text editor after applying a picker edit or revealing a line.
import * as vscode from 'vscode';

export interface EditorLineFlasher {
  flash: (editor: vscode.TextEditor, lineIdx: number, colorKind?: 'style' | 'sprite') => void;
  dispose: () => void;
}

export function createEditorLineFlasher(): EditorLineFlasher {
  let activeCleanup: (() => void) | null = null;

  const flash = (editor: vscode.TextEditor, lineIdx: number, colorKind: 'style' | 'sprite' = 'style') => {
    activeCleanup?.();
    const clampedLine = Math.max(0, Math.min(lineIdx, Math.max(0, editor.document.lineCount - 1)));
    const lineRange = editor.document.lineAt(clampedLine).range;
    editor.revealRange(lineRange, vscode.TextEditorRevealType.InCenterIfOutsideViewport);

    const rgb = colorKind === 'sprite' ? '127, 209, 201' : '232, 155, 45';
    const borderHex = colorKind === 'sprite' ? '#7fd1c9' : '#e89b2d';
    const stages = [
      { bg: `rgba(${rgb}, 0.28)`, borderColor: borderHex, ms: 320 },
      { bg: `rgba(${rgb}, 0.14)`, borderColor: `rgba(${rgb}, 0.6)`, ms: 300 },
      { bg: `rgba(${rgb}, 0.06)`, borderColor: `rgba(${rgb}, 0.28)`, ms: 300 },
    ];

    let currentDeco: vscode.TextEditorDecorationType | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (currentDeco) {
        currentDeco.dispose();
        currentDeco = null;
      }
      if (activeCleanup === cleanup) activeCleanup = null;
    };
    activeCleanup = cleanup;

    const applyStage = (idx: number) => {
      if (disposed) return;
      if (currentDeco) {
        currentDeco.dispose();
        currentDeco = null;
      }
      const stage = stages[idx];
      if (!stage) {
        cleanup();
        return;
      }
      currentDeco = vscode.window.createTextEditorDecorationType({
        isWholeLine: true,
        backgroundColor: stage.bg,
        borderWidth: '0 0 0 3px',
        borderStyle: 'solid',
        borderColor: stage.borderColor,
        overviewRulerColor: borderHex,
      });
      editor.setDecorations(currentDeco, [lineRange]);
      timer = setTimeout(() => applyStage(idx + 1), stage.ms);
    };

    applyStage(0);
  };

  return {
    flash,
    dispose: () => activeCleanup?.(),
  };
}
