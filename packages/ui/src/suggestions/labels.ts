// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC

/** Every string of the suggestion layer. A host passes any subset (`labels`); the rest stay English. `{name}` marks a placeholder. */
export type SuggestionLabels = {
  /** Name of the pair of buttons beside a change. `{text}`: the words that are added, or the words that are struck. */
  group: string;
  accept: string;
  reject: string;
  /** Spoken name of the accept button: `{text}`. */
  acceptChange: string;
  rejectChange: string;
};
export const defaultSuggestionLabels: SuggestionLabels = {
  group: 'Suggested change: {text}',
  accept: 'Accept',
  reject: 'Reject',
  acceptChange: 'Accept the change: {text}',
  rejectChange: 'Reject the change: {text}',
};
export const resolveSuggestionLabels = (partial?: Partial<SuggestionLabels>): SuggestionLabels => ({ ...defaultSuggestionLabels, ...partial });
