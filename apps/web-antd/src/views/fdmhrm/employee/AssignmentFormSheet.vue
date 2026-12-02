<script setup lang="ts">
import type { AssignmentFormSheet } from '#/api/fdmhrm/assignment-forms';
import type { EmploymentAssignment } from '#/api/fdmhrm/employee';

import { ref, watch } from 'vue';

import { Alert, Button, Drawer, Empty, Spin } from 'ant-design-vue';

import {
  getAssignmentFormSheet,
  saveAssignmentForm,
} from '#/api/fdmhrm/assignment-forms';

import AssignmentFormInputs from './AssignmentFormInputs.vue';
const props = defineProps<{ assignment: EmploymentAssignment }>();
const emit = defineEmits<{ close: [] }>();
const busy = ref(false);
const edits = ref<Record<number, Record<string, string>>>({});
const errorMessage = ref('');
const loading = ref(false);
const sheet = ref<AssignmentFormSheet>();
let revision = 0;
async function load() {
  const ticket = ++revision;
  errorMessage.value = '';
  loading.value = true;
  sheet.value = undefined;
  edits.value = {};
  try {
    const data = await getAssignmentFormSheet(props.assignment.id);
    if (ticket !== revision) return;
    sheet.value = data;
    for (const p of data.panels) {
      const latest = p.history[0];
      edits.value[p.postKey] =
        latest && latest.version === p.published?.version
          ? { ...latest.values }
          : {};
    }
  } catch (error) {
    if (ticket === revision)
      errorMessage.value =
        error instanceof Error ? error.message : '任职资料暂时无法读取';
  } finally {
    if (ticket === revision) loading.value = false;
  }
}
watch(() => props.assignment.id, load, { immediate: true });
async function save(p: AssignmentFormSheet['panels'][number]) {
  if (!p.published || !sheet.value?.editable || busy.value) return;
  busy.value = true;
  errorMessage.value = '';
  const id = props.assignment.id;
  const request = revision;
  try {
    await saveAssignmentForm({
      assignmentId: id,
      postKey: p.postKey,
      version: p.published.version,
      expectedRevision: p.history[0]?.revision ?? 0,
      values: edits.value[p.postKey] ?? {},
    });
    const updated = await getAssignmentFormSheet(id);
    if (request !== revision || !sheet.value) return;
    const next = updated.panels.find((panel) => panel.postKey === p.postKey);
    sheet.value = {
      editable: updated.editable,
      panels: sheet.value.panels.flatMap((panel) => {
        if (panel.postKey !== p.postKey) return [panel];
        return next ? [next] : [];
      }),
    };
    const latest = next?.history[0];
    edits.value[p.postKey] =
      latest && latest.version === next?.published?.version
        ? { ...latest.values }
        : {};
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '保存失败，请核对字段后重试';
  } finally {
    busy.value = false;
  }
}
function text(value?: string, kind?: string) {
  if (kind !== 'YES_NO') return value || '—';
  if (value === 'YES') return '是';
  return value === 'NO' ? '否' : '—';
}
</script>
<template>
  <Drawer
    open
    :title="`${assignment.postName} · 任职扩展资料`"
    width="min(680px,100vw)"
    :closable="!busy"
    :mask-closable="!busy"
    @close="emit('close')"
  >
    <p>
      {{ assignment.companyName }} / {{ assignment.deptName }} ·
      {{ assignment.startDate }} 至 {{ assignment.endDate || '未定' }}
    </p>
    <Spin v-if="loading" />
    <Alert v-if="errorMessage" type="error" :message="errorMessage" show-icon>
      <template #action>
        <Button :disabled="busy" @click="load">重新读取</Button>
      </template>
    </Alert>
    <Empty
      v-if="sheet && !sheet.panels.length"
      description="公司和岗位尚无已发布表单或填报记录"
    />
    <section
      v-for="p in sheet?.panels"
      :key="p.postKey"
      class="mb-4 rounded border p-3"
    >
      <h3>
        {{ p.postKey ? `${assignment.postName}岗位表单` : '公司通用表单' }}
      </h3>
      <template v-if="p.published && sheet?.editable">
        <p>填报版本 {{ p.published.version }}</p>
        <AssignmentFormInputs
          :fields="p.published.fields"
          :values="edits[p.postKey] ?? {}"
          :disabled="busy"
          @update:values="edits[p.postKey] = $event"
        />
        <Button class="my-3" type="primary" :disabled="busy" @click="save(p)">
          保存任职资料
        </Button>
      </template>
      <details v-for="h in p.history" :key="h.revision" class="py-1">
        <summary>
          第 {{ h.revision }} 次填报 · 表单版本 {{ h.version }} ·
          {{ h.savedAt }} · 经办人 #{{ h.savedBy }}
        </summary>
        <dl>
          <div v-for="f in h.fields" :key="f.code">
            {{ f.label }}&emsp;{{ text(h.values[f.code], f.kind) }}
          </div>
        </dl>
      </details>
    </section>
  </Drawer>
</template>
