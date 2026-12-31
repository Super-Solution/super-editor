// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { ProposalReviewOptions, PanelHandle } from '@supersolutions/super-editor-ui';

/** Accept or reject an agent's proposed change. */
declare const ProposalReview: Component<ProposalReviewOptions & { class?: string; style?: string; handle?: PanelHandle<ProposalReviewOptions> | null }, {}, 'handle'>;
export default ProposalReview;
