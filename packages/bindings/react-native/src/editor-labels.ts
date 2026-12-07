// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC

export type EditorInteractionLabels = {
  undo: string;
  redo: string;
  edit: string;
  editText: string;
  save: string;
  cancel: string;
  clear: string;
  bold: string;
  italic: string;
  link: string;
  linkAddress: string;
  linkInvalid: string;
  removeLink: string;
  citation: string;
  preview: string;
  linkedFields: string;
  saved: string;
  undone: string;
  redone: string;
  changed: string;
  failed: string;
  historyUnavailable: string;
  historyFieldsLost: (count: number) => string;
  fieldSaved: string;
  fieldSkipped: (count: number) => string;
};

const EN: EditorInteractionLabels = {
  undo: 'Undo', redo: 'Redo', edit: 'Edit', editText: 'Edit text', save: 'Save', cancel: 'Cancel', clear: 'Clear',
  bold: 'Bold', italic: 'Italic', link: 'Link', linkAddress: 'HTTPS address', linkInvalid: 'Enter a valid HTTPS address.',
  removeLink: 'Remove link', citation: 'Citation', preview: 'Formatting preview', linkedFields: 'Fill linked fields together',
  saved: 'Saved.', undone: 'Change undone.', redone: 'Change redone.',
  changed: 'This content changed while you were editing. Your draft is still open. Copy your changes and reopen the editor to review the latest version.',
  failed: 'The change could not be saved. Your draft is still open.',
  historyUnavailable: 'There is no change available in that direction.',
  historyFieldsLost: count => `Document history was restored. Review ${count} field anchors in the field list.`,
  fieldSaved: 'Field saved.', fieldSkipped: count => `${count} linked fields had moved. They were left unchanged.`,
};

const ZH_TW: EditorInteractionLabels = {
  undo: '復原', redo: '重做', edit: '編輯', editText: '編輯文字', save: '儲存', cancel: '取消', clear: '清除',
  bold: '粗體', italic: '斜體', link: '連結', linkAddress: 'HTTPS 網址', linkInvalid: '請輸入有效的 HTTPS 網址。',
  removeLink: '移除連結', citation: '引用', preview: '格式預覽', linkedFields: '一併填寫連結欄位',
  saved: '已儲存。', undone: '已復原變更。', redone: '已重做變更。',
  changed: '編輯期間原文已變更。草稿仍保留，可以先複製，再重新開啟編輯以查看最新版。',
  failed: '無法儲存，草稿仍保留。',
  historyUnavailable: '目前沒有可復原或重做的變更。',
  historyFieldsLost: count => `已還原文件文字。請到欄位清單確認 ${count} 個失去定位的欄位。`,
  fieldSaved: '欄位已儲存。', fieldSkipped: count => `${count} 個連結欄位的位置已變更，保留原有內容。`,
};

export function editorLabels(locale?: string, overrides?: Partial<EditorInteractionLabels>): EditorInteractionLabels {
  return { ...(/^zh(?:$|[-_])/i.test(locale ?? '') ? ZH_TW : EN), ...overrides };
}
