// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { ResearchDocument } from '@supersolutions/super-editor-core';
import { h } from '../editor/dom.js';
import { revealBlock } from '../render/dom.js';
import { outlineEntries } from '../render/helpers.js';
import { resolveLabels, type PartialLabels } from '../render/labels.js';
import { panel, type PanelHandle } from './panel.js';

export type OutlineOptions = {
  document: ResearchDocument;
  /** Highlights this entry. Omit to follow the scroll position automatically. */
  activeId?: string | null | undefined;
  /** Called after navigating (scrolling and focusing) to an entry. */
  onNavigate?: ((id: string) => void) | undefined;
  /** Deepest nesting to show. Default 3. */
  maxDepth?: number | undefined;
  /** Scroll container to track when it is not the page. */
  scrollRoot?: HTMLElement | null | undefined;
  /** Document or element that contains the rendered blocks. Default: the page. */
  contentRoot?: ParentNode | null | undefined;
  labels?: PartialLabels | undefined;
  className?: string | undefined;
};

/** A navigable outline of sections and headings. The current section follows scrolling. */
export function mountOutline(host: HTMLElement, options: OutlineOptions): PanelHandle<OutlineOptions> {
  const dom = host.ownerDocument, view = dom.defaultView;
  let tracked: string | null = null;
  const entriesOf = (current: OutlineOptions) => outlineEntries(current.document).filter((entry) => entry.depth < (current.maxDepth ?? 3));
  /** The last heading whose top has scrolled past 96 px from the top of the scroll area. */
  const active = (current: OutlineOptions): string | null => {
    const ids = entriesOf(current).map((entry) => entry.id), root = current.scrollRoot;
    const top = root ? root.getBoundingClientRect().top : 0;
    let found: string | null = null;
    for (const id of ids) {
      const node = (root ?? current.contentRoot ?? dom).querySelector<HTMLElement>(`[data-block-id="${id}"]`);
      if (!node) continue;
      if (node.getBoundingClientRect().top - top <= 96) found = id; else break;
    }
    return found ?? ids[0] ?? null;
  };
  return panel(host, options, (current) => {
    const labels = resolveLabels(current.labels), entries = entriesOf(current);
    const here = current.activeId === undefined ? (tracked ?? active(current)) : current.activeId;
    return h(dom, 'nav', { class: `se-panel se-outline${current.className ? ` ${current.className}` : ''}`, 'aria-label': labels.outline.navigation },
      h(dom, 'h2', { class: 'se-panel-title' }, labels.outline.title),
      entries.length === 0 ? h(dom, 'p', { class: 'se-panel-empty' }, labels.outline.empty) : h(dom, 'ol', { class: 'se-outline-list' },
        ...entries.map((entry) => h(dom, 'li', { class: 'se-outline-item', 'data-depth': entry.depth, 'data-type': entry.type, 'data-active': entry.id === here },
          h(dom, 'a', {
            href: `#${entry.id}`, 'data-se-key': entry.id, 'aria-current': entry.id === here ? 'location' : undefined, style: { 'padding-left': `${0.6 + entry.depth * 0.9}rem` },
            onclick: (event: Event) => { if (revealBlock(current.contentRoot ?? dom, entry.id)) event.preventDefault(); current.onNavigate?.(entry.id); },
          }, entry.title || '—')))));
  }, (current, render) => {
    if (!view) return;
    let frame = 0;
    const compute = (): void => {
      frame = 0;
      if (current().activeId !== undefined) return;
      const next = active(current());
      if (next !== tracked) { tracked = next; render(); }
    };
    const schedule = (): void => { if (!frame) frame = view.requestAnimationFrame(compute); };
    const root = current().scrollRoot;
    const target: EventTarget = root ?? view;
    target.addEventListener('scroll', schedule, { passive: true });
    view.addEventListener('resize', schedule);
    schedule();
    return () => { target.removeEventListener('scroll', schedule); view.removeEventListener('resize', schedule); if (frame) view.cancelAnimationFrame(frame); };
  });
}
