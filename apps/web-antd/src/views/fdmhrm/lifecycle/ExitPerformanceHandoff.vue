<script setup lang="ts">
import type {
  ExitAssessment,
  ExitPerformance,
} from '#/api/fdmhrm/exit-performance';

import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { useAccess } from '@vben/access';

import { Alert, Button, Input, Select, Textarea } from 'ant-design-vue';

import {
  findExitPerformanceRecipients,
  getExitPerformance,
  transferExitPerformance,
} from '#/api/fdmhrm/exit-performance';

const props = defineProps<{
  canManage: boolean;
  caseId: number;
  caseStatus: string;
}>();
const { hasAccessByCodes } = useAccess();
const router = useRouter();
const canRead = computed(
  () =>
    hasAccessByCodes(['fdmhrm:lifecycle:query']) &&
    hasAccessByCodes(['fdmperformance:assessment:query']),
);
const canTransfer = computed(
  () =>
    props.canManage &&
    props.caseStatus === 'OPEN' &&
    hasAccessByCodes(['fdmperformance:hr']),
);
const report = ref<ExitPerformance>();
const editing = ref<ExitAssessment>();
const busy = ref(false);
const saving = ref(false);
const searching = ref(false);
const keyword = ref('');
const loadError = ref('');
const notice = ref('');
const reason = ref('');
const options = ref<{ id: number; name: string }[]>([]);
const recipient = ref<number>();
const detailRoute = 'FdmPerformanceInstanceDetail';
let generation = 0;
let searchVersion = 0;

function reset() {
  searchVersion++;
  editing.value = undefined;
  keyword.value = reason.value = '';
  options.value = [];
  recipient.value = undefined;
  searching.value = false;
}
function message(e: unknown, fallback: string) {
  return e instanceof Error ? e.message : fallback;
}
async function load() {
  const token = ++generation;
  reset();
  report.value = undefined;
  loadError.value = notice.value = '';
  busy.value = false;
  saving.value = false;
  if (!canRead.value) return;
  busy.value = true;
  try {
    const result = await getExitPerformance(props.caseId);
    if (token !== generation) return;
    if (result.caseId !== props.caseId) throw new Error('离职单已变化，请刷新');
    report.value = result;
  } catch (error) {
    if (token === generation)
      loadError.value = message(error, '读取在途绩效失败');
  } finally {
    if (token === generation) busy.value = false;
  }
}
watch(
  [() => props.caseId, () => props.caseStatus, canRead, canTransfer],
  load,
  { immediate: true, flush: 'sync' },
);
onBeforeUnmount(() => {
  generation++;
  searchVersion++;
});
function go(row: { batchId: number; instanceId: number }) {
  if (canRead.value && router?.hasRoute?.(detailRoute))
    void router.push({
      name: detailRoute,
      params: {
        batchId: String(row.batchId),
        instanceId: String(row.instanceId),
      },
    });
}
async function search() {
  const task = editing.value;
  if (!canTransfer.value || !task?.taskId) return;
  const token = ++searchVersion;
  searching.value = true;
  loadError.value = '';
  recipient.value = undefined;
  options.value = [];
  try {
    const rows = await findExitPerformanceRecipients({
      caseId: props.caseId,
      instanceId: task.instanceId,
      taskId: task.taskId,
      keyword: keyword.value.trim(),
    });
    if (token === searchVersion) options.value = rows;
  } catch (error) {
    if (token === searchVersion)
      loadError.value = message(error, '接替人读取失败');
  } finally {
    if (token === searchVersion) searching.value = false;
  }
}
async function start(row: ExitAssessment) {
  reset();
  editing.value = row;
  await search();
}
async function submit() {
  const task = editing.value;
  const token = generation;
  if (
    !canTransfer.value ||
    !task?.taskId ||
    !recipient.value ||
    !reason.value.trim() ||
    saving.value
  )
    return;
  saving.value = true;
  loadError.value = '';
  try {
    await transferExitPerformance({
      caseId: props.caseId,
      instanceId: task.instanceId,
      taskId: task.taskId,
      assigneeUserId: recipient.value,
      reason: reason.value.trim(),
    });
    if (token !== generation) return;
    const source = props.caseId;
    await load();
    if (props.caseId === source) notice.value = '绩效任务已转交';
  } catch (error) {
    if (token === generation)
      loadError.value = message(error, '转交失败，请刷新核对当前任务');
  } finally {
    if (token === generation) saving.value = false;
  }
}
</script>
<template>
  <section class="my-5" aria-label="离职绩效交接">
    <div class="mb-2 flex items-center gap-3">
      <h3 class="font-semibold">离职绩效交接</h3>
      <Button
        v-if="canRead"
        size="small"
        :loading="busy"
        :disabled="saving"
        @click="load"
      >
        刷新盘点
      </Button>
    </div>
    <Alert v-if="loadError" type="error" :message="loadError" show-icon />
    <Alert v-if="notice" type="success" :message="notice" show-icon />
    <p v-if="!canRead || report?.status === 'NO_PERMISSION'">
      需要离职单与智能绩效查询权限。
    </p>
    <template v-else-if="report">
      <p v-if="report.status === 'NO_VERIFIED_ACCOUNT'">
        员工没有可核验的系统账号，无法盘点在途任务。
      </p>
      <p v-else-if="report.status === 'CLOSED'">
        离职单已关闭，可查阅本单已办理的绩效转交。
      </p>
      <template v-else>
        <p>
          仅列出授权范围内、可由考核期末任职快照核对的在途考核和待办。历史任职快照缺失的考核需在智能绩效中核对。
        </p>
        <p v-if="!report.items.length" class="my-2">
          当前范围暂无可核验的在途考核或待办。
        </p>
        <ul class="divide-y">
          <li
            v-for="row in report.items"
            :key="`${row.instanceId}-${row.taskId ?? row.taskName}`"
            class="flex flex-wrap items-center gap-3 py-2"
          >
            <strong>{{ row.batchName }} · {{ row.periodKey }}</strong>
            <span>{{ row.subject ? '本人考核' : '他人考核'
              }}{{ row.assigned ? ' · 本人承办' : '' }}</span>
            <span>{{ row.taskName || '暂无活动节点' }}</span>
            <span v-if="row.handling === 'PERSONAL'">须由被考核人办理</span>
            <Button
              v-if="router?.hasRoute?.(detailRoute)"
              type="link"
              size="small"
              @click="go(row)"
            >
              考核详情
            </Button>
            <Button
              v-if="row.handling === 'TRANSFER' && canTransfer"
              size="small"
              :disabled="saving"
              @click="start(row)"
            >
              转交待办
            </Button>
          </li>
        </ul>
      </template>
      <form
        v-if="editing && canTransfer"
        class="my-3 grid gap-2 rounded border p-3"
        @submit.prevent="submit"
      >
        <strong>转交 {{ editing.batchName }} · {{ editing.taskName }}</strong>
        <div class="flex gap-2">
          <Input
            v-model:value="keyword"
            placeholder="接替人姓名或账号编号"
            :maxlength="80"
            style="max-width: 20rem"
            @press-enter.prevent="search"
          />
          <Button :loading="searching" @click="search">查询接替人</Button>
        </div>
        <Select
          v-model:value="recipient"
          placeholder="选择在岗接替人"
          :options="
            options.map((o) => ({
              value: o.id,
              label: `${o.name}（${o.id}）`,
            }))
          "
        />
        <Textarea
          v-model:value="reason"
          placeholder="转交原因"
          :maxlength="300"
        />
        <p>接替人还须具备该绩效节点的办理资格，提交时由智能绩效核验。</p>
        <div class="flex gap-2">
          <Button
            html-type="submit"
            type="primary"
            :loading="saving"
            :disabled="!recipient || !reason.trim()"
          >
            确认转交
          </Button>
          <Button :disabled="saving" @click="reset">取消</Button>
        </div>
      </form>
      <template v-if="report.receipts.length">
        <h4 class="mt-3 font-semibold">本单已转交</h4>
        <ul>
          <li
            v-for="(row, i) in report.receipts"
            :key="`${row.instanceId}-${i}`"
          >
            {{ row.transferredAt.replace('T', ' ') }} · {{ row.batchName }} ·
            {{ row.periodKey }}
            <Button
              v-if="router?.hasRoute?.(detailRoute)"
              type="link"
              size="small"
              @click="go(row)"
            >
              查看绩效记录
            </Button>
          </li>
        </ul>
      </template>
    </template>
  </section>
</template>
