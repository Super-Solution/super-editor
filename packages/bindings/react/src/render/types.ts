// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { ReactNode } from 'react';
import type { Actor, Block, BlockContent, ChartSpec, ResearchDocument } from '@supersolutions/super-editor-core';
import type { Labels, SharedRenderOptions } from '@supersolutions/super-editor-ui';
import type { AnnotationsConfig } from '../annotations/Annotations.js';
import type { SuggestionsConfig } from '../suggestions/Suggestions.js';
import type { FieldsConfig } from '../fields/Fields.js';

export type ReactRenderContext = {
  report: ResearchDocument; options: ReportViewProps; labels: Labels;
  renderDefaultBlock(block: Block): ReactNode;
};
export type ReactBlockRenderer = (block: Block, context: ReactRenderContext) => ReactNode;
export type ReactChartRenderer = (spec: ChartSpec, context: ReactRenderContext) => ReactNode;

export type ReportViewProps = SharedRenderOptions & {
  document: ResearchDocument;
  /** Replace how one block type renders. Return `context.renderDefaultBlock(block)` to fall back. */
  blockRenderers?: Partial<Record<BlockContent['type'], ReactBlockRenderer>> | undefined;
  /** Replace how one chart kind renders (for example a candlestick view from your own charting library). */
  chartRenderers?: Record<string, ReactChartRenderer> | undefined;
  /** Extra UI after each block (edit buttons, comment markers). A new function identity re-renders every block. */
  renderBlockActions?: ((block: Block) => ReactNode) | undefined;
  /**
   * Blocks that render only near the viewport. `true` (default) turns it on above 300 blocks; a number sets the threshold;
   * `false` renders everything. Needs IntersectionObserver; without it (and on the server) every block renders, so
   * hydrating a very large server-rendered document should pass `virtualize={false}`.
   */
  virtualize?: boolean | number | undefined;
  /** Re-render a block only when its id, version, or the document facts it depends on change. Default true. */
  memoize?: boolean | undefined;
  /** Shown instead of the blocks when the document has none. `false` shows nothing. */
  emptyState?: ReactNode | undefined;
  /** Replace the title and metadata header. */
  header?: ReactNode | undefined;
  /** Show a document skeleton instead of content while loading. */
  loading?: boolean | undefined;
  /** Who made the latest change, for the screen-reader announcement ("updated by an agent"). */
  lastActor?: Actor['kind'] | undefined;
  /** Turn off the polite live announcement when the revision changes. */
  announce?: boolean | undefined;
  /**
   * Comments pinned on the document, kept in an `AnnotationBox` (core). The commented words are highlighted, each annotation has a pin
   * in the margin and a thread, and people comment by selecting text or with comment mode. Annotations are not part of the document
   * and never reach an export. See docs/ANNOTATIONS.md.
   */
  annotations?: AnnotationsConfig | undefined;
  /**
   * Suggested changes shown as tracked changes: the words to go struck through, the words to come highlighted, a ✓ and a ✗ beside each
   * (see `previewSuggestions` and `attachSuggestions`). `document` stays the real document: the view draws a marked copy and never
   * saves it, and accepting is the host's (`onAccept`). Read-only views only: `ReportEditor` does not take it.
   */
  suggestions?: SuggestionsConfig | undefined;
  /**
   * Blanks to fill in ("定作人：___", "[Client name]"): a click on a blank opens a box to fill it, linked blanks fill together, and a list of
   * all blanks reaches each one by keyboard (see `FieldBox` and `attachFields`). Filling changes the document through the box's service;
   * pass the document it produces back as `document`. See docs/FIELDS.md.
   */
  fields?: FieldsConfig | undefined;
};
