// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { ComponentType, ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type {
  Actor, AnnotationBox, Block, BlockContent, ChartSpec, EditorIssue, FieldBox, FieldPlace, FieldRecord,
  ResearchDocument, SuggestionInput, SuggestionPlacement,
} from '@supersolutions/super-editor-core';

export type NativeEditorTheme = Readonly<{
  mode: 'light' | 'dark';
  background: string;
  surface: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  warning: string;
  danger: string;
  positive: string;
  annotation: string;
  field: string;
}>;

export type NativeEditorLabels = typeof import('./reader-model.js').englishLabels;
type CardThemeToken = 'background' | 'surface' | 'surface-raised' | 'border' | 'text' | 'text-muted'
  | 'accent' | 'accent-contrast' | 'positive' | 'negative' | 'warning' | 'info' | 'font-sans' | 'font-mono' | 'radius';

// Keep the renderer props structurally compatible with Protocol's chat-native entry.
export interface NativeCardRenderProps<Spec = unknown> {
  spec: Spec;
  context: {
    theme: 'light' | 'dark';
    placement?: 'inline' | 'panel' | 'document';
    locale?: string;
    partial?: boolean;
    hostTheme?: { mode: 'light' | 'dark'; tokens: Partial<Record<CardThemeToken, string>> };
    respond?: (response: { type: 'submit' | 'select' | 'confirm' | 'cancel' | 'dismiss'; value?: unknown }) => void;
  };
  registerRef?: (handle: {
    ref(
      reference: { target: string; params: Record<string, string[]> } | null,
      event: 'enter' | 'leave' | 'activate',
    ): { ok: true; label?: string } | { ok: false; code: string; reason: string };
  } | null) => void;
}

export type NativeCardRenderer<Component = ComponentType<NativeCardRenderProps>> = {
  kind: string;
  Component: Component;
  validate(spec: unknown): { ok: boolean };
  interactive?: boolean;
};

export type NativeAnnotationsConfig = {
  box: AnnotationBox;
  actor?: Actor;
  authorName?: (actor: Actor) => string;
  onError?: (issues: readonly EditorIssue[]) => void;
};

export type NativeSuggestionsConfig = {
  items: readonly SuggestionInput[];
  onAccept?: (id: string) => void;
  onReject?: (id: string) => void;
  onPlacements?: (placements: readonly SuggestionPlacement[]) => void;
  describe?: (id: string) => string | undefined;
  busy?: ReadonlySet<string>;
};

export type NativeFieldsConfig = {
  box: FieldBox;
  /** A reader without a host action keeps fields read-only. */
  onFieldPress?: (field: FieldRecord, place: FieldPlace) => void;
};

export type NativeReportRenderContext = {
  report: ResearchDocument;
  theme: NativeEditorTheme;
  labels: NativeEditorLabels;
  locale?: string;
  renderDefaultBlock(block: Block): ReactNode;
};

export type ReportViewProps = {
  document: ResearchDocument;
  locale?: string;
  timeZone?: string;
  theme?: NativeEditorTheme['mode'] | Partial<NativeEditorTheme>;
  labels?: Partial<NativeEditorLabels>;
  style?: StyleProp<ViewStyle>;
  header?: ReactNode;
  emptyState?: ReactNode;
  showHeader?: boolean;
  showSources?: boolean;
  loading?: boolean;
  /** Keep the document visible while the host loads a newer revision. */
  refreshing?: boolean;
  /** Enable the platform's pull-to-refresh gesture. The host controls refreshing. */
  onRefresh?: () => void;
  annotations?: NativeAnnotationsConfig;
  suggestions?: NativeSuggestionsConfig;
  fields?: NativeFieldsConfig;
  blockRenderers?: Partial<Record<BlockContent['type'], (block: Block, context: NativeReportRenderContext) => ReactNode>>;
  chartRenderers?: Record<string, (spec: ChartSpec, context: NativeReportRenderContext) => ReactNode>;
  renderBlockActions?: (block: Block) => ReactNode;
  cardRenderers?: readonly NativeCardRenderer[];
  /** Assets are loaded only by the host. Receives validated HTTPS content. */
  renderImage?: (content: Extract<BlockContent, { type: 'image' }>, context: NativeReportRenderContext) => ReactNode;
  renderEmbed?: (content: Extract<BlockContent, { type: 'embed' }>, context: NativeReportRenderContext) => ReactNode;
  onOpenLink?: (url: string) => void;
  onToggleTodo?: (blockId: string, itemIndex: number, checked: boolean) => void;
  onIssues?: (issues: readonly EditorIssue[]) => void;
  onRenderError?: (error: unknown, block: Block) => void;
};
