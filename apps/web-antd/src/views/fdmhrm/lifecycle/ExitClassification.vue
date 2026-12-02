<script setup lang="ts">
import type {
  ExitCategory,
  ExitClassEntry,
} from '#/api/fdmhrm/exit-classification';

import { computed, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  FormItem,
  Input,
  Select,
  Tag,
  Textarea,
} from 'ant-design-vue';

import {
  getExitClassifications,
  saveExitClassification,
} from '#/api/fdmhrm/exit-classification';
const props = defineProps<{ canManage: boolean; caseId: number }>();
const labels: Record<ExitCategory, string> = {
  VOLUNTARY: '主动离职',
  CONTRACT_END: '合同到期',
  INVOLUNTARY: '被动离职',
  UNKNOWN: '原因未知',
};
const options = Object.entries(labels).map(([value, label]) => ({
  value,
  label,
}));
const category = ref<ExitCategory>();
const loadError = ref('');
const history = ref<ExitClassEntry[]>([]);
const loaded = ref(false);
const loading = ref(false);
const reason = ref('');
const saving = ref(false);
const source = ref('');
const current = computed(() => history.value[0]);
let seq = 0;
let last = { key: '', requestId: '' };
async function load() {
  const token = ++seq;
  loading.value = true;
  loaded.value = false;
  loadError.value = '';
  try {
    const found = await getExitClassifications(props.caseId);
    if (token === seq) {
      history.value = found;
      loaded.value = true;
    }
  } catch (error) {
    if (token === seq)
      loadError.value =
        error instanceof Error ? error.message : '分类记录读取失败，请刷新';
  } finally {
    if (token === seq) loading.value = false;
  }
}
watch(
  () => props.caseId,
  () => {
    history.value = [];
    category.value = undefined;
    source.value = '';
    reason.value = '';
    void load();
  },
  { immediate: true },
);
async function save() {
  if (!props.canManage || !loaded.value || saving.value) return;
  if (
    !category.value ||
    !source.value.trim() ||
    (current.value && !reason.value.trim())
  ) {
    loadError.value = '请选择离职类型并填写依据；更正记录须说明原因。';
    return;
  }
  const body = {
    caseId: props.caseId,
    expectedRevision: current.value?.revision ?? 0,
    category: category.value,
    sourceRef: source.value.trim(),
    correctionReason: reason.value.trim(),
  };
  const key = JSON.stringify(body);
  if (last.key !== key) last = { key, requestId: buildUUID() };
  saving.value = true;
  loadError.value = '';
  try {
    await saveExitClassification({ ...body, requestId: last.requestId });
    if (body.caseId === props.caseId) {
      category.value = undefined;
      source.value = '';
      reason.value = '';
      await load();
    }
  } catch (error) {
    if (body.caseId === props.caseId)
      loadError.value =
        error instanceof Error ? error.message : '登记失败，请核对当前版本';
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <section class="mt-4">
    <h3>离职类型登记</h3>
    <p>
      当前分类 <Tag>{{ current ? labels[current.category] : '尚未登记' }}</Tag>
      <Button size="small" :loading="loading" :disabled="saving" @click="load">
        刷新分类
      </Button>
    </p>
    <template v-if="canManage && loaded">
      <FormItem label="离职类型">
        <Select
          v-model:value="category"
          :options="options"
          placeholder="按已核验材料选择"
        />
      </FormItem>
      <FormItem label="原始依据">
        <Input
          v-model:value="source"
          :maxlength="160"
          placeholder="填写离职申请、合同或人事决定的内部档案引用"
        />
      </FormItem>
      <FormItem v-if="current" label="更正说明">
        <Textarea v-model:value="reason" :maxlength="300" :rows="2" />
      </FormItem>
      <Button :loading="saving" @click="save">
        {{ current ? '保存更正版本' : '登记离职类型' }}
      </Button>
    </template>
    <Alert v-if="loadError" :message="loadError" type="warning" class="my-2" />
    <ol v-if="history.length" class="mt-2">
      <li v-for="item in history" :key="item.revision">
        第 {{ item.revision }} 版 · {{ labels[item.category] }} ·
        {{ item.sourceRef }}
        <p v-if="item.correctionReason">
          更正说明 · {{ item.correctionReason }}
        </p>
        <small>{{ item.createdAt }} · 经办账号 #{{ item.actorId }}</small>
      </li>
    </ol>
  </section>
</template>
