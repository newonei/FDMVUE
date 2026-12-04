<script lang="ts" setup>
import type {
  PrintData,
  PrintDocumentTarget,
  PrintOptions,
} from '#/api/fdmplatform/document-print';

import { computed, ref, watch } from 'vue';

import { Alert, Button, Modal, Select, Space, Spin } from 'ant-design-vue';

import {
  getPrintData,
  getPrintOptions,
} from '#/api/fdmplatform/document-print';

import PrintTemplateSettings from './PrintTemplateSettings.vue';
import { renderPrintDocument } from './render-print';

const props = defineProps<{ target: PrintDocumentTarget }>();
const emit = defineEmits<{ close: [] }>();

const loading = ref(false);
const error = ref('');
const options = ref<PrintOptions>();
const data = ref<PrintData>();
const templateId = ref('');
const settings = ref(false);
const frame = ref<HTMLIFrameElement>();
const frameReady = ref(false);
const templates = computed(() =>
  options.value ? [options.value.builtIn, ...options.value.templates] : [],
);
const template = computed(
  () =>
    templates.value.find(({ id }) => id === templateId.value) ??
    templates.value[0],
);
const html = computed(() =>
  options.value && template.value && data.value
    ? renderPrintDocument(template.value, options.value, data.value)
    : '',
);
const title = computed(() => `${options.value?.label ?? '单据'}打印预览`);

watch(
  html,
  () => {
    frameReady.value = false;
  },
  { flush: 'sync' },
);

function applyOptions(value: PrintOptions, selectedId = value.defaultId) {
  const currentValid = [value.builtIn, ...value.templates].some(
    ({ id }) => id === selectedId,
  );
  options.value = value;
  templateId.value = currentValid ? selectedId : value.defaultId;
}

watch(
  () => [props.target.type, props.target.id, props.target.contractId],
  async (_, __, onCleanup) => {
    let active = true;
    onCleanup(() => {
      active = false;
    });
    loading.value = true;
    error.value = '';
    options.value = undefined;
    data.value = undefined;
    try {
      const [settings, document] = await Promise.all([
        getPrintOptions(props.target.type),
        getPrintData(props.target),
      ]);
      if (!active) return;
      applyOptions(settings);
      data.value = document;
    } catch {
      if (active) error.value = '读取打印数据失败，请关闭预览后重试。';
    } finally {
      if (active) loading.value = false;
    }
  },
  { immediate: true },
);

function print() {
  if (frameReady.value) frame.value?.contentWindow?.print();
}
</script>

<template>
  <Modal
    :open="true"
    :title="title"
    :width="980"
    :footer="null"
    destroy-on-close
    @cancel="emit('close')"
  >
    <Alert v-if="error" type="error" show-icon :message="error" />
    <div v-else-if="loading" class="loading"><Spin /></div>
    <template v-else-if="options && template">
      <Space wrap class="toolbar">
        <Select
          v-model:value="templateId"
          aria-label="打印模板"
          :options="
            templates.map(({ id, name }) => ({
              value: id,
              label: id === options?.defaultId ? `${name}（默认）` : name,
            }))
          "
          style="min-width: 195px"
        />
        <Button type="primary" :disabled="!frameReady" @click="print">
打印
</Button>
        <Button v-if="options.canManage" @click="settings = true">
          设置打印模板
        </Button>
      </Space>
      <iframe
        v-if="html"
        ref="frame"
        :srcdoc="html"
        :title="title"
        sandbox="allow-same-origin allow-modals"
        class="preview"
        @load="frameReady = true"
      ></iframe>
    </template>
  </Modal>
  <PrintTemplateSettings
    v-if="settings"
    :initial-type="target.type"
    :initial-options="options"
    :preview-data="data"
    @close="settings = false"
    @saved="
      (value, id) => value.type === target.type && applyOptions(value, id)
    "
  />
</template>

<style scoped>
.toolbar {
  margin-bottom: 12px;
}

.preview {
  width: 100%;
  height: min(68vh, 780px);
  border: 1px solid hsl(var(--border));
}

.loading {
  display: grid;
  place-items: center;
  min-height: 140px;
}
</style>
