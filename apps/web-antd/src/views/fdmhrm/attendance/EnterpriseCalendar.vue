<script setup lang="ts">
import type {
  CalendarPreview,
  CalendarVersion,
} from '#/api/fdmhrm/attendance-calendar';
import type { HrmOption } from '#/api/fdmhrm/directory';

import { computed, reactive, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Drawer,
  Form,
  Input,
  message,
  Select,
  Space,
  Table,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  applyCalendar,
  getCalendarHistory,
  getCalendarVersions,
  previewCalendar,
  proposeCalendar,
  reviewCalendar,
} from '#/api/fdmhrm/attendance-calendar';
const props = defineProps<{
  companyId: number;
  companyName: string;
  deptId: number;
  deptName: string;
  manage: boolean;
  period?: string;
  periodId?: number;
  posts: HrmOption[];
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const date = ref(`${props.period ?? dayjs().format('YYYY-MM')}-01`);
const form = reactive({
  scope: 'DEPT',
  post: undefined as number | undefined,
  kind: 'REST',
  shiftStart: '',
  shiftEnd: '',
  breakStart: '',
  breakEnd: '',
  basis: '',
});
const errorMessage = ref('');
const pending = ref(false);
const preview = ref<CalendarPreview>();
const reasons = ref<Record<string, string>>({});
const version = ref<CalendarVersion[]>([]);
const trace = ref<Awaited<ReturnType<typeof getCalendarHistory>>>([]);
const traceDay = ref<number>();
const statuses: Record<string, string> = {
  PENDING: '待复核',
  APPROVED: '已批准',
  REJECTED: '已退回',
  CHANGE: '可确认应用',
  UNCHANGED: '一致',
  LOCKED: '已锁月',
  MANUAL: '已人工处理，转日记录核对',
  ASSIGNMENT_CHANGED: '任职有变，先核对主岗',
};
const kinds: Record<string, string> = {
  REST: '企业休息日',
  WORK: '调补班',
  INHERIT: '恢复继承',
};
const key = (r: CalendarVersion) => `${r.id}-${r.revision}`;
const scopeKey = computed(() => (form.scope === 'COMPANY' ? 0 : props.deptId));
const selected = computed(() =>
  version.value.find(
    (v) =>
      v.date === date.value &&
      v.deptId === scopeKey.value &&
      v.postId === (form.post ?? 0),
  ),
);
const inPeriod = computed(
  () => props.periodId && date.value.slice(0, 7) === props.period,
);
let seq = 0;
async function load() {
  const epoch = ++seq;
  errorMessage.value = '';
  preview.value = undefined;
  trace.value = [];
  traceDay.value = undefined;
  version.value = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) return;
  try {
    const response = await getCalendarVersions(
      props.companyId,
      props.deptId,
      date.value.slice(0, 7),
    );
    if (epoch === seq) version.value = response;
  } catch {
    if (epoch === seq) errorMessage.value = '企业日历未能加载，请重试。';
  }
}
watch(() => [date.value, props.companyId, props.deptId], load, {
  immediate: true,
});
async function act(fn: () => Promise<void>) {
  if (pending.value) return;
  pending.value = true;
  errorMessage.value = '';
  try {
    await fn();
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '操作失败，请刷新后重试';
  } finally {
    pending.value = false;
  }
}
function submit() {
  return act(async () => {
    const work = form.kind === 'WORK';
    await proposeCalendar({
      companyId: props.companyId,
      contextDeptId: props.deptId,
      companyWide: form.scope === 'COMPANY',
      postId: form.post ?? 0,
      date: date.value,
      lastRevision: selected.value?.lastRevision ?? 0,
      kind: form.kind,
      basis: form.basis,
      shiftStart: work ? form.shiftStart : undefined,
      shiftEnd: work ? form.shiftEnd : undefined,
      breakStart: work ? form.breakStart : undefined,
      breakEnd: work ? form.breakEnd : undefined,
    });
    form.basis = '';
    message.success('日历版本已送复核');
    await load();
  });
}
function review(r: CalendarVersion, approve: boolean) {
  return act(async () => {
    await reviewCalendar(
      r.id,
      props.deptId,
      r.revision,
      approve,
      reasons.value[key(r)] ?? '',
    );
    message.success(approve ? '版本已批准' : '已退回');
    await load();
  });
}
function inspect() {
  return act(async () => {
    if (!props.periodId) return;
    const epoch = seq;
    const r = await previewCalendar(props.periodId, date.value);
    if (epoch === seq) preview.value = r;
  });
}
function apply() {
  return act(async () => {
    if (!props.periodId || !preview.value) return;
    const v = preview.value;
    const r = await applyCalendar(props.periodId, v.date, v.fingerprint);
    message.success(`已确认更新 ${r.updated} 条开放日记录`);
    preview.value = undefined;
    emit('saved');
  });
}
function history(id: number) {
  return act(async () => {
    if (!props.periodId) return;
    const epoch = seq;
    const r = await getCalendarHistory(props.periodId, id);
    if (epoch === seq) {
      traceDay.value = id;
      trace.value = r;
    }
  });
}
</script>
<template>
  <Drawer
    open
    title="企业节假日历与调补班"
    width="min(1120px, 98vw)"
    @close="emit('close')"
  >
    <p class="mb-3">
      {{ companyName }} · {{ deptName
      }}<span v-if="period"> · 考勤月 {{ period }}</span>
    </p>
    <Alert
      v-if="errorMessage"
      class="mb-2"
      type="error"
      :message="errorMessage"
    />
    <label>生效日期 <Input v-model:value="date" type="date" style="width: 180px" /></label>
    <p class="my-2">
      当天主岗匹配多项规则时，依次采用部门指定岗位、部门全部岗位、公司指定岗位、公司全部岗位、账期预设班次。
    </p>
    <Form v-if="manage" layout="vertical" :disabled="pending">
      <div class="grid gap-x-3 md:grid-cols-3">
        <Form.Item label="日历范围">
          <Select
            v-model:value="form.scope"
            :options="[
              { label: '当前部门', value: 'DEPT' },
              { label: '公司全部部门', value: 'COMPANY' },
            ]"
          />
        </Form.Item>
        <Form.Item label="适用岗位">
          <Select
            v-model:value="form.post"
            allow-clear
            show-search
            option-filter-prop="label"
            :options="posts.map((x) => ({ value: x.id, label: x.name }))"
            placeholder="全部岗位"
          />
        </Form.Item>
        <Form.Item label="日安排">
          <Select
            v-model:value="form.kind"
            :options="
              Object.entries(kinds).map(([value, label]) => ({ value, label }))
            "
          />
        </Form.Item>
        <template v-if="form.kind === 'WORK'">
          <Form.Item label="开班">
            <Input v-model:value="form.shiftStart" type="time" />
</Form.Item><Form.Item label="收班（早于开班视为次日）">
            <Input v-model:value="form.shiftEnd" type="time" />
          </Form.Item>
          <Form.Item label="休息开始 / 结束（可空）">
            <Space>
              <Input v-model:value="form.breakStart" type="time" /><Input
                v-model:value="form.breakEnd"
                type="time"
              />
            </Space>
          </Form.Item>
        </template>
      </div>
      <Form.Item label="企业依据或批准文件编号">
        <Input v-model:value="form.basis" :maxlength="250" />
      </Form.Item>
      <Button
        :disabled="
          !form.basis.trim() ||
          !date ||
          pending ||
          (form.kind === 'WORK' && (!form.shiftStart || !form.shiftEnd))
        "
        @click="submit"
      >
        提报此日日历
      </Button>
    </Form>
    <h3 class="mt-4">当月版本及复核</h3>
    <Table
      size="small"
      :row-key="key"
      :data-source="version"
      :pagination="{ pageSize: 8 }"
      :scroll="{ x: 720 }"
    >
      <Table.Column title="日期 / 版本">
        <template #default="{ record }">
          {{ record.date }} · v{{ record.revision }}
        </template>
      </Table.Column>
      <Table.Column title="适用范围">
        <template #default="{ record }">
          {{ record.deptId ? deptName : '公司' }} ·
          {{
            record.postId
              ? (posts.find((p) => p.id === record.postId)?.name ??
                record.postId)
              : '全部岗位'
          }}
        </template>
      </Table.Column>
      <Table.Column title="安排 / 依据">
        <template #default="{ record }">
          {{ kinds[record.kind] }} {{ record.shiftStart }}
          {{ record.shiftEnd }}
          <span v-if="record.breakStart">（休息 {{ record.breakStart }}–{{ record.breakEnd }}）</span><br />{{ record.basis }}
        </template>
      </Table.Column>
      <Table.Column title="状态">
        <template #default="{ record }">
          {{ statuses[record.status] }}
          {{ record.revision === record.approvedRevision ? '· 当前版本' : '' }}
          {{ record.reviewNote }}<br />提报账号 {{ record.submittedBy }} ·
          {{ record.submittedAt.replace('T', ' ') }}
          <span v-if="record.reviewedBy"><br />复核账号 {{ record.reviewedBy }} ·
            {{ record.reviewedAt?.replace('T', ' ') }}</span>
        </template>
      </Table.Column>
      <Table.Column v-if="manage" title="复核">
        <template #default="{ record }">
          <template v-if="record.canReview">
            <Input
              v-model:value="reasons[key(record)]"
              placeholder="复核依据"
              :maxlength="250"
            /><Space>
              <Button
                size="small"
                :disabled="!reasons[key(record)] || pending"
                @click="review(record, true)"
              >
                批准
</Button><Button
                size="small"
                :disabled="!reasons[key(record)] || pending"
                @click="review(record, false)"
              >
                退回
              </Button>
            </Space>
          </template>
        </template>
      </Table.Column>
    </Table>
    <template v-if="periodId">
      <h3 class="mt-4">已生成日记录</h3>
      <Space>
        <Button :disabled="!inPeriod || pending" @click="inspect">
          预览选中日期差异
</Button><Button
          type="primary"
          v-if="manage && preview?.changeable"
          :disabled="pending"
          @click="apply"
        >
          确认应用 {{ preview.changeable }} 项
        </Button>
      </Space>
      <template v-if="preview">
        <p class="mt-2">
          {{ preview.date }} · 可更新
          {{ preview.changeable }} 项；锁月、人工核销或任职变化共保护
          {{ preview.protectedDays }} 项。
        </p>
        <Table
          size="small"
          row-key="dayId"
          :data-source="preview.days"
          :pagination="{ pageSize: 10 }"
        >
          <Table.Column title="员工" data-index="employeeName" /><Table.Column
            title="当前排班"
            data-index="currentShift"
          /><Table.Column
            title="建议排班"
            data-index="proposedShift"
          /><Table.Column title="依据" data-index="basis" />
          <Table.Column title="任职归组">
            <template #default="{ record }">
              {{ record.groupName || '部门月模板'
              }}<span v-if="record.groupVersion">
                · 第 {{ record.groupVersion }} 版</span>
            </template>
          </Table.Column>
          <Table.Column title="差异">
            <template #default="{ record }">
              {{ statuses[record.status] }}
            </template>
</Table.Column><Table.Column title="留痕">
            <template #default="{ record }">
              <Button type="link" @click="history(record.dayId)">
                来源记录
              </Button>
            </template>
          </Table.Column>
        </Table>
      </template>
      <p v-if="traceDay">
        日记录 {{ traceDay
        }}<span v-if="!trace.length"> 尚无企业日历应用记录。</span>
      </p>
      <p v-for="r in trace" :key="r.dayRevision">
        版本 {{ r.dayRevision }} · {{ r.appliedAt }} ·
        {{ r.operation === 'GENERATED' ? '生成时带入' : '经办确认' }} ·
        {{ r.basis
        }}<span v-if="r.calendarId">（日历 {{ r.calendarId }} / v{{ r.calendarRevision }}）</span>
        <span v-if="r.groupRuleId">
          · {{ r.groupName || '部门月模板' }} · 岗位归组第
          {{ r.groupVersion }} 版 · {{ r.groupBasis }}</span>
        <span v-else-if="r.groupSource === 'HISTORICAL_UNKNOWN'">
          · 此日期缺少历史归组凭据</span>
      </p>
    </template>
  </Drawer>
</template>
