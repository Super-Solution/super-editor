// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { zhTW as base } from '@supersolutions/super-editor-ui';
import type { InteractionLabels } from './labels.js';

const CHART_KINDS: Record<string, string> = base.labels.chart.kindNames;
const FONTS: Record<string, string> = { sans: '無襯線', serif: '襯線', mono: '等寬' };
const PAGES: Record<string, string> = { screen: '螢幕' };
const COLORS: Record<string, string> = { yellow: '黃色', green: '綠色', blue: '藍色', pink: '粉紅色', gray: '灰色' };

const interactionLabels: InteractionLabels = {
  surface: '文件編輯區',
  placeholderParagraph: '輸入「/」叫出指令',
  placeholderHeading: '標題', placeholderListItem: '清單項目', placeholderToggle: '摺疊區塊標題', placeholderSection: '章節標題',
  placeholderQuote: '引文', placeholderCallout: '提示內容', placeholderCode: '程式碼', placeholderCell: '',
  fieldParagraph: '段落', fieldListItem: '清單項目', fieldToggle: '摺疊區塊標題', fieldQuote: '引文', fieldCallout: '提示文字', fieldCode: '程式碼',
  fieldHeaderCell: (column) => `第 ${column} 欄標題`,
  fieldCell: (row, column) => `第 ${row} 列，第 ${column} 欄`,
  codeLanguage: '程式語言', codeLanguagePlaceholder: '語言',
  addBlock: '在下方新增區塊', dragHandle: '拖曳移動，或開啟區塊選單',
  slashMenu: '插入區塊', slashEmpty: '沒有符合的區塊', slashHeading: '區塊',
  formattingToolbar: '文字格式',
  bold: '粗體', italic: '斜體', underline: '底線', strike: '刪除線', code: '程式碼', highlight: '螢光標示', link: '連結', clearHighlight: '移除螢光標示',
  highlightColor: (color) => `螢光標示：${COLORS[color] ?? color}`,
  selectionToolbar: '選取的區塊',
  blocksSelected: (count) => `已選取 ${count} 個區塊`,
  blockSelected: (kind, summary) => summary ? `已選取${kind}：${summary}` : `已選取${kind}`,
  surfaceHint: '按向下鍵或 Enter，從第一個區塊開始。',
  duplicate: '複製區塊', delete: '刪除', moveUp: '上移', moveDown: '下移', copy: '複製為 Markdown', clearSelection: '取消選取', turnInto: '轉換成',
  blockMenu: '區塊操作',
  linkDialog: '編輯連結', linkUrl: '連結網址（https）', linkApply: '套用', linkRemove: '移除連結', cancel: '取消',
  urlDialog: '加入網址', urlInsert: '插入',
  chartKindName: (kind) => CHART_KINDS[kind] ?? kind,
  fontName: (font) => FONTS[font] ?? font,
  pageName: (page) => PAGES[page] ?? page,
  chartEditor: '圖表設定', chartTitle: '標題', chartKind: '圖表類型', chartCaption: '圖說', chartSource: '來源', chartStacked: '堆疊', chartHorizontal: '橫向長條', done: '完成',
  shortcutHelp: '鍵盤快速鍵', shortcutHelpClose: '關閉快速鍵說明', shortcutHelpHint: '按 Esc 關閉', markdownShortcuts: 'Markdown 輸入捷徑',
  conflictTitle: '這個區塊在別處被修改了', conflictKeepMine: '保留我的版本', conflictUseLatest: '使用最新版本', conflictDeleted: '你正在編輯的區塊已被刪除。',
  readOnly: '唯讀',
  toggleTodo: (item) => item ? `將「${item}」標為完成` : '標為完成',
  toggleOpen: '展開', toggleClose: '收合',
  tableToolbar: '表格', addRow: '新增列', addColumn: '新增欄', removeRow: '刪除列', removeColumn: '刪除欄', alignLeft: '靠左', alignCenter: '置中', alignRight: '靠右',
  undo: '復原', redo: '重做', help: '鍵盤快速鍵', documentFont: '文件字型', documentPage: '頁面格式',
  dismiss: '關閉',
};

/**
 * Traditional Chinese (Taiwan) for every part of the editor. `editor` is a set of `ReportEditor` props:
 *
 *     <ReportEditor editor={editor} actor={actor} {...zhTW.editor} />
 */
export const zhTW = {
  ...base,
  interactionLabels,
  editor: { labels: base.labels, interactionLabels, ...base.interaction },
};
