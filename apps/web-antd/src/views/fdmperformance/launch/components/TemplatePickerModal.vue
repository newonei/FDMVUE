<script lang="ts" setup>
import type { JixiaoApi } from '#/api/fdmperformance';
import type { SystemDeptApi } from '#/api/system/dept';

import { computed, reactive, ref, watch } from 'vue';

import { IconifyIcon } from '@vben/icons';

import {
  Button,
  Checkbox,
  DatePicker,
  Empty,
  Input,
  Modal,
  Pagination,
  Select,
  Spin,
  Tag,
  Tooltip,
} from 'ant-design-vue';

import dayjs from 'dayjs';
import { getTemplateCandidates, getTemplateSelectPage } from '#/api/fdmperformance';
import { getSimpleDeptList } from '#/api/system/dept';
import { getSimplePostList } from '#/api/system/post';

import {
  PERFORMANCE_DEFAULT_PAGE_SIZE,
  PERFORMANCE_PAGE_SIZE_OPTIONS,
  PERIOD_OPTIONS,
} from '../../shared/constants';

defineOptions({ name: 'JixiaoTemplatePickerModal' });

const props = defineProps<{
  open: boolean;
  selected?: JixiaoApi.TemplateSelectItem[];
  selectionLimit?: number;
}>();

const emit = defineEmits<{
  confirm: [templates: JixiaoApi.TemplateSelectItem[]];
  'update:open': [open: boolean];
}>();

const loading = ref(false);
const departmentsLoaded = ref(false);
const posts = ref<Array<{label: string; value: number}>>([]);
const rows = ref<JixiaoApi.TemplateSelectItem[]>([]);
const departments = ref<SystemDeptApi.Dept[]>([]);
const draftSelected = ref<JixiaoApi.TemplateSelectItem[]>([]);
const total = ref(0);
let latestRequestId = 0;
let candidateRequest = 0;
const candidates = ref<Array<{label:string; value:number}>>([]);
const candidateLoading = ref(false);
const candidateError = ref(false);
async function loadCandidates(word = '') {
  const token = ++candidateRequest;
  candidateLoading.value = true;
  candidateError.value = false;
  try {
    const result = await getTemplateCandidates(word);
    if (token === candidateRequest) candidates.value = result.map(u => ({label:`${u.name}（${u.login}）`, value:u.id}));
  } catch {
    if (token === candidateRequest) {
      candidateError.value = true;
      candidates.value = [];
    }
  } finally {
    if (token === candidateRequest) candidateLoading.value = false;
  }
}
const query = reactive<JixiaoApi.TemplateSelectPageParams>({
  deptId: undefined,
  keyword: '',
  pageNo: 1,
  pageSize: PERFORMANCE_DEFAULT_PAGE_SIZE,
  periodType: undefined,
});

const departmentOptions = computed(() => {
  const options: Array<{ label: string; value: number }> = [];
  const walk = (items: SystemDeptApi.Dept[]) => {
    for (const item of items) {
      if (item.id !== undefined) {
        options.push({ label: item.name, value: item.id });
      }
      if (item.children?.length) {
        walk(item.children);
      }
    }
  };
  walk(departments.value);
  return options;
});
const selectedIds = computed(
  () => new Set(draftSelected.value.map((item) => item.id)),
);
const multiple = computed(() => props.selectionLimit !== 1);
const pageAllSelected = computed(
  () =>
    rows.value.length > 0 &&
    rows.value.every((item) => selectedIds.value.has(item.id)),
);
const pagePartiallySelected = computed(
  () =>
    !pageAllSelected.value &&
    rows.value.some((item) => selectedIds.value.has(item.id)),
);

function periodLabel(periodType?: string) {
  return (
    PERIOD_OPTIONS.find((item) => item.value === periodType)?.label ||
    periodType ||
    '-'
  );
}

async function loadTemplates() {
  const requestId = ++latestRequestId;
  loading.value = true;
  try {
    const data = await getTemplateSelectPage(query);
    if (requestId !== latestRequestId) return;
    rows.value = data.list;
    total.value = data.total;
  } finally {
    if (requestId === latestRequestId) {
      loading.value = false;
    }
  }
}

async function loadDepartments() {
  if (departmentsLoaded.value) return;
  try {
    departments.value = await getSimpleDeptList();
  } finally {
    departmentsLoaded.value = true;
  }
}

async function initialize() {
  draftSelected.value = [...(props.selected || [])].slice(
    0,
    props.selectionLimit,
  );
  rows.value = [];
  total.value = 0;
  Object.assign(query, {
    deptId: undefined,
    postId: undefined,
    candidateUserId: undefined,
    asOf: dayjs().endOf('month').format('YYYY-MM-DD'),
    keyword: '',
    pageNo: 1,
    pageSize: PERFORMANCE_DEFAULT_PAGE_SIZE,
    periodType: undefined,
  });
  await Promise.allSettled([loadTemplates(), loadDepartments(), getSimplePostList().then(list => {
    posts.value = list.flatMap(p => p.id == null ? [] : [{value:p.id, label:p.name}]);
  })]);
}

function toggleTemplate(item: JixiaoApi.TemplateSelectItem) {
  if (selectedIds.value.has(item.id)) {
    draftSelected.value = draftSelected.value.filter(
      (selected) => selected.id !== item.id,
    );
    return;
  }
  draftSelected.value =
    props.selectionLimit === 1
      ? [item]
      : [...draftSelected.value, item].slice(0, props.selectionLimit);
}

function togglePage(checked: boolean) {
  if (checked) {
    const additions = rows.value.filter(
      (item) => !selectedIds.value.has(item.id),
    );
    draftSelected.value = [...draftSelected.value, ...additions].slice(
      0,
      props.selectionLimit,
    );
    return;
  }
  const pageIds = new Set(rows.value.map((item) => item.id));
  draftSelected.value = draftSelected.value.filter(
    (item) => !pageIds.has(item.id),
  );
}

function removeTemplate(id: number) {
  draftSelected.value = draftSelected.value.filter((item) => item.id !== id);
}

function handleSearch() {
  query.keyword = query.keyword?.trim() || '';
  query.pageNo = 1;
  void loadTemplates();
}

function handleKeywordChange(event: Event) {
  const value = (event.target as HTMLInputElement).value;
  if (!value) {
    handleSearch();
  }
}

function handleFilterChange() {
  query.pageNo = 1;
  void loadTemplates();
}

function handlePageChange(page: number, pageSize: number) {
  const pageSizeChanged = query.pageSize !== pageSize;
  query.pageNo = pageSizeChanged ? 1 : page;
  query.pageSize = pageSize;
  void loadTemplates();
}

function close() {
  emit('update:open', false);
}

function confirm() {
  if (draftSelected.value.length === 0) return;
  emit('confirm', draftSelected.value);
  close();
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      void initialize();
    }
  },
);
</script>

<template>
  <Modal
    :destroy-on-close="false"
    :open="open"
    :width="960"
    title="选择考评表"
    wrap-class-name="jixiao-template-picker"
    @cancel="close"
  >
    <div class="picker-layout">
      <section class="template-browser">
        <div class="filter-row">
          <Select
            v-model:value="query.candidateUserId" :options="candidates" :loading="candidateLoading"
            allow-clear show-search :filter-option="false" placeholder="按员工任职推荐考评表"
            :not-found-content="candidateError ? '人员加载失败，请重新搜索' : '没有匹配的授权人员'"
            @search="loadCandidates" @dropdown-visible-change="(open: boolean) => open && loadCandidates()"
            @change="handleFilterChange"
          />
          <DatePicker v-if="query.candidateUserId" v-model:value="query.asOf" :allow-clear="false"
            value-format="YYYY-MM-DD" placeholder="任职日期" title="任职日期，建议选择考核期末" @change="handleFilterChange" />
          <Input.Search
            v-model:value="query.keyword"
            allow-clear
            placeholder="搜索考评表名称"
            @change="handleKeywordChange"
            @search="handleSearch"
          />
          <Select
            v-model:value="query.periodType"
            :options="PERIOD_OPTIONS"
            allow-clear
            placeholder="全部周期"
            @change="handleFilterChange"
          />
          <Select
            v-model:value="query.postId"
            :options="posts"
            allow-clear
            option-filter-prop="label"
            placeholder="按适用岗位"
            show-search
            @change="handleFilterChange"
          />
          <Select
            v-model:value="query.deptId"
            :options="departmentOptions"
            allow-clear
            option-filter-prop="label"
            placeholder="全部部门"
            show-search
            @change="handleFilterChange"
          />
        </div>

        <div v-if="multiple && rows.length" class="page-toolbar">
          <Checkbox
            :checked="pageAllSelected"
            :indeterminate="pagePartiallySelected"
            @change="togglePage($event.target.checked)"
          >
            全选本页
          </Checkbox>
          <span>共 {{ total }} 张</span>
        </div>

        <div class="list-region">
          <Spin :spinning="loading">
            <div v-if="rows.length" class="template-list">
              <div
                v-for="item in rows"
                :key="item.id"
                :aria-checked="selectedIds.has(item.id)"
                class="template-row"
                :class="[{ 'is-selected': selectedIds.has(item.id) }]"
                role="checkbox"
                tabindex="0"
                @click="toggleTemplate(item)"
                @keydown.enter.prevent="toggleTemplate(item)"
                @keydown.space.prevent="toggleTemplate(item)"
              >
                <Checkbox
                  :checked="selectedIds.has(item.id)"
                  @change="toggleTemplate(item)"
                  @click.stop
                />
                <div class="template-content">
                  <div class="template-name" :title="item.name">
                    {{ item.name }}
                  </div>
                  <div class="template-meta">
                    <Tag color="blue">{{ periodLabel(item.periodType) }}</Tag>
                    <span>{{ item.personCount }} 人</span>
                    <span>{{ item.indicatorCount }} 项指标</span>
                  </div>
                  <div
                    class="department-names"
                    :title="item.deptNames.join('、')"
                  >
                    {{
                      item.deptNames.length
                        ? item.deptNames.join('、')
                        : '未设置部门'
                    }}
                  </div>
                </div>
                <IconifyIcon
                  v-if="selectedIds.has(item.id)"
                  class="selected-icon"
                  icon="lucide:check"
                />
              </div>
            </div>
            <Empty
              v-else-if="!loading"
              class="empty-list"
              description="暂无可用考评表"
            />
          </Spin>
        </div>

        <Pagination
          v-if="total > PERFORMANCE_DEFAULT_PAGE_SIZE"
          :current="query.pageNo"
          :page-size="query.pageSize"
          :page-size-options="PERFORMANCE_PAGE_SIZE_OPTIONS"
          show-size-changer
          :total="total"
          class="pagination"
          show-less-items
          @change="handlePageChange"
        />
      </section>

      <aside class="selected-pane">
        <div class="selected-heading">
          <span>已选择 {{ draftSelected.length }} 项</span>
          <Tooltip v-if="draftSelected.length" title="清空选择">
            <Button
              aria-label="清空选择"
              shape="circle"
              size="small"
              type="text"
              @click="draftSelected = []"
            >
              <template #icon>
                <IconifyIcon icon="lucide:x" />
              </template>
            </Button>
          </Tooltip>
        </div>

        <div v-if="draftSelected.length" class="selected-list">
          <div
            v-for="item in draftSelected"
            :key="item.id"
            class="selected-summary"
          >
            <div class="selected-name-row">
              <div class="selected-name" :title="item.name">
                {{ item.name }}
              </div>
              <Button
                :aria-label="`移除${item.name}`"
                shape="circle"
                size="small"
                type="text"
                @click="removeTemplate(item.id)"
              >
                <template #icon>
                  <IconifyIcon icon="lucide:x" />
                </template>
              </Button>
            </div>
            <div class="summary-line">
              <span>考核周期</span>
              <strong>{{ periodLabel(item.periodType) }}</strong>
            </div>
            <div class="summary-line">
              <span>人员 / 指标</span>
              <strong>
                {{ item.personCount }} 人 / {{ item.indicatorCount }} 项
              </strong>
            </div>
            <div class="selected-departments">
              {{
                item.deptNames.length ? item.deptNames.join('、') : '未设置部门'
              }}
            </div>
          </div>
        </div>
        <Empty v-else class="empty-selection" description="尚未选择考评表" />
      </aside>
    </div>

    <template #footer>
      <Button @click="close">取消</Button>
      <Button
        :disabled="draftSelected.length === 0"
        type="primary"
        @click="confirm"
      >
        确定
      </Button>
    </template>
  </Modal>
</template>

<style scoped>
.picker-layout {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(260px, 2fr);
  min-height: 500px;
  margin: -8px -24px;
}

.template-browser {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 20px 20px 16px;
  border-right: 1px solid #edf0f4;
}

.filter-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(120px, 1fr));
  gap: 10px;
  padding-bottom: 14px;
  border-bottom: 1px solid #edf0f4;
}

.page-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 8px 0;
  font-size: 12px;
  color: #8f959e;
}

.list-region {
  height: 340px;
  overflow-y: auto;
}

.template-list {
  padding-top: 8px;
}

.template-row {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr) 24px;
  gap: 8px;
  align-items: center;
  min-height: 72px;
  padding: 10px 8px;
  cursor: pointer;
  outline: none;
  border-bottom: 1px solid #f0f2f5;
}

.template-row:hover,
.template-row:focus-visible {
  background: #f7f9fc;
}

.template-row.is-selected {
  background: #f0f7ff;
}

.template-content {
  min-width: 0;
}

.template-name,
.selected-name {
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 600;
  color: #1f2329;
  white-space: nowrap;
}

.template-meta {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-top: 5px;
  font-size: 12px;
  color: #646a73;
}

.template-meta :deep(.ant-tag) {
  margin-inline-end: 0;
}

.department-names {
  margin-top: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 12px;
  color: #8f959e;
  white-space: nowrap;
}

.selected-icon {
  color: #1677ff;
}

.empty-list {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 340px;
}

.pagination {
  padding-top: 14px;
  margin-top: auto;
  text-align: right;
}

.selected-pane {
  min-width: 0;
  padding: 20px;
  background: #fafbfc;
}

.selected-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
  padding-bottom: 12px;
  font-weight: 600;
  border-bottom: 1px solid #e8ebef;
}

.selected-list {
  max-height: 430px;
  overflow-y: auto;
}

.selected-summary {
  padding: 16px;
  margin-top: 16px;
  background: #fff;
  border: 1px solid #d9e7f7;
  border-radius: 6px;
}

.selected-name-row {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 10px;
  margin-bottom: 12px;
  border-bottom: 1px solid #edf0f4;
}

.selected-name {
  min-width: 0;
  font-size: 15px;
}

.summary-line {
  display: flex;
  justify-content: space-between;
  margin-top: 10px;
  font-size: 13px;
  color: #646a73;
}

.summary-line strong {
  color: #1f2329;
}

.selected-departments {
  padding-top: 12px;
  margin-top: 14px;
  font-size: 12px;
  line-height: 1.6;
  color: #8f959e;
  border-top: 1px solid #edf0f4;
}

.empty-selection {
  margin-top: 150px;
}

@media (max-width: 760px) {
  .picker-layout {
    grid-template-columns: 1fr;
    min-height: 0;
  }

  .template-browser {
    border-right: 0;
  }

  .filter-row {
    grid-template-columns: 1fr;
  }

  .selected-pane {
    border-top: 1px solid #edf0f4;
  }

  .empty-selection {
    margin: 32px 0;
  }
}
</style>
