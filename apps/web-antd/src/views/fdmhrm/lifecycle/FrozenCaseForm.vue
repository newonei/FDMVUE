<script setup lang="ts">
import type { FrozenForm } from '#/api/fdmhrm/lifecycle-workflow';

import { onBeforeUnmount, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  DatePicker,
  FormItem,
  Input,
  Select,
} from 'ant-design-vue';

import {
  readFrozenForm,
  writeFrozenForm,
} from '#/api/fdmhrm/lifecycle-workflow';
const props = defineProps<{ canEdit: boolean; caseId: number }>();
const emit = defineEmits<{
  ready: [value: { complete: boolean; configured: boolean }];
}>();
const loadError = ref('');
const saving = ref(false);
const source = ref('');
const state = ref<FrozenForm>();
const values = ref<Record<string, string>>({});
let anchor = '';
let request = '';
let seq = 0;
async function load() {
  const token = ++seq;
  state.value = undefined;
  source.value = '';
  loadError.value = '';
  try {
    const form = await readFrozenForm(props.caseId);
    if (seq !== token) return;
    state.value = form;
    values.value = form.configured ? { ...form.history[0]?.values } : {};
    emit('ready', {
      configured: form.configured,
      complete:
        !form.configured ||
        form.fields.every((f) => !f.required || !!values.value[f.key]),
    });
  } catch (error) {
    if (token === seq)
      loadError.value =
        error instanceof Error ? error.message : '无法读取冻结表单';
  }
}
watch(() => props.caseId, load, { immediate: true });
onBeforeUnmount(() => {
  seq++;
});
async function save() {
  if (
    !props.canEdit ||
    !state.value?.configured ||
    !source.value.trim() ||
    saving.value
  )
    return;
  const payload = {
    caseId: props.caseId,
    expectedRevision: state.value.history[0]?.revision ?? 0,
    values: { ...values.value },
    sourceRef: source.value.trim(),
  };
  const key = JSON.stringify(payload);
  if (anchor !== key) {
    anchor = key;
    request = buildUUID();
  }
  saving.value = true;
  try {
    await writeFrozenForm({ ...payload, requestId: request });
    await load();
  } catch (error) {
    loadError.value =
      error instanceof Error ? error.message : '保存补充字段失败';
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <Alert v-if="loadError" type="warning" :message="loadError" show-icon>
    <template #action>
      <Button size="small" @click="load">重读表单</Button>
    </template>
  </Alert>
  <section v-if="state?.configured" class="mt-4">
    <h3>{{ state.name }} · 冻结版本 {{ state.templateRevision }}</h3>
    <p>
      模板依据 {{ state.sourceRef }}。按清单顺序办理，另一名有权经办人复核办结。
    </p>
    <FormItem
      v-for="field in state.fields"
      :key="field.key"
      :label="field.label + (field.required ? '（必填）' : '')"
    >
      <span v-if="!canEdit">{{
        field.kind === 'YES_NO'
          ? values[field.key] === 'YES'
            ? '是'
            : values[field.key] === 'NO'
              ? '否'
              : '未填写'
          : values[field.key] || '未填写'
      }}</span>
      <DatePicker
        v-else-if="field.kind === 'DATE'"
        v-model:value="values[field.key]"
        value-format="YYYY-MM-DD"
        :allow-clear="false"
      />
      <Select
        v-else-if="field.kind === 'YES_NO'"
        v-model:value="values[field.key]"
        :options="[
          { value: 'YES', label: '是' },
          { value: 'NO', label: '否' },
        ]"
      />
      <Input
        v-else
        v-model:value="values[field.key]"
        :type="field.kind === 'NUMBER' ? 'number' : 'text'"
        :maxlength="200"
      />
    </FormItem>
    <template v-if="canEdit && state.fields.length">
      <FormItem label="填写或更正依据">
        <Input v-model:value="source" :maxlength="160" />
</FormItem><Button :loading="saving" :disabled="!source.trim()" @click="save">
        保存补充字段
      </Button>
    </template>
    <details v-if="state.history.length">
      <summary>字段变更记录</summary>
      <ul>
        <li v-for="r in state.history" :key="r.revision">
          第{{ r.revision }}版 · {{ r.sourceRef }} · 经办 #{{ r.actorId }} ·
          {{ r.createTime }}
          <span v-for="f in state.fields" :key="f.key">
            · {{ f.label }} {{ r.values[f.key] || '未填写' }}</span>
        </li>
      </ul>
    </details>
  </section>
</template>
