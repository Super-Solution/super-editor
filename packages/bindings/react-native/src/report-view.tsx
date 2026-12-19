// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Text, View, useColorScheme, type ListRenderItemInfo } from 'react-native';
import {
  ancestorsOf, previewSuggestions, safeUrl, validateDocument,
  type Block, type ResearchDocument, type SuggestionPlacement,
} from '@supersolutions/super-editor-core';
import { BlockBoundary, DefaultBlock, type ReaderBlockContext } from './reader-blocks.js';
import { annotationAnchors, blockMarks, fieldAnchors, readerLabels, readerRows, readerTime, resolveReaderTheme, type ReaderRow } from './reader-model.js';
import { CommentPins, CommentSheet, FieldValues, SuggestionActions, useSidecarRecords, type CommentTarget } from './reader-sidecars.js';
import type { NativeEditorLabels, NativeEditorTheme, ReportViewProps } from './reader-types.js';

const keyOf = ({ block }: ReaderRow): string => block.id;
const noSuggestions: SuggestionPlacement[] = [];

/** Native read-only rendering of the same versioned document used by the core and Web bindings. */
export function ReportView(props: ReportViewProps): ReactNode {
  const systemMode = useColorScheme();
  const theme = useMemo(() => resolveReaderTheme(systemMode, props.theme), [systemMode, props.theme]);
  const labels = useMemo(() => readerLabels(props.locale, props.labels), [props.locale, props.labels]);
  const validated = useMemo(() => validateDocument(props.document), [props.document]);
  const onIssues = props.onIssues;

  useEffect(() => {
    if (!validated.ok) onIssues?.(validated.issues);
  }, [validated, onIssues]);

  if (!validated.ok) return <View style={[{ flex: 1, backgroundColor: theme.background, padding: 16 }, props.style]}>
    <Text role="alert" style={{ color: theme.danger }}>{labels.invalid}</Text>
  </View>;
  return <ReportContent key={validated.value.id} original={validated.value} options={props} theme={theme} labels={labels} />;
}

function BlockBody({ block, context }: { block: Block; context: ReaderBlockContext }): ReactNode {
  const custom = context.options.blockRenderers?.[block.content.type];
  return <>
    {custom?.(block, context) ?? <DefaultBlock block={block} context={context} />}
    {context.options.renderBlockActions?.(block)}
  </>;
}

function ReportContent({ original, options, theme, labels }: {
  original: ResearchDocument;
  options: ReportViewProps;
  theme: NativeEditorTheme;
  labels: NativeEditorLabels;
}): ReactNode {
  const { annotations, suggestions, fields, locale } = options;
  const [folds, setFolds] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const [comment, setComment] = useState<{
    target: CommentTarget;
    box: NonNullable<ReportViewProps['annotations']>['box'];
    actorId: string | undefined;
    actorKind: string | undefined;
  }>();
  const [target, setTarget] = useState<string>();
  const list = useRef<FlatList<ReaderRow>>(null);
  const retry = useRef<{ timer?: ReturnType<typeof setTimeout>; attempts: number }>({ attempts: 0 });

  const commentRecords = useSidecarRecords(annotations?.box);
  const fieldRecords = useSidecarRecords(fields?.box);
  const notesByBlock = useMemo(() => annotationAnchors(original, commentRecords), [original, commentRecords]);
  const fieldsByBlock = useMemo(() => fieldAnchors(original, fieldRecords), [original, fieldRecords]);
  const suggestionItems = suggestions?.items;
  const preview = useMemo(() => suggestionItems ? previewSuggestions(original, suggestionItems) : null, [original, suggestionItems]);
  const placements = preview?.placements ?? noSuggestions;
  const report = preview?.document ?? original;
  const originalBlocks = useMemo(() => new Map(original.blocks.map(block => [block.id, block])), [original]);
  const rows = useMemo(() => readerRows(report, folds), [report, folds]);
  const changesByBlock = useMemo(() => {
    const result = new Map<string | null, SuggestionPlacement[]>();
    for (const placement of placements) {
      const id = placement.blockId ?? null;
      const entries = result.get(id);
      if (entries) entries.push(placement);
      else result.set(id, [placement]);
    }
    return result;
  }, [placements]);
  const reportContext = {
    report, theme, labels, ...(locale ? { locale } : {}),
  };
  const annotationActor = annotations?.actor;
  if (comment && (comment.box !== annotations?.box || comment.actorId !== annotationActor?.id || comment.actorKind !== annotationActor?.kind)) {
    setComment(undefined);
  }
  const openComment = (blockId: string | null, id?: string): void => {
    if (annotations) setComment({
      target: { blockId, ...(id === undefined ? {} : { id }) },
      box: annotations.box,
      actorId: annotationActor?.id,
      actorKind: annotationActor?.kind,
    });
  };

  const announcePlacements = suggestions?.onPlacements;
  useEffect(() => {
    announcePlacements?.(placements);
  }, [placements, announcePlacements]);

  const jumpTo = (id: string): void => {
    const parents = ancestorsOf(original, id);
    if (parents.some(block => block.content.type === 'toggle')) {
      setFolds(previous => {
        const next = new Map(previous);
        for (const block of parents) if (block.content.type === 'toggle') next.set(block.id, true);
        return next;
      });
    }
    retry.current.attempts = 0;
    setTarget(id);
  };
  useEffect(() => {
    if (!target) return;
    const index = rows.findIndex(row => row.block.id === target);
    if (index >= 0) list.current?.scrollToIndex({ index, viewPosition: 0, animated: false });
    setTarget(undefined);
  }, [target, rows]);
  useEffect(() => () => clearTimeout(retry.current.timer), []);
  const retryScroll = ({ index, averageItemLength }: { index: number; averageItemLength: number }): void => {
    const state = retry.current;
    if (state.attempts >= 3) return;
    state.attempts++;
    list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false });
    clearTimeout(state.timer);
    state.timer = setTimeout(() => list.current?.scrollToIndex({ index, viewPosition: 0, animated: false }), 80);
  };

  const renderItem = ({ item }: ListRenderItemInfo<ReaderRow>): ReactNode => {
    const { block, depth } = item;
    const canonical = originalBlocks.get(block.id) ?? block;
    const notes = notesByBlock.get(block.id);
    const fieldEntries = fieldsByBlock.get(block.id);
    const changes = changesByBlock.get(block.id);
    const open = block.content.type === 'toggle' && (folds.get(block.id) ?? block.content.open);
    const context: ReaderBlockContext = {
      ...reportContext, options, open, jumpTo,
      // A preview with inserted words does not share the original text offsets.
      marks: !changes?.some(change => change.status === 'shown') && (notes || fieldEntries) ? blockMarks(block, notes, fieldEntries) : [],
      toggle: () => setFolds(previous => new Map(previous).set(block.id, !open)),
      renderDefaultBlock: entry => <DefaultBlock block={entry} context={context} />,
    };
    const citationNames = block.citationIds.map(id => report.citations.find(item => item.id === id)?.title ?? id);
    return <View style={{ marginLeft: Math.min(depth, 5) * 9, gap: 7 }}>
      <BlockBoundary block={canonical} context={context}>
        <BlockBody block={block} context={context} />
      </BlockBoundary>
      {citationNames.length ? <Text style={{ color: theme.muted }}>{labels.sources} · {citationNames.join(' · ')}</Text> : null}
      {notes?.length || annotations?.actor ? <CommentPins notes={notes ?? []} context={context}
        canAdd={Boolean(annotations?.actor)}
        onOpen={id => openComment(block.id, id)} /> : null}
      {suggestions && changes ? changes.map(placement => <SuggestionActions key={placement.id} placement={placement}
        config={suggestions} context={context} />) : null}
      {fields && fieldEntries ? <FieldValues entries={fieldEntries} config={fields} context={context} /> : null}
    </View>;
  };
  const detachedNotes = notesByBlock.get(null);
  const detachedFields = fieldsByBlock.get(null);
  const detachedChanges = changesByBlock.get(null);
  const header = options.showHeader === false ? null : options.header ?? <View style={{ gap: 6 }}>
    <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 25, fontWeight: '700' }}>{report.title || labels.untitled}</Text>
    <Text style={{ color: theme.muted }}>{labels.revision} {report.revision} · {labels.updated} {readerTime(report.updatedAt, locale, options.timeZone)}</Text>
  </View>;
  const sources = options.showSources === false || report.citations.length === 0 ? null : <View style={{ gap: 6 }}>
    <Text accessibilityRole="header" style={{ color: theme.text, fontWeight: '700', fontSize: 18 }}>{labels.sources}</Text>
    {report.citations.map(citation => {
      const url = safeUrl(citation.url);
      const onPress = url && options.onOpenLink ? () => options.onOpenLink?.(url) : undefined;
      return <Text key={citation.id} selectable accessibilityRole={onPress ? 'link' : undefined} onPress={onPress}
        style={{ color: onPress ? theme.accent : theme.text, paddingVertical: 6 }}>{citation.title}</Text>;
    })}
  </View>;
  const footer = !options.loading && (sources || detachedNotes || detachedFields || detachedChanges) ? <View style={{ gap: 10 }}>
    {sources}
    {detachedNotes ? <CommentPins notes={detachedNotes} context={reportContext} canAdd={false}
      onOpen={id => openComment(null, id)} /> : null}
    {detachedFields && fields ? <FieldValues entries={detachedFields} config={fields} context={reportContext} /> : null}
    {detachedChanges && suggestions ? detachedChanges.map(placement => <SuggestionActions key={placement.id}
      placement={placement} config={suggestions} context={reportContext} />) : null}
  </View> : null;
  const empty = options.loading ? <View style={{ alignItems: 'center', padding: 15, gap: 8 }}>
    <ActivityIndicator color={theme.accent} />
    <Text accessibilityLiveRegion="polite" style={{ color: theme.muted }}>{labels.loading}</Text>
  </View> : options.emptyState === undefined ? <Text style={{ color: theme.muted }}>{labels.empty}</Text>
    : options.emptyState;
  const closeComments = useCallback(() => setComment(undefined), []);

  return <View style={[{ flex: 1, backgroundColor: theme.background }, options.style]}>
    <FlatList
      ref={list} data={options.loading ? [] : rows} keyExtractor={keyOf}
      renderItem={renderItem} keyboardShouldPersistTaps="handled" initialNumToRender={12}
      onScrollToIndexFailed={retryScroll}
      {...(options.onRefresh ? { onRefresh: options.onRefresh, refreshing: options.refreshing ?? false } : {})}
      contentContainerStyle={{ width: '100%', maxWidth: 840, alignSelf: 'center', padding: 16, gap: 14 }}
      {...(header === null ? {} : { ListHeaderComponent: <View>{header}</View> })}
      {...(empty === null || empty === false ? {} : { ListEmptyComponent: <View>{empty}</View> })}
      {...(footer === null ? {} : { ListFooterComponent: footer })}
    />
    {comment && annotations ? <CommentSheet key={comment.target.id ?? comment.target.blockId ?? 'detached'}
      target={comment.target} anchors={notesByBlock} config={annotations}
      original={original} context={reportContext} onClose={closeComments} /> : null}
  </View>;
}
