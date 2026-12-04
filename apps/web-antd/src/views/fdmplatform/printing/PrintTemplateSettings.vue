<script lang="ts" setup>
import type {
  PrintData,
  PrintDocumentType,
  PrintOptions,
  PrintTemplate,
} from '#/api/fdmplatform/document-print';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
  Space,
  Spin,
} from 'ant-design-vue';

import {
  getPrintOptions,
  printDocumentTypes,
  savePrintOptions,
} from '#/api/fdmplatform/document-print';
import { newIdempotencyKey } from '#/api/fdmplatform/idempotency';

import PrintTemplateLayout from './PrintTemplateLayout.vue';
import { renderPrintDocument } from './render-print';

const props = defineProps<{
  initialOptions?: PrintOptions;
  initialType?: PrintDocumentType;
  previewData?: PrintData;
}>();
const emit = defineEmits<{
  close: [];
  saved: [options: PrintOptions, selectedId: string];
}>();

const type = ref<PrintDocumentType>(props.initialType ?? 'PAYMENT');
const options = ref<PrintOptions>();
const selectedId = ref('');
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const showPreview = ref(false);
const readOnly = computed(() => selectedId.value === options.value?.builtIn.id);
const templates = computed(() =>
  options.value ? [options.value.builtIn, ...options.value.templates] : [],
);
const selected = computed({
  get: () => templates.value.find(({ id }) => id === selectedId.value),
  set: (template) => {
    if (!options.value || !template) return;
    const index = options.value.templates.findIndex(
      ({ id }) => id === template.id,
    );
    if (index !== -1) options.value.templates[index] = template;
  },
});
const previewHtml = computed(() => {
  const settings = options.value;
  if (!showPreview.value || !settings || !selected.value) return '';
  const example = ({ key, label }: { key: string; label: string }) => [
    key,
    `【${label}】`,
  ];
  const data =
    settings.type === props.initialType && props.previewData
      ? props.previewData
      : {
          values: Object.fromEntries(settings.fields.map(example)),
          rows:
            settings.columns.length > 0
              ? [Object.fromEntries(settings.columns.map(example))]
              : [],
        };
  return renderPrintDocument(selected.value, settings, data);
});
const baseline = ref('');
const snapshot = (value: PrintOptions) =>
  JSON.stringify([value.templates, value.defaultId]);
const dirty = computed(
  () => options.value && snapshot(options.value) !== baseline.value,
);
const margins = [
  { key: 'top', label: '上' },
  { key: 'right', label: '右' },
  { key: 'bottom', label: '下' },
  { key: 'left', label: '左' },
] as const;

function copyTemplate(template: PrintTemplate): PrintTemplate {
  return {
    ...template,
    margins: { ...template.margins },
    fields: template.fields.map((field) => ({ ...field })),
    columns: [...template.columns],
  };
}

function apply(value: PrintOptions) {
  options.value = {
    ...value,
    builtIn: copyTemplate(value.builtIn),
    templates: value.templates.map(copyTemplate),
  };
  baseline.value = snapshot(value);
  if (
    ![value.builtIn, ...value.templates].some(
      ({ id }) => selectedId.value === id,
    )
  ) {
    selectedId.value = value.defaultId;
  }
}

watch(
  type,
  async (next, previous, onCleanup) => {
    let active = true;
    onCleanup(() => {
      active = false;
    });
    loading.value = true;
    error.value = '';
    selectedId.value = '';
    options.value = undefined;
    try {
      const response =
        !previous && props.initialOptions?.type === next
          ? props.initialOptions
          : await getPrintOptions(next);
      if (active) apply(response);
    } catch {
      if (active) error.value = '读取打印模板失败，请切换单据类型或重新打开。';
    } finally {
      if (active) loading.value = false;
    }
  },
  { immediate: true },
);

function add() {
  const settings = options.value;
  if (!settings || !selected.value) return;
  const source = selected.value;
  let suffix = 1;
  let name = `${source.name.slice(0, 45)}副本`;
  while (templates.value.some((template) => template.name === name)) {
    name = `${source.name.slice(0, 45)}副本 ${++suffix}`;
  }
  const template: PrintTemplate = {
    ...copyTemplate(source),
    id: newIdempotencyKey(),
    name,
  };
  settings.templates.push(template);
  selectedId.value = template.id;
  showPreview.value = false;
}

function remove() {
  const settings = options.value;
  if (!settings || readOnly.value) return;
  settings.templates = settings.templates.filter(
    ({ id }) => id !== selectedId.value,
  );
  if (settings.defaultId === selectedId.value)
    settings.defaultId = settings.builtIn.id;
  selectedId.value = settings.defaultId;
}

function close() {
  if (!dirty.value) {
    emit('close');
    return;
  }
  Modal.confirm({
    title: '放弃未保存的打印模板修改？',
    okText: '放弃修改',
    cancelText: '继续编辑',
    onOk: () => emit('close'),
  });
}

async function save() {
  const settings = options.value;
  if (!settings || !dirty.value || saving.value) return;
  const names = settings.templates.map(({ name }) => name.trim());
  if (
    names.some((name) => !name) ||
    settings.templates.some(({ title }) => !title.trim())
  ) {
    error.value = '请填写每份模板的名称和打印标题。';
    return;
  }
  if (new Set([settings.builtIn.name, ...names]).size !== names.length + 1) {
    error.value = '同一单据类型下的模板名称不能重复。';
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    const result = await savePrintOptions(settings.type, {
      version: settings.version,
      defaultId: settings.defaultId,
      templates: settings.templates,
    });
    apply(result);
    emit('saved', result, selectedId.value);
    message.success('打印模板已保存');
  } catch (error_) {
    error.value =
      error_ instanceof Error && error_.message
        ? error_.message
        : '保存打印模板失败。';
  } finally {
    saving.value = false;
  }
}

function moveType(next: unknown) {
  if (!printDocumentTypes.some(({ value }) => value === next)) return;
  if (dirty.value) {
    Modal.confirm({
      title: '切换单据类型并放弃未保存的修改？',
      okText: '切换类型',
      cancelText: '继续编辑',
      onOk: () => {
        type.value = next as PrintDocumentType;
      },
    });
  } else {
    type.value = next as PrintDocumentType;
  }
}
</script>

<template>
  <Modal
    :open="true"
    title="单据打印模板"
    :width="920"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    :confirm-loading="saving"
    :ok-button-props="{ disabled: !dirty || !options?.canManage }"
    :cancel-button-props="{ disabled: saving }"
    ok-text="保存模板"
    cancel-text="关闭"
    @ok="save"
    @cancel="close"
  >
    <Space direction="vertical" size="middle" style="width: 100%">
      <Space wrap>
        <Select
          :value="type"
          aria-label="单据类型"
          :options="[...printDocumentTypes]"
          :disabled="saving"
          style="min-width: 140px"
          @change="moveType"
        />
        <template v-if="options && selected">
          <Select
            v-model:value="selectedId"
            aria-label="当前模板"
            :options="
              templates.map(({ id, name }) => ({
                value: id,
                label: id === options?.defaultId ? `${name}（默认）` : name,
              }))
            "
            :disabled="saving"
            style="min-width: 190px"
          />
          <Button @click="showPreview = !showPreview">
            {{ showPreview ? '返回排版' : '预览排版' }}
          </Button>
          <template v-if="options.canManage">
            <Button
              :disabled="saving || options.templates.length >= 20"
              @click="add"
              >
{{ readOnly ? '新建模板' : '复制模板' }}
</Button>
            <Button
              :disabled="saving || options.defaultId === selectedId"
              @click="options.defaultId = selectedId"
              >
设为默认
</Button>
            <Button v-if="!readOnly" danger :disabled="saving" @click="remove">
删除
</Button>
          </template>
        </template>
      </Space>
      <Alert v-if="error" type="error" show-icon :message="error" />
      <Spin v-if="loading" />
      <iframe
        v-if="previewHtml"
        :srcdoc="previewHtml"
        title="模板排版预览"
        sandbox=""
        class="template-preview"
      ></iframe>
      <template v-else-if="options && selected">
        <Form
          layout="vertical"
          :disabled="readOnly || !options.canManage || saving"
        >
          <div class="template-properties">
            <Form.Item label="模板名称">
              <Input v-model:value="selected.name" :maxlength="60" />
            </Form.Item>
            <Form.Item label="打印标题">
              <Input v-model:value="selected.title" :maxlength="100" />
            </Form.Item>
            <Form.Item label="纸张">
              <Select
                v-model:value="selected.paper"
                :options="[{ value: 'A4' }, { value: 'A5' }]"
              />
            </Form.Item>
            <Form.Item label="方向">
              <Select
                v-model:value="selected.orientation"
                :options="[
                  { value: 'portrait', label: '纵向' },
                  { value: 'landscape', label: '横向' },
                ]"
              />
            </Form.Item>
          </div>
          <div class="margins">
            <Form.Item
              v-for="{ key, label } in margins"
              :key="key"
              :label="`${label}边距（mm）`"
            >
              <InputNumber
                :value="selected.margins[key]"
                :min="0"
                :max="40"
                :precision="0"
                @change="
                  (value) => {
                    if (selected && typeof value === 'number')
                      selected.margins[key] = value;
                  }
                "
              />
            </Form.Item>
          </div>
        </Form>
        <PrintTemplateLayout
          :model-value="selected"
          :fields="options.fields"
          :columns="options.columns"
          :read-only="readOnly || !options.canManage || saving"
          @update:model-value="selected = $event"
        />
      </template>
    </Space>
  </Modal>
</template>

<style scoped>
.template-preview {
  width: 100%;
  height: min(63vh, 720px);
  border: 1px solid hsl(var(--border));
}

.template-properties {
  display: grid;
  grid-template-columns: 1.4fr 1.4fr 0.8fr 0.8fr;
  gap: 12px;
}

.margins {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.margins :deep(.ant-input-number) {
  width: 100%;
}

@media (max-width: 650px) {
  .template-properties,
  .margins {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
