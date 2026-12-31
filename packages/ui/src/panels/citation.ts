// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { safeUrl } from '@supersolutions/super-editor-core';
import type { Citation } from '@supersolutions/super-editor-core';
import { h } from '../editor/dom.js';
import { hostOf } from '../render/dom.js';
import { resolveLabels, template, type PartialLabels } from '../render/labels.js';
import { panel, type PanelHandle } from './panel.js';

export type CitationOptions = {
  /** The source being cited. When missing (a dangling reference) only the number shows. */
  citation: Citation | undefined;
  /** 1-based number in the document's source list; 0 when unknown. */
  number: number;
  /** Id used for the in-page anchor `#cite-<id>` of the references list. */
  citationId: string;
  labels?: PartialLabels | undefined;
};

let cards = 0;

/**
 * An inline citation marker with a hover and focus card showing the source title, host and dates.
 * Esc dismisses the card; it also opens on keyboard focus, so it is not hover-only.
 */
export function mountCitation(host: HTMLElement, options: CitationOptions): PanelHandle<CitationOptions> {
  const cardId = `se-cite-card-${++cards}`;
  return panel(host, options, ({ citation, number, citationId, labels: given }, dom) => {
    const labels = resolveLabels(given), url = citation ? safeUrl(citation.url) : null, from = citation ? hostOf(citation.url) : '';
    const card = citation ? h(dom, 'span', { class: 'se-citation-card', id: cardId, role: 'tooltip' },
      h(dom, 'strong', { class: 'se-citation-card-title' }, citation.title),
      from ? h(dom, 'span', { class: 'se-citation-card-host' }, from) : null,
      h(dom, 'span', { class: 'se-citation-card-dates' },
        h(dom, 'time', { datetime: citation.accessedAt }, `${labels.citation.accessed}: ${citation.accessedAt}`),
        citation.publishedAt ? h(dom, 'span', {}, ' · ', h(dom, 'time', { datetime: citation.publishedAt }, `${labels.citation.published}: ${citation.publishedAt}`)) : null),
      url ? h(dom, 'a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, labels.citation.open) : null) : null;
    const show = (visible: boolean): void => { if (card) card.style.display = visible ? '' : 'none'; };
    return h(dom, 'sup', { class: 'se-citation', 'data-citation-id': citationId, onmouseenter: () => show(true), onfocusin: () => show(true), onkeydown: (event: KeyboardEvent) => { if (event.key === 'Escape') show(false); } },
      h(dom, 'a', { class: 'se-citation-link', href: `#cite-${citationId}`, 'aria-label': template(labels.blocks.footnote, { number: number || '?' }), 'aria-describedby': citation ? cardId : undefined }, `[${number || '?'}]`),
      card);
  });
}
