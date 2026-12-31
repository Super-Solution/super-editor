// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { AnnotationLabels } from '../annotations/labels.js';
import type { FieldLabels } from '../fields/labels.js';
import type { SlashLabels } from '../interaction/catalog.js';
import type { InteractionLabels } from '../interaction/labels.js';
import type { InteractionMessages } from '../interaction/messages.js';
import type { Labels } from '../render/labels.js';
import type { SuggestionLabels } from '../suggestions/labels.js';

/**
 * Traditional Chinese (Taiwan). Every group is typed as complete, so a new English string fails the type check until it is
 * translated here. Take it whole, or spread one group and override what your product words differently.
 */
const labels: Labels = {
  chart: {
    label: '項目', series: '數列', x: 'X', y: 'Y', value: '數值', row: '列',
    time: '時間', open: '開盤', high: '最高', low: '最低', close: '收盤', volume: '成交量', change: '漲跌',
    increase: '增加', decrease: '減少', total: '總計', runningTotal: '累計', share: '占比',
    up: '上漲', down: '下跌',
    viewData: '檢視資料', hideData: '隱藏資料', exportSvg: '匯出 SVG', exportPng: '匯出 PNG', actions: '圖表操作',
    legend: '圖例', toggleSeries: '顯示或隱藏 {name}',
    noData: '沒有圖表資料。', invalidData: '圖表資料無效。',
    noRenderer: '沒有可以繪製「{kind}」的元件。',
    pieInvalid: '圓餅圖的數值不可為負，而且總和必須大於零。',
    pieExtraSeries: '圓餅圖只顯示 {name}；所有數列都列在表格裡。',
    noPoints: '這張圖表沒有可以畫的資料點。',
    allHidden: '所有項目都隱藏了。點圖例可以顯示。',
    asOf: '資料時間', source: '來源', dataSuffix: '資料',
    describe: '{kind}圖。{series}，{points}。',
    describeRange: '{name} 介於 {min} 到 {max}。',
    kindNames: {
      bar: '長條', trend: '折線', line: '折線', area: '面積', pie: '圓餅', donut: '環圈', scatter: '散佈', histogram: '直方',
      candlestick: 'K 線', heatmap: '熱力', waterfall: '瀑布',
    },
    exported: '圖表已匯出。', exportFailed: '無法匯出圖表。',
  },
  document: {
    untitled: '未命名文件', landmark: '報告', revision: '第 {revision} 版', updated: '更新時間', sources: '資料來源',
    blockSources: '來源：{list}', accessed: '查閱日期', published: '發布日期', unsafeUrl: '（已省略不安全的網址）', empty: '這份文件還是空的。',
    announceUpdated: '文件已更新到第 {revision} 版。', announceUpdatedBy: '{actor}已將文件更新到第 {revision} 版。', actorHuman: '使用者', actorAgent: 'AI 代理', actorSystem: '系統',
  },
  blocks: {
    copyCode: '複製', copied: '已複製', copyFailed: '複製失敗', toc: '目錄', tocEmpty: '還沒有標題。',
    expand: '展開{title}', collapse: '收合{title}', todoDone: '已完成', todoOpen: '未完成',
    toneNames: { info: '資訊', success: '成功', warning: '警告', danger: '危險', note: '備註' },
    metricUp: '上升', metricDown: '下降', metricFlat: '持平',
    imageBroken: '無法載入這張圖片。', pageBreak: '分頁', embedOpen: '開啟{title}',
    embedBlocked: '這份文件未啟用互動檢視，請在新分頁開啟。', embedTitle: '互動圖表', cardUnavailable: '這張卡片沒有說明。',
    renderError: '無法顯示這個區塊。', retry: '再試一次', language: '語言：{language}', loadingBlock: '載入中…', footnote: '來源 {number}',
  },
  outline: { title: '大綱', empty: '加入標題後就會產生大綱。', navigation: '文件大綱', current: '目前章節', collapse: '收合大綱', expand: '展開大綱' },
  find: {
    title: '尋找與取代', find: '尋找', replace: '取代為', replaceOne: '取代', replaceAll: '全部取代', next: '下一個', previous: '上一個', close: '關閉',
    caseSensitive: '區分大小寫', matches: '{blocks} 個區塊中有 {count} 筆符合', matchesOne: '1 個區塊中有 1 筆符合', noMatches: '找不到符合的內容', position: '第 {current} / {total} 個區塊',
    replacedOne: '已取代 1 處。', replaced: '已取代 {count} 處。', conflict: '取代時文件已變動，請重新搜尋後再試。',
    readOnly: '這份文件是唯讀的。', empty: '輸入文字即可搜尋文件。', showReplace: '顯示取代', hideReplace: '隱藏取代',
  },
  status: {
    region: '文件狀態', word: '{count} 字', words: '{count} 字', readingTime: '閱讀約 {minutes} 分鐘', readingShort: '閱讀不到 1 分鐘',
    block: '{count} 個區塊', blocks: '{count} 個區塊', chart: '{count} 張圖表', charts: '{count} 張圖表', revision: '第 {revision} 版',
  },
  save: { saved: '已儲存', savedAt: '已於 {time} 儲存', saving: '儲存中…', unsaved: '尚未儲存', error: '儲存失敗', offline: '離線', conflict: '版本衝突', retry: '重試', justNow: '剛剛' },
  toasts: {
    region: '通知', dismiss: '關閉', conflictTitle: '這份文件已變動', conflictBody: '其他人儲存了較新的版本，請重新載入後再繼續。',
    reload: '重新載入', success: '成功', error: '錯誤', info: '提示', warning: '警告', undo: '復原',
  },
  history: {
    title: '版本紀錄', empty: '還沒有任何版本。', current: '目前版本', restore: '還原到這個版本', compare: '與目前版本比較', selected: '已選取',
    revision: '第 {revision} 版', human: '你', agent: 'AI 代理', system: '系統', diffSummary: '新增 {added}、修改 {changed}、刪除 {removed}、移動 {moved}',
    diffNone: '與目前版本沒有差異。', list: '版本列表', at: '{time}',
  },
  empty: {
    title: '開始撰寫', description: '新增第一個區塊，或請 AI 代理起草。', startWith: '從這裡開始',
    heading: '標題', paragraph: '段落', list: '清單', table: '表格', chart: '圖表', callout: '提示框', template: '使用範本',
  },
  header: { titleLabel: '文件標題', titlePlaceholder: '未命名文件', edit: '重新命名文件', revision: '第 {revision} 版', updated: '{time} 更新', by: '由{actor}' },
  skeleton: { loading: '載入中…' },
  citation: { open: '開啟來源', accessed: '查閱日期', published: '發布日期', source: '來源' },
  proposal: {
    title: '修改提案', proposedBy: '提案者：{actor}', basedOn: '依據第 {revision} 版', accept: '接受', reject: '拒絕', acceptHint: '將這項修改套用到文件。',
    ready: '可以套用', stale: '已過期', staleBody: '文件目前是第 {current} 版，這項提案是依第 {base} 版提出的。請重新提出。',
    invalid: '無法套用', noChanges: '這項提案沒有任何變更。', titleChange: '標題', formatChange: '頁面格式或字型變更', citationsChange: '來源：新增 {added}、更新 {changed}、移除 {removed}',
    added: '新增', changed: '修改', removed: '刪除', moved: '移動', before: '修改前', after: '修改後', unchangedText: '（沒有文字）', empty: '沒有待審的提案。', showPreview: '在文件中顯示', hidePreview: '隱藏預覽',
  },
  classic: {
    controls: '文件工具列', undo: '復原', redo: '重做', newBlockType: '新區塊類型', newBlockSection: '新區塊所在章節', documentRoot: '文件', addBlock: '新增區塊',
    paragraph: '段落', heading2: '標題 2', heading3: '標題 3', section: '章節', font: '文件字型', page: '頁面格式',
    newParagraph: '新段落', newHeading: '新標題', newSection: '新章節',
    editBlock: '編輯 {type}', editBlockLabel: '編輯區塊 {id}', plainTextNote: '以純文字編輯時，若文字有變動，原有的行內格式會被取代。',
    staleDraft: '開始撰寫草稿（第 {revision} 版）之後，文件已經變動。儲存前請先看過目前內容，再捨棄或合併草稿。',
    saveBlock: '儲存區塊', discardDraft: '捨棄草稿', deletedDraft: '區塊 {id} 已被刪除，你尚未儲存的草稿還保留著。', deletedDraftLabel: '已刪除區塊的草稿 {id}',
  },
};

const annotations: AnnotationLabels = {
  comment: '註解', commentOnSelection: '為選取的文字加註解', commentMode: '註解模式', commentModeHint: '點一個詞或一個區塊來加註解。按 Esc 結束。', commentModeOn: '註解模式已開啟',
  add: '加註解', cancel: '取消', reply: '回覆', replyPlaceholder: '回覆…', commentPlaceholder: '寫下註解…', send: '送出',
  resolve: '標為已解決', reopen: '重新開啟', delete: '刪除', resolved: '已解決', open: '未解決',
  sendWithNext: '隨我的下一則訊息送出', sentWithMessage: '已隨訊息送出', notSentYet: '尚未送出',
  agent: 'AI 代理', person: '使用者', you: '你',
  commentOn: '註解對象', onBlock: '在區塊「{block}」', onDocument: '針對整份文件', quoteLabel: '針對這段文字',
  edited: '被註解的文字已修改，註解仍留在這個區塊。', moved: '文字移到另一個區塊，註解也跟著移動。', orphaned: '被註解的文字已經不在了。',
  annotations: '{count} 則註解', annotationsOne: '1 則註解', noAnnotations: '還沒有註解', showResolved: '顯示已解決', hideResolved: '隱藏已解決', list: '註解', close: '關閉',
  pin: '{author} 的註解：{text}', pinResolved: '{author} 的註解（已解決）：{text}', thread: '註解討論串', failed: '無法加上註解：{reason}', tooMany: '選取範圍跨太多區塊，無法加註解。',
  hint: '選取文字即可加註解。',
};

const suggestions: SuggestionLabels = {
  group: '建議修改：{text}', accept: '接受', reject: '拒絕', acceptChange: '接受修改：{text}', rejectChange: '拒絕修改：{text}',
};

const fields: FieldLabels = {
  dialog: '填寫：{label}', value: '內容', fill: '填入', clear: '清除', close: '關閉',
  together: '一併填寫另外 {count} 個連動欄位', apart: '未連動：只會修改這一格',
  dock: '待填欄位', progress: '已填 {filled} / {total}', item: '{label}：{value}', notFilled: '未填',
  lost: '原本的文字已被改動', empty: '這份文件沒有需要填寫的欄位。', saving: '儲存中…',
};

/** Menu entries by id. The keywords are added to the English ones, so `/表格` and `/table` both find the table. */
const slashLabels: SlashLabels = {
  paragraph: { label: '內文', description: '一般段落', keywords: ['內文', '段落', '文字'] },
  heading1: { label: '標題 1', description: '大章節標題', keywords: ['標題', '大標'] },
  heading2: { label: '標題 2', description: '中型標題', keywords: ['標題', '中標'] },
  heading3: { label: '標題 3', description: '小型標題', keywords: ['標題', '小標'] },
  bullet: { label: '項目清單', description: '簡單的條列重點', keywords: ['清單', '條列', '項目符號'] },
  number: { label: '編號清單', description: '有編號的清單', keywords: ['清單', '編號'] },
  todo: { label: '待辦清單', description: '用核取方塊追蹤事項', keywords: ['待辦', '核取', '清單'] },
  toggle: { label: '摺疊區塊', description: '可收合並包住其他區塊', keywords: ['摺疊', '收合', '展開'] },
  quote: { label: '引用', description: '引文或摘錄，可附出處', keywords: ['引用', '引文', '摘錄'] },
  'callout-info': { label: '提示框', description: '強調重點', keywords: ['提示', '重點'] },
  'callout-success': { label: '成功提示框', description: '正面結果或確認', keywords: ['成功', '完成'] },
  'callout-warning': { label: '警告提示框', description: '需要注意的限制或風險', keywords: ['警告', '注意', '風險'] },
  'callout-danger': { label: '危險提示框', description: '嚴重問題或硬性限制', keywords: ['危險', '錯誤'] },
  'callout-note': { label: '備註框', description: '中性的旁註', keywords: ['備註', '附註'] },
  code: { label: '程式碼', description: '等寬字型的程式碼區塊', keywords: ['程式', '代碼'] },
  divider: { label: '分隔線', description: '在視覺上分隔內容', keywords: ['分隔', '分隔線', '橫線'] },
  section: { label: '章節', description: '有標題、可包住其他區塊的段落', keywords: ['章節', '群組'] },
  table: { label: '表格', description: '文字的列與欄', keywords: ['表格', '試算表'] },
  metrics: { label: '關鍵指標', description: '一排重點數字與變化', keywords: ['指標', '數字', '摘要'] },
  toc: { label: '目錄', description: '連到每個標題與章節', keywords: ['目錄', '大綱', '索引'] },
  pageBreak: { label: '分頁', description: '列印時從新的一頁開始', keywords: ['分頁', '換頁', '列印'] },
  timestamp: { label: '資料時間戳記', description: '標示資料查核的時間', keywords: ['時間', '日期', '更新'] },
  image: { label: '圖片', description: '以 https 網址插入圖片並附圖說', keywords: ['圖片', '照片', '截圖'] },
  embed: { label: 'Super Chart 嵌入', description: '用 https 連結嵌入互動圖表', keywords: ['嵌入', '互動圖表'] },
  'chart-bar': { label: '長條圖', description: '比較類別；可分組、堆疊或橫向', keywords: ['圖表', '長條'] },
  'chart-line': { label: '折線圖', description: '數值隨時間的變化', keywords: ['圖表', '折線', '趨勢'] },
  'chart-area': { label: '面積圖', description: '填色折線，可堆疊', keywords: ['圖表', '面積'] },
  'chart-trend': { label: '趨勢圖', description: '簡單的趨勢線', keywords: ['圖表', '趨勢'] },
  'chart-pie': { label: '圓餅圖', description: '各部分占整體的比例', keywords: ['圖表', '圓餅', '占比'] },
  'chart-donut': { label: '環圈圖', description: '中央有標示的占比圖', keywords: ['圖表', '環圈', '甜甜圈', '占比'] },
  'chart-scatter': { label: '散佈圖', description: '兩個數值之間的關係', keywords: ['圖表', '散佈', '相關'] },
  'chart-histogram': { label: '直方圖', description: '數值的分布區間', keywords: ['圖表', '直方', '分布'] },
  'chart-candlestick': { label: 'K 線圖', description: '開盤、最高、最低與收盤價', keywords: ['圖表', 'K線', '股價'] },
  'chart-heatmap': { label: '熱力圖', description: '以顏色表示矩陣數值', keywords: ['圖表', '熱力', '矩陣'] },
  'chart-waterfall': { label: '瀑布圖', description: '逐步累積出總額', keywords: ['圖表', '瀑布'] },
};

const PASTE_DEEP = '貼上的格式巢狀超過 {limit} 層，已忽略格式，改用純文字。';
const PASTE_LARGE = '貼上的格式超過 {limit} 個字元，已忽略格式，改用純文字。';

/** The interaction layer's own strings, keyed by the English text (see `InteractionMessages`). */
const messages: InteractionMessages = {
  // Block kinds (turn into, shortcut help).
  'Text': '內文', 'Heading 1': '標題 1', 'Heading 2': '標題 2', 'Heading 3': '標題 3', 'Bulleted list': '項目清單', 'Numbered list': '編號清單', 'To-do list': '待辦清單',
  'Quote': '引用', 'Callout': '提示框', 'Code': '程式碼', 'Toggle': '摺疊區塊', 'Section': '章節', 'Divider': '分隔線',
  // Block kinds as spoken when one is selected.
  'Paragraph': '段落', 'Heading': '標題', 'List': '清單', 'Table': '表格', 'Chart': '圖表', 'Embed': '嵌入內容', 'Timestamp': '時間戳記', 'Code block': '程式碼區塊', 'Image': '圖片', 'Metrics': '指標', 'Table of contents': '目錄', 'Page break': '分頁', 'Card': '卡片', 'Block': '區塊',
  // Markdown shortcuts in the help dialog.
  'Heading 1 (## Heading 2, ### Heading 3)': '標題 1（## 標題 2，### 標題 3）', 'Bulleted list (also * and +)': '項目清單（也可用 * 和 +）', 'To-do list ([x] starts checked)': '待辦清單（[x] 表示已勾選）', 'Code block with a language': '指定語言的程式碼區塊',
  // Slash menu groups and shortcut groups.
  'Basic blocks': '基本區塊', 'Report': '報告', 'Charts': '圖表', 'Blocks': '區塊', 'Slash menu': '斜線選單', 'Text formatting': '文字格式', 'Selection': '選取', 'Editing': '編輯', 'History': '復原紀錄', 'General': '一般',
  // Shortcut descriptions.
  'Next command': '下一個指令', 'Previous command': '上一個指令', 'Insert the highlighted command': '插入目前選中的指令', 'Close the menu': '關閉選單',
  'Bold': '粗體', 'Italic': '斜體', 'Underline': '底線', 'Strikethrough': '刪除線', 'Inline code': '行內程式碼', 'Highlight': '螢光標示', 'Add or edit link': '新增或編輯連結',
  'Duplicate block': '複製區塊', 'Move block up': '區塊上移', 'Move block down': '區塊下移', 'Delete selected blocks': '刪除選取的區塊',
  'Select all blocks (press twice inside text)': '選取所有區塊（在文字中按兩次）', 'Clear selection or stop editing': '取消選取或結束編輯', 'Select previous block': '選取上一個區塊', 'Select next block': '選取下一個區塊',
  'Extend selection up': '向上擴大選取', 'Extend selection down': '向下擴大選取', 'Edit the selected block': '編輯選取的區塊', 'Start at the first block': '從第一個區塊開始', 'Start editing the first block': '開始編輯第一個區塊',
  'New block (splits at the caret)': '新區塊（在游標處分開）', 'New line inside the block': '在區塊內換行', 'Merge or convert at the start of a block': '在區塊開頭合併或轉換', 'Merge the next paragraph': '合併下一段',
  'Indent list item': '清單項目縮排', 'Outdent list item': '清單項目凸排', 'Move to the block above': '移到上一個區塊', 'Move to the block below': '移到下一個區塊', 'Move to the previous block': '移到前一個區塊', 'Move to the next block': '移到後一個區塊',
  'Undo': '復原', 'Redo': '重做', 'Show keyboard shortcuts': '顯示鍵盤快速鍵',
  // Block menu.
  'Edit chart': '編輯圖表', 'Turn into': '轉換成', 'Duplicate': '複製區塊', 'Copy block ID': '複製區塊 ID', 'Copy link to block': '複製區塊連結', 'Copy as markdown': '複製為 Markdown',
  'Move up': '上移', 'Move down': '下移', 'Move out of section': '移出章節', 'Delete': '刪除',
  // Notices.
  'The document changed while you were working, so this change was not applied. Nothing was lost; try again.': '編輯期間文件已變動，這次修改沒有套用。內容沒有遺失，請再試一次。',
  'The block you were editing was deleted. Your unsaved text is available in this notice.': '你正在編輯的區塊已被刪除，尚未儲存的文字保留在這則通知裡。',
  'This block was changed elsewhere while you were typing. Choose which version to keep.': '你輸入時，這個區塊在別處被修改了。請選擇要保留哪個版本。',
  'This block was changed elsewhere. Choose which version to keep.': '這個區塊在別處被修改了。請選擇要保留哪個版本。',
  'This document is read-only.': '這份文件是唯讀的。', 'Block ID copied': '區塊 ID 已複製', 'Link to block copied': '區塊連結已複製', 'Could not write to the clipboard.': '無法寫入剪貼簿。',
  'Inserted {item}': '已插入{item}', 'Only images can be dropped here.': '這裡只能拖放圖片。', 'Images cannot be added here: this editor has no image upload.': '無法在這裡加入圖片：這個編輯器沒有圖片上傳功能。',
  'The image is larger than {size} MB.': '圖片超過 {size} MB。', 'Could not upload the image.': '圖片上傳失敗。', 'Copied as markdown': '已複製為 Markdown',
  'This block has no text to edit. Use the arrow keys to move on, or the block menu for more.': '這個區塊沒有可編輯的文字。用方向鍵移到其他區塊，或從區塊選單操作。',
  'Uploading the image…': '圖片上傳中…', 'Uploading {count} images…': '正在上傳 {count} 張圖片…',
  'Inserted a block above': '已在上方插入區塊', 'Left the block': '已離開區塊', 'Inserted a paragraph': '已插入段落', 'Added a block inside the toggle': '已在摺疊區塊內新增區塊', 'Added a block inside the section': '已在章節內新增區塊',
  'Outdented': '已減少縮排', 'Left the list': '已離開清單', 'Added a list item': '已新增清單項目', 'Turned into text': '已轉為內文', 'Deleted an empty block': '已刪除空白區塊',
  'Merged with the previous block': '已與上一個區塊合併', 'Merged list items': '已合併清單項目', 'Merged with the next block': '已與下一個區塊合併',
  'Pasted {count} block': '已貼上 {count} 個區塊', 'Pasted {count} blocks': '已貼上 {count} 個區塊',
  'Copied {count} block': '已複製 {count} 個區塊', 'Copied {count} blocks': '已複製 {count} 個區塊',
  'Deleted {count} block': '已刪除 {count} 個區塊', 'Deleted {count} blocks': '已刪除 {count} 個區塊',
  'Duplicated {count} block': '已複製 {count} 個區塊', 'Duplicated {count} blocks': '已複製 {count} 個區塊',
  'Moved {count} block': '已移動 {count} 個區塊', 'Moved {count} blocks': '已移動 {count} 個區塊',
  'Turned {count} block into {type}': '已將 {count} 個區塊轉換成{type}', 'Turned {count} blocks into {type}': '已將 {count} 個區塊轉換成{type}',
  'Inserted {count} block': '已插入 {count} 個區塊', 'Inserted {count} blocks': '已插入 {count} 個區塊',
  // What a paste left out or changed.
  '{count} block over the limit of {limit} per paste was left out.': '超過每次貼上 {limit} 個的上限，略過了 {count} 個區塊。', '{count} blocks over the limit of {limit} per paste were left out.': '超過每次貼上 {limit} 個的上限，略過了 {count} 個區塊。',
  '{count} list item over the limit of {limit} was left out.': '超過 {limit} 個的上限，略過了 {count} 個清單項目。', '{count} list items over the limit of {limit} were left out.': '超過 {limit} 個的上限，略過了 {count} 個清單項目。',
  '{count} piece of text was too long and was shortened.': '{count} 段文字太長，已截短。', '{count} pieces of text were too long and were shortened.': '{count} 段文字太長，已截短。',
  '{count} table was cut to the rows and columns that fit.': '{count} 個表格超出上限，已裁掉多的列與欄。', '{count} tables were cut to the rows and columns that fit.': '{count} 個表格超出上限，已裁掉多的列與欄。',
  '{count} image was left out: only https images can be pasted.': '略過了 {count} 張圖片：只能貼上 https 圖片。', '{count} images were left out: only https images can be pasted.': '略過了 {count} 張圖片：只能貼上 https 圖片。',
  '{count} link was removed because its address is not allowed; its text was kept.': '移除了 {count} 個網址不允許的連結，文字保留。', '{count} links were removed because their addresses are not allowed; their text was kept.': '移除了 {count} 個網址不允許的連結，文字保留。',
  'The pasted formatting is nested more than {limit} levels deep and was ignored; the plain text was used.': PASTE_DEEP,
  'The pasted formatting is over {limit} characters and was ignored; the plain text was used.': PASTE_LARGE,
  // Placeholder content of newly inserted blocks.
  'Image URL': '圖片網址', 'Chart URL': '圖表網址',
  'Column {number}': '欄位 {number}', 'Metric': '指標', 'Data as of': '資料時間', 'Placeholder data. Replace it with your own numbers.': '示意資料，請換成實際數字。',
  'Bar chart': '長條圖', 'Line chart': '折線圖', 'Trend': '趨勢', 'Area chart': '面積圖', 'Pie chart': '圓餅圖', 'Donut chart': '環圈圖', 'Scatter plot': '散佈圖', 'Histogram': '直方圖', 'Candlestick': 'K 線', 'Heatmap': '熱力圖', 'Waterfall': '瀑布圖',
  'Series A': '數列 A', 'Share': '占比', 'Count': '次數', 'Close': '收盤', 'Change': '變動',
  'Jan': '1月', 'Feb': '2月', 'Mar': '3月', 'Apr': '4月', 'May': '5月', 'Mon': '週一', 'Tue': '週二', 'Wed': '週三', 'Thu': '週四', 'Fri': '週五',
  'Revenue': '營收', 'Costs': '成本', 'Tax': '稅', 'Net': '淨額',
};

const CHART_KINDS: Record<string, string> = labels.chart.kindNames;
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

export const zhTW = {
  /** `labels` of the render layer and the panels. */
  labels,
  /** Options of `createInteraction`: spread into them. */
  interaction: { messages, slashLabels },
  /** `labels` of `attachAnnotations`. */
  annotations,
  /** `labels` of `attachSuggestions`. */
  suggestions,
  /** `labels` of `attachFields`. */
  fields,
  /** `interactionLabels` of `mountReportEditor`. */
  interactionLabels,
  /** Options of `mountReportEditor`: `mountReportEditor(container, editor, { actor, ...zhTW.editor })`. */
  editor: { labels, interactionLabels, messages, slashLabels },
};
