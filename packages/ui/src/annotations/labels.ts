// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC

/** Every string of the annotation layer. A host passes any subset (`labels`); the rest stay English. `{name}` marks a placeholder. */
export type AnnotationLabels = {
  comment: string; commentOnSelection: string; commentMode: string; commentModeHint: string; commentModeOn: string;
  add: string; cancel: string; reply: string; replyPlaceholder: string; commentPlaceholder: string; send: string;
  resolve: string; reopen: string; delete: string; resolved: string; open: string;
  sendWithNext: string; sentWithMessage: string; notSentYet: string;
  agent: string; person: string; you: string;
  commentOn: string; onBlock: string; onDocument: string; quoteLabel: string;
  edited: string; moved: string; orphaned: string;
  annotations: string; annotationsOne: string; noAnnotations: string; showResolved: string; hideResolved: string; list: string; close: string;
  pin: string; pinResolved: string; thread: string; failed: string; tooMany: string;
  hint: string;
};
export const defaultAnnotationLabels: AnnotationLabels = {
  comment: 'Comment', commentOnSelection: 'Comment on the selected text', commentMode: 'Comment mode', commentModeHint: 'Click a word or a block to comment on it. Escape to stop.', commentModeOn: 'Comment mode is on',
  add: 'Comment', cancel: 'Cancel', reply: 'Reply', replyPlaceholder: 'Reply…', commentPlaceholder: 'Write a comment…', send: 'Send',
  resolve: 'Resolve', reopen: 'Reopen', delete: 'Delete', resolved: 'Resolved', open: 'Open',
  sendWithNext: 'Send with my next message', sentWithMessage: 'Sent with a message', notSentYet: 'Not sent yet',
  agent: 'Agent', person: 'Person', you: 'You',
  commentOn: 'Comment on', onBlock: 'On the block “{block}”', onDocument: 'On the document', quoteLabel: 'On the words',
  edited: 'The words this was on were edited. It stays on the block.', moved: 'The words moved to another block. The comment followed them.', orphaned: 'The text this was on is gone.',
  annotations: '{count} annotations', annotationsOne: '1 annotation', noAnnotations: 'No annotations yet', showResolved: 'Show resolved', hideResolved: 'Hide resolved', list: 'Annotations', close: 'Close',
  pin: 'Annotation by {author}: {text}', pinResolved: 'Resolved annotation by {author}: {text}', thread: 'Annotation thread', failed: 'The comment could not be added: {reason}', tooMany: 'That selection spans too many blocks to comment on.',
  hint: 'Select text to comment on it.',
};
export const resolveAnnotationLabels = (partial?: Partial<AnnotationLabels>): AnnotationLabels => ({ ...defaultAnnotationLabels, ...partial });
