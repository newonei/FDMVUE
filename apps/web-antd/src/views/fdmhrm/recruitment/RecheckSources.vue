<script setup lang="ts">
import type {
  Receiver,
  SlotSource,
  SourceScope,
} from '#/api/fdmhrm/recruitment-recheck';

import { onBeforeUnmount, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import { Button, Input, Select, Textarea } from 'ant-design-vue';

import {
  getReceivers,
  getRoundSources,
  returnForRecheck,
} from '#/api/fdmhrm/recruitment-recheck';

import RecheckHistory from './RecheckHistory.vue';
const props = defineProps<{ scope: SourceScope }>();
const edit = ref<SlotSource>();
const history = ref<number>();
const loadError = ref('');
const page = ref(1);
const rows = ref<SlotSource[]>([]);
const total = ref(0);
const busy = ref(false);
const editError = ref('');
const instruction = ref('');
const keyword = ref('');
const owner = ref<number>();
const receivers = ref<Receiver[]>([]);
const saved = ref('');
const duties = {
  RECORDER: '原记录人',
  INTERVIEWER: '面试官',
  DELEGATE: '本部门招聘经办',
};
let generation = 0;
let searchRun = 0;
let last = '';
let key = '';
function closeEdit() {
  searchRun++;
  edit.value = undefined;
  receivers.value = [];
  owner.value = undefined;
  instruction.value = '';
  keyword.value = '';
  editError.value = '';
  busy.value = false;
}
async function load(n = 1) {
  const g = ++generation;
  closeEdit();
  history.value = undefined;
  rows.value = [];
  total.value = 0;
  page.value = n;
  loadError.value = '';
  try {
    const r = await getRoundSources({
      ...props.scope,
      pageNo: n,
      pageSize: 20,
    });
    if (g === generation) {
      rows.value = r.list;
      total.value = r.total;
    }
  } catch (error) {
    if (g === generation)
      loadError.value =
        error instanceof Error ? error.message : '面试来源读取失败';
  }
}
watch(
  () => [
    props.scope.companyId,
    props.scope.deptId,
    props.scope.postId,
    props.scope.roundNo,
    props.scope.period,
    props.scope.kind,
  ],
  () => {
    saved.value = '';
    void load();
  },
  { immediate: true, flush: 'sync' },
);
onBeforeUnmount(() => {
  generation++;
  searchRun++;
});
async function lookup() {
  if (!edit.value) return;
  const g = ++searchRun;
  const id = edit.value.sourceId;
  owner.value = undefined;
  receivers.value = [];
  editError.value = '';
  try {
    const result = await getReceivers({
      ...props.scope,
      sourceId: id,
      keyword: keyword.value.trim() || undefined,
    });
    if (g === searchRun) receivers.value = result;
  } catch (error) {
    if (g === searchRun)
      editError.value =
        error instanceof Error ? error.message : '可选经办人读取失败';
  }
}
async function begin(row: SlotSource) {
  closeEdit();
  history.value = undefined;
  saved.value = '';
  edit.value = row;
  last = '';
  await lookup();
}
async function submit() {
  if (busy.value || !edit.value || !owner.value || !instruction.value.trim())
    return;
  const row = edit.value;
  const body = {
    ...props.scope,
    sourceId: row.sourceId,
    ownerId: owner.value,
    expectedRevision: row.revision ?? 0,
    instruction: instruction.value.trim(),
  };
  const g = generation;
  const signature = JSON.stringify(body);
  if (last !== signature) {
    last = signature;
    key = buildUUID();
  }
  busy.value = true;
  editError.value = '';
  try {
    await returnForRecheck({ ...body, requestKey: key });
    if (g === generation && row === edit.value) {
      saved.value = '已退回，可在招聘管理的“我的面试补核”办理。';
      await load(page.value);
    }
  } catch (error) {
    if (g === generation && row === edit.value)
      editError.value =
        error instanceof Error ? error.message : '退回失败，请重试或刷新来源';
  } finally {
    if (g === generation && row === edit.value) busy.value = false;
  }
}
</script>
<template>
  <section class="my-3 border-l pl-3">
    <h4>
      {{ scope.period }} ·
      {{ scope.kind === 'RESCHEDULE' ? '实际改期' : '确认未到' }}来源
    </h4>
    <p v-if="loadError" role="alert">
      {{ loadError }} <Button @click="load(page)">刷新来源</Button>
    </p>
    <p v-if="saved" role="status">{{ saved }}</p>
    <ul class="my-2">
      <li v-for="r in rows" :key="r.sourceId" class="my-2 border-b pb-2">
        面试 #{{ r.interviewId
        }}<span v-if="r.originalInterviewId !== r.interviewId">（原场 #{{ r.originalInterviewId }}）</span>
        · 应聘 #{{ r.applicationId }} · 来源 #{{ r.sourceId }} ·
        {{ r.recordedAt }}
        <p>原始原因 {{ r.originalReason || '原记录未填写' }}</p>
        <span v-if="r.status">{{ r.status === 'VERIFIED' ? '已核验' : '待补核' }} ·
        </span>
        <Button @click="begin(r)">
          {{ r.status === 'RETURNED' ? '重新指派' : '退回补核' }}
        </Button>
        <Button
          v-if="r.recheckId"
          @click="
            closeEdit();
            history = r.recheckId;
          "
        >
          查看补核历史
        </Button>
      </li>
    </ul>
    <p v-if="!rows.length && !loadError">此范围暂无可查看的原因记录。</p>
    <div v-if="total > 20">
      <Button :disabled="page === 1" @click="load(page - 1)">上一页</Button> 第
      {{ page }} 页
      <Button :disabled="page * 20 >= total" @click="load(page + 1)">
        下一页
      </Button>
    </div>
    <form v-if="edit" class="my-3 grid max-w-xl gap-2" @submit.prevent="submit">
      <h4>退回来源 #{{ edit.sourceId }}</h4>
      <label>经办人姓名<Input
          v-model:value="keyword"
          aria-label="经办人姓名"
          :maxlength="80"
          placeholder="可按姓名查找同部门有授权的替代经办人"
/></label><Button @click="lookup">查找经办人</Button>
      <label>接收人<Select
          v-model:value="owner"
          aria-label="接收人"
          class="w-full"
          placeholder="选择原记录人、面试官或本部门经办人"
          :options="
            receivers.map((r) => ({
              value: r.id,
              label: `${r.name} #${r.id} · ${duties[r.duty]}`,
            }))
          "
      /></label>
      <label>需补核事项<Textarea
          v-model:value="instruction"
          aria-label="需补核事项"
          :maxlength="500"
      /></label>
      <p v-if="editError" role="alert">
        {{ editError }} <Button @click="load(page)">刷新来源</Button>
      </p>
      <Button
        html-type="submit"
        :disabled="!owner || !instruction.trim()"
        :loading="busy"
      >
        确认退回
      </Button>
    </form>
    <RecheckHistory v-if="history" :id="history" @verified="load(page)" />
  </section>
</template>
