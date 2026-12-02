<script setup lang="ts">
import type { HrmDirectory } from '#/api/fdmhrm/directory';
import type {
  CaseStatus,
  CaseType,
  EmployeeCase,
  PendingArrival,
} from '#/api/fdmhrm/lifecycle';

import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

import { useAccess } from '@vben/access';

import {
  Alert,
  Button,
  Card,
  Input,
  message,
  Select,
  Table,
  TabPane,
  Tabs,
  Tag,
} from 'ant-design-vue';

import { getHrmDirectoryOptions } from '#/api/fdmhrm/directory';
import { getLifecycleCases, getPendingArrivals } from '#/api/fdmhrm/lifecycle';

import { departmentOptions } from '../employee/employment';
import HrmWorkspace from '../shared/HrmWorkspace.vue';
import CaseDetail from './CaseDetail.vue';
import CaseForm from './CaseForm.vue';
import EmployeeContracts from './EmployeeContracts.vue';
import ExternalQueue from './ExternalQueue.vue';
import { caseStatuses, caseTypes } from './labels';
import WorkflowTemplates from './WorkflowTemplates.vue';

defineOptions({ name: 'FdmHrmLifecycle' });
type View = 'cases' | 'contracts' | 'pending' | 'templates';
const { hasAccessByCodes } = useAccess();
const canQuery = computed(() => hasAccessByCodes(['fdmhrm:lifecycle:query']));
const canManage = computed(() => hasAccessByCodes(['fdmhrm:lifecycle:manage']));
const view = ref<View>('cases');
const filters = reactive({
  keyword: '',
  type: undefined as CaseType | undefined,
  status: undefined as CaseStatus | undefined,
  companyId: undefined as number | undefined,
  deptId: undefined as number | undefined,
});
const applied = ref({ ...filters });
const page = ref(1);
const size = ref(20);
const total = ref(0);
const cases = ref<EmployeeCase[]>([]);
const pending = ref<PendingArrival[]>([]);
const directory = ref<HrmDirectory>();
const orgError = ref(false);
const loadError = ref('');
const loading = ref(false);
const selected = ref<number>();
const externalQueueOpen = ref(false);
const route = useRoute();
watch(
  () => route?.query.caseId,
  (value) => {
    const id = Number(value);
    if (canQuery.value && Number.isSafeInteger(id) && id > 0) {
      view.value = 'cases';
      selected.value = id;
    }
  },
  { immediate: true },
);
const operation = ref<'ARRIVE' | 'EXIT' | 'TRANSFER'>();
const arrival = ref<PendingArrival>();
let version = 0;
async function loadOrg() {
  orgError.value = false;
  try {
    directory.value = await getHrmDirectoryOptions();
  } catch {
    orgError.value = true;
  }
}
async function load() {
  const token = ++version;
  loadError.value = '';
  if (view.value === 'contracts' || view.value === 'templates') {
    loading.value = false;
    return;
  }
  loading.value = true;
  const { keyword, companyId, deptId, type, status } = applied.value;
  const params = {
    keyword: keyword.trim() || undefined,
    companyId,
    deptId,
    pageNo: page.value,
    pageSize: size.value,
  };
  try {
    if (view.value === 'cases') {
      const result = await getLifecycleCases({ ...params, type, status });
      if (token === version) {
        cases.value = result.list;
        total.value = result.total;
      }
    } else {
      const result = await getPendingArrivals(params);
      if (token === version) {
        pending.value = result.list;
        total.value = result.total;
      }
    }
  } catch (error) {
    if (token === version) {
      loadError.value =
        error instanceof Error ? error.message : '数据加载失败。';
      cases.value = [];
      pending.value = [];
      total.value = 0;
    }
  } finally {
    if (token === version) loading.value = false;
  }
}
function search() {
  applied.value = { ...filters };
  page.value = 1;
  void load();
}
function tab(key: number | string) {
  view.value = key as View;
  search();
}
function paginate(p: { current?: number; pageSize?: number }) {
  page.value = p.current ?? 1;
  size.value = p.pageSize ?? 20;
  void load();
}
function handleArrival(row: PendingArrival) {
  arrival.value = row;
  operation.value = 'ARRIVE';
}
function saved(caseId?: number) {
  operation.value = undefined;
  arrival.value = undefined;
  message.success('已保存办理记录');
  if (caseId) {
    selected.value = caseId;
    void load();
  } else {
    view.value = 'cases';
    filters.keyword = '';
    filters.type = undefined;
    filters.status = undefined;
    search();
  }
}
onMounted(() => {
  if (canQuery.value) {
    void loadOrg();
    void load();
  }
});
const deptOptions = computed(() =>
  departmentOptions(directory.value, filters.companyId),
);
const labels = (map: Record<string, string>) =>
  Object.entries(map).map(([value, label]) => ({ value, label }));
const caseCols = [
  { title: '员工', key: 'employee' },
  { title: '事项', key: 'type' },
  { title: '状态', key: 'status' },
  { title: '生效日期', dataIndex: 'effectiveDate' },
  { title: '办理截止', dataIndex: 'dueDate' },
  { title: '操作', key: 'action' },
];
const pendingCols = [
  { title: '待报到人员', dataIndex: 'name' },
  { title: 'Offer 编号', dataIndex: 'offerId' },
  { title: '任职公司 / 部门 / 岗位', key: 'position' },
  { title: '预计报到', dataIndex: 'expectedStartDate' },
  { title: '操作', key: 'action' },
];
function position(companyId: number, deptId: number, postId: number) {
  return [
    directory.value?.companies.find((r) => r.id === companyId)?.name ||
      `公司 #${companyId}`,
    directory.value?.departments.find((r) => r.id === deptId)?.name ||
      `部门 #${deptId}`,
    directory.value?.posts.find((r) => r.id === postId)?.name ||
      `岗位 #${postId}`,
  ].join(' / ');
}
</script>
<template>
  <HrmWorkspace section="员工关系" title="员工入职与异动">
    <template v-if="canQuery && canManage && view === 'cases'" #tools>
      <Button :disabled="!directory" @click="operation = 'EXIT'">
        发起离职
      </Button>
      <Button
        type="primary"
        :disabled="!directory"
        @click="operation = 'TRANSFER'"
      >
        发起调岗
      </Button>
    </template>
    <Alert
      v-if="!canQuery"
      type="warning"
      message="当前账号没有查询权限"
      show-icon
    />
    <Card v-else :bordered="false">
      <Tabs :active-key="view" @change="tab">
        <TabPane key="cases" tab="办理事项" /><TabPane
          key="pending"
          tab="待报到"
        /><TabPane key="contracts" tab="劳动合同" /><TabPane
          key="templates"
          tab="办理流程模板"
        />
      </Tabs>
      <WorkflowTemplates
        v-if="view === 'templates'"
        :can-manage="canManage"
        :directory="directory"
      />
      <EmployeeContracts
        v-else-if="view === 'contracts'"
        :can-manage="canManage"
      />
      <template v-else>
        <Button
          v-if="view === 'cases'"
          class="mb-3"
          @click="externalQueueOpen = true"
        >
          外部执行待对账
        </Button>
        <ExternalQueue
          v-if="externalQueueOpen && view === 'cases'"
          :directory="directory"
          @close="externalQueueOpen = false"
          @select="
            (caseId) => {
              externalQueueOpen = false;
              selected = caseId;
            }
          "
        />
        <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div class="flex flex-wrap items-end gap-2">
            <label class="case-filter">员工<Input
                v-model:value="filters.keyword"
                placeholder="输入关键词"
                allow-clear
                @press-enter="search"
            /></label>
            <label class="case-filter">公司<Select
                v-model:value="filters.companyId"
                :options="directory?.companies"
                :field-names="{ label: 'name', value: 'id' }"
                placeholder="全部公司"
                allow-clear
                @change="filters.deptId = undefined"
            /></label>
            <label class="case-filter">部门<Select
                v-model:value="filters.deptId"
                :options="deptOptions"
                :field-names="{ label: 'name', value: 'id' }"
                placeholder="全部部门"
                allow-clear
                show-search
                option-filter-prop="name"
            /></label>
            <template v-if="view === 'cases'">
              <label class="case-filter">事项<Select
                  v-model:value="filters.type"
                  :options="labels(caseTypes)"
                  placeholder="全部事项"
                  allow-clear
              /></label>
              <label class="case-filter">状态<Select
                  v-model:value="filters.status"
                  :options="labels(caseStatuses)"
                  placeholder="全部状态"
                  allow-clear
              /></label>
            </template>
            <Button @click="search">查询</Button>
          </div>
        </div>
        <Alert
          v-if="orgError"
          class="mb-3"
          type="warning"
          message="组织目录加载失败"
          show-icon
        >
          <template #action>
            <Button size="small" @click="loadOrg">重试</Button>
          </template>
        </Alert>
        <Alert v-if="loadError" type="error" :message="loadError" show-icon>
          <template #action>
            <Button size="small" @click="load">重试</Button>
          </template>
        </Alert>
        <Table
          v-else
          row-key="id"
          :data-source="view === 'cases' ? cases : pending"
          :columns="view === 'cases' ? caseCols : pendingCols"
          :loading="loading"
          :pagination="{
            current: page,
            pageSize: size,
            total,
            showSizeChanger: true,
          }"
          :scroll="{ x: 790 }"
          @change="paginate"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'employee'">
              {{ record.employeeName
              }}<small class="ml-1">#{{ record.employeeId }}</small>
            </template>
            <template v-else-if="column.key === 'type'">
              {{ caseTypes[record.type as CaseType] }}
            </template>
            <Tag v-else-if="column.key === 'status'">
              {{ caseStatuses[record.status as CaseStatus] }}
            </Tag>
            <template v-else-if="column.key === 'position'">
              {{ position(record.companyId, record.deptId, record.postId) }}
            </template>
            <template v-else-if="column.key === 'action'">
              <Button
                v-if="view === 'cases'"
                type="link"
                @click="selected = record.id"
              >
                查看事项
              </Button>
              <Button
                v-else-if="canManage"
                type="link"
                :disabled="!directory"
                @click="handleArrival(record as PendingArrival)"
              >
                登记报到
              </Button>
              <span v-else>待报到</span>
            </template>
          </template>
        </Table>
      </template>
    </Card>
    <CaseDetail
      v-if="selected && canQuery"
      :id="selected"
      :can-manage="canManage"
      :directory="directory"
      @close="selected = undefined"
      @changed="load"
    />
    <CaseForm
      v-if="operation && directory && canManage"
      :key="operation"
      :kind="operation"
      :pending="operation === 'ARRIVE' ? arrival : undefined"
      :directory="directory"
      @close="operation = undefined"
      @saved="saved"
    />
  </HrmWorkspace>
</template>
<style scoped>
.case-filter {
  display: grid;
  gap: 4px;
  min-width: 110px;
  font-size: 13px;
}
</style>
