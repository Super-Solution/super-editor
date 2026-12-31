<!--
  The interactive editor in a Vue 3 single-file component (script setup, TypeScript), with an outline and a status bar.

    npm install @supersolutions/super-editor-vue @supersolutions/super-editor-core @supersolutions/super-editor-ui

  Pass the starting document as `report`; `change` gives back each new revision to save. `locale="zh-TW"` switches the editor to
  Traditional Chinese. tests/examples-framework.test.ts compiles this file.
-->
<script setup lang="ts">
import { computed, watch } from 'vue';
import { createEditor, type ResearchDocument } from '@supersolutions/super-editor-core';
import { Outline, ReportEditor, StatusBar, useEditor, zhTW } from '@supersolutions/super-editor-vue';
import '@supersolutions/super-editor-ui/styles.css';

const props = defineProps<{ report: ResearchDocument; readOnly?: boolean; locale?: 'en' | 'zh-TW' }>();
const emit = defineEmits<{ change: [document: ResearchDocument] }>();

// One editor for the life of the component. Give the component a `:key` to open another document.
const editor = createEditor(props.report);
const current = useEditor(editor);
const words = computed(() => (props.locale === 'zh-TW' ? zhTW.editor : {}));
watch(current, (next) => emit('change', next));
</script>

<template>
  <Outline :document="current" />
  <ReportEditor v-bind="words" :editor="editor" :read-only="props.readOnly" />
  <StatusBar :document="current" />
</template>
