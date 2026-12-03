<script setup lang="ts">
import type { EmployeeAction, EmployeeDirectory } from './employment';

import type {
  EmployeeDetail,
  EmployeeRecord,
  EmploymentAssignment,
} from '#/api/fdmhrm/employee';

import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

import { useAccess } from '@vben/access';

import {
  Alert,
  Button,
  Card,
  DatePicker,
  Drawer,
  Empty,
  Input,
  Select,
  Space,
  Spin,
  Table,
  Tag,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import { getHrmDirectoryOptions } from '#/api/fdmhrm/directory';
import { getEmployeeDetail, getEmployeePage } from '#/api/fdmhrm/employee';

import HrmWorkspace from '../shared/HrmWorkspace.vue';
import AssignmentFormConfig from './AssignmentFormConfig.vue';
import AssignmentFormSheet from './AssignmentFormSheet.vue';
import AssignmentGrade from './AssignmentGrade.vue';
import AssignmentRelation from './AssignmentRelation.vue';
import EmployeeOperation from './EmployeeOperation.vue';
import {
  assignmentLabel,
  bindablePrimary,
  changeLabels,
  departmentOptions,
} from './employment';
import OrgHistory from './OrgHistory.vue';
import PostPlanDrawer from './PostPlanDrawer.vue';
import RosterExport from './RosterExport.vue';
import RosterImport from './RosterImport.vue';

defineOptions({ name: 'FdmHrmEmployee' });
const { hasAccessByCodes } = useAccess();
const canQuery = computed(() => hasAccessByCodes(['fdmhrm:employee:query']));
const canManage = computed(() => hasAccessByCodes(['fdmhrm:employee:manage']));
const today = () => dayjs().format('YYYY-MM-DD');
const route = useRoute();
const rosterPath = route.path;
const linkedPost = computed(() => {
  const value = route.query.postId;
  if (
    typeof value === 'string' &&
    /^[1-9]\d*$/.test(value) &&
    Number.isSafeInteger(Number(value))
  ) {
    return Number(value);
  }
  return undefined;
});
const linkedAsOf = computed(() => {
  const value = route.query.asOf;
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    dayjs(value).format('YYYY-MM-DD') === value
    ? value
    : undefined;
});
const filters = reactive({
  keyword: '',
  asOf: linkedAsOf.value ?? today(),
  companyId: undefined as number | undefined,
  deptId: undefined as number | undefined,
  postId: linkedPost.value,
});
const criteria = ref({ ...filters });
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const rows = ref<EmployeeRecord[]>([]);
const loading = ref(false);
const listError = ref(false);
const directory = ref<EmployeeDirectory>();
const directoryError = ref(false);
const deptFilters = computed(() =>
  departmentOptions(directory.value, filters.companyId),
);
const selectedId = ref<number>();
const orgOpen = ref(false);
const planOpen = ref(false);
const formConfigOpen = ref(false);
const formAssignment = ref<EmploymentAssignment>();
const canConfigureForms = computed(
  () =>
    canManage.value &&
    hasAccessByCodes(['fdmhrm:scope:manage']) &&
    directory.value?.scopes.some((grant) => grant.deptId === null),
);
const rosterOpen = ref(false);
watch(
  () => [route.query.action, canManage.value, canQuery.value] as const,
  ([entry, manage, query]) => {
    if (entry === 'import-roster' && manage && query) rosterOpen.value = true;
  },
  { immediate: true },
);
const exportOpen = ref(false);
const canExport = computed(() => hasAccessByCodes(['fdmhrm:employee:export']));
const relationAssignment = ref<EmploymentAssignment>();
const gradeAssignment = ref<EmploymentAssignment>();
const detail = ref<EmployeeDetail>();
const detailLoading = ref(false);
const detailError = ref(false);
const action = ref<EmployeeAction>();
let listRequest = 0;
let detailRequest = 0;

async function loadDirectory() {
  directoryError.value = false;
  try {
    directory.value = await getHrmDirectoryOptions();
  } catch {
    directoryError.value = true;
  }
}

async function loadPage() {
  const ticket = ++listRequest;
  loading.value = true;
  listError.value = false;
  try {
    const { list, total: count } = await getEmployeePage({
      ...criteria.value,
      keyword: criteria.value.keyword.trim() || undefined,
      pageNo: page.value,
      pageSize: pageSize.value,
    });
    if (ticket === listRequest) {
      rows.value = list;
      total.value = count;
    }
  } catch {
    if (ticket === listRequest) {
      listError.value = true;
      rows.value = [];
      total.value = 0;
    }
  } finally {
    if (ticket === listRequest) loading.value = false;
  }
}

function search() {
  criteria.value = { ...filters, asOf: filters.asOf || today() };
  filters.asOf = criteria.value.asOf;
  page.value = 1;
  void loadPage();
}

watch(
  [linkedPost, linkedAsOf, () => route.path],
  ([id, date, path], [, previousDate]) => {
    if (path !== rosterPath) return;
    filters.postId = id;
    if (date || previousDate) filters.asOf = date ?? today();
    if (id && date) {
      Object.assign(filters, {
        companyId: undefined,
        deptId: undefined,
        keyword: '',
      });
      selectedId.value = undefined;
      detail.value = undefined;
      detailLoading.value = false;
      action.value = undefined;
      relationAssignment.value = undefined;
      gradeAssignment.value = undefined;
      formAssignment.value = undefined;
      ++detailRequest;
    }
    if (canQuery.value) search();
  },
);

function rosterFromHistory(companyId: number, deptId: number, asOf: string) {
  Object.assign(filters, { companyId, deptId, asOf, keyword: '' });
  orgOpen.value = false;
  search();
}

function changePage(paging: { current?: number; pageSize?: number }) {
  page.value = paging.current ?? 1;
  pageSize.value = paging.pageSize ?? 20;
  void loadPage();
}

async function openDetail(id: number) {
  const ticket = ++detailRequest;
  selectedId.value = id;
  gradeAssignment.value = undefined;
  detail.value = undefined;
  detailError.value = false;
  detailLoading.value = true;
  try {
    const data = await getEmployeeDetail(id, criteria.value.asOf);
    if (ticket === detailRequest) detail.value = data;
  } catch {
    if (ticket === detailRequest) detailError.value = true;
  } finally {
    if (ticket === detailRequest) detailLoading.value = false;
  }
}

function closeDetail() {
  ++detailRequest;
  selectedId.value = undefined;
  gradeAssignment.value = undefined;
  relationAssignment.value = undefined;
  formAssignment.value = undefined;
  detail.value = undefined;
}

function onSaved(id: number) {
  action.value = undefined;
  void loadPage();
  void openDetail(id);
}

onMounted(() => {
  if (canQuery.value) {
    void loadDirectory();
    void loadPage();
  }
});

const columns = [
  { title: '员工', key: 'employee', width: 170 },
  { title: '主岗任职', key: 'primary', width: 255 },
  { title: '兼岗', key: 'secondary', width: 200 },
  { title: '系统账号', key: 'user', width: 125 },
  { title: '操作', key: 'action', width: 95 },
];
const reasonLabels: Record<string, string> = {
  ...changeLabels,
  ENTRY: '入职',
  EXISTING_STAFF: '存量在岗登记',
};
const history = computed(() =>
  (detail.value?.history ?? []).toSorted(
    (a, b) => b.startDate.localeCompare(a.startDate) || b.id - a.id,
  ),
);

function roleLabels(
  assignments: EmployeeRecord['assignments'],
  secondary: boolean,
) {
  const labels = assignments
    .filter((item) => item.kind === (secondary ? 'SECONDARY' : 'PRIMARY'))
    .map((item) => assignmentLabel(item));
  if (labels.length > 0) return labels.join('；');
  return secondary ? '—' : '当日无主岗';
}
</script>

<template>
  <HrmWorkspace section="组织与任职" title="员工花名册">
    <template v-if="canQuery" #tools>
      <Button
        v-if="canManage"
        :disabled="!directory"
        @click="rosterOpen = true"
      >
        批量建立主岗
      </Button>
      <Button
        v-if="canManage"
        type="primary"
        :disabled="!directory"
        @click="action = 'CREATE'"
      >
        新建员工档案
      </Button>
    </template>
    <Alert
      v-if="!canQuery"
      type="warning"
      message="当前账号没有员工花名册查询权限"
      show-icon
    />
    <Card v-else :bordered="false">
      <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div class="flex flex-wrap items-end gap-3">
          <label class="filter">员工<Input
              v-model:value="filters.keyword"
              allow-clear
              placeholder="输入姓名或工号"
              @press-enter="search"
          /></label>
          <label class="filter">查询日期<DatePicker
              v-model:value="filters.asOf"
              :allow-clear="false"
              value-format="YYYY-MM-DD"
          /></label>
          <label class="filter">公司<Select
              v-model:value="filters.companyId"
              allow-clear
              placeholder="全部公司"
              :options="directory?.companies"
              :field-names="{ label: 'name', value: 'id' }"
              @change="filters.deptId = undefined"
          /></label>
          <label class="filter">部门<Select
              v-model:value="filters.deptId"
              allow-clear
              show-search
              option-filter-prop="name"
              placeholder="全部部门"
              :options="deptFilters"
              :field-names="{ label: 'name', value: 'id' }"
          /></label>
          <label class="filter">
            岗位<Select
              v-model:value="filters.postId"
              allow-clear
              show-search
              option-filter-prop="name"
              placeholder="全部岗位"
              :options="directory?.posts"
              :field-names="{ label: 'name', value: 'id' }"
            />
          </label>
          <Button @click="search">查询</Button>
        </div>
      </div>
      <details class="hrm-details">
        <summary>名册导出与组织配置</summary>
        <div class="hrm-actions">
          <Button
            v-if="canExport"
            :disabled="!directory"
            @click="exportOpen = true"
          >
            导出任职名册
          </Button>
          <Button :disabled="!directory" @click="orgOpen = true">
            组织沿革
          </Button>
          <Button v-if="canConfigureForms" @click="formConfigOpen = true">
            任职资料表单配置
          </Button>
          <Button :disabled="!directory" @click="planOpen = true">
            岗位说明与编制
          </Button>
        </div>
      </details>
      <div class="hrm-list-heading">
        <h2>任职名册</h2>
        <span v-if="!loading && !listError" class="hrm-record-count">共 {{ total }} 名员工</span>
      </div>
      <OrgHistory
        v-if="orgOpen && directory"
        :directory="directory"
        :can-manage="canManage"
        :company-id="filters.companyId"
        :as-of="filters.asOf"
        @close="orgOpen = false"
        @roster="rosterFromHistory"
      />
      <AssignmentFormConfig
        v-if="formConfigOpen && directory && canConfigureForms"
        :directory="directory"
        :company-id="filters.companyId"
        :post-id="filters.postId"
        @close="formConfigOpen = false"
      />
      <PostPlanDrawer
        v-if="planOpen && directory"
        :directory="directory"
        :can-manage="canManage"
        :company-id="filters.companyId"
        :dept-id="filters.deptId"
        :post-id="filters.postId"
        :as-of="filters.asOf"
        @close="planOpen = false"
      />
      <RosterImport
        v-if="rosterOpen && canManage && directory"
        :directory="directory"
        :company-id="filters.companyId"
        :dept-id="filters.deptId"
        :post-id="filters.postId"
        @close="rosterOpen = false"
        @saved="loadPage"
      />
      <RosterExport
        v-if="exportOpen && canExport && directory"
        :directory="directory"
        :company-id="filters.companyId"
        :dept-id="filters.deptId"
        :post-id="filters.postId"
        :as-of="filters.asOf"
        @close="exportOpen = false"
      />
      <Alert
        v-if="directoryError"
        class="mb-3"
        type="warning"
        message="组织目录加载失败"
        show-icon
      >
        <template #action>
          <Button size="small" @click="loadDirectory"> 重新加载目录 </Button>
        </template>
      </Alert>
      <Alert v-if="listError" type="error" message="员工列表加载失败" show-icon>
        <template #action>
          <Button size="small" @click="loadPage">重试</Button>
        </template>
      </Alert>
      <Table
        v-else
        row-key="id"
        :columns="columns"
        :data-source="rows"
        :loading="loading"
        :scroll="{ x: 860 }"
        :pagination="{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (count: number) => `共 ${count} 人`,
        }"
        @change="changePage"
      >
        <template #emptyText>
          <div v-if="!loading" class="hrm-list-empty">
            <strong>当前条件下没有任职记录</strong>
            <span>可核对查询日期、部门和岗位，或按姓名、工号重新查询。</span>
          </div>
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'employee'">
            <strong>{{ record.name }}</strong>
            <div class="secondary-text">{{ record.employeeNo }}</div>
          </template>
          <template v-else-if="column.key === 'primary'">
            {{ roleLabels(record.assignments, false) }}
          </template>
          <template v-else-if="column.key === 'secondary'">
            {{ roleLabels(record.assignments, true) }}
          </template>
          <template v-else-if="column.key === 'user'">
            {{ record.userId ? `账号 #${record.userId}` : '未绑定' }}
          </template>
          <Button
            v-else-if="column.key === 'action'"
            type="link"
            @click="openDetail(record.id)"
          >
            查看档案
          </Button>
        </template>
      </Table>
    </Card>

    <Drawer
      :open="selectedId !== undefined"
      title="员工档案"
      :width="660"
      @close="closeDetail"
    >
      <Spin v-if="detailLoading" />
      <Alert
        v-else-if="detailError"
        type="error"
        message="档案加载失败"
        show-icon
      >
        <template #action>
          <Button size="small" @click="selectedId && openDetail(selectedId)">
            重试
          </Button>
        </template>
      </Alert>
      <template v-else-if="detail">
        <h2 class="m-0 text-xl font-semibold">{{ detail.name }}</h2>
        <p class="secondary-text mt-1">
          工号 {{ detail.employeeNo }}&emsp;·&emsp;{{
            detail.userId ? `系统账号 #${detail.userId}` : '尚未绑定系统账号'
          }}
        </p>
        <Space v-if="canManage && directory" wrap class="mb-5">
          <Button
            v-for="(label, type) in changeLabels"
            :key="type"
            size="small"
            @click="action = type"
          >
            {{ label }}
          </Button>
          <Button
            v-if="!detail.userId && bindablePrimary(detail, today())"
            size="small"
            @click="action = 'BIND'"
          >
            绑定系统账号
          </Button>
        </Space>
        <h3 class="mb-2 font-semibold">{{ criteria.asOf }} 的任职</h3>
        <div v-if="detail.assignments.length" class="mb-5">
          <p v-for="row in detail.assignments" :key="row.id">
            <Tag>{{ row.kind === 'PRIMARY' ? '主岗' : '兼岗' }}</Tag>{{ assignmentLabel(row) }}
          </p>
        </div>
        <p v-else class="secondary-text">该日期没有可见任职记录。</p>
        <h3 class="mb-3 font-semibold">任职时间线</h3>
        <ol v-if="history.length" class="timeline">
          <li v-for="row in history" :key="row.id">
            <strong>{{ row.startDate }} 至 {{ row.endDate || '未定' }}</strong>
            <div v-if="row.reason === 'EXISTING_STAFF'" class="secondary-text">
              在岗确认日 {{ row.startDate }} · 本次登记未记录实际入职日期
            </div>
            <p class="my-1">{{ assignmentLabel(row) }}</p>
            <Button size="small" @click="relationAssignment = row">
              查看主管与成本中心
            </Button>
            <Button
              v-if="row.kind === 'PRIMARY'"
              size="small"
              @click="gradeAssignment = row"
            >
              职级与晋降
            </Button>
            <Button v-if="canManage" size="small" @click="formAssignment = row">
              任职扩展资料
            </Button>
            <div class="secondary-text">
              {{ row.kind === 'PRIMARY' ? '主岗' : '兼岗'
              }}<template v-if="row.reason">
                · {{ reasonLabels[row.reason] || row.reason }}
</template><template v-if="row.note"> · {{ row.note }}</template>
            </div>
            <div v-if="row.endReason" class="secondary-text">
              结束原因：{{ reasonLabels[row.endReason] || row.endReason
              }}<template v-if="row.endNote"> · {{ row.endNote }}</template>
            </div>
          </li>
        </ol>
        <Empty v-else description="暂无可见任职记录" />
      </template>
    </Drawer>

    <AssignmentRelation
      v-if="relationAssignment && detail"
      :assignment="relationAssignment"
      :as-of="criteria.asOf"
      :can-manage="canManage"
      @close="relationAssignment = undefined"
    />
    <AssignmentGrade
      v-if="
        gradeAssignment &&
        detail &&
        canQuery &&
        gradeAssignment.employeeId === detail.id
      "
      :assignment-id="gradeAssignment.id"
      :post-name="gradeAssignment.postName"
      :as-of="criteria.asOf"
      :can-manage="canManage"
      @close="gradeAssignment = undefined"
    />
    <AssignmentFormSheet
      v-if="formAssignment && detail && canManage"
      :assignment="formAssignment"
      @close="formAssignment = undefined"
    />
    <EmployeeOperation
      v-if="action && directory && canManage"
      :key="action"
      :action="action"
      :directory="directory"
      :employee="action === 'CREATE' ? undefined : detail"
      @close="action = undefined"
      @saved="onSaved"
    />
  </HrmWorkspace>
</template>

<style scoped>
.filter {
  display: grid;
  gap: 5px;
  min-width: 140px;
  font-size: 13px;
}

.secondary-text {
  color: var(--ant-color-text-secondary, #64748b);
}

.timeline {
  padding-left: 9px;
  list-style: none;
}

.timeline li {
  position: relative;
  padding: 0 0 20px 19px;
  border-left: 1px solid #cbd5e1;
}

.timeline li::before {
  position: absolute;
  top: 6px;
  left: -5px;
  width: 9px;
  height: 9px;
  content: '';
  background: white;
  border: 2px solid #537997;
  border-radius: 50%;
}

.timeline li:last-child {
  border-left-color: transparent;
}
</style>
