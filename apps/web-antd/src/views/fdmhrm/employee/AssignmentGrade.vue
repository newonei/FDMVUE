<script setup lang="ts">
import type { GradeAction, GradeAssignment } from '#/api/fdmhrm/career-grade';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { Alert, Button, Drawer, Input, Select, Space } from 'ant-design-vue';

import {
  getAssignmentGrade,
  proposeGradeEvent,
} from '#/api/fdmhrm/career-grade';

import { gradeKey, gradeStates, gradeVerbs } from './grade-labels';
import GradeReview from './GradeReview.vue';
const props = defineProps<{
  asOf: string;
  assignmentId: number;
  canManage: boolean;
  postName?: string;
}>();
const emit = defineEmits<{ close: [] }>();
const data = ref<GradeAssignment>();
const day = ref(props.asOf);
const errorMessage = ref('');
const loading = ref(false);
const saving = ref(false);
const action = ref<GradeAction>();
const target = ref<number>();
const basis = ref('');
let key = '';
let serial = 0;
const options = computed(() => {
  const current = data.value?.current;
  return (data.value?.options ?? [])
    .filter((v) =>
      action.value === 'INITIAL'
        ? !current
        : !!current &&
          v.code !== current.code &&
          (action.value === 'PROMOTE'
            ? v.rankOrder > current.rankOrder
            : v.rankOrder < current.rankOrder),
    )
    .map((v) => ({
      value: v.versionId,
      label: `${v.code} · ${v.label} · 顺序 ${v.rankOrder}`,
    }));
});
const blockingEvent = computed(() =>
  data.value?.events.find(
    (e) =>
      e.status === 'PENDING' ||
      (e.status === 'APPROVED' &&
        e.action !== 'CANCEL' &&
        e.effectiveDate >= day.value),
  ),
);
async function load() {
  const n = ++serial;
  errorMessage.value = '';
  data.value = undefined;
  action.value = undefined;
  target.value = undefined;
  basis.value = '';
  saving.value = false;
  loading.value = !!day.value;
  if (!day.value) return;
  try {
    const view = await getAssignmentGrade(props.assignmentId, day.value);
    if (n === serial && view.assignmentId === props.assignmentId)
      data.value = view;
  } catch (error) {
    if (n === serial)
      errorMessage.value =
        error instanceof Error ? error.message : '任职职级读取失败';
  } finally {
    if (n === serial) loading.value = false;
  }
}
watch(
  () => props.asOf,
  (value) => {
    day.value = value;
  },
  { flush: 'sync' },
);
watch(() => [props.assignmentId, props.canManage, day.value], load, {
  immediate: true,
  flush: 'sync',
});
onBeforeUnmount(() => {
  serial++;
});
function start(next: GradeAction) {
  action.value = next;
  target.value = undefined;
  basis.value = '';
  key = gradeKey();
  errorMessage.value = '';
}
async function submit() {
  if (
    saving.value ||
    !props.canManage ||
    !data.value?.activeOnDate ||
    !action.value ||
    !target.value ||
    !basis.value.trim() ||
    !options.value.some((opt) => opt.value === target.value)
  )
    return;
  const n = serial;
  saving.value = true;
  errorMessage.value = '';
  try {
    await proposeGradeEvent({
      assignmentId: props.assignmentId,
      effectiveDate: day.value,
      action: action.value,
      targetVersionId: target.value,
      priorEventId: data.value.current?.eventId,
      basis: basis.value.trim(),
      requestKey: key,
    });
    if (n === serial) await load();
  } catch (error) {
    if (n === serial)
      errorMessage.value =
        error instanceof Error ? error.message : '定级提报失败';
  } finally {
    if (n === serial) saving.value = false;
  }
}
</script>
<template>
  <Drawer open :width="690" title="职级与晋降" @close="emit('close')">
    <p>{{ postName || '主岗' }} · 任职 #{{ assignmentId }}</p>
    <Space>
      <label>查询及办理生效日<Input v-model:value="day" type="date" /></label><Button :loading="loading" @click="load">刷新职级</Button>
    </Space>
    <Alert v-if="errorMessage" type="error" :message="errorMessage" />
    <template v-if="data">
      <h3>该主岗当日职级</h3>
      <p v-if="!data.activeOnDate">查询日期在该任职段之外，可回看办理历史。</p>
      <p v-else-if="data.current">
        {{ data.current.code }} · {{ data.current.label }} · 顺序
        {{ data.current.rankOrder }} · {{ data.current.effectiveDate }} 起 ·
        目录版本 #{{ data.current.versionId }}
      </p>
      <p v-else>当日尚无已核准的个人职级。</p>
      <template v-if="canManage && data.activeOnDate">
        <p v-if="blockingEvent">
          请先核对事项 #{{
            blockingEvent.id
          }}。新的定级日期须晚于已批准事项；待审事项可由有权人员在下方复核或撤回。
        </p>
        <p v-else-if="!data.options.length">
          此岗位在所选日期没有可采用的职级，请核对本岗职级目录。
        </p>
        <Space v-else-if="!action">
          <Button v-if="!data.current" @click="start('INITIAL')">
            首次定级
</Button><template v-else>
            <Button @click="start('PROMOTE')">晋级</Button><Button @click="start('DEMOTE')">降级</Button>
          </template>
        </Space>
        <fieldset v-if="action">
          <legend>{{ gradeVerbs[action] }} · {{ day }} 生效</legend>
          <label>目标职级<Select
              v-model:value="target"
              :options="options"
              placeholder="选择当日生效的岗位职级"
          /></label>
          <p v-if="!options.length">没有符合本次职级方向的有效目录版本。</p>
          <label>批准依据<Input v-model:value="basis" :maxlength="300" /></label>
          <Space>
            <Button
              type="primary"
              :loading="saving"
              :disabled="!target || !basis.trim()"
              @click="submit"
            >
              提报定级复核
</Button><Button :disabled="saving" @click="action = undefined">
              取消
            </Button>
          </Space>
        </fieldset>
      </template>
      <h3>定级、晋降与更正历史</h3>
      <p v-if="!data.events.length">尚无定级办理记录。</p>
      <section v-for="e in data.events" :key="e.id">
        <strong>{{ gradeVerbs[e.action] }} · {{ gradeStates[e.status] }} · #{{
            e.id
          }}</strong>
        <p v-if="e.action === 'CANCEL'">
          原定 {{ e.effectiveDate }} 生效的目标职级 {{ e.toCode }}
          {{ e.toLabel }} · 目录版本 #{{ e.toVersionId }}
        </p>
        <p v-else>
          {{ e.effectiveDate }} 生效 ·
          {{
            e.fromCode
              ? [e.fromCode, e.fromLabel].filter(Boolean).join(' ')
              : '尚未定级'
          }}
          → {{ e.toCode }} {{ e.toLabel }} · 目录版本 #{{ e.toVersionId }}
        </p>
        <p v-if="e.priorEventId">关联事项 #{{ e.priorEventId }}</p>
        <p>依据：{{ e.basis }}</p>
        <p v-if="e.reviewNote">复核依据：{{ e.reviewNote }}</p>
        <p v-if="e.withdrawNote">撤回依据：{{ e.withdrawNote }}</p>
        <GradeReview
          v-if="canManage"
          kind="assignment"
          :record="e"
          @saved="load"
        />
      </section>
    </template>
  </Drawer>
</template>
<style scoped>
h3 {
  margin: 18px 0 8px;
}

section,
fieldset {
  padding: 12px;
  margin: 12px 0;
  border: 1px solid var(--ant-color-border, #ddd);
}

label {
  display: grid;
  gap: 3px;
  margin: 6px 0;
}

p {
  margin: 6px 0;
}
</style>
