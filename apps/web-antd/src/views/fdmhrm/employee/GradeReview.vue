<script setup lang="ts">
import type { GradeDecision, GradeRecord } from '#/api/fdmhrm/career-grade';

import { onBeforeUnmount, ref, watch } from 'vue';

import { Alert, Button, Input, Space } from 'ant-design-vue';

import { decideGrade } from '#/api/fdmhrm/career-grade';

import { gradeKey } from './grade-labels';
const props = defineProps<{
  deptId?: number;
  kind: 'assignment' | 'catalog';
  record: GradeRecord;
}>();
const emit = defineEmits<{ saved: [] }>();
const busy = ref(false);
const choice = ref<GradeDecision>();
const errorMessage = ref('');
const note = ref('');
let key = '';
let serial = 0;
function reset() {
  serial++;
  choice.value = undefined;
  note.value = '';
  errorMessage.value = '';
  busy.value = false;
}
watch(() => [props.record, props.deptId, props.kind], reset, { flush: 'sync' });
onBeforeUnmount(reset);
function open(v: GradeDecision) {
  reset();
  key = gradeKey();
  choice.value = v;
}
async function save() {
  const n = serial;
  const op = choice.value;
  if (
    !op ||
    busy.value ||
    !note.value.trim() ||
    (op === 'WITHDRAW' ? !props.record.canWithdraw : !props.record.canReview)
  )
    return;
  busy.value = true;
  errorMessage.value = '';
  try {
    await decideGrade(
      props.kind,
      props.record.id,
      op,
      note.value.trim(),
      key,
      props.deptId,
    );
    if (n === serial) {
      reset();
      emit('saved');
    }
  } catch (error) {
    if (n === serial)
      errorMessage.value = error instanceof Error ? error.message : '办理失败';
  } finally {
    if (n === serial) busy.value = false;
  }
}
</script>
<template>
  <Space v-if="!choice" wrap>
    <template v-if="record.canReview">
      <Button size="small" @click="open('APPROVE')">核准</Button><Button size="small" @click="open('RETURN')">退回</Button>
    </template>
    <Button v-if="record.canWithdraw" size="small" @click="open('WITHDRAW')">
      {{ record.status === 'APPROVED' ? '提请撤销未来事项' : '撤回申请' }}
    </Button>
  </Space>
  <div v-else>
    <label>办理依据<Input v-model:value="note" :maxlength="300" :disabled="busy" /></label>
    <Space>
      <Button :disabled="!note.trim()" :loading="busy" @click="save">
        {{
          choice === 'APPROVE'
            ? '确认核准'
            : choice === 'RETURN'
              ? '确认退回'
              : '确认撤回'
        }}
</Button><Button :disabled="busy" @click="reset">取消</Button>
    </Space>
    <Alert v-if="errorMessage" type="error" :message="errorMessage" />
  </div>
</template>
