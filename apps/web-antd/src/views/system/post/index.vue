<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { PostUsage } from '#/api/fdmhrm/employee';
import type { SystemPostApi } from '#/api/system/post';

import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useMediaQuery } from '@vueuse/core';
import HrmWorkspace from '#/views/fdmhrm/shared/HrmWorkspace.vue';

import { useAccess } from '@vben/access';
import { confirm, Page, useVbenModal } from '@vben/common-ui';
import { useAccessStore } from '@vben/stores';
import { downloadFileFromBlobPart, isEmpty } from '@vben/utils';

import { Button, DatePicker, message } from 'ant-design-vue';
import dayjs from 'dayjs';

import { ACTION_ICON, TableAction, useVbenVxeGrid } from '#/adapter/vxe-table';
import { getPostUsage } from '#/api/fdmhrm/employee';
import {
  deletePost,
  deletePostList,
  exportPost,
  getPostPage,
} from '#/api/system/post';
import { $t } from '#/locales';

import { useGridColumns, useGridFormSchema } from './data';
import AssignRoleForm from './modules/assign-role-form.vue';
import Form from './modules/form.vue';

const router = useRouter();
const hrDirectory = computed(() => router.currentRoute.value.path.startsWith('/renshi/'));
const narrow = useMediaQuery('(max-width: 700px)');
const access = useAccessStore();
const { hasAccessByCodes } = useAccess();
const canAssignRoles = computed(
  () =>
    hasAccessByCodes(['system:permission:assign-user-role']) &&
    hasAccessByCodes(['system:post:update']),
);
const userManagementMenu = computed(() => {
  const route = { name: 'SystemUser' };
  if (hasAccessByCodes(['system:user:query']) && router.hasRoute(route.name)) {
    return access.getMenuByPath(router.resolve(route).path);
  }
});

function openUserManagement() {
  if (userManagementMenu.value) {
    void router.push(userManagementMenu.value.path);
  }
}

const rosterRoute = { name: 'FdmHrmEmployees' };
const canReadUsage = computed(
  () =>
    hasAccessByCodes(['system:post:query']) &&
    hasAccessByCodes(['fdmhrm:employee:query']),
);
const asOf = ref(dayjs().format('YYYY-MM-DD'));
const pagePostIds = ref<number[]>([]);
const directoryReady = ref(false);
const counts = ref(new Map<string, PostUsage>());
const usageState = ref<'IDLE' | 'LOADING' | 'NO_SCOPE' | 'FAILED'>('IDLE');
const assignedPosts = computed(() => {
  if (!directoryReady.value || !canReadUsage.value || usageState.value !== 'IDLE') return null;
  const posts = pagePostIds.value.map(id => counts.value.get(String(id)));
  if (posts.some(post => typeof post?.primaryCount !== 'number')) return null;
  return posts.filter(post => post!.primaryCount > 0).length;
});
let directoryRequest = 0;
let usageRequest = 0;

async function loadUsage() {
  const ticket = ++usageRequest;
  counts.value = new Map();
  usageState.value = 'IDLE';
  const ids = pagePostIds.value;
  const date = asOf.value;
  if (!canReadUsage.value || !ids.length || !date) return;
  usageState.value = 'LOADING';
  try {
    const result = await getPostUsage(date, ids);
    if (ticket !== usageRequest) return;
    if (
      result.date !== date ||
      !['AVAILABLE', 'NO_SCOPE'].includes(result.scope)
    ) {
      usageState.value = 'FAILED';
      return;
    }
    if (result.scope === 'NO_SCOPE') {
      usageState.value = 'NO_SCOPE';
      return;
    }
    counts.value = new Map(
      result.items.map((item) => [String(item.postId), item]),
    );
    usageState.value = 'IDLE';
  } catch {
    if (ticket === usageRequest) usageState.value = 'FAILED';
  }
}
watch([canReadUsage, asOf, pagePostIds], loadUsage, { flush: 'sync' });

function count(id: number | undefined, kind: 'primaryCount' | 'secondaryCount') {
  return id == null ? '—' : counts.value.get(String(id))?.[kind] ?? '—';
}

const canViewRoster = computed(() =>
  hasAccessByCodes(['fdmhrm:employee:query']) && router.hasRoute(rosterRoute.name),
);
function openRoster(row: SystemPostApi.Post) {
  if (canViewRoster.value && row.id) {
    void router.push({
      ...rosterRoute,
      query: {
        postId: String(row.id),
        asOf: canReadUsage.value ? asOf.value : undefined,
      },
    });
  }
}
function openRosterImport(postId?: number) {
  if (canViewRoster.value && hasAccessByCodes(['fdmhrm:employee:manage'])) {
    void router.push({ ...rosterRoute, query: { action: 'import-roster', postId: postId ? String(postId) : undefined } });
  }
}

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: Form,
  destroyOnClose: true,
});

const [AssignRoleModal, assignRoleModalApi] = useVbenModal<SystemPostApi.Post>(
  {
    connectedComponent: AssignRoleForm,
    destroyOnClose: true,
  },
);

/** 刷新表格 */
function handleRefresh() {
  gridApi.query();
}

/** 导出表格 */
async function handleExport() {
  const data = await exportPost(await gridApi.formApi.getValues());
  downloadFileFromBlobPart({ fileName: '岗位.xls', source: data });
}

/** 创建岗位 */
function handleCreate() {
  formModalApi.setData(null).open();
}

/** 编辑岗位 */
function handleEdit(row: SystemPostApi.Post) {
  formModalApi.setData(row).open();
}

/** 删除岗位 */
async function handleDelete(row: SystemPostApi.Post) {
  const hideLoading = message.loading({
    content: $t('ui.actionMessage.deleting', [row.name]),
    duration: 0,
  });
  try {
    await deletePost(row.id!);
    message.success($t('ui.actionMessage.deleteSuccess', [row.name]));
    handleRefresh();
  } finally {
    hideLoading();
  }
}

/** 批量删除岗位 */
async function handleDeleteBatch() {
  await confirm($t('ui.actionMessage.deleteBatchConfirm'));
  const hideLoading = message.loading({
    content: $t('ui.actionMessage.deletingBatch'),
    duration: 0,
  });
  try {
    await deletePostList(checkedIds.value);
    checkedIds.value = [];
    message.success($t('ui.actionMessage.deleteSuccess'));
    handleRefresh();
  } finally {
    hideLoading();
  }
}

const checkedIds = ref<number[]>([]);
function handleRowCheckboxChange({
  records,
}: {
  records: SystemPostApi.Post[];
}) {
  checkedIds.value = records.map((item) => item.id!);
}

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: useGridFormSchema(),
  },
  gridOptions: {
    columns: useGridColumns(
      hrDirectory.value,
      narrow.value,
      canAssignRoles.value,
    ),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues) => {
          const ticket = ++directoryRequest;
          directoryReady.value = false;
          pagePostIds.value = [];
          const result = await getPostPage({
            pageNo: page.currentPage,
            pageSize: page.pageSize,
            ...formValues,
          });
          if (ticket === directoryRequest) {
            directoryReady.value = true;
            pagePostIds.value = [
              ...new Set(result.list.flatMap((row) => row.id == null ? [] : [row.id])),
            ];
          }
          return result;
        },
      },
    },
    rowConfig: {
      keyField: 'id',
      isHover: true,
    },
    toolbarConfig: {
      refresh: true,
      search: true,
    },
  } as VxeTableGridOptions<SystemPostApi.Post>,
  gridEvents: {
    checkboxAll: handleRowCheckboxChange,
    checkboxChange: handleRowCheckboxChange,
  },
});
watch([narrow, canAssignRoles], ([isNarrow, canAssign], [, couldAssign]) => {
  if (hrDirectory.value || canAssign !== couldAssign) {
    gridApi.setGridOptions({
      columns: useGridColumns(hrDirectory.value, isNarrow, canAssign),
    });
  }
});
</script>

<template>
  <component :is="hrDirectory ? HrmWorkspace : Page" auto-content-height v-bind="hrDirectory ? { section:'组织与任职', title:'岗位管理' } : {}">
    <FormModal @success="handleRefresh" />
    <AssignRoleModal />
    <div v-if="hrDirectory" class="post-figures" aria-label="本页岗位概况">
      <div><small>本页目录岗位</small><strong>{{ directoryReady ? pagePostIds.length : '—' }}</strong></div>
      <div><small>本页已有主岗人员的岗位</small><strong>{{ assignedPosts ?? '—' }}</strong></div>
      <div><small>本页暂无主岗人员的岗位</small><strong>{{ assignedPosts === null ? '—' : pagePostIds.length - assignedPosts }}</strong></div>
    </div>
    <div class="mb-2 flex flex-wrap items-center gap-2">
      <template v-if="canReadUsage">
        <label for="post-usage-date">任职统计截至</label>
        <DatePicker
          id="post-usage-date"
          v-model:value="asOf"
          value-format="YYYY-MM-DD"
          :allow-clear="false"
        />
        <span>本页岗位按当前人事授权范围统计，主岗和兼岗分别按员工去重。</span>
        <span v-if="usageState === 'LOADING'" role="status">正在读取任职人数…</span>
        <span v-else-if="usageState === 'NO_SCOPE'" role="status">暂无可读取的人事范围。</span>
        <template v-else-if="usageState === 'FAILED'">
          <span role="status">任职人数无法读取。</span>
          <Button size="small" @click="loadUsage">重试人数查询</Button>
        </template>
      </template>
      <span v-else>任职人数需要岗位查询和员工花名册查询权限。</span>
    </div>
    <Grid table-title="岗位列表">
      <template #primaryCount="{ row }">{{ count(row.id, 'primaryCount') }}</template>
      <template #secondaryCount="{ row }">{{ count(row.id, 'secondaryCount') }}</template>
      <template #toolbar-tools>
        <TableAction
          :actions="[
            {
              label: '批量建立主岗',
              type: 'default',
              icon: 'lucide:user-plus',
              auth: ['fdmhrm:employee:manage'],
              ifShow: canViewRoster,
              onClick: () => openRosterImport(),
            },
            {
              label: '维护系统账号岗位',
              type: 'default',
              icon: 'lucide:users',
              tooltip: '在系统用户中维护账号的岗位多选。正式主岗、兼岗和生效日请在员工与任职中办理。',
              auth: ['system:user:update'],
              ifShow: !!userManagementMenu,
              onClick: openUserManagement,
            },
            {
              label: $t('ui.actionTitle.create', ['岗位']),
              type: 'primary',
              icon: ACTION_ICON.ADD,
              auth: ['system:post:create'],
              onClick: handleCreate,
            },
            {
              label: $t('ui.actionTitle.export'),
              type: 'primary',
              icon: ACTION_ICON.DOWNLOAD,
              auth: ['system:post:export'],
              onClick: handleExport,
            },
            {
              label: $t('ui.actionTitle.deleteBatch'),
              type: 'primary',
              danger: true,
              icon: ACTION_ICON.DELETE,
              auth: ['system:post:delete'],
              disabled: isEmpty(checkedIds),
              onClick: handleDeleteBatch,
            },
          ]"
        />
      </template>
      <template #actions="{ row }">
        <TableAction
          :actions="[
            {
              label: '为此岗位分岗',
              type: 'link',
              auth: ['fdmhrm:employee:manage'],
              ifShow: canViewRoster && row.status === 0,
              onClick: () => openRosterImport(row.id),
            },
            {
              label: '任职人员',
              type: 'link',
              auth: ['fdmhrm:employee:query'],
              ifShow: canViewRoster,
              onClick: openRoster.bind(null, row),
            },
            {
              label: '分配角色',
              type: 'link',
              ifShow: canAssignRoles,
              onClick: () => assignRoleModalApi.setData(row).open(),
            },
            {
              label: $t('common.edit'),
              type: 'link',
              icon: ACTION_ICON.EDIT,
              auth: ['system:post:update'],
              onClick: handleEdit.bind(null, row),
            },
            {
              label: $t('common.delete'),
              type: 'link',
              danger: true,
              icon: ACTION_ICON.DELETE,
              auth: ['system:post:delete'],
              popConfirm: {
                title: $t('ui.actionMessage.deleteConfirm', [row.name]),
                confirm: handleDelete.bind(null, row),
              },
            },
          ]"
        />
      </template>
    </Grid>
  </component>
</template>

<style scoped>
.post-figures { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:1px; overflow:hidden; margin-bottom:16px; border:1px solid var(--hr-line); border-radius:12px; background:var(--hr-line); }
.post-figures > div { display:flex; flex-direction:column; align-items:flex-start; justify-content:space-between; gap:6px; padding:14px clamp(10px,1.5vw,22px); background:var(--hr-surface); }
.post-figures > div:first-child { color:#fff; background:#163f36; }
.post-figures small { font-size:12px; line-height:1.5; color:var(--hr-muted); }
.post-figures > div:first-child small { color:#d4e3d7; }
.post-figures strong { font-size:clamp(22px,2.4vw,34px); font-weight:600; line-height:1.1; font-variant-numeric:tabular-nums; }
@media(max-width:700px) {
  .hrm-workspace :deep(.vxe-toolbar) { display:flex; flex-wrap:wrap; gap:7px; height:auto; min-height:40px; }
  .hrm-workspace :deep(.vxe-buttons--wrapper) { flex:1 0 100%; white-space:nowrap; }
  .hrm-workspace :deep(.vxe-tools--wrapper) { width:100%; flex-wrap:wrap; gap:4px; overflow-x:auto; }
  .hrm-workspace :deep(.vxe-tools--operate) { flex-wrap:wrap; }
}
</style>
