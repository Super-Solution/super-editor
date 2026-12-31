<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright 2026 SUPER SOLUTION LABS INC -->
<script>
  import { Outline, ReportEditor, ReportView, StatusBar, Toasts, useEditor } from "@supersolutions/super-editor-svelte";

  let { editor } = $props();
  const report = useEditor(editor);
  let locked = $state(false);
  let night = $state(false);
  let words = $state({ undo: "Undo" });
  let toasts = $state.raw(null);

  export function readOnly(value) { locked = value; }
  export function dark(value) { night = value; }
  export function rename(undo) { words.undo = undo; }
  export function notify(message) { toasts?.success(message); }
</script>

<div id="outline"><Outline document={$report} /></div>
<div id="editor"><ReportEditor {editor} readOnly={locked} theme={night ? "dark" : undefined} interactionLabels={words} /></div>
<div id="status"><StatusBar document={$report} /></div>
<div id="view"><ReportView document={$report} /></div>
<div id="toasts"><Toasts bind:handle={toasts} /></div>
