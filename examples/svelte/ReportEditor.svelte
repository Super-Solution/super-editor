<!--
  The interactive editor in a Svelte 5 component (TypeScript), with an outline and a status bar.

    npm install @supersolutions/super-editor-svelte @supersolutions/super-editor-core @supersolutions/super-editor-ui

  Pass the starting document as `report` (a prop named `document` would shadow the global); `onchange` gives back each new
  revision to save. `locale="zh-TW"` switches the editor to Traditional Chinese. tests/examples-framework.test.ts compiles this file.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createEditor, type ResearchDocument } from '@supersolutions/super-editor-core';
  import { Outline, ReportEditor, StatusBar, useEditor, zhTW } from '@supersolutions/super-editor-svelte';
  import '@supersolutions/super-editor-ui/styles.css';

  let { report, readOnly = false, locale = 'en', onchange }: {
    report: ResearchDocument; readOnly?: boolean; locale?: 'en' | 'zh-TW'; onchange?: (document: ResearchDocument) => void;
  } = $props();

  // One editor for the life of the component. Wrap it in `{#key}` to open another document.
  const editor = createEditor(untrack(() => report));
  const current = useEditor(editor);
  const words = $derived(locale === 'zh-TW' ? zhTW.editor : {});
  $effect(() => { onchange?.($current); });
</script>

<Outline document={$current} />
<ReportEditor {...words} {editor} {readOnly} />
<StatusBar document={$current} />
