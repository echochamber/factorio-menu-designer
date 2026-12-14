// Offline-first Factorio 2.0 quick-reference modal controller shared across Browser and VS Code Webview hosts.
import {
  FACTORIO_DOCS,
  lookupFactorioDoc,
  searchFactorioDocs,
  type DocCategory,
  type FactorioDocEntry,
} from '@factorio-menu-designer/editor-core';
import { byId } from './shared-ui.js';

const DOC_CATEGORY_ORDER: readonly { key: DocCategory; label: string }[] = [
  { key: 'element', label: 'Elements' },
  { key: 'style', label: 'Styles' },
  { key: 'event', label: 'Events' },
  { key: 'property', label: 'Properties' },
  { key: 'concept', label: 'Concepts' },
];

export interface DocsModalOptions {
  onVisibilityChange?: (open: boolean) => void;
}

export class DocsModalController {
  private readonly modal = byId<HTMLDivElement>('docs-modal');
  private readonly extLink = byId<HTMLAnchorElement>('docs-ext-link');
  private readonly btnClose = byId<HTMLButtonElement>('btn-docs-close');
  private readonly searchInput = byId<HTMLInputElement>('docs-search');
  private readonly navList = byId<HTMLDivElement>('docs-nav-list');
  private readonly topicTitle = byId<HTMLHeadingElement>('docs-topic-title');
  private readonly topicSub = byId<HTMLDivElement>('docs-topic-sub');
  private readonly topicSummary = byId<HTMLParagraphElement>('docs-topic-summary');
  private readonly topicFields = byId<HTMLDivElement>('docs-topic-fields');
  private readonly topicExample = byId<HTMLPreElement>('docs-topic-example');
  private readonly topicRelated = byId<HTMLDivElement>('docs-topic-related');
  private activeDocId = FACTORIO_DOCS[0]!.id;

  constructor(private readonly opts: DocsModalOptions = {}) {
    this.btnClose.addEventListener('click', () => this.close());
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });
    this.searchInput.addEventListener('input', () => {
      this.renderNav();
      const first = searchFactorioDocs(this.searchInput.value)[0];
      if (first && first.id !== this.activeDocId) {
        this.renderTopic(first);
        this.renderNav();
      }
    });
  }

  isOpen(): boolean {
    return !this.modal.hidden;
  }

  getSearchInput(): HTMLInputElement {
    return this.searchInput;
  }

  open(topicOrToken?: FactorioDocEntry | string): void {
    const entry =
      typeof topicOrToken === 'string'
        ? (lookupFactorioDoc(topicOrToken) ?? FACTORIO_DOCS[0]!)
        : (topicOrToken ?? FACTORIO_DOCS[0]!);
    this.searchInput.value = '';
    this.renderTopic(entry);
    this.renderNav();
    this.modal.hidden = false;
    this.opts.onVisibilityChange?.(true);
    this.searchInput.focus();
  }

  close(): void {
    if (this.modal.hidden) return;
    this.modal.hidden = true;
    this.opts.onVisibilityChange?.(false);
  }

  private renderTopic(entry: FactorioDocEntry): void {
    this.activeDocId = entry.id;
    this.extLink.href = entry.url;
    this.topicTitle.textContent = entry.title;
    this.topicSub.textContent = entry.subtitle;
    this.topicSummary.textContent = entry.summary;

    if (entry.fields?.length) {
      this.topicFields.hidden = false;
      const rows = entry.fields.map((f) => {
        const div = document.createElement('div');
        div.className = 'docs-field-row';
        const code = document.createElement('code');
        code.textContent = f.name;
        const desc = document.createElement('span');
        desc.textContent = f.desc;
        div.append(code, desc);
        return div;
      });
      this.topicFields.replaceChildren(...rows);
    } else {
      this.topicFields.hidden = true;
      this.topicFields.replaceChildren();
    }

    if (entry.example) {
      this.topicExample.hidden = false;
      this.topicExample.textContent = entry.example;
    } else {
      this.topicExample.hidden = true;
    }

    if (entry.related?.length) {
      this.topicRelated.hidden = false;
      const label = document.createElement('span');
      label.className = 'status-text';
      label.textContent = 'Related:';
      const buttons = entry.related
        .map((id) => lookupFactorioDoc(id))
        .filter((e): e is FactorioDocEntry => Boolean(e))
        .map((rel) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'link-subtle';
          btn.textContent = rel.title.replace(/^defines\.events\./, '');
          btn.title = rel.title;
          btn.addEventListener('click', () => {
            this.renderTopic(rel);
            this.renderNav();
          });
          return btn;
        });
      this.topicRelated.replaceChildren(label, ...buttons);
    } else {
      this.topicRelated.hidden = true;
      this.topicRelated.replaceChildren();
    }
  }

  private renderNav(): void {
    const results = searchFactorioDocs(this.searchInput.value);
    const byCategory = new Map<DocCategory, FactorioDocEntry[]>();
    for (const entry of results) {
      const list = byCategory.get(entry.category);
      if (list) list.push(entry);
      else byCategory.set(entry.category, [entry]);
    }

    const nodes: HTMLElement[] = [];
    for (const group of DOC_CATEGORY_ORDER) {
      const entries = byCategory.get(group.key);
      if (!entries?.length) continue;
      const heading = document.createElement('div');
      heading.className = 'docs-nav-group';
      heading.textContent = group.label;
      nodes.push(heading);

      for (const entry of entries) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'docs-nav-item';
        if (entry.id === this.activeDocId) btn.classList.add('active');
        btn.textContent = entry.title.replace(/^defines\.events\./, '');
        btn.title = entry.title;
        btn.addEventListener('click', () => {
          this.renderTopic(entry);
          this.renderNav();
        });
        nodes.push(btn);
      }
    }
    this.navList.replaceChildren(...nodes);
  }
}
