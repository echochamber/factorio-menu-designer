// CodeMirror 6 wrapper with Factorio-dark syntax theme, hover docs, and keyboard shortcuts.
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { html } from '@codemirror/lang-html';
import { HighlightStyle, StreamLanguage, bracketMatching, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { lua } from '@codemirror/legacy-modes/mode/lua';
import { yaml } from '@codemirror/legacy-modes/mode/yaml';
import { Compartment, EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  type DecorationSet,
  drawSelection,
  highlightActiveLine,
  hoverTooltip,
  keymap,
  lineNumbers,
  type Tooltip,
} from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { lookupFactorioDoc, type FactorioDocEntry } from '@factorio-menu-designer/editor-core';

export interface TargetHighlightRange {
  from: number;
  to: number;
  kind: 'style' | 'sprite';
  emphasizeLine?: boolean;
}

const setTargetHighlightEffect = StateEffect.define<TargetHighlightRange | null>();

const targetHighlightField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, tr) {
    let next = decorations.map(tr.changes);
    for (const eff of tr.effects) {
      if (eff.is(setTargetHighlightEffect)) {
        const range = eff.value;
        if (!range || range.from >= range.to) {
          next = Decoration.none;
        } else {
          const from = Math.max(0, Math.min(range.from, tr.state.doc.length));
          const to = Math.max(from, Math.min(range.to, tr.state.doc.length));
          if (from < to) {
            const decos = [];
            if (range.emphasizeLine) {
              const line = tr.state.doc.lineAt(from);
              decos.push(
                Decoration.line({
                  class: `cm-target-line cm-target-line-${range.kind}`,
                }).range(line.from),
              );
            }
            decos.push(
              Decoration.mark({
                class: `cm-target-highlight cm-target-highlight-${range.kind}`,
              }).range(from, to),
            );
            next = Decoration.set(decos, true);
          } else {
            next = Decoration.none;
          }
        }
      }
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const darkEditorTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: '#141416',
      color: '#e9e6de',
      fontSize: '12px',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    },
    '.cm-scroller': {
      overflow: 'auto',
      lineHeight: '1.5',
      fontFamily: 'inherit',
    },
    '.cm-content': {
      padding: '10px 0',
      caretColor: '#e89b2d',
    },
    '.cm-line': {
      padding: '0 12px 0 8px',
    },
    '.cm-gutters': {
      backgroundColor: '#18181b',
      color: '#6e6c67',
      borderRight: '1px solid #2b2b30',
      userSelect: 'none',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#222227',
      color: '#b8b4ab',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgb(255 255 255 / 0.03)',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#e89b2d',
      borderLeftWidth: '2px',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'rgb(232 155 45 / 0.24)',
    },
    '.cm-matchingBracket': {
      backgroundColor: 'rgb(232 155 45 / 0.2)',
      outline: '1px solid rgb(232 155 45 / 0.5)',
    },
    '&.cm-focused': {
      outline: 'none',
    },
  },
  { dark: true },
);

const factorioHighlightStyle = HighlightStyle.define([
  { tag: t.comment, color: '#787670', fontStyle: 'italic' },
  { tag: [t.keyword, t.operatorKeyword, t.controlKeyword], color: '#e8a246' },
  { tag: [t.tagName], color: '#f0b865' },
  { tag: [t.attributeName, t.propertyName], color: '#9bc4e8' },
  { tag: [t.string, t.attributeValue], color: '#9cd184' },
  { tag: [t.number, t.bool, t.null, t.atom], color: '#d79ce8' },
  { tag: [t.function(t.variableName), t.definition(t.variableName)], color: '#f3d285' },
  { tag: [t.variableName], color: '#e9e6de' },
  { tag: [t.standard(t.variableName), t.special(t.variableName)], color: '#7fd1c9' },
  { tag: [t.angleBracket, t.punctuation, t.brace, t.squareBracket, t.paren], color: '#8f8c84' },
  { tag: [t.operator], color: '#c4bfb4' },
]);

export type EditorLanguage = 'html' | 'yaml' | 'lua';

export interface CodeEditorOptions {
  parent: HTMLElement;
  lang: EditorLanguage;
  initialValue?: string;
  ariaLabel?: string;
  onChange?: (value: string) => void;
  onCursorChange?: (offset: number) => void;
  onScroll?: () => void;
  onFormat?: () => void;
  onOpenDoc?: (entry: FactorioDocEntry) => void;
  onStyleShortcut?: () => void;
  onSpriteShortcut?: () => void;
  getHoverObstacleRect?: () => DOMRect | null;
}

function rectsOverlap(a: { left: number; right: number; top: number; bottom: number }, b: DOMRect, pad = 4): boolean {
  return a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad;
}

interface HoverTooltipHandle {
  reposition: (() => void) | null;
}

function buildDocHoverExtension(
  onOpenDoc?: (entry: FactorioDocEntry) => void,
  getHoverObstacleRect?: () => DOMRect | null,
  hoverHandle?: HoverTooltipHandle,
): Extension {
  return hoverTooltip(
    (view, pos): Tooltip | null => {
      const line = view.state.doc.lineAt(pos);
      const offset = pos - line.from;
      const text = line.text;

      let start = offset;
      let end = offset;
      while (start > 0 && /[a-zA-Z0-9_-]/.test(text[start - 1]!)) start--;
      while (end < text.length && /[a-zA-Z0-9_-]/.test(text[end]!)) end++;
      if (start === end) return null;

      const word = text.slice(start, end);
      const entry = lookupFactorioDoc(word);
      if (!entry) return null;

      const tokenStart = line.from + start;
      return {
        pos: tokenStart,
        end: line.from + end,
        above: true,
        create(tooltipView) {
          const dom = document.createElement('div');
          dom.className = 'cm-doc-tip';

          const head = document.createElement('div');
          head.className = 'cm-doc-tip-head';
          const title = document.createElement('strong');
          title.textContent = entry.title;
          const sub = document.createElement('span');
          sub.className = 'cm-doc-tip-sub';
          sub.textContent = entry.subtitle;
          head.append(title, sub);

          const body = document.createElement('p');
          body.className = 'cm-doc-tip-body';
          body.textContent = entry.summary;

          const foot = document.createElement('div');
          foot.className = 'cm-doc-tip-foot';
          if (onOpenDoc) {
            const modalBtn = document.createElement('button');
            modalBtn.type = 'button';
            modalBtn.className = 'cm-doc-link';
            modalBtn.textContent = 'Quick reference';
            modalBtn.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              onOpenDoc(entry);
            });
            foot.appendChild(modalBtn);
          }

          const extLink = document.createElement('a');
          extLink.className = 'cm-doc-link';
          extLink.href = entry.url;
          extLink.target = '_blank';
          extLink.rel = 'noopener noreferrer';
          extLink.textContent = 'Factorio Docs ↗';
          foot.appendChild(extLink);

          dom.append(head, body, foot);
          const avoidObstacle = () => {
            const wrap = dom.parentElement;
            const obs = getHoverObstacleRect?.();
            if (!wrap || !obs) return;
            const tipRect = wrap.getBoundingClientRect();
            if (!rectsOverlap(tipRect, obs, 4)) return;

            const base = tooltipView.coordsAtPos(tokenStart);
            const aboveObsTop = obs.top - tipRect.height - 6;
            const belowBothTop = Math.max(base?.bottom ?? obs.bottom, obs.bottom) + 6;
            let targetTop: number | null = null;
            if (aboveObsTop >= 8) {
              targetTop = aboveObsTop;
            } else if (belowBothTop + tipRect.height <= window.innerHeight - 8) {
              targetTop = belowBothTop;
            }

            if (targetTop !== null) {
              const deltaY = targetTop - tipRect.top;
              if (wrap.style.top) {
                wrap.style.top = `${Math.round(parseFloat(wrap.style.top) + deltaY)}px`;
              } else if (wrap.style.bottom) {
                wrap.style.bottom = `${Math.round(parseFloat(wrap.style.bottom) - deltaY)}px`;
              }
            }
          };

          return {
            dom,
            mount() {
              if (hoverHandle) hoverHandle.reposition = avoidObstacle;
            },
            destroy() {
              if (hoverHandle && hoverHandle.reposition === avoidObstacle) {
                hoverHandle.reposition = null;
              }
            },
            getCoords(anchorPos) {
              const base = tooltipView.coordsAtPos(anchorPos);
              if (!base) return { left: 0, right: 0, top: 0, bottom: 0 };
              const obs = getHoverObstacleRect?.();
              // Expand the anchor vertically around an adjacent context bar so CodeMirror places
              // the tooltip cleanly above it (or flips below both near the top of the screen).
              if (obs && obs.bottom >= base.top - 48 && obs.top <= base.bottom + 48) {
                return {
                  left: base.left,
                  right: base.right,
                  top: Math.min(base.top, obs.top - 6),
                  bottom: Math.max(base.bottom, obs.bottom + 6),
                };
              }
              return base;
            },
            positioned() {
              if (hoverHandle) hoverHandle.reposition = avoidObstacle;
              avoidObstacle();
            },
          };
        },
      };
    },
    { hoverTime: 450 },
  );
}

function languageExtensionFor(lang: EditorLanguage): Extension {
  if (lang === 'html') return html();
  if (lang === 'yaml') return StreamLanguage.define(yaml);
  return StreamLanguage.define(lua);
}

export class CodeEditor {
  readonly view: EditorView;
  private readonly langCompartment = new Compartment();
  private readonly hoverHandle: HoverTooltipHandle = { reposition: null };
  private verticalLiftPx = 0;
  private suppressChange = false;

  constructor(opts: CodeEditorOptions) {
    const langExt: Extension = this.langCompartment.of(languageExtensionFor(opts.lang));

    const actionKeymap: Extension[] =
      opts.onStyleShortcut || opts.onSpriteShortcut
        ? [
            keymap.of([
              {
                key: 'Mod-.',
                run: () => {
                  if (!opts.onStyleShortcut) return false;
                  opts.onStyleShortcut();
                  return true;
                },
              },
              {
                key: 'Mod-Shift-.',
                run: () => {
                  if (!opts.onSpriteShortcut) return false;
                  opts.onSpriteShortcut();
                  return true;
                },
              },
            ]),
          ]
        : [];

    const formatKeymap = opts.onFormat
      ? keymap.of([
          {
            key: 'Shift-Alt-f',
            run: () => {
              opts.onFormat?.();
              return true;
            },
          },
          {
            key: 'Mod-Shift-f',
            run: () => {
              opts.onFormat?.();
              return true;
            },
          },
        ])
      : [];

    const extensions: Extension[] = [
      lineNumbers(),
      highlightActiveLine(),
      drawSelection(),
      bracketMatching(),
      history(),
      indentUnit.of('  '),
      EditorState.tabSize.of(2),
      EditorView.lineWrapping,
      langExt,
      darkEditorTheme,
      targetHighlightField,
      syntaxHighlighting(factorioHighlightStyle),
      buildDocHoverExtension(opts.onOpenDoc, opts.getHoverObstacleRect, this.hoverHandle),
      ...actionKeymap,
      formatKeymap,
      keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
      EditorView.contentAttributes.of({
        'aria-label': opts.ariaLabel ?? 'Code editor',
        spellcheck: 'false',
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !this.suppressChange) {
          opts.onChange?.(update.state.doc.toString());
        }
        if (update.selectionSet || update.docChanged || update.focusChanged || update.geometryChanged) {
          opts.onCursorChange?.(update.state.selection.main.head);
        }
      }),
    ];

    this.view = new EditorView({
      state: EditorState.create({
        doc: opts.initialValue ?? '',
        extensions,
      }),
      parent: opts.parent,
    });

    if (opts.onScroll) {
      this.view.scrollDOM.addEventListener('scroll', opts.onScroll, { passive: true });
    }
  }

  /** Switches syntax highlighting language dynamically without recreating the editor view. */
  setLanguage(lang: EditorLanguage) {
    this.view.dispatch({
      effects: this.langCompartment.reconfigure(languageExtensionFor(lang)),
    });
  }

  /** Highlights a target range (e.g. style/sprite value or tag name) while hovering a context action. */
  setTargetHighlight(range: TargetHighlightRange | null) {
    this.view.dispatch({
      effects: setTargetHighlightEffect.of(range),
    });
  }

  /** Returns viewport coordinates for a document offset if visible inside the editor scroll viewport. */
  getOffsetCoords(offset: number): DOMRect | null {
    const clamped = Math.max(0, Math.min(offset, this.view.state.doc.length));
    const coords = this.view.coordsAtPos(clamped);
    if (!coords) return null;
    const scroller = this.view.scrollDOM.getBoundingClientRect();
    if (coords.bottom < scroller.top + 2 || coords.top > scroller.bottom - 2) {
      return null;
    }
    return new DOMRect(
      coords.left,
      coords.top,
      Math.max(12, coords.right - coords.left),
      Math.max(18, coords.bottom - coords.top),
    );
  }

  /** Returns viewport coordinates spanning the full visual height of the line at offset (including wrapped lines). */
  getLineAnchorCoords(offset: number): DOMRect | null {
    const clamped = Math.max(0, Math.min(offset, this.view.state.doc.length));
    const line = this.view.state.doc.lineAt(clamped);
    const leadMatch = /^\s*/.exec(line.text);
    const firstCharOffset = line.from + (leadMatch ? leadMatch[0]!.length : 0);
    const startRect = this.getOffsetCoords(Math.min(firstCharOffset, line.to));
    if (!startRect) return null;
    const endCoords = this.view.coordsAtPos(line.to);
    const bottom = endCoords ? Math.max(startRect.bottom, endCoords.bottom) : startRect.bottom;
    return new DOMRect(startRect.left, startRect.top, startRect.width, bottom - startRect.top);
  }

  getScrollerRect(): DOMRect {
    return this.view.scrollDOM.getBoundingClientRect();
  }

  repositionHoverTooltip() {
    this.hoverHandle.reposition?.();
  }

  /**
   * Visually shifts editor layers vertically via CSS transform (negative = lift up) without
   * mutating scrollHeight or creating/shifting scrollbars.
   */
  setVerticalLift(offsetPx: number) {
    this.verticalLiftPx = offsetPx;
    this.view.scrollDOM.style.setProperty('--editor-lift-y', `${Math.round(offsetPx)}px`);
  }

  getVerticalLift(): number {
    return this.verticalLiftPx;
  }

  getScrollTop(): number {
    return this.view.scrollDOM.scrollTop;
  }

  setScrollTop(top: number) {
    this.view.scrollDOM.scrollTop = Math.max(0, top);
  }

  /** Adds temporary bottom padding so lines near EOF can glide upward without permanently creating a scrollbar. */
  setBottomOverscroll(px: number) {
    this.view.contentDOM.style.paddingBottom = px > 0 ? `${Math.round(px) + 10}px` : '';
  }

  /** Smoothly animates editor scrollTop over durationMs; returns a cancel function. */
  animateScrollTop(targetTop: number, durationMs = 420, onStep?: () => void, onDone?: () => void): () => void {
    const scroller = this.view.scrollDOM;
    const startTop = scroller.scrollTop;
    const clampedTarget = Math.max(0, targetTop);
    const delta = clampedTarget - startTop;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (Math.abs(delta) < 1 || durationMs <= 0 || reduced) {
      scroller.scrollTop = clampedTarget;
      onStep?.();
      onDone?.();
      return () => {};
    }

    let rafId = 0;
    let cancelled = false;
    const startTime = performance.now();

    const tick = (now: number) => {
      if (cancelled) return;
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      scroller.scrollTop = startTop + delta * eased;
      onStep?.();
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        onDone?.();
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }

  getValue(): string {
    return this.view.state.doc.toString();
  }

  setValue(text: string, cursorOffset?: number) {
    const current = this.getValue();
    if (current === text && cursorOffset === undefined) return;
    this.suppressChange = true;
    try {
      const clamped =
        cursorOffset !== undefined ? Math.max(0, Math.min(cursorOffset, text.length)) : undefined;
      this.view.dispatch({
        changes: current !== text ? { from: 0, to: current.length, insert: text } : undefined,
        selection: clamped !== undefined ? { anchor: clamped } : undefined,
      });
    } finally {
      this.suppressChange = false;
    }
  }

  applyEdit(text: string, cursorOffset?: number) {
    const current = this.getValue();
    const clamped =
      cursorOffset !== undefined
        ? Math.max(0, Math.min(cursorOffset, text.length))
        : Math.min(this.getCursor(), text.length);
    this.view.dispatch({
      changes: { from: 0, to: current.length, insert: text },
      selection: { anchor: clamped },
    });
  }

  applySpan(from: number, to: number, insert: string, cursorOffset?: number) {
    const docLen = this.view.state.doc.length;
    const clampedFrom = Math.max(0, Math.min(from, docLen));
    const clampedTo = Math.max(clampedFrom, Math.min(to, docLen));
    const nextLen = docLen - (clampedTo - clampedFrom) + insert.length;
    const anchor =
      cursorOffset !== undefined
        ? Math.max(0, Math.min(cursorOffset, nextLen))
        : Math.min(clampedFrom + insert.length, nextLen);
    this.view.dispatch({
      changes: { from: clampedFrom, to: clampedTo, insert },
      selection: { anchor },
    });
  }

  getCursor(): number {
    return this.view.state.selection.main.head;
  }

  setCursor(offset: number) {
    const clamped = Math.max(0, Math.min(offset, this.view.state.doc.length));
    this.view.dispatch({ selection: { anchor: clamped } });
  }

  focus() {
    this.view.focus();
  }

  goToLine(lineNum: number) {
    const clamped = Math.max(1, Math.min(lineNum, this.view.state.doc.lines));
    const line = this.view.state.doc.line(clamped);
    const leadMatch = /^\s*/.exec(line.text);
    const pos = line.from + (leadMatch ? leadMatch[0]!.length : 0);
    this.view.dispatch({
      selection: { anchor: pos },
      scrollIntoView: true,
    });
    this.view.focus();
  }

  destroy() {
    this.view.destroy();
  }
}
