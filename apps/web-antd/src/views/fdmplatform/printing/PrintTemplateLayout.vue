<script lang="ts" setup>
import type {
  PrintField,
  PrintTemplate,
} from '#/api/fdmplatform/document-print';

import { computed } from 'vue';

import { Button, Select } from 'ant-design-vue';
import Draggable from 'vuedraggable';

const props = defineProps<{
  columns: PrintField[];
  fields: PrintField[];
  readOnly: boolean;
}>();
const template = defineModel<PrintTemplate>({ required: true });
const fieldDefinitions = computed(
  () => new Map(props.fields.map((field) => [field.key, field])),
);
const columnDefinitions = computed(
  () => new Map(props.columns.map((field) => [field.key, field])),
);
const availableFields = computed(() =>
  props.fields
    .filter(
      ({ key }) => !template.value.fields.some((field) => field.key === key),
    )
    .map(({ key, label }) => ({ value: key, label })),
);
const availableColumns = computed(() =>
  props.columns
    .filter(({ key }) => !template.value.columns.includes(key))
    .map(({ key, label }) => ({ value: key, label })),
);

function addField(value: unknown) {
  if (
    typeof value === 'string' &&
    availableFields.value.some(({ value: key }) => key === value)
  ) {
    template.value.fields.push({ key: value, width: 1 });
  }
}

function addColumn(value: unknown) {
  if (
    typeof value === 'string' &&
    availableColumns.value.some(({ value: key }) => key === value)
  ) {
    template.value.columns.push(value);
  }
}

function move<T>(items: T[], from: number, to: number) {
  if (to < 0 || to >= items.length) return;
  const moved = items.splice(from, 1);
  items.splice(to, 0, ...moved);
}

const columnKey = (key: string) => key;
</script>

<template>
  <section class="layout">
    <div class="section-heading">
      <h3>单据字段</h3>
      <Select
        v-if="!readOnly"
        :key="template.fields.length"
        placeholder="添加字段"
        aria-label="添加打印字段"
        :options="availableFields"
        :disabled="availableFields.length === 0"
        @select="addField"
      />
    </div>
    <p v-if="!readOnly" class="hint">
      按住 ⋮⋮ 拖拽排版。审核状态可移动和调整宽度。
    </p>
    <Draggable
      v-model="template.fields"
      item-key="key"
      :disabled="readOnly"
      :animation="150"
      :force-fallback="true"
      handle=".drag-handle"
      ghost-class="print-template-ghost"
      class="field-grid"
    >
      <template #item="{ element, index }">
        <div class="layout-item" :class="{ wide: element.width === 2 }">
          <span v-if="!readOnly" class="drag-handle" aria-hidden="true">⋮⋮</span>
          <span class="item-label">{{
            fieldDefinitions.get(element.key)?.label ?? element.key
          }}</span>
          <template v-if="!readOnly">
            <Button
              type="text"
              size="small"
              :aria-label="`${fieldDefinitions.get(element.key)?.label}宽度`"
              @click="element.width = element.width === 2 ? 1 : 2"
            >
              {{ element.width === 2 ? '通栏' : '半栏' }}
            </Button>
            <Button
              type="text"
              size="small"
              aria-label="前移字段"
              :disabled="index === 0"
              @click="move(template.fields, index, index - 1)"
              >
↑
</Button>
            <Button
              type="text"
              size="small"
              aria-label="后移字段"
              :disabled="index === template.fields.length - 1"
              @click="move(template.fields, index, index + 1)"
              >
↓
</Button>
            <Button
              v-if="!fieldDefinitions.get(element.key)?.required"
              type="text"
              size="small"
              aria-label="移除字段"
              @click="template.fields.splice(index, 1)"
              >
×
</Button>
          </template>
        </div>
      </template>
    </Draggable>
  </section>
  <section v-if="columns.length" class="layout">
    <div class="section-heading">
      <h3>明细列</h3>
      <Select
        v-if="!readOnly"
        :key="template.columns.length"
        placeholder="添加列"
        aria-label="添加明细列"
        :options="availableColumns"
        :disabled="availableColumns.length === 0"
        @select="addColumn"
      />
    </div>
    <Draggable
      v-model="template.columns"
      :item-key="columnKey"
      :disabled="readOnly"
      :animation="150"
      :force-fallback="true"
      handle=".drag-handle"
      ghost-class="print-template-ghost"
      class="column-list"
    >
      <template #item="{ element, index }">
        <div class="layout-item">
          <span v-if="!readOnly" class="drag-handle" aria-hidden="true">⋮⋮</span>
          <span class="item-label">{{
            columnDefinitions.get(element)?.label ?? element
          }}</span>
          <template v-if="!readOnly">
            <Button
              type="text"
              size="small"
              aria-label="前移列"
              :disabled="index === 0"
              @click="move(template.columns, index, index - 1)"
              >
↑
</Button>
            <Button
              type="text"
              size="small"
              aria-label="后移列"
              :disabled="index === template.columns.length - 1"
              @click="move(template.columns, index, index + 1)"
              >
↓
</Button>
            <Button
              type="text"
              size="small"
              aria-label="移除列"
              @click="template.columns.splice(index, 1)"
              >
×
</Button>
          </template>
        </div>
      </template>
    </Draggable>
  </section>
</template>

<style scoped>
.layout {
  padding: 14px;
  border: 1px solid hsl(var(--border));
  border-radius: 8px;
}

.section-heading {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.section-heading h3 {
  margin: 0;
  font-weight: 600;
}

.section-heading :deep(.ant-select) {
  width: 170px;
}

.hint {
  margin: 0 0 12px;
  color: hsl(var(--muted-foreground));
}

.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.column-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.layout-item {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  align-items: center;
  min-height: 37px;
  padding: 4px 8px;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 6px;
}

.layout-item.wide {
  grid-column: 1 / -1;
}

.item-label {
  flex: 1 1 auto;
  padding-right: 4px;
}

.drag-handle {
  padding: 2px 6px;
  color: hsl(var(--muted-foreground));
  touch-action: none;
  cursor: grab;
  user-select: none;
}

.print-template-ghost {
  opacity: 0.4;
}

@media (max-width: 580px) {
  .field-grid {
    grid-template-columns: 1fr;
  }
}
</style>
