<script setup lang="ts">
import type { HrmDirectory } from '#/api/fdmhrm/directory';
import type {
  KeyPost,
  Succession,
  TalentApplication,
  TalentOpportunity,
} from '#/api/fdmhrm/talent';
import type { WeekState } from '#/api/fdmhrm/weekly-budget';

import { computed, onMounted, reactive, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import {
  Button,
  Card,
  DatePicker,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Textarea,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import { getHrmDirectoryOptions } from '#/api/fdmhrm/directory';
import {
  applications,
  changeTalent,
  opportunities,
  succession,
  talentEmployees,
  withdrawTalent,
} from '#/api/fdmhrm/talent';
import { acceptWeek } from '#/api/fdmhrm/weekly-budget';

import WeekBudget from '../growth/WeekBudget.vue';
import HrmWorkspace from '../shared/HrmWorkspace.vue';
import OpportunityCapacity from './OpportunityCapacity.vue';
import PlacementDialog from './PlacementDialog.vue';

const { hasAccessByCodes } = useAccess();
const scheduleId = ref<number>();
const weekState = ref<WeekState>({ ready: false });
const hasSchedule = computed(
  () =>
    edit.value === 'apply' &&
    jobRows.value.some(
      (r) => r.id === form.id && ['MENTOR', 'ROTATION'].includes(r.type),
    ),
);
async function confirmSchedule() {
  if (!scheduleId.value || !weekState.value.ready || saving.value) return;
  saving.value = true;
  try {
    await acceptWeek(scheduleId.value, weekState.value.confirmation);
    scheduleId.value = undefined;
    await reload();
  } finally {
    saving.value = false;
  }
}
const opportunityCapacity = ref<number>();
const placement = ref<TalentApplication>();
const manage = hasAccessByCodes(['fdmhrm:talent:manage']);
const query = hasAccessByCodes(['fdmhrm:talent:query']);
const self = hasAccessByCodes(['fdmhrm:talent:self']);
const tab = ref(self ? 'mineOpp' : 'teamOpp');
const company = ref<number>();
const cycle = ref(dayjs().format('YYYY-MM'));
const dept = ref<number>();
const directory = ref<HrmDirectory>();
const apps = ref<TalentApplication[]>([]);
const jobRows = ref<TalentOpportunity[]>([]);
const keys = ref<KeyPost[]>([]);
const reviews = ref<Succession[]>([]);
const busy = ref(false);
const page = ref(1);
const saving = ref(false);
const fields = { label: 'name', value: 'id' };
const orgDepartments = computed(() => {
  const ranges =
    directory.value?.scopes.filter((g) => g.companyId === company.value) ?? [];
  return (
    directory.value?.departments.filter((d) =>
      ranges.some((r) => r.deptId === null || r.deptId === d.id),
    ) ?? []
  );
});
const mine = computed(() => tab.value.startsWith('mine'));
const onJobs = computed(() => tab.value.endsWith('Opp'));
const isReview = computed(() => tab.value === 'succession');
const labels: Record<string, string> = {
  VACANCY: '内部岗位',
  ROTATION: '轮岗',
  MENTOR: '导师机会',
  OPEN: '开放报名',
  APPLIED: '已报名',
  SELECTED: '已入选',
  PLACED: '已核实履职',
  DECLINED: '已退回',
  WITHDRAWN: '已撤回',
  PROPOSED: '待校准',
  CALIBRATED: '已校准',
  READY_NOW: '可立即接任',
  READY_LATER: '培养后接任',
  DEVELOPING: '发展中',
};
const options = (values: string[]) =>
  values.map((value) => ({ value, label: labels[value] ?? value }));
type Mode =
  | 'apply'
  | 'calibrate'
  | 'key-post'
  | 'nominate'
  | 'publish'
  | 'shortlist';
const edit = ref<Mode>();
const form = reactive({
  id: 0,
  postId: undefined as number | undefined,
  employeeId: undefined as number | undefined,
  type: 'VACANCY',
  title: '',
  detail: '',
  deadline: '',
  performanceBand: 2,
  potentialBand: 2,
  readiness: 'DEVELOPING',
  approve: 1,
  enabled: 1,
  requestKey: '',
});
const employees = ref<{ label: string; value: number }[]>([]);
let request = 0;
let search = 0;
async function reload() {
  const n = ++request;
  jobRows.value = [];
  apps.value = [];
  keys.value = [];
  reviews.value = [];
  busy.value = true;
  try {
    if (isReview.value) {
      if (!company.value || !dept.value || !cycle.value) return;
      const r = await succession(company.value, dept.value, cycle.value);
      if (n === request) {
        keys.value = r.posts;
        reviews.value = r.reviews;
      }
    } else if (onJobs.value) {
      const r = await opportunities(mine.value, page.value);
      if (n === request) jobRows.value = r;
    } else {
      const r = await applications(mine.value, page.value);
      if (n === request) apps.value = r;
    }
  } finally {
    if (n === request) busy.value = false;
  }
}
watch(company, () => {
  dept.value = undefined;
  employees.value = [];
  form.employeeId = undefined;
});
watch([tab, dept, cycle], () => {
  if (page.value === 1) {
    void reload();
  } else {
    page.value = 1;
  }
});
watch(page, reload);
onMounted(async () => {
  if (query || manage) directory.value = await getHrmDirectoryOptions();
  await reload();
});
async function findEmployee(term: string) {
  const n = ++search;
  if (!company.value || !dept.value) return;
  const rows = await talentEmployees(company.value, dept.value, term);
  if (n === search)
    employees.value = rows.map((x) => ({
      value: x.id,
      label: `${x.name} · ${x.employeeNo}`,
    }));
}
function open(mode: Mode, id = 0) {
  weekState.value = { ready: false };
  Object.assign(form, {
    id,
    postId: undefined,
    employeeId: undefined,
    type: 'VACANCY',
    title: '',
    detail: '',
    deadline: '',
    performanceBand: 2,
    potentialBand: 2,
    readiness: 'DEVELOPING',
    approve: 1,
    enabled: 1,
    requestKey:
      globalThis.crypto?.randomUUID?.() ??
      `opp-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  });
  edit.value = mode;
  if (mode === 'nominate') void findEmployee('');
}
const modeTitle = computed(
  () =>
    ({
      apply: '报名内部机会',
      publish: '发布内部机会',
      'key-post': '维护本月关键岗',
      nominate: '继任提名',
      shortlist: '甄选报名',
      calibrate: '独立校准',
    })[edit.value ?? 'apply'],
);
const orgReady = computed(() => !!(company.value && dept.value));
async function save() {
  const operation = edit.value;
  if (
    !operation ||
    saving.value ||
    (hasSchedule.value && !weekState.value.ready)
  )
    return;
  const org = {
    companyId: company.value,
    deptId: dept.value,
    postId: form.postId,
    cycle: cycle.value,
  };
  const details = form.detail.trim();
  if (
    (operation === 'publish' ||
      operation === 'nominate' ||
      operation === 'key-post') &&
    (!orgReady.value || !form.postId)
  ) {
    message.warning('请选择公司、部门和岗位');
    return;
  }
  if (operation !== 'key-post' && !details) {
    message.warning('请填写说明或证据');
    return;
  }
  if (operation === 'publish' && (!form.title.trim() || !form.deadline)) {
    message.warning('请填写标题和截止日');
    return;
  }
  if (operation === 'nominate' && !form.employeeId) {
    message.warning('请选择员工');
    return;
  }
  const bodies = {
    apply: {
      opportunityId: form.id,
      intent: details,
      ...(weekState.value.confirmation
        ? { scheduleConfirmation: weekState.value.confirmation }
        : {}),
    },
    publish: {
      ...org,
      requestKey: form.requestKey,
      type: form.type,
      title: form.title,
      deadline: form.deadline,
      description: details,
    },
    'key-post': { ...org, enabled: !!form.enabled },
    nominate: {
      ...org,
      employeeId: form.employeeId,
      performanceBand: form.performanceBand,
      potentialBand: form.potentialBand,
      readiness: form.readiness,
      evidence: details,
    },
    shortlist: { id: form.id, accept: !!form.approve, note: details },
    calibrate: { id: form.id, accept: !!form.approve, note: details },
  };
  saving.value = true;
  try {
    await changeTalent(operation, bodies[operation]);
    edit.value = undefined;
    message.success('已保存');
    await reload();
  } finally {
    saving.value = false;
  }
}
async function cancel(id: number) {
  await withdrawTalent(id);
  await reload();
}
</script>

<template>
  <HrmWorkspace section="人才发展" auto-content-height title="内部人才与继任">
    <Card>
      <Tabs v-model:active-key="tab">
        <Tabs.TabPane v-if="self" key="mineOpp" tab="内部机会" /><Tabs.TabPane
          v-if="self"
          key="mineApp"
          tab="我的报名"
        />
        <Tabs.TabPane v-if="query" key="teamOpp" tab="机会管理" /><Tabs.TabPane
          v-if="query"
          key="teamApp"
          tab="报名甄选"
        /><Tabs.TabPane v-if="query" key="succession" tab="岗位继任盘点" />
      </Tabs>
      <Space v-if="!mine && (isReview || (manage && onJobs))" wrap class="mb-4">
        <Select
          v-model:value="company"
          :options="directory?.companies"
          :field-names="fields"
          placeholder="公司"
          style="width: 170px"
        />
        <Select
          v-model:value="dept"
          :options="orgDepartments"
          :field-names="fields"
          placeholder="部门"
          style="width: 155px"
        />
        <DatePicker
          v-if="isReview"
          v-model:value="cycle"
          picker="month"
          value-format="YYYY-MM"
          :allow-clear="false"
        />
        <Button
          v-if="manage && onJobs"
          type="primary"
          :disabled="!orgReady"
          @click="open('publish')"
        >
          发布内部机会
        </Button>
        <template v-if="manage && isReview">
          <Button :disabled="!orgReady" @click="open('key-post')">
            维护关键岗
</Button><Button
            type="primary"
            :disabled="!keys.some((k) => k.enabled)"
            @click="open('nominate')"
          >
            提名继任人
          </Button>
        </template>
      </Space>
      <template v-if="isReview">
        <div class="mb-3">
          <Tag v-for="p in keys.filter((k) => k.enabled)" :key="p.postId">
            {{ p.postName }}
          </Tag>
        </div>
        <Table
          :data-source="reviews"
          row-key="id"
          :loading="busy"
          :pagination="{ pageSize: 15 }"
          :scroll="{ x: 750 }"
        >
          <Table.Column title="目标岗位" data-index="postName" /><Table.Column
            title="员工"
            data-index="employeeName"
          />
          <Table.Column title="绩效 / 潜力档位" key="bands">
            <template #default="{ record }">
              {{ record.performanceBand }} /
              {{ record.potentialBand }}
            </template>
          </Table.Column>
          <Table.Column title="准备度" key="readiness">
            <template #default="{ record }">
              {{ labels[record.readiness] }}
            </template>
          </Table.Column>
          <Table.Column title="提名依据" data-index="evidence" /><Table.Column
            title="状态"
            key="status"
          >
            <template #default="{ record }">
              {{ labels[record.status] }}
            </template>
</Table.Column><Table.Column title="校准意见" data-index="reviewNote" />
          <Table.Column v-if="manage" title="操作" key="action">
            <template #default="{ record }">
              <Button
                v-if="record.status === 'PROPOSED'"
                type="link"
                @click="open('calibrate', record.id)"
              >
                校准
              </Button>
            </template>
          </Table.Column>
        </Table>
      </template>
      <Table
        v-else-if="onJobs"
        :data-source="jobRows"
        row-key="id"
        :loading="busy"
        :pagination="false"
      >
        <Table.Column title="机会" data-index="title" /><Table.Column
          title="类型"
          key="type"
        >
          <template #default="{ record }">
            {{ labels[record.type] }}
          </template>
</Table.Column><Table.Column title="岗位" data-index="postName" /><Table.Column
          title="部门"
          data-index="deptName"
        />
        <Table.Column
          title="职责与条件"
          data-index="description"
        /><Table.Column title="截止日期" data-index="deadline" />
        <Table.Column v-if="!mine && manage" title="成长资源" key="capacity">
          <template #default="{ record }">
            <Button
              v-if="['MENTOR', 'ROTATION'].includes(record.type)"
              type="link"
              @click="opportunityCapacity = record.id"
            >
              设置名额
            </Button>
          </template>
        </Table.Column>
        <Table.Column v-if="mine" title="操作" key="apply">
          <template #default="{ record }">
            <Button type="link" @click="open('apply', record.id)">
              报名
            </Button>
          </template>
        </Table.Column>
      </Table>
      <Table
        v-else
        :data-source="apps"
        row-key="id"
        :loading="busy"
        :pagination="false"
      >
        <Table.Column title="机会" data-index="title" /><Table.Column
          title="员工"
          data-index="employeeName"
        /><Table.Column title="报名意向" data-index="intent" /><Table.Column
          title="状态"
          key="status"
        >
          <template #default="{ record }">
            {{ labels[record.status] }}
          </template>
</Table.Column><Table.Column title="甄选意见" data-index="decision" />
        <Table.Column title="实际结果" key="actual">
          <template #default="{ record }">
            <template v-if="record.startedOn">
              {{ record.startedOn }} ·
              {{ record.mentorName ?? `任职 #${record.assignmentId}` }} ·
              {{ record.sourceRef }}
            </template>
          </template>
        </Table.Column>
        <Table.Column title="操作" key="act">
          <template #default="{ record }">
            <Button
              v-if="
                mine &&
                record.type !== 'VACANCY' &&
                ['APPLIED', 'SELECTED', 'PLACED'].includes(record.status)
              "
              type="link"
              @click="
                weekState = { ready: false };
                scheduleId = record.opportunityId;
              "
            >
              核对活动安排
</Button><template v-if="record.status === 'APPLIED'">
              <Popconfirm
                v-if="mine"
                title="撤回本次报名？"
                @confirm="cancel(record.id)"
              >
                <Button type="link">撤回</Button>
</Popconfirm><Button
                v-else-if="manage"
                type="link"
                @click="open('shortlist', record.id)"
              >
                甄选
              </Button>
</template><template v-if="record.status === 'SELECTED'">
              <Popconfirm
                v-if="mine"
                title="撤回已入选的报名？"
                @confirm="cancel(record.id)"
              >
                <Button type="link">撤回</Button>
              </Popconfirm>
              <Button
                v-else-if="manage"
                type="link"
                @click="placement = apps.find((a) => a.id === record.id)"
              >
                核验实际结果
              </Button>
            </template>
          </template>
        </Table.Column>
      </Table>
      <Space v-if="!isReview" class="mt-3">
        <Button :disabled="page === 1" @click="page--">上一页</Button><span>第 {{ page }} 页</span><Button
          :disabled="(onJobs ? jobRows.length : apps.length) < 30"
          @click="page++"
        >
          下一页
        </Button>
      </Space>
    </Card>
    <PlacementDialog
      v-if="placement"
      :entry="placement"
      @close="placement = undefined"
      @saved="
        placement = undefined;
        reload();
      "
    />
    <Modal
      :open="!!scheduleId"
      title="核对本人活动安排"
      ok-text="确认采用当前安排"
      :confirm-loading="saving"
      :ok-button-props="{ disabled: !weekState.ready }"
      @cancel="scheduleId = undefined"
      @ok="confirmSchedule"
    >
      <WeekBudget
        v-if="scheduleId"
        :source-id="scheduleId"
        type="OPPORTUNITY"
        existing
        @state="weekState = $event"
      />
    </Modal>
    <Modal
      :open="!!edit"
      :title="modeTitle"
      ok-text="保存"
      :confirm-loading="saving"
      :ok-button-props="{ disabled: hasSchedule && !weekState.ready }"
      @ok="save"
      @cancel="edit = undefined"
    >
      <WeekBudget
        v-if="hasSchedule"
        :source-id="form.id"
        type="OPPORTUNITY"
        @state="weekState = $event"
      />
      <Form layout="vertical">
        <Form.Item
          v-if="
            edit === 'key-post' || edit === 'publish' || edit === 'nominate'
          "
          label="岗位"
        >
          <Select
            v-model:value="form.postId"
            show-search
            option-filter-prop="name"
            :field-names="fields"
            :options="
              edit === 'nominate'
                ? keys
                    .filter((k) => k.enabled)
                    .map((k) => ({ id: k.postId, name: k.postName }))
                : directory?.posts
            "
          />
        </Form.Item>
        <Form.Item v-if="edit === 'key-post'" label="本月关键岗">
          <Select
            v-model:value="form.enabled"
            :options="[
              { value: 1, label: '纳入' },
              { value: 0, label: '移出' },
            ]"
          />
        </Form.Item>
        <template v-if="edit === 'publish'">
          <Form.Item label="类型">
            <Select
              v-model:value="form.type"
              :options="options(['VACANCY', 'ROTATION', 'MENTOR'])"
            />
</Form.Item><Form.Item label="标题">
            <Input v-model:value="form.title" :maxlength="100" />
</Form.Item><Form.Item label="报名截止日">
            <DatePicker
              v-model:value="form.deadline"
              value-format="YYYY-MM-DD"
            />
          </Form.Item>
        </template>
        <template v-if="edit === 'nominate'">
          <Form.Item label="拟任员工">
            <Select
              v-model:value="form.employeeId"
              show-search
              :filter-option="false"
              :options="employees"
              @search="findEmployee"
            />
</Form.Item><Space>
            <Form.Item label="绩效档位">
              <InputNumber
                v-model:value="form.performanceBand"
                :min="1"
                :max="3"
              />
</Form.Item><Form.Item label="潜力档位">
              <InputNumber
                v-model:value="form.potentialBand"
                :min="1"
                :max="3"
              />
            </Form.Item>
</Space><Form.Item label="准备度">
            <Select
              v-model:value="form.readiness"
              :options="options(['READY_NOW', 'READY_LATER', 'DEVELOPING'])"
            />
          </Form.Item>
        </template>
        <Form.Item
          v-if="edit === 'shortlist' || edit === 'calibrate'"
          label="处理结果"
        >
          <Select
            v-model:value="form.approve"
            :options="[
              { value: 1, label: edit === 'calibrate' ? '确认提名' : '入选' },
              { value: 0, label: '退回' },
            ]"
          />
        </Form.Item>
        <Form.Item
          v-if="edit !== 'key-post'"
          :label="
            edit === 'nominate'
              ? '与岗位相关的提名证据'
              : edit === 'apply'
                ? '个人报名意向'
                : '说明'
          "
        >
          <Textarea
            v-model:value="form.detail"
            :rows="4"
            :maxlength="edit === 'publish' || edit === 'nominate' ? 700 : 500"
          />
        </Form.Item>
      </Form>
    </Modal>
    <OpportunityCapacity
      v-if="opportunityCapacity"
      :id="opportunityCapacity"
      @close="opportunityCapacity = undefined"
    />
  </HrmWorkspace>
</template>
