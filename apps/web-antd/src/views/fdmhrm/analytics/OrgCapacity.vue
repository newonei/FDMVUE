<script setup lang="ts">
import type { TeamPeriod } from '#/api/fdmhrm/analytics';
import type {
  CapacityMeasure,
  CapacityPerson,
  CapacityPost,
  CapacityReport,
} from '#/api/fdmhrm/org-capacity';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  Drawer,
  Input,
  Pagination,
  Select,
  Space,
  Table,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import { getCapacityRoster, getOrgCapacity } from '#/api/fdmhrm/org-capacity';
const props = defineProps<{ scope: TeamPeriod }>();
const error = ref('');
const family = ref('');
const loading = ref(false);
const queryDay = ref('');
const report = ref<CapacityReport>();
const loadingPeople = ref(false);
const page = ref(1);
const people = ref<CapacityPerson[]>([]);
const peopleError = ref('');
const post = ref<CapacityPost>();
const total = ref(0);
const measureCols: { key: CapacityMeasure; title: string }[] = [
  { key: 'people', title: '在岗人数' },
  { key: 'primary', title: '主岗人数' },
  { key: 'secondary', title: '兼岗人数' },
  { key: 'entries', title: '入职/返聘' },
  { key: 'confirmed', title: '转正办结' },
  { key: 'transferIn', title: '调入' },
  { key: 'transferOut', title: '调出' },
  { key: 'exits', title: '离职' },
  { key: 'handover', title: '待交接' },
];
const statuses: Record<string, string> = {
  ACTIVE: '启用',
  DISABLED: '已停用',
  DELETED: '已删除',
  NOT_FOUND: '目录未找到',
};
const handover: Record<string, string> = {
  CURRENT: '按当前开放的调岗和离职单中未完成的标准交接步骤，按员工去重。',
  PARTIAL: '部分开放单缺少标准交接步骤，涉及岗位的待交接数暂缺。',
  NO_HISTORY: '历史未保存逐项勾选与撤销快照。选择今天可看当前待交接。',
  NO_ACCESS: '当前账号缺少生命周期查询权限，转正与待交接不可见。',
  NO_SOURCE: '本部门还没有登记调岗或离职交接办理单。',
};
const filters = computed(() => [
  { value: '', label: '全部岗位族' },
  { value: '.', label: '岗位族未登记' },
  ...(report.value?.families ?? []).map((f) => ({
    value: f.code,
    label: `${f.name}（${f.code}）`,
  })),
]);
const show = (v: null | number | undefined) =>
  v === null || v === undefined ? '未观测' : String(v);
const directoryGap = computed(() =>
  (report.value?.rows ?? [])
    .filter((row) => row.directoryStatus !== 'ACTIVE')
    .reduce((sum, row) => sum + (row.vacancies ?? 0), 0),
);
let epoch = 0;
let personEpoch = 0;
function close() {
  personEpoch++;
  post.value = undefined;
  people.value = [];
  total.value = 0;
  peopleError.value = '';
  loadingPeople.value = false;
}
async function load() {
  const version = ++epoch;
  close();
  error.value = '';
  loading.value = false;
  if (!queryDay.value || !/^\d{4}-\d\d-\d\d$/.test(queryDay.value)) {
    report.value = undefined;
    return;
  }
  loading.value = true;
  try {
    const r = await getOrgCapacity({
      companyId: props.scope.companyId,
      deptId: props.scope.deptId,
      asOf: queryDay.value,
      familyCode:
        family.value && family.value !== '.' ? family.value : undefined,
      unclassified: family.value === '.',
    });
    if (version === epoch) report.value = r;
  } catch {
    if (version === epoch) {
      report.value = undefined;
      error.value = '组织编制载入失败，请核对权限和统计日期后重试。';
    }
  } finally {
    if (version === epoch) loading.value = false;
  }
}
watch(
  () => [props.scope.companyId, props.scope.deptId, props.scope.period],
  () => {
    const end = dayjs(`${props.scope.period}-01`)
      .endOf('month')
      .format('YYYY-MM-DD');
    const today = dayjs().format('YYYY-MM-DD');
    queryDay.value = end > today ? today : end;
    family.value = '';
    report.value = undefined;
  },
  { immediate: true },
);
watch(
  () => [
    props.scope.companyId,
    props.scope.deptId,
    queryDay.value,
    family.value,
  ],
  load,
  { immediate: true },
);
async function roster(row: CapacityPost, current = 1) {
  const version = ++personEpoch;
  post.value = row;
  page.value = current;
  people.value = [];
  peopleError.value = '';
  loadingPeople.value = true;
  try {
    const r = await getCapacityRoster({
      companyId: props.scope.companyId,
      deptId: props.scope.deptId,
      asOf: report.value!.asOf,
      postId: row.postId,
      pageNo: current,
      pageSize: 20,
    });
    if (version === personEpoch) {
      people.value = r.list;
      total.value = r.total;
    }
  } catch {
    if (version === personEpoch) {
      total.value = 0;
      peopleError.value = '有效花名册载入失败。';
    }
  } finally {
    if (version === personEpoch) loadingPeople.value = false;
  }
}
</script>
<template>
  <Card title="组织与岗位编制" class="mb-3" :bordered="false">
    <Space class="mb-3" wrap>
      <label>统计截止日
        <Input
          v-model:value="queryDay"
          type="date"
          :max="dayjs().format('YYYY-MM-DD')"
          style="width: 156px"
      /></label>
      <Button @click="queryDay = dayjs().format('YYYY-MM-DD')">查看今天</Button><Select
        v-model:value="family"
        :options="filters"
        style="min-width: 175px"
      /><Button :loading="loading" @click="load">刷新编制</Button>
    </Space>
    <Alert v-if="error" type="error" :message="error" />
    <template v-if="report && !loading">
      <p>
        截至 {{ report.asOf }}，已登记在岗
        {{ show(report.totals.people) }} 人（主岗
        {{ show(report.totals.primary) }}，兼岗
        {{ show(report.totals.secondary) }}）。同一员工同时任主兼岗只计一人。
      </p>
      <p>
        已核准编制 {{ show(report.knownPositions) }} 个名额，已知缺编
        {{ show(report.knownVacancies) }}，已知超编
        {{ show(report.knownExcess) }}。仅主岗占编，分别汇总各岗位差额；覆盖
        {{ report.postsWithPlan }} 个岗位，另有
        {{ report.postsWithoutPlan }} 个岗位缺少生效编制。
        <span v-if="directoryGap">其中
          {{ directoryGap }}
          个名额所在岗位的当前目录已停用、已删除或缺失，需先核对目录及编制。</span>
      </p>
      <p v-if="!report.rosterObserved">
        本部门在统计截止日前没有已登记任职依据，占用和缺超编待核。
      </p>
      <p>
        {{ report.monthStart }} 至 {{ report.asOf }} 入职/返聘
        {{ show(report.totals.entries) }}、转正办结
        {{ show(report.totals.confirmed) }}、调入
        {{ show(report.totals.transferIn) }}、调出
        {{ show(report.totals.transferOut) }}、离职
        {{
          show(report.totals.exits)
        }}，各类别按员工去重。同部门换岗分别计调入、调出。
      </p>
      <p class="mb-2">
        待交接 {{ show(report.totals.handover) }}。{{
          handover[report.handoverSource]
        }}
        岗位族以截止日已核准的岗位版本归集。查询于
        {{ report.queriedAt.replace('T', ' ').slice(0, 19) }}。
      </p>
      <Table
        size="small"
        row-key="postId"
        :data-source="report.rows"
        :pagination="{ pageSize: 15 }"
        :scroll="{ x: 1220 }"
      >
        <Table.Column title="岗位 / 目录状态">
          <template #default="{ record }">
            {{ record.postName ?? `岗位 ${record.postId}` }} ·
            {{ statuses[record.directoryStatus] }}
          </template>
        </Table.Column>
        <Table.Column title="岗位族">
          <template #default="{ record }">
            {{ record.familyName ?? '未登记' }}
          </template>
        </Table.Column>
        <Table.Column title="编制 / 生效">
          <template #default="{ record }">
            {{ record.positions ?? '未核准' }}
            {{ record.effectiveDate }}
          </template>
        </Table.Column>
        <Table.Column title="缺编 / 超编">
          <template #default="{ record }">
            {{ show(record.vacancies) }} / {{ show(record.excess) }}
          </template>
        </Table.Column>
        <Table.Column v-for="c in measureCols" :key="c.key" :title="c.title">
          <template #default="{ record }">
            {{ show(record.measures[c.key]) }}
          </template>
        </Table.Column>
        <Table.Column title="有效任职">
          <template #default="{ record }">
            <Button type="link" @click="roster(record as CapacityPost)">
              花名册
            </Button>
          </template>
        </Table.Column>
      </Table>
    </template>
    <Drawer
      :open="!!post"
      title="岗位有效花名册"
      width="min(660px,96vw)"
      @close="close"
    >
      <p>{{ report?.asOf }} · {{ post?.postName ?? post?.postId }}</p>
      <Alert v-if="peopleError" type="error" :message="peopleError" /><Table
        v-else
        row-key="employeeNo"
        size="small"
        :loading="loadingPeople"
        :pagination="false"
        :data-source="people"
      >
        <Table.Column title="工号" data-index="employeeNo" /><Table.Column
          title="姓名"
          data-index="employeeName"
        />
        <Table.Column title="当天任职">
          <template #default="{ record }">
            {{
              [record.primary ? '主岗' : '', record.secondary ? '兼岗' : '']
                .filter(Boolean)
                .join('、')
            }}
          </template>
        </Table.Column>
</Table><Pagination
        v-if="post && total > 20"
        :current="page"
        :page-size="20"
        :total="total"
        :show-size-changer="false"
        @change="(p: number) => post && roster(post, p)"
      />
    </Drawer>
  </Card>
</template>
