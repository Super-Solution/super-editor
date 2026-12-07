// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
'use client';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { SuggestionInput, SuggestionPlacement } from '@supersolutions/super-editor-core';
import { attachSuggestions } from '@supersolutions/super-editor-ui';
import type { AttachSuggestionsOptions, SuggestionsHandle } from '@supersolutions/super-editor-ui';

/** What `suggestions` on `ReportView` takes: the changes, and how the layer behaves (see `attachSuggestions`). */
export type SuggestionsConfig = Omit<AttachSuggestionsOptions, 'placements' | 'container'> & {
  /** The changes to show. Give a new array when one is accepted, rejected or added; the same array is not looked at again. */
  items: readonly SuggestionInput[];
  /** Told where each change ended up, including the ones that could not be shown and why (`status`), so the host can say so. */
  onPlacements?: (placements: readonly SuggestionPlacement[]) => void;
};

/**
 * Draws the ✓ and ✗ of suggested changes over the document that contains this component. `ReportView` renders it for you when given
 * `suggestions`; it renders one hidden element and attaches to the nearest document around it, so it must be a child of the document's element.
 */
export function Suggestions({ placements, items: _items, onPlacements, ...config }: SuggestionsConfig & { placements: readonly SuggestionPlacement[] }): ReactNode {
  const anchor = useRef<HTMLSpanElement>(null), handle = useRef<SuggestionsHandle | null>(null), latest = useRef(config), seen = useRef(onPlacements);
  latest.current = config; seen.current = onPlacements;
  const { highlight, labels } = config, key = JSON.stringify([highlight, labels]);
  useEffect(() => {
    const root = anchor.current?.closest<HTMLElement>('.super-editor-document');
    if (!root) return;
    const attached = attachSuggestions(root, {
      placements: [], onAccept: id => latest.current.onAccept(id), onReject: id => latest.current.onReject(id),
      describe: id => latest.current.describe?.(id), highlight, ...(labels ? { labels } : {}),
      get busy() { return latest.current.busy; },
    });
    handle.current = attached;
    return () => { attached.destroy(); handle.current = null; };
  }, [key, highlight, labels]);
  useEffect(() => { handle.current?.set(placements); seen.current?.(placements); }, [placements, key]);
  const busy = config.busy;
  useEffect(() => { handle.current?.refresh(); }, [busy]);
  return <span ref={anchor} hidden data-se-suggestions="" />;
}
