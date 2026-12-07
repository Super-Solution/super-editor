// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, Text, TextInput, View, type TextInputEndEditingEvent } from 'react-native';
import { FIELD_LIMITS, safeUrl, type Citation } from '@supersolutions/super-editor-core';
import { draftText, formatDraft, replaceDraftText, selectionHasMark, type BlockDraft, type FieldDraft, type InlineChange, type TextSelection } from './edit-model.js';
import type { EditorInteractionLabels } from './editor-labels.js';
import type { NativeEditorTheme } from './reader-types.js';

type SheetControlProps = { colors: NativeEditorTheme; labels: EditorInteractionLabels; close: () => void };

export function EditorButton({ label, colors, onPress, disabled = false, selected = false }: {
  label: string;
  colors: NativeEditorTheme;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
}): ReactNode {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => ({
      minWidth: 48, minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'center',
      borderRadius: 9, borderWidth: 1, borderColor: selected ? colors.accent : colors.border,
      backgroundColor: selected || pressed ? colors.background : colors.surface, opacity: disabled ? 0.5 : 1,
    })}>
    <Text style={{ color: selected ? colors.accent : colors.text, fontWeight: '600' }}>{label}</Text>
  </Pressable>;
}

const inputStyle = (colors: NativeEditorTheme) => ({
  minHeight: 52, color: colors.text, backgroundColor: colors.background, borderColor: colors.border,
  borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 17,
});
const buttonRow = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;

function useNativeCommit(commit: (text: string) => void) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const finishing = useRef(false);
  const discardEndEditing = useRef(false);
  const latestText = useRef<string | undefined>(undefined);
  useLayoutEffect(() => () => { finishing.current = false; }, []);
  return {
    input,
    onFocus() { discardEndEditing.current = false; },
    trackText(text: string) { latestText.current = text; },
    cancel() {
      if (finishing.current) discardEndEditing.current = true;
      finishing.current = false;
    },
    submit(text: string) {
      if (finishing.current) return;
      const current = input.current;
      if (!current?.isFocused()) { commit(latestText.current ?? text); return; }
      // Let the native input finish composition before saving its final value.
      finishing.current = true;
      current.blur();
    },
    onEndEditing(event: TextInputEndEditingEvent) {
      if (discardEndEditing.current) { discardEndEditing.current = false; return; }
      latestText.current = event.nativeEvent.text;
      if (!finishing.current) return;
      finishing.current = false;
      commit(latestText.current);
    },
  };
}

function EditSheet({ title, children, colors, close }: { title: string; children: ReactNode; colors: NativeEditorTheme; close: () => void }): ReactNode {
  return <Modal visible transparent animationType="none" onRequestClose={close}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.47)' }}>
      <View accessibilityViewIsModal style={{
        maxHeight: '94%', minHeight: 250, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12,
        borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: colors.surface,
      }}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 19, fontWeight: '700', marginBottom: 12 }}>{title}</Text>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 12 }}>
          {children}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

function DraftError({ message, colors }: { message: string; colors: NativeEditorTheme }): ReactNode {
  return message ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.danger }}>{message}</Text> : null;
}

type FormatPanel = { kind: 'link' | 'citation'; selection: TextSelection };

function LinkInput({ apply, labels, colors, close }: SheetControlProps & { apply: (change: InlineChange) => void }): ReactNode {
  const [value, setValue] = useState(''), [error, setError] = useState(false);
  const editing = useNativeCommit(text => {
    const href = safeUrl(text.trim(), { httpsOnly: true });
    if (!href) { setError(true); return; }
    apply({ kind: 'link', href });
  });
  const dismiss = () => { editing.cancel(); close(); };
  return <>
    <TextInput ref={editing.input} onFocus={editing.onFocus} accessibilityLabel={labels.linkAddress} placeholder={labels.linkAddress} placeholderTextColor={colors.muted}
      autoFocus inputMode="url" autoCapitalize="none" autoCorrect={false} value={value}
      onChangeText={next => { editing.trackText(next); setValue(next); setError(false); }} onEndEditing={editing.onEndEditing} style={inputStyle(colors)} />
    <DraftError message={error ? labels.linkInvalid : ''} colors={colors} />
    <View style={buttonRow}>
      <EditorButton label={labels.save} colors={colors} onPress={() => editing.submit(value)} />
      <EditorButton label={labels.removeLink} colors={colors} onPress={() => { editing.cancel(); apply({ kind: 'link' }); }} />
      <EditorButton label={labels.cancel} colors={colors} onPress={dismiss} />
    </View>
  </>;
}

export function BlockSheet({ initial, citations, save, colors, labels, close }: SheetControlProps & {
  initial: BlockDraft;
  citations: readonly Citation[];
  save: (draft: BlockDraft) => string;
}): ReactNode {
  const [content, setContent] = useState(initial.content);
  const [selection, setSelection] = useState<TextSelection>({ start: 0, end: 0 });
  const [panel, setPanel] = useState<FormatPanel>(), [error, setError] = useState('');
  const rich = 'runs' in content;
  const multiline = rich || content.type === 'code';
  const selectedText = selection.start !== selection.end;
  const editing = useNativeCommit(text => {
    const final = replaceDraftText(content, text);
    setContent(final);
    if (final === initial.content) close();
    else setError(save({ ...initial, content: final }));
  });
  const apply = (change: InlineChange, range = panel?.selection ?? selection) => {
    setContent(current => formatDraft(current, range, change));
    setPanel(undefined);
  };
  const closePanel = () => setPanel(undefined);
  const dismiss = () => { editing.cancel(); close(); };
  return <EditSheet title={labels.editText} colors={colors} close={panel ? closePanel : dismiss}>
    {panel?.kind === 'link' ? <LinkInput apply={apply} labels={labels} colors={colors} close={closePanel} /> : null}
    {panel?.kind === 'citation' ? <>
      <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '600' }}>{labels.citation}</Text>
      {citations.map(citation => <EditorButton key={citation.id} label={citation.title} colors={colors}
        onPress={() => apply({ kind: 'citation', id: citation.id })} />)}
      <View style={buttonRow}><EditorButton label={labels.cancel} colors={colors} onPress={closePanel} /></View>
    </> : null}
    {!panel ? <>
      <TextInput ref={editing.input} onFocus={editing.onFocus} accessibilityLabel={labels.editText} autoFocus multiline={multiline} submitBehavior={multiline ? 'newline' : 'blurAndSubmit'}
        value={draftText(content)} onChangeText={text => {
          editing.trackText(text);
          setContent(current => replaceDraftText(current, text));
          setError('');
        }}
        onEndEditing={editing.onEndEditing}
        onSelectionChange={event => setSelection(event.nativeEvent.selection)} autoCorrect={content.type !== 'code'}
        style={[inputStyle(colors), multiline && { minHeight: 112, textAlignVertical: 'top' }]} />
      {rich ? <>
        <View style={buttonRow}>
          <EditorButton label={labels.bold} colors={colors} onPress={() => apply({ kind: 'bold' })}
            disabled={!selectedText} selected={selectionHasMark(content, selection, 'bold')} />
          <EditorButton label={labels.italic} colors={colors} onPress={() => apply({ kind: 'italic' })}
            disabled={!selectedText} selected={selectionHasMark(content, selection, 'italic')} />
          <EditorButton label={labels.link} colors={colors} disabled={!selectedText} onPress={() => { editing.cancel(); setPanel({ kind: 'link', selection }); }} />
          <EditorButton label={labels.citation} colors={colors} disabled={!citations.length} onPress={() => { editing.cancel(); setPanel({ kind: 'citation', selection }); }} />
        </View>
        {content !== initial.content && content.runs.some(run => run.bold || run.italic || run.href || run.citationId) ? <View style={{ gap: 3 }}>
          <Text style={{ color: colors.muted }}>{labels.preview}</Text>
          <Text numberOfLines={6} style={{ color: colors.text }}>
            {content.runs.map((run, index) => <Text key={index} style={{
              fontWeight: run.bold ? '700' : '400', fontStyle: run.italic ? 'italic' : 'normal',
              color: run.href || run.citationId ? colors.accent : colors.text,
              textDecorationLine: run.href || run.underline ? 'underline' : run.strike ? 'line-through' : 'none',
            }}>{run.text}{run.citationId ? `[${Math.max(1, citations.findIndex(citation => citation.id === run.citationId) + 1)}]` : ''}</Text>)}
          </Text>
        </View> : null}
      </> : null}
      <DraftError message={error} colors={colors} />
      <View style={buttonRow}>
        <EditorButton label={labels.save} colors={colors} onPress={() => editing.submit(draftText(content))} />
      <EditorButton label={labels.cancel} colors={colors} onPress={dismiss} />
      </View>
    </> : null}
  </EditSheet>;
}

export function FieldSheet({ draft, save, colors, labels, close }: SheetControlProps & {
  draft: FieldDraft;
  save: (value: string, follow: boolean) => Promise<string>;
}): ReactNode {
  const { field } = draft;
  const [value, setValue] = useState(field.value), [follow, setFollow] = useState(!!field.group && field.linked);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const saving = useRef(false);
  async function commit(text: string) {
    if (saving.current) return;
    setValue(text);
    saving.current = true;
    setBusy(true);
    const nextError = await save(text, follow);
    if (nextError) {
      setError(nextError);
      setBusy(false);
      saving.current = false;
    }
  }
  const editing = useNativeCommit(text => { void commit(text); });
  const dismiss = () => { if (!saving.current) { editing.cancel(); close(); } };
  return <EditSheet title={field.label} colors={colors} close={dismiss}>
    {field.hint ? <Text style={{ color: colors.muted }}>{field.hint}</Text> : null}
    <TextInput ref={editing.input} onFocus={editing.onFocus} accessibilityLabel={field.label} autoFocus editable={!busy} value={value} maxLength={FIELD_LIMITS.value}
      onChangeText={text => { editing.trackText(text); setValue(text); setError(''); }} placeholder={field.blank} placeholderTextColor={colors.muted}
      onEndEditing={editing.onEndEditing} style={inputStyle(colors)} />
    {field.group ? <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
      <Text style={{ flex: 1, color: colors.text }}>{labels.linkedFields}</Text>
      <Switch accessibilityLabel={labels.linkedFields} value={follow} onValueChange={setFollow} disabled={busy} />
    </View> : null}
    <DraftError message={error} colors={colors} />
    <View style={buttonRow}>
      <EditorButton label={labels.save} colors={colors} onPress={() => editing.submit(value)} disabled={busy} />
      <EditorButton label={labels.clear} colors={colors} onPress={() => { if (!saving.current) { editing.cancel(); editing.trackText(''); setValue(''); } }} disabled={busy || !value} />
      <EditorButton label={labels.cancel} colors={colors} onPress={dismiss} disabled={busy} />
    </View>
  </EditSheet>;
}
