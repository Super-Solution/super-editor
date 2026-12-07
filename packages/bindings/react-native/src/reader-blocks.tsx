// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { Component, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Pressable, ScrollView, Text, View, type StyleProp, type TextStyle,
} from 'react-native';
import {
  chartTable, getOutline, safeUrl,
  type Block, type BlockContent, type ChartSpec, type InlineRun, type OutlineItem,
} from '@supersolutions/super-editor-core';
import { markedRuns, publicAssetUrl, readerTime, type blockMarks } from './reader-model.js';
import type { NativeCardRenderProps, NativeReportRenderContext, ReportViewProps } from './reader-types.js';

export type ReaderBlockContext = NativeReportRenderContext & {
  options: ReportViewProps;
  open: boolean;
  toggle(): void;
  jumpTo(id: string): void;
  marks: ReturnType<typeof blockMarks>;
};

export function ReaderAction({ label, context, onPress, disabled, destructive }: {
  label: string;
  context: Pick<NativeReportRenderContext, 'theme'>;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
}): ReactNode {
  const { theme } = context;
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }}
    disabled={disabled} onPress={onPress} style={({ pressed }) => ({
      minHeight: 48, minWidth: 48, paddingHorizontal: 12, borderRadius: 8, justifyContent: 'center',
      backgroundColor: pressed ? theme.border : theme.surface, opacity: disabled ? 0.55 : 1,
    })}>
    <Text style={{ color: destructive ? theme.danger : theme.accent, fontWeight: '600' }}>{label}</Text>
  </Pressable>;
}

const emphasize = { fontWeight: '600' } as const;
const rowStyle = { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 } as const;
const localHighlight = {
  light: { yellow: '#fff0b0', green: '#d4f5dd', blue: '#d5ecff', pink: '#ffe0ee', gray: '#eeeef4' },
  dark: { yellow: '#63531b', green: '#214d38', blue: '#29496e', pink: '#653954', gray: '#424357' },
} as const;

export function ReportText({ runs, text, context, offset = 0, style, heading, unselectable }: {
  runs?: readonly InlineRun[];
  text?: string;
  context: ReaderBlockContext;
  offset?: number;
  style?: StyleProp<TextStyle>;
  heading?: boolean;
  unselectable?: boolean;
}): ReactNode {
  const { theme, report, options } = context;
  const font = report.format.font === 'mono' ? 'monospace' : report.format.font === 'serif' ? 'serif' : undefined;
  return <Text selectable={!unselectable} accessibilityRole={heading ? 'header' : undefined}
    style={[{
      color: theme.text, fontSize: report.format.fontSize,
      lineHeight: Math.ceil(report.format.fontSize * report.format.lineHeight), fontFamily: font,
    }, style]}>
    {markedRuns(runs ?? [{ text: text ?? '' }], context.marks, offset).map(({ run, mark }, index) => {
      const citation = run.citationId ? report.citations.find(item => item.id === run.citationId) : undefined;
      const rawLink = citation?.url ?? run.href;
      const url = rawLink ? safeUrl(rawLink) : null;
      const linked = Boolean(url && options.onOpenLink);
      const backgroundColor = run.highlight ? localHighlight[theme.mode][run.highlight]
        : mark === 'field' ? theme.field : mark === 'annotation' ? theme.annotation : undefined;
      return <Text key={index}
        accessibilityRole={linked ? 'link' : undefined}
        accessibilityHint={citation?.title}
        onPress={url && options.onOpenLink ? () => options.onOpenLink?.(url) : undefined}
        style={{
          backgroundColor, fontWeight: run.bold ? '700' : undefined, fontStyle: run.italic ? 'italic' : undefined,
          fontFamily: run.code ? 'monospace' : undefined,
          color: run.strike ? theme.danger : linked ? theme.accent : undefined,
          textDecorationLine: run.strike ? 'line-through' : linked || run.underline ? 'underline' : undefined,
        }}>{run.text}</Text>;
    })}
  </Text>;
}

function TableRows({ columns, rows, context, offset = 0, align, headerColumn }: {
  columns: readonly string[];
  rows: readonly (readonly string[])[];
  context: ReaderBlockContext;
  offset?: number;
  align?: readonly ('left' | 'center' | 'right')[];
  headerColumn?: boolean;
}): ReactNode {
  const [page, setPage] = useState(0);
  const { theme, labels } = context;
  const pageSize = 16;
  const lastPage = Math.max(0, Math.ceil(rows.length / pageSize) - 1);
  const current = Math.min(page, lastPage);
  const start = current * pageSize;
  const viewRows = rows.slice(start, start + pageSize);
  const lineOffsets: number[] = [];
  const length = (cells: readonly string[]) => cells.reduce((sum, cell) => sum + cell.length + 1, 0);
  let nextOffset = offset + length(columns);
  for (let index = 0; index < start + viewRows.length; index++) {
    if (index >= start) lineOffsets.push(nextOffset);
    nextOffset += length(rows[index]!);
  }
  const render = (cells: readonly string[], rowStart: number, header: boolean): ReactNode => {
    let columnOffset = rowStart;
    return cells.map((cell, index) => {
      const startAt = columnOffset;
      columnOffset += cell.length + 1;
      const title = header || (headerColumn === true && index === 0);
      return <View key={index} style={{ width: 144, padding: 8, borderColor: theme.border, borderRightWidth: 1 }}>
        <ReportText text={cell} offset={startAt} context={context} heading={title}
          style={[title && emphasize, { textAlign: align?.[index] ?? 'left' }]} />
      </View>;
    });
  };
  return <View style={{ gap: 8 }}>
    <ScrollView horizontal style={{ borderWidth: 1, borderColor: theme.border, borderRadius: 8 }}>
      <View>
        <View style={{ flexDirection: 'row', backgroundColor: theme.surface }}>
          {render(columns, offset, true)}
        </View>
        {viewRows.map((cells, index) => <View key={start + index}
          style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: theme.border }}>
          {render(cells, lineOffsets[index]!, false)}
        </View>)}
      </View>
    </ScrollView>
    {lastPage > 0 ? <View style={rowStyle}>
      <ReaderAction label={labels.previous} context={context} disabled={current === 0} onPress={() => setPage(current - 1)} />
      <Text accessibilityLiveRegion="polite" style={{ color: theme.muted }}>{current + 1} / {lastPage + 1}</Text>
      <ReaderAction label={labels.next} context={context} disabled={current === lastPage} onPress={() => setPage(current + 1)} />
    </View> : null}
  </View>;
}

function ChartData({ spec, context }: { spec: ChartSpec; context: ReaderBlockContext }): ReactNode {
  const { options, labels, theme } = context;
  const renderer = options.chartRenderers && Object.hasOwn(options.chartRenderers, spec.kind)
    ? options.chartRenderers[spec.kind] : undefined;
  const view = renderer?.(spec, context);
  const needsTable = view == null;
  const table = useMemo(() => needsTable ? chartTable(spec, Infinity) : undefined, [spec, needsTable]);
  return <View style={{ gap: 8 }}>
    <ReportText text={spec.title} context={context} heading style={emphasize} />
    {table ? <>
      <Text style={{ color: theme.muted }}>{[labels.chartData, spec.kind, spec.unit].filter(Boolean).join(' · ')}</Text>
      <TableRows columns={table.head} rows={table.rows} context={{ ...context, marks: [] }} />
    </> : view}
    {spec.caption ? <ReportText text={spec.caption} context={context} offset={spec.title.length + 1} /> : null}
    {spec.source ? <Text style={{ color: theme.muted }}>{spec.source}</Text> : null}
  </View>;
}

function ListBlock({ block, content, context }: {
  block: Block; content: Extract<BlockContent, { type: 'list' }>; context: ReaderBlockContext;
}): ReactNode {
  const { theme, labels, options } = context;
  const style = content.style ?? (content.ordered ? 'number' : 'bullet');
  const numbers = [0, 0, 0, 0];
  let offset = 0;
  return <View style={{ gap: 5 }}>
    {content.items.map((item, index) => {
      const depth = content.indent?.[index] ?? 0;
      const start = offset;
      offset += item.length + 1;
      numbers[depth] = (numbers[depth] ?? 0) + 1;
      for (let child = depth + 1; child < numbers.length; child++) numbers[child] = 0;
      const checked = content.checked?.[index] === true;
      const label = style === 'number' ? `${numbers[depth]}.` : style === 'todo' ? (checked ? '☑' : '☐') : '•';
      const toggle = options.onToggleTodo;
      return <View key={index} style={{ flexDirection: 'row', gap: 8, marginLeft: depth * 12, alignItems: 'flex-start' }}>
        {style === 'todo' && toggle ? <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }}
          accessibilityLabel={item} onPress={() => toggle(block.id, index, !checked)}
          style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: theme.accent, fontSize: 20 }}>{label}</Text>
        </Pressable> : <Text style={{ color: theme.muted, paddingTop: 2, minWidth: 16 }}
          accessibilityLabel={style === 'todo' ? (checked ? labels.done : labels.notDone) : undefined}>{label}</Text>}
        <ReportText text={item} context={context} offset={start} style={{ flex: 1 }} />
      </View>;
    })}
  </View>;
}

function Toc({ context }: { context: ReaderBlockContext }): ReactNode {
  const render = (items: readonly OutlineItem[], depth: number): ReactNode => items.map(item => <View
    key={item.id} style={{ marginLeft: depth === 0 ? 0 : 10, gap: 4 }}>
    <ReaderAction label={item.title} context={context} onPress={() => context.jumpTo(item.id)} />
    {render(item.children, depth + 1)}
  </View>);
  return <View style={{ gap: 5 }}>
    <Text accessibilityRole="header" style={{ color: context.theme.text, ...emphasize }}>{context.labels.contents}</Text>
    {render(getOutline(context.report), 0)}
  </View>;
}

function CardBlock({ block, content, context }: {
  block: Block; content: Extract<BlockContent, { type: 'card' }>; context: ReaderBlockContext;
}): ReactNode {
  const { options, theme, labels } = context;
  const renderer = options.cardRenderers?.find(card => card.kind === content.kind);
  const spec = useMemo(() => ({ ...content.spec, kind: content.kind }), [content]);
  const valid = useMemo(() => !renderer || renderer.validate(spec).ok, [renderer, spec]);
  useEffect(() => {
    if (!valid) options.onIssues?.([{
      code: 'validation', path: 'block.content.spec', blockId: block.id,
      message: 'The installed card renderer rejected the specification.',
    }]);
  }, [valid, options.onIssues, block.id]);
  const Renderer = renderer?.Component;
  const cardContext: NativeCardRenderProps['context'] = {
    theme: theme.mode, placement: 'document',
    ...(options.locale ? { locale: options.locale } : {}),
    hostTheme: {
      mode: theme.mode, tokens: {
        background: theme.background, surface: theme.surface, border: theme.border, text: theme.text,
        'text-muted': theme.muted, accent: theme.accent, positive: theme.positive, negative: theme.danger, warning: theme.warning,
      },
    },
  };
  return <View style={{ gap: 7, backgroundColor: theme.surface, padding: 12, borderRadius: 10 }}>
    {content.title ? <ReportText text={content.title} context={context} heading style={emphasize} /> : null}
    {Renderer && valid ? <Renderer spec={spec} context={cardContext} /> : <Text style={{ color: theme.muted }}>
      {valid ? labels.unavailable : labels.invalidCard}
    </Text>}
    <ReportText text={content.alt} context={context} offset={content.title === undefined ? 0 : content.title.length + 1} />
  </View>;
}

export function DefaultBlock({ block, context }: { block: Block; context: ReaderBlockContext }): ReactNode {
  const { content } = block;
  const { theme, labels, options } = context;
  const heading = (text: string, size: number) => <ReportText text={text} context={context} heading
    style={{ fontSize: size, lineHeight: Math.ceil(size * 1.25), fontWeight: '700' }} />;
  const note = { borderLeftWidth: 3, borderColor: theme.accent, padding: 10, backgroundColor: theme.surface, gap: 5 };
  switch (content.type) {
    case 'section': return heading(content.title, 23);
    case 'heading': return heading(content.text, 25 - 2 * content.level);
    case 'paragraph': return <ReportText runs={content.runs} context={context} />;
    case 'quote': return <View style={note}>
      <ReportText runs={content.runs} context={context} />
      {content.attribution ? <ReportText text={content.attribution} offset={content.runs.reduce((n, run) => n + run.text.length, 1)}
        context={context} style={{ color: theme.muted, fontStyle: 'italic' }} /> : null}
    </View>;
    case 'callout': {
      const color = { info: theme.accent, note: theme.muted, success: theme.positive, warning: theme.warning, danger: theme.danger }[content.tone];
      return <View style={{ ...note, borderColor: color }}>
        {content.title ? <ReportText text={content.title} context={context} style={emphasize} /> : null}
        <ReportText runs={content.runs} context={context} offset={content.title === undefined ? 0 : content.title.length + 1} />
      </View>;
    }
    case 'list': return <ListBlock block={block} content={content} context={context} />;
    case 'table': return <View style={{ gap: 7 }}>
      {content.caption ? <ReportText text={content.caption} context={context} style={emphasize} /> : null}
      <TableRows columns={content.columns} rows={content.rows} context={context}
        offset={content.caption === undefined ? 0 : content.caption.length + 1}
        align={content.align ?? []} headerColumn={Boolean(content.headerColumn)} />
    </View>;
    case 'chart': return <ChartData spec={content.spec} context={context} />;
    case 'card': return <CardBlock block={block} content={content} context={context} />;
    case 'embed': {
      const url = publicAssetUrl(content.url);
      const view = url && options.renderEmbed ? options.renderEmbed({ ...content, url }, context) : null;
      return <View style={{ gap: 7 }}>
        <ReportText text={content.title} context={context} heading style={emphasize} />
        {view ?? <Text style={{ color: theme.muted }}>{labels.unavailable}</Text>}
      </View>;
    }
    case 'image': {
      const url = publicAssetUrl(content.url);
      const view = url && options.renderImage ? options.renderImage({ ...content, url }, context) : null;
      return <View style={{ gap: 6 }}>
        {view ?? <ReportText text={content.alt || labels.unavailable} context={context} />}
        {content.caption ? <ReportText text={content.caption} offset={content.alt.length + 1} context={context} /> : null}
      </View>;
    }
    case 'timestamp': return <View style={rowStyle}>
      <ReportText text={content.label} context={context} style={emphasize} />
      <Text style={{ color: theme.muted }}>{readerTime(content.at, options.locale, options.timeZone)}</Text>
    </View>;
    case 'code': return <View style={{ backgroundColor: theme.surface, padding: 12, borderRadius: 8, gap: 6 }}>
      {content.language ? <Text style={{ color: theme.muted }}>{content.language}</Text> : null}
      <ReportText text={content.text} context={context} style={{ fontFamily: 'monospace' }} />
    </View>;
    case 'divider': return <View importantForAccessibility="no" style={{ height: 1, backgroundColor: theme.border }} />;
    case 'toggle': return <Pressable accessibilityRole="button" accessibilityState={{ expanded: context.open }}
      accessibilityLabel={content.title} onPress={context.toggle}
      style={{ minHeight: 48, justifyContent: 'center', backgroundColor: theme.surface, borderRadius: 8, paddingHorizontal: 10 }}>
      <ReportText text={content.title} context={context} style={emphasize} unselectable />
    </Pressable>;
    case 'metrics': return <View style={rowStyle}>
      {content.items.map((item, index) => <View key={index}
        style={{ minWidth: 110, flexGrow: 1, gap: 4, padding: 10, backgroundColor: theme.surface, borderRadius: 8 }}>
        <Text style={{ color: theme.muted }}>{item.label}</Text>
        <Text selectable style={{ color: theme.text, fontSize: 20, fontWeight: '700' }}>{item.value}</Text>
        {item.change !== undefined ? <Text style={{ color: item.tone === 'down' ? theme.danger : item.tone === 'up' ? theme.positive : theme.muted }}>
          {item.change > 0 ? '+' : ''}{item.change}
        </Text> : null}
        {item.hint ? <Text style={{ color: theme.muted }}>{item.hint}</Text> : null}
      </View>)}
    </View>;
    case 'toc': return <Toc context={context} />;
    case 'pageBreak': return <Text style={{ color: theme.muted, textAlign: 'center' }}>{labels.pageBreak}</Text>;
  }
}

export class BlockBoundary extends Component<{
  block: Block; context: ReaderBlockContext; children: ReactNode;
}, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: true } { return { failed: true }; }
  override componentDidCatch(error: unknown): void {
    this.props.context.options.onRenderError?.(error, this.props.block);
  }
  override componentDidUpdate(previous: Readonly<{ block: Block }>): void {
    if (this.state.failed && previous.block !== this.props.block) this.setState({ failed: false });
  }
  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    const { block, context } = this.props;
    const card = block.content.type === 'card' ? block.content : undefined;
    return <View style={{ gap: 7 }}>
      {card?.title ? <ReportText text={card.title} context={context} heading style={emphasize} /> : null}
      {card?.alt ? <ReportText text={card.alt} context={context} /> : null}
      <Text accessibilityRole="alert" style={{ color: context.theme.danger }}>{context.labels.renderError}</Text>
      <ReaderAction label={context.labels.retry} context={context} onPress={() => this.setState({ failed: false })} />
    </View>;
  }
}
