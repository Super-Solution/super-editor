// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
'use client';
import { useDeferredValue, useMemo } from 'react';
import type { ReactNode } from 'react';
import type { ResearchDocument } from '@supersolutions/super-editor-core';
import { documentCounts } from '@supersolutions/super-editor-ui';
import type { PartialLabels } from '@supersolutions/super-editor-ui';
import { useLabels } from '../render/context.js';
import { SaveIndicator } from './SaveIndicator.js';
import type { SaveIndicatorProps } from './SaveIndicator.js';

export type StatusBarProps = {
  document: ResearchDocument;
  /** Adds the save indicator. Omit to show only the document counts. */
  save?: Omit<SaveIndicatorProps, 'labels' | 'locale'>;
  /** Extra items (selection count, zoom, collaborators) rendered at the end. */
  children?: ReactNode;
  locale?: string;
  labels?: PartialLabels;
  className?: string;
};

export { documentCounts };

/** Footer for an editor: words, reading time, blocks, charts and revision on the left, save state on the right. */
export function StatusBar({ document, save, children, locale, labels: override, className }: StatusBarProps): ReactNode {
  const labels = useLabels(override);
  // Counting words is linear in document size; let typing stay responsive and catch up a frame later.
  const deferred = useDeferredValue(document);
  const counts = useMemo(() => documentCounts(deferred, labels), [deferred, labels]);
  const items = [counts.words, counts.reading, counts.blocks, counts.charts, counts.revision].filter(Boolean);
  return <div className={`se-status-bar${className ? ` ${className}` : ''}`} role="group" aria-label={labels.status.region}>
    <ul className="se-status-items">{items.map((item) => <li key={item}>{item}</li>)}</ul>
    {children}
    {save ? <SaveIndicator {...save} {...(locale ? { locale } : {})} {...(override ? { labels: override } : {})} /> : null}
  </div>;
}
