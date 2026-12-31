// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { ReportViewComponentProps, ReportViewHandle } from '@supersolutions/super-editor-ui';

/** A read-only document that stays in step as `document` changes. */
declare const ReportView: Component<ReportViewComponentProps & { class?: string; style?: string; handle?: ReportViewHandle | null }, {}, 'handle'>;
export default ReportView;
