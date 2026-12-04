<script lang="ts" setup>
import type { PrintDocumentTarget } from '#/api/fdmplatform/document-print';

import { ref } from 'vue';

import { Button } from 'ant-design-vue';

import DocumentPrintPreview from './DocumentPrintPreview.vue';

withDefaults(
  defineProps<{
    disabled?: boolean;
    link?: boolean;
    target: PrintDocumentTarget;
  }>(),
  { disabled: false, link: false },
);

const open = ref(false);
</script>

<template>
  <Button
    :type="link ? 'link' : 'default'"
    :disabled="disabled"
    @click="open = true"
  >
    打印
  </Button>
  <DocumentPrintPreview v-if="open" :target="target" @close="open = false" />
</template>
