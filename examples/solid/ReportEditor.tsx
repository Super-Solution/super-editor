/** @jsxImportSource @solidjs/web */
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/**
 * The interactive editor in a Solid 2 component, with an outline and a status bar.
 *
 *   npm install @supersolutions/super-editor-solid @supersolutions/super-editor-core @supersolutions/super-editor-ui
 *
 * Pass the starting document as `report`; `onChange` gives back each new revision to save.
 */
import { createEffect } from 'solid-js';
import { createEditor, type ResearchDocument } from '@supersolutions/super-editor-core';
import { Outline, ReportEditor, StatusBar, useEditor, zhTW } from '@supersolutions/super-editor-solid';
import '@supersolutions/super-editor-ui/styles.css';

export default function Report(props: { report: ResearchDocument; readOnly?: boolean; locale?: 'en' | 'zh-TW'; onChange?: (document: ResearchDocument) => void }) {
  // One editor for the life of the component.
  const editor = createEditor(props.report);
  const current = useEditor(editor);
  createEffect(() => current(), (next) => { props.onChange?.(next); });
  return <>
    <Outline document={current()} />
    <ReportEditor {...(props.locale === 'zh-TW' ? zhTW.editor : {})} editor={editor} readOnly={props.readOnly} />
    <StatusBar document={current()} />
  </>;
}
