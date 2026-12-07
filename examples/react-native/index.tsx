import { useState, useSyncExternalStore } from 'react';
import { Pressable, Text, View, useColorScheme } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { registerRootComponent } from 'expo';
import {
  createAnnotationBox, createDocument, createEditor, createFieldBox, createReportService,
  type Actor, type SuggestionInput,
} from '@supersolutions/super-editor-core';
import { ReportEditor, ReportView } from '@supersolutions/super-editor-react-native';

const actor: Actor = { id: 'example-reviewer', kind: 'human' };
const suggestion: SuggestionInput = {
  id: 'week', blockId: 'summary', quote: 'this week', replacement: 'next week',
};

function fixture() {
  const editor = createEditor(createDocument({ id: 'native-sample', title: 'Weekly research' }));
  const seeded = editor.apply({
    id: 'seed', actor, baseRevision: 0,
    operations: [
      { type: 'insertBlock', block: { id: 'heading', parentId: null, citationIds: [],
        content: { type: 'heading', level: 1, text: 'Research brief' } } },
      { type: 'insertBlock', afterId: 'heading', block: { id: 'summary', parentId: null, citationIds: [],
        content: { type: 'paragraph', runs: [{ text: 'We will review ' }, { text: 'delivery', bold: true },
          { text: ' this week. Owner: ___.' }] } } },
      { type: 'insertBlock', afterId: 'summary', block: { id: 'check', parentId: null, citationIds: [],
        content: { type: 'paragraph', runs: [{ text: 'Reporting owner: ___.' }] } } },
    ],
  });
  if (!seeded.ok) throw new Error('Invalid report fixture');
  const service = createReportService(editor);
  const annotationBox = createAnnotationBox(service);
  annotationBox.add(seeded.document, {
    body: 'Confirm the review date with the team.',
    author: { id: 'example-assistant', kind: 'agent' },
    parts: [{ blockId: 'summary', quote: 'this week' }],
  });
  const fieldBox = createFieldBox(service);
  void fieldBox.define([
    { blockId: 'summary', quote: '___', label: 'Owner', group: 'owner' },
    { blockId: 'check', quote: '___', label: 'Reporting owner', group: 'owner' },
  ], actor);
  return { editor, annotationBox, fieldBox };
}

export function EditorExample() {
  const [{ editor, annotationBox, fieldBox }] = useState(fixture);
  const document = useSyncExternalStore(editor.subscribe, editor.getSnapshot);
  const [reading, setReading] = useState(true);
  const [suggestions, setSuggestions] = useState([suggestion]);
  const [issue, setIssue] = useState('');
  const dark = useColorScheme() === 'dark';
  const background = dark ? '#171923' : '#ffffff';
  const color = dark ? '#edf0fb' : '#182032';
  const fields = { box: fieldBox, actor };
  const annotations = { box: annotationBox, actor };
  const reject = (id: string) => setSuggestions(items => items.filter(item => item.id !== id));
  const accept = (id: string) => {
    const proposal = suggestions.find(item => item.id === id);
    const block = document.blocks.find(item => item.id === proposal?.blockId);
    if (!proposal || !block) return;
    const outcome = editor.apply({
      id: `accept-${id}`, actor, baseRevision: document.revision,
      operations: [{ type: 'replaceText', blockId: block.id, expectedVersion: block.version,
        find: proposal.quote, replace: proposal.replacement }],
    });
    if (outcome.ok) reject(id);
    else setIssue(outcome.issues[0]?.message ?? 'Could not accept the suggested change.');
  };
  return <SafeAreaProvider>
    <SafeAreaView style={{ flex: 1, backgroundColor: background }}>
      <View style={{ paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text accessibilityRole="header" style={{ color, fontSize: 22, fontWeight: '700' }}>Super Editor</Text>
        <Pressable accessibilityRole="button" onPress={() => setReading(value => !value)}
          style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 }}>
          <Text style={{ color }}>{reading ? 'Edit report' : 'Read report'}</Text>
        </Pressable>
      </View>
      {issue ? <Text accessibilityRole="alert" style={{ color, paddingHorizontal: 16 }}>{issue}</Text> : null}
      {reading
        ? <ReportView document={document} fields={fields} annotations={annotations}
            suggestions={{ items: suggestions, onAccept: accept, onReject: reject }} />
        : <ReportEditor editor={editor} actor={actor} fields={fields} annotations={annotations} />}
    </SafeAreaView>
  </SafeAreaProvider>;
}

registerRootComponent(EditorExample);
