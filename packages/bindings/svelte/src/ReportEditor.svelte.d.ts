// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { ReportEditorComponentProps, ReportEditorHandle } from '@supersolutions/super-editor-ui';

/** The interactive editor: in-place editing, "/" menu, drag and drop, selection, shortcuts, toolbar and history. */
declare const ReportEditor: Component<ReportEditorComponentProps & { class?: string; style?: string; handle?: ReportEditorHandle | null }, {}, 'handle'>;
export default ReportEditor;
