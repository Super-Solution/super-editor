// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View,
} from 'react-native';
import { ANNOTATION_LIMITS, type AnnotationRecord, type AnnotationResult, type LocatedPart, type SuggestionPlacement } from '@supersolutions/super-editor-core';
import { ReaderAction } from './reader-blocks.js';
import { findAnnotationThread, readerTime, type ReaderAnnotations, type ReaderFields } from './reader-model.js';
import type { NativeAnnotationsConfig, NativeFieldsConfig, NativeReportRenderContext, NativeSuggestionsConfig } from './reader-types.js';

const empty: never[] = [];
export function useSidecarRecords<Record>(box?: { snapshot(): Record[]; subscribe(listener: () => void): () => void }): readonly Record[] {
  const store = useMemo(() => {
    let current: readonly Record[] = box?.snapshot() ?? empty;
    return {
      read: () => current,
      subscribe(listener: () => void) {
        if (!box) return () => {};
        const publish = () => {
          current = box.snapshot();
          listener();
        };
        const off = box.subscribe(publish);
        publish();
        return off;
      },
    };
  }, [box]);
  return useSyncExternalStore(store.subscribe, store.read, store.read);
}

const actions = { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' } as const;
type SidecarContext = Omit<NativeReportRenderContext, 'renderDefaultBlock'>;
export type ReaderNote = { record: AnnotationRecord; parts: LocatedPart[] };

export function CommentPins({ notes, context, canAdd, onOpen }: {
  notes: readonly ReaderNote[];
  context: SidecarContext;
  canAdd: boolean;
  onOpen: (id?: string) => void;
}): ReactNode {
  const { theme, labels } = context;
  if (notes.length === 0 && !canAdd) return null;
  return <View style={actions}>
    {notes.map(({ record }, index) => <ReaderAction key={record.id}
      label={`${labels.annotations} ${index + 1}${record.status === 'resolved' ? ` · ${labels.resolved}` : ''}`}
      context={context} onPress={() => onOpen(record.id)} />)}
    {canAdd ? <Pressable accessibilityRole="button" accessibilityLabel={labels.addComment}
      onPress={() => onOpen()} style={{ minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center' }}>
      <Text style={{ color: theme.accent, fontSize: 20 }}>＋</Text>
    </Pressable> : null}
  </View>;
}

export function SuggestionActions({ placement, config, context }: {
  placement: SuggestionPlacement;
  config: NativeSuggestionsConfig;
  context: SidecarContext;
}): ReactNode {
  const { labels, theme } = context;
  const shown = placement.status === 'shown';
  const why = config.describe?.(placement.id);
  const reason = {
    shown: '', unchanged: labels.unchanged, 'not-found': labels.notFound,
    ambiguous: labels.ambiguous, overlap: labels.overlap, unsupported: labels.unsupported,
  }[placement.status];
  const busy = config.busy?.has(placement.id) ?? false;
  return <View style={{ gap: 6, padding: 10, borderWidth: 1, borderColor: theme.border, borderRadius: 8 }}>
    <Text accessibilityRole="header" style={{ color: theme.text, fontWeight: '600' }}>{labels.suggested}</Text>
    {why ? <Text style={{ color: theme.muted }}>{why}</Text> : null}
    {shown ? <>
      {placement.deleted ? <Text selectable style={{ color: theme.danger }}>{labels.deleted} · {placement.deleted}</Text> : null}
      {placement.inserted ? <Text selectable style={{ color: theme.positive }}>{labels.inserted} · {placement.inserted}</Text> : null}
    </> : <Text style={{ color: theme.muted }}>{reason}</Text>}
    {(shown && config.onAccept) || config.onReject ? <View style={actions}>
      {shown && config.onAccept ? <ReaderAction label={labels.accept} context={context} disabled={busy}
        onPress={() => config.onAccept?.(placement.id)} /> : null}
      {config.onReject ? <ReaderAction label={labels.reject} context={context} disabled={busy}
        onPress={() => config.onReject?.(placement.id)} /> : null}
    </View> : null}
  </View>;
}

export function FieldValues({ entries, config, context }: {
  entries: NonNullable<ReturnType<ReaderFields['get']>>;
  config: NativeFieldsConfig;
  context: SidecarContext;
}): ReactNode {
  const { labels, theme } = context;
  return <View style={{ gap: 5 }}>
    {entries.map(({ record, place }) => {
      const status = place.state === 'edited' ? labels.anchorEdited : place.state === 'orphaned' ? labels.anchorOrphaned
        : record.value ? labels.filled : labels.unfilled;
      const label = [record.label, status, record.linked && record.group ? labels.linked : null, record.value].filter(Boolean).join(' · ');
      return config.onFieldPress && place.state === 'ok' ? <ReaderAction key={record.id} label={label} context={context}
        onPress={() => config.onFieldPress?.(record, place)} /> : <Text key={record.id} selectable style={{ color: theme.muted }}>
        {label}
      </Text>;
    })}
  </View>;
}

type Draft = { mode: 'add' | 'reply' | 'edit'; value: string };
export type CommentTarget = { blockId: string | null; id?: string };

export function CommentSheet({ target, anchors, config, context, onClose, original }: {
  target: CommentTarget;
  anchors: ReaderAnnotations;
  config: NativeAnnotationsConfig;
  context: SidecarContext;
  onClose: () => void;
  original: NativeReportRenderContext['report'];
}): ReactNode {
  const { labels, theme } = context;
  const [selected, setSelected] = useState(target.id);
  const [draft, setDraft] = useState<Draft | null>(target.id === undefined && target.blockId !== null && config.actor
    ? { mode: 'add', value: '' } : null);
  const [failed, setFailed] = useState(false);
  const notes = anchors.get(target.blockId) ?? [];
  const current = useMemo(() => findAnnotationThread(anchors, target.blockId, selected), [anchors, target.blockId, selected]);
  const { actor, box, authorName } = config;
  const sameActor = actor !== undefined && current !== undefined
    && actor.id === current.record.author.id && actor.kind === current.record.author.kind;
  const mayModerate = Boolean(actor && (actor.kind === 'human' || sameActor));
  const complete = <T,>(result: AnnotationResult<T>): boolean => {
    setFailed(!result.ok);
    if (!result.ok) config.onError?.(result.issues);
    return result.ok;
  };
  const choose = (id?: string): void => {
    setSelected(id);
    setDraft(null);
    setFailed(false);
  };
  const submit = (): void => {
    if (!draft || !actor || !draft.value.trim()) return;
    if (draft.mode === 'add' && target.blockId !== null) {
      const result = box.add(original, { author: actor, body: draft.value, parts: [{ blockId: target.blockId }] });
      if (complete(result) && result.ok) choose(result.value.id);
    } else if (current) {
      const result = draft.mode === 'reply' ? box.reply(current.record.id, actor, draft.value)
        : box.edit(current.record.id, actor, draft.value);
      if (complete(result)) setDraft(null);
    }
  };
  const askDelete = (id: string): void => {
    if (!actor) return;
    Alert.alert(labels.removeComment, undefined, [
      { text: labels.cancel, style: 'cancel' },
      { text: labels.remove, style: 'destructive', onPress: () => { if (complete(box.remove(id, actor))) choose(); } },
    ]);
  };
  const name = (identity: NonNullable<NativeAnnotationsConfig['actor']>): string => authorName?.(identity) ?? identity.id;
  const states = {
    ok: '', moved: labels.anchorMoved, edited: labels.anchorEdited, orphaned: labels.anchorOrphaned,
  } as const;
  return <Modal visible transparent animationType="none" onRequestClose={onClose}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0007' }}>
      <View accessibilityViewIsModal style={{
        backgroundColor: theme.background, maxHeight: '85%', paddingTop: 12, paddingHorizontal: 14, paddingBottom: 18,
        borderTopLeftRadius: 18, borderTopRightRadius: 18, gap: 8,
      }}>
        <View style={{ ...actions, justifyContent: 'space-between' }}>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 20, fontWeight: '700' }}>{labels.annotations}</Text>
          <ReaderAction label={labels.dismiss} context={context} onPress={onClose} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
          {!current && !draft ? notes.map(({ record }) => <ReaderAction key={record.id} label={record.body}
            context={context} onPress={() => choose(record.id)} />) : null}
          {current ? <>
            <Text style={{ color: theme.muted }}>{name(current.record.author)} · {readerTime(current.record.createdAt, context.locale)}</Text>
            {current.record.status === 'resolved' ? <Text style={{ color: theme.positive }}>{labels.resolved}</Text> : null}
            {[...new Set(current.parts.map(part => states[part.state]).filter(Boolean))].map(state => <Text key={state}
              style={{ color: theme.warning }}>{state}</Text>)}
            <Text selectable style={{ color: theme.text, fontSize: 16 }}>{current.record.body}</Text>
            {current.record.replies.map(reply => <View key={reply.id} style={{ padding: 10, backgroundColor: theme.surface, borderRadius: 8, gap: 4 }}>
              <Text style={{ color: theme.muted }}>{name(reply.author)}</Text>
              <Text selectable style={{ color: theme.text }}>{reply.text}</Text>
            </View>)}
            <View style={actions}>
              {actor ? <ReaderAction label={labels.reply} context={context}
                onPress={() => setDraft({ mode: 'reply', value: '' })} /> : null}
              {sameActor ? <ReaderAction label={labels.edit} context={context}
                onPress={() => setDraft({ mode: 'edit', value: current.record.body })} /> : null}
              {actor && mayModerate ? <>
                <ReaderAction label={current.record.status === 'open' ? labels.resolve : labels.reopen} context={context}
                  onPress={() => complete(box.setResolved(current.record.id, actor, current.record.status === 'open'))} />
                <ReaderAction label={labels.remove} context={context} destructive onPress={() => askDelete(current.record.id)} />
              </> : null}
            </View>
          </> : null}
          {draft ? <View style={{ gap: 8 }}>
            <TextInput accessibilityLabel={labels.comment} placeholder={labels.comment} placeholderTextColor={theme.muted}
              value={draft.value} multiline submitBehavior="newline" textAlignVertical="top" maxLength={ANNOTATION_LIMITS.body}
              onChangeText={value => setDraft({ ...draft, value })}
              style={{ color: theme.text, fontSize: 16, minHeight: 88, maxHeight: 200, padding: 10, borderColor: theme.border, borderWidth: 1, borderRadius: 8 }} />
            <View style={actions}>
              <ReaderAction label={labels.cancel} context={context} onPress={() => setDraft(null)} />
              <ReaderAction label={labels.save} context={context} disabled={!draft.value.trim()} onPress={submit} />
            </View>
          </View> : null}
          {!current && !draft && actor && target.blockId !== null ? <ReaderAction label={labels.addComment}
            context={context} onPress={() => setDraft({ mode: 'add', value: '' })} /> : null}
          {failed ? <Text role="alert" style={{ color: theme.danger }}>{labels.commentFailed}</Text> : null}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
