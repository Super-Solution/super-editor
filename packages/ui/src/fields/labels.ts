// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC

/** Every string of the field layer. A host passes any subset (`labels`); the rest stay English. `{name}` marks a placeholder. */
export type FieldLabels = {
  /** Name of the box that opens on a blank. `{label}`: what the blank is for. */
  dialog: string;
  /** Name of the text box. */
  value: string;
  fill: string;
  clear: string;
  close: string;
  /** The switch that fills the linked blanks together. `{count}`: how many others there are. */
  together: string;
  /** Shown when the blank is unlinked from a group that still exists. `{count}` others. */
  apart: string;
  /** Name of the list of all blanks. */
  dock: string;
  /** `{filled}` of `{total}`. */
  progress: string;
  /** One line of the list. `{label}`, `{value}`. */
  item: string;
  /** The value shown for a blank that is empty. */
  notFilled: string;
  /** Shown for a blank whose words were edited away. */
  lost: string;
  empty: string;
  saving: string;
};
export const defaultFieldLabels: FieldLabels = {
  dialog: 'Fill in: {label}',
  value: 'Value',
  fill: 'Fill in',
  clear: 'Clear',
  close: 'Close',
  together: 'Fill the {count} linked blanks together',
  apart: 'Not linked: this changes only this blank',
  dock: 'Blanks to fill in',
  progress: '{filled} of {total} filled',
  item: '{label}: {value}',
  notFilled: 'not filled',
  lost: 'its words were changed',
  empty: 'This document has no blanks to fill in.',
  saving: 'Saving…',
};
export const resolveFieldLabels = (partial?: Partial<FieldLabels>): FieldLabels => ({ ...defaultFieldLabels, ...partial });
