<script lang="ts" setup>
import type { PatternDesignItemShopOption } from './data';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { FdmNeixiaoPatternDesignItemApi } from '#/api/fdmneixiao/pattern/design-item';

import {
  computed,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';
import { IconifyIcon } from '@vben/icons';
import { useAccessStore, useUserStore } from '@vben/stores';
import { downloadFileFromBlobPart, getFileNameFromUrl } from '@vben/utils';

import { Badge, Button, message, Modal } from 'ant-design-vue';

import { ACTION_ICON, TableAction, useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  deleteFdmNeixiaoPatternDesignItem,
  exportFdmNeixiaoPatternDesignItemExcel,
  getFdmNeixiaoPatternDesignItemPage,
  getFdmNeixiaoPatternDesignItemShopNameOptions,
  markFdmNeixiaoPatternDesignItemDownloaded,
  notifyFdmNeixiaoPatternDesignItemOrder,
} from '#/api/fdmneixiao/pattern/design-item';
import { FilePreview } from '#/components/file-preview';
import { $t } from '#/locales';

import { useGridColumns, useGridFormSchema } from './data';
import {
  createPatternDesignItemGridId,
  PATTERN_DESIGN_ITEM_GRID_CUSTOM_CONFIG,
} from './grid-persistence';
import { usePatternDesignItemCreateDraft } from './modules/create-draft';
import CreateForm from './modules/create-form.vue';
import EditForm from './modules/edit-form.vue';
import ProductionSendForm from './modules/production-send-form.vue';

defineOptions({ name: 'FdmNeixiaoPatternDesignItem' });

const accessStore = useAccessStore();
const userStore = useUserStore();
const patternDesignItemGridId = createPatternDesignItemGridId(
  accessStore.tenantId,
  userStore.userInfo?.id ?? userStore.userInfo?.userId,
);

const [CreateFormModal, createFormModalApi] = useVbenModal({
  connectedComponent: CreateForm,
  destroyOnClose: true,
});
const [EditFormModal, editFormModalApi] = useVbenModal({
  connectedComponent: EditForm,
  destroyOnClose: true,
});
const [ProductionSendFormModal, productionSendFormModalApi] = useVbenModal({
  connectedComponent: ProductionSendForm,
  destroyOnClose: true,
});
const checkedRows = shallowRef<
  FdmNeixiaoPatternDesignItemApi.PatternDesignItem[]
>([]);
const checkedCount = computed(() => checkedRows.value.length);
const previewAttachment = shallowRef<
  FdmNeixiaoPatternDesignItemApi.PatternDesignItem
>();
const previewAttachmentName = computed(() =>
  previewAttachment.value ? getAttachmentName(previewAttachment.value) : '',
);

const FILENAME_INVALID_CHARS = /[<>:"/\\|?*]/g;

const {
  hasContent: hasCreateDraft,
  openRequested: createDraftOpenRequested,
  stats: createDraftStats,
} = usePatternDesignItemCreateDraft();

function handleCreate() {
  createFormModalApi.open();
}

// 上传面板里点「查看」后回到本页并打开草稿。
// 等页面挂载后再打开（弹窗子组件挂载前 modalApi 还不可用）；页面被标签页缓存时只由当前激活的实例响应
const pageActive = ref(false);
onMounted(() => {
  pageActive.value = true;
});
onActivated(() => {
  pageActive.value = true;
});
onDeactivated(() => {
  pageActive.value = false;
});
watch(
  [createDraftOpenRequested, pageActive],
  ([requested, active]) => {
    if (!requested || !active) return;
    createDraftOpenRequested.value = false;
    if (hasCreateDraft.value) handleCreate();
  },
  { immediate: true },
);

function handleEdit(row: FdmNeixiaoPatternDesignItemApi.PatternDesignItem) {
  editFormModalApi.setData(row).open();
}

async function handleDelete(
  row: FdmNeixiaoPatternDesignItemApi.PatternDesignItem,
) {
  if (!row.id) return;
  const hideLoading = message.loading({
    content: $t('ui.actionMessage.deleting', [row.id]),
    duration: 0,
  });
  try {
    await deleteFdmNeixiaoPatternDesignItem(row.id);
    message.success($t('ui.actionMessage.deleteSuccess', [row.id]));
    gridApi.query();
  } finally {
    hideLoading();
  }
}

async function handleExport() {
  const formValues = await gridApi.formApi.getValues();
  const data = await exportFdmNeixiaoPatternDesignItemExcel(formValues);
  downloadFileFromBlobPart({
    fileName: '内销定制订单.xls',
    source: data,
  });
}

function handleRowCheckboxChange({
  records,
}: {
  records: FdmNeixiaoPatternDesignItemApi.PatternDesignItem[];
}) {
  checkedRows.value = records;
}

function sanitizeFileName(value: string) {
  return (
    value
      .replaceAll(/./g, (char) =>
        (char.codePointAt(0) ?? 0) < 32 ? '_' : char,
      )
      .replaceAll(FILENAME_INVALID_CHARS, '_')
      .replaceAll(/\s+/g, '_')
      .replaceAll(/_+/g, '_')
      .replaceAll(/^\.+|\.+$/g, '')
      .slice(0, 160) || 'design-image'
  );
}

function getFileExtension(url?: string) {
  const value = String(url ?? '').trim();
  if (!value) return '.jpg';

  try {
    const pathname = new URL(value, window.location.origin).pathname;
    const ext = pathname.match(/\.([a-z0-9]{1,10})$/i)?.[0];
    return ext || '.jpg';
  } catch {
    const path = value.split('?')[0] || '';
    const ext = path.match(/\.([a-z0-9]{1,10})$/i)?.[0];
    return ext || '.jpg';
  }
}

function getOriginalImageFileName(
  row: FdmNeixiaoPatternDesignItemApi.PatternDesignItem,
  index = 0,
) {
  const base = sanitizeFileName(
    [row.orderNo, row.itemNo, row.productSpec]
      .map((item) => String(item ?? '').trim())
      .filter(Boolean)
      .join('-') || `design-image-${row.id ?? index + 1}`,
  );
  const extension = getFileExtension(row.designImageUrl);
  return base.toLowerCase().endsWith(extension.toLowerCase())
    ? base
    : `${base}${extension}`;
}

function buildDownloadUrl(url: string, fileName: string) {
  const value = url.trim();
  try {
    const parsed = new URL(value, window.location.origin);
    parsed.searchParams.set('attname', fileName);
    return parsed.toString();
  } catch {
    const separator = value.includes('?') ? '&' : '?';
    return `${value}${separator}attname=${encodeURIComponent(fileName)}`;
  }
}

function triggerFileDownload(url: string, fileName: string) {
  const link = document.createElement('a');
  link.href = buildDownloadUrl(url, fileName);
  link.download = fileName;
  link.rel = 'noopener noreferrer';
  link.target = '_blank';
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
}

async function markRowsDownloaded(
  rows: FdmNeixiaoPatternDesignItemApi.PatternDesignItem[],
) {
  const ids = rows
    .map((row) => row.id)
    .filter((id): id is number => typeof id === 'number');
  if (ids.length === 0) return;

  await markFdmNeixiaoPatternDesignItemDownloaded(ids);
  rows.forEach((row) => {
    row.downloaded = 1;
  });
}

async function handleDownloadOriginal(
  row: FdmNeixiaoPatternDesignItemApi.PatternDesignItem,
  index = 0,
) {
  const url = String(row.designImageUrl ?? '').trim();
  if (!url) {
    message.warning('当前记录没有原图 URL');
    return;
  }

  triggerFileDownload(url, getOriginalImageFileName(row, index));
  try {
    await markRowsDownloaded([row]);
  } catch (error) {
    console.error('Mark pattern design item downloaded failed', error);
    message.warning('原图已开始下载，但标记已下载失败');
  }
}

function getAttachmentName(
  row: FdmNeixiaoPatternDesignItemApi.PatternDesignItem,
) {
  const url = String(row.attachmentUrl ?? '').trim();
  const extractedName = getFileNameFromUrl(url);
  const fallbackName = `附件-${row.orderNo || row.id || '内销定制订单'}`;
  return sanitizeFileName(
    extractedName && extractedName !== 'unknown' ? extractedName : fallbackName,
  );
}

function handlePreviewAttachment(
  row: FdmNeixiaoPatternDesignItemApi.PatternDesignItem,
) {
  if (String(row.attachmentUrl ?? '').trim()) previewAttachment.value = row;
}

function handleDownloadAttachment(
  row: FdmNeixiaoPatternDesignItemApi.PatternDesignItem,
) {
  const url = String(row.attachmentUrl ?? '').trim();
  if (!url) {
    message.warning('当前记录没有附件');
    return;
  }

  triggerFileDownload(url, getAttachmentName(row));
}

async function handleBatchDownloadOriginal() {
  if (checkedRows.value.length === 0) {
    message.warning('请先勾选要下载的图案明细');
    return;
  }

  const downloadableRows = checkedRows.value.filter((row) =>
    String(row.designImageUrl ?? '').trim(),
  );
  if (downloadableRows.length === 0) {
    message.warning('勾选的记录没有原图 URL');
    return;
  }

  downloadableRows.forEach((row, index) => {
    triggerFileDownload(
      String(row.designImageUrl).trim(),
      getOriginalImageFileName(row, index),
    );
  });

  let markSuccess = true;
  try {
    await markRowsDownloaded(downloadableRows);
  } catch (error) {
    markSuccess = false;
    console.error('Mark pattern design items downloaded failed', error);
    message.warning('原图已开始下载，但标记已下载失败');
  }

  const skippedCount = checkedRows.value.length - downloadableRows.length;
  message.success(
    `已开始下载 ${downloadableRows.length} 张原图${
      markSuccess ? '，并标记为已下载' : ''
    }${skippedCount > 0 ? `，${skippedCount} 条没有原图 URL` : ''}`,
  );
}

async function handleNotifyOrder(row: FdmNeixiaoPatternDesignItemApi.PatternDesignItem) {
  const orderNo = String(row.orderNo ?? '').trim();
  if (!orderNo) return;
  Modal.confirm({
    title: `确认发送订单 ${orderNo} 的群通知吗？`,
    content: '重复发送会在群里产生新消息。',
    onOk: async () => {
      await notifyFdmNeixiaoPatternDesignItemOrder(orderNo);
      message.success(`订单 ${orderNo} 通知已发送`);
      await gridApi.query();
    },
  });
}

async function handleNotifySelectedOrder() {
  const orderNos = [...new Set(checkedRows.value
    .map((row) => String(row.orderNo ?? '').trim())
    .filter(Boolean))];
  if (orderNos.length === 0) {
    message.warning('请先勾选要通知的订单');
    return;
  }
  Modal.confirm({
    title: `确认发送 ${orderNos.length} 个整单订单通知吗？`,
    content: '重复发送会在群里产生新消息。',
    onOk: async () => {
      for (const orderNo of orderNos) {
        await notifyFdmNeixiaoPatternDesignItemOrder(orderNo);
      }
      message.success(`已发送 ${orderNos.length} 个整单订单通知`);
      await gridApi.query();
    },
  });
}

function handleProductionSend(row: FdmNeixiaoPatternDesignItemApi.PatternDesignItem) {
  if (!row.id) return;
  productionSendFormModalApi.setData(row).open();
}

const shopNameOptions = ref<PatternDesignItemShopOption[]>([]);
const shopNameOptionsLoading = ref(false);
let shopNameFetchSeq = 0;
let shopNameSearchTimer: ReturnType<typeof setTimeout> | undefined;

function toShopNameOptions(names: string[]): PatternDesignItemShopOption[] {
  return names
    .map((name) => String(name ?? '').trim())
    .filter(Boolean)
    .map((name) => ({ label: name, value: name }));
}

async function fetchShopNameOptions(keyword = '') {
  const seq = ++shopNameFetchSeq;
  shopNameOptionsLoading.value = true;
  try {
    const names = await getFdmNeixiaoPatternDesignItemShopNameOptions({
      keyword: keyword.trim() || undefined,
      limit: 50,
    });
    if (seq !== shopNameFetchSeq) return;
    shopNameOptions.value = toShopNameOptions(names);
  } catch (error) {
    if (seq !== shopNameFetchSeq) return;
    console.error('Load pattern design item shop options failed', error);
    shopNameOptions.value = [];
  } finally {
    if (seq === shopNameFetchSeq) {
      shopNameOptionsLoading.value = false;
    }
  }
}

function handleShopNameSearch(keyword = '') {
  if (shopNameSearchTimer) {
    clearTimeout(shopNameSearchTimer);
  }
  shopNameSearchTimer = setTimeout(() => {
    void fetchShopNameOptions(keyword);
  }, 250);
}

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    // 默认只展示第一行常用筛选，给表格留出更多高度
    collapsed: true,
    showCollapseButton: true,
    schema: useGridFormSchema({
      onShopNameSearch: handleShopNameSearch,
      shopNameOptions,
      shopNameOptionsLoading,
    }),
  },
  gridOptions: {
    autoResize: true,
    columns: useGridColumns(),
    customConfig: PATTERN_DESIGN_ITEM_GRID_CUSTOM_CONFIG,
    height: 'auto',
    id: patternDesignItemGridId,
    keepSource: false,
    stripe: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues) => {
          checkedRows.value = [];
          return getFdmNeixiaoPatternDesignItemPage({
            pageNo: page.currentPage,
            pageSize: page.pageSize,
            ...formValues,
          });
        },
      },
    },
    rowConfig: { keyField: 'id', isHover: true },
    toolbarConfig: { refresh: true, search: true },
  } as VxeTableGridOptions<FdmNeixiaoPatternDesignItemApi.PatternDesignItem>,
  gridEvents: {
    checkboxAll: handleRowCheckboxChange,
    checkboxChange: handleRowCheckboxChange,
  },
});

onMounted(() => {
  void fetchShopNameOptions();
});

onBeforeUnmount(() => {
  if (shopNameSearchTimer) {
    clearTimeout(shopNameSearchTimer);
  }
});
</script>

<template>
  <Page auto-content-height>
    <CreateFormModal @success="gridApi.query()" />
    <EditFormModal @success="gridApi.query()" />
    <ProductionSendFormModal @success="gridApi.query()" />

    <div class="flex h-full flex-col">
      <header
        class="flex flex-shrink-0 flex-wrap items-start justify-between gap-3 pt-3 pb-2"
      >
        <div class="min-w-0 flex-1">
          <h2 class="mb-1 text-lg font-semibold text-foreground">
            内销定制订单
          </h2>
          <p class="mb-0 text-xs text-muted-foreground">
            管理内销定制订单、图案明细、设计图和处理顺序。
          </p>
        </div>
        <div class="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            v-access:code="['fdmneixiao:pattern-design-item:notify']"
            :disabled="checkedCount === 0"
            @click="handleNotifySelectedOrder"
          >
            <template #icon>
              <IconifyIcon icon="lucide:send" />
            </template>
            整单订单通知
          </Button>
          <Button
            v-access:code="['fdmneixiao:pattern-design-item:update']"
            :disabled="checkedCount === 0"
            @click="handleBatchDownloadOriginal"
          >
            <template #icon>
              <IconifyIcon icon="lucide:download" />
            </template>
            批量下载原图
          </Button>
          <Button
            v-access:code="['fdmneixiao:pattern-design-item:export']"
            @click="handleExport"
          >
            <template #icon>
              <IconifyIcon icon="lucide:download" />
            </template>
            导出
          </Button>
          <Badge
            v-access:code="['fdmneixiao:pattern-design-item:create']"
            :count="hasCreateDraft ? createDraftStats.total : 0"
            :title="hasCreateDraft ? '有未提交的新增草稿' : undefined"
          >
            <Button type="primary" @click="handleCreate">
              <template #icon>
                <IconifyIcon
                  :icon="hasCreateDraft ? 'lucide:file-pen-line' : 'lucide:plus'"
                />
              </template>
              {{ hasCreateDraft ? '继续新增' : '新增' }}
            </Button>
          </Badge>
        </div>
      </header>

      <Grid class="min-h-0 flex-1" table-title="内销定制订单">
        <template #toolbar-tools>
          <span v-if="checkedCount > 0" class="text-xs text-muted-foreground">
            已选 {{ checkedCount }} 条
          </span>
        </template>

        <template #attachment="{ row }">
          <Button
            v-if="row.attachmentUrl?.trim()"
            v-access:code="['fdmneixiao:pattern-design-item:query']"
            :title="getAttachmentName(row)"
            class="max-w-full truncate"
            size="small"
            type="link"
            @click.stop="handlePreviewAttachment(row)"
          >
            {{ getAttachmentName(row) }}
          </Button>
          <span v-else class="text-muted-foreground">-</span>
        </template>

        <template #actions="{ row }">
          <TableAction
            :actions="[
              {
                label: '下载原图',
                type: 'link',
                icon: ACTION_ICON.DOWNLOAD,
                disabled: !row.designImageUrl,
                auth: ['fdmneixiao:pattern-design-item:update'],
                onClick: handleDownloadOriginal.bind(null, row),
              },
              {
                label: '发货',
                type: 'link',
                icon: 'lucide:truck',
                // 必须填写快递单号；已发出的订单再次提交会覆盖单号并补发群通知。
                disabled: !row.id,
                auth: ['fdmneixiao:pattern-design-item:production-send'],
                onClick: handleProductionSend.bind(null, row),
              },
              {
                label: $t('common.edit'),
                type: 'link',
                icon: ACTION_ICON.EDIT,
                auth: ['fdmneixiao:pattern-design-item:update'],
                onClick: handleEdit.bind(null, row),
              },
            ]"
            :drop-down-actions="[
              {
                label: '订单通知',
                icon: 'lucide:send',
                disabled: !String(row.orderNo ?? '').trim(),
                auth: ['fdmneixiao:pattern-design-item:notify'],
                onClick: handleNotifyOrder.bind(null, row),
              },
              {
                label: '预览附件',
                icon: 'lucide:eye',
                disabled: !String(row.attachmentUrl ?? '').trim(),
                auth: ['fdmneixiao:pattern-design-item:query'],
                onClick: handlePreviewAttachment.bind(null, row),
              },
              {
                label: '下载附件',
                icon: ACTION_ICON.DOWNLOAD,
                disabled: !String(row.attachmentUrl ?? '').trim(),
                auth: ['fdmneixiao:pattern-design-item:query'],
                onClick: handleDownloadAttachment.bind(null, row),
              },
              {
                label: $t('common.delete'),
                danger: true,
                icon: ACTION_ICON.DELETE,
                auth: ['fdmneixiao:pattern-design-item:delete'],
                popConfirm: {
                  title: $t('ui.actionMessage.deleteConfirm', [row.id]),
                  confirm: handleDelete.bind(null, row),
                },
              },
            ]"
          />
        </template>
      </Grid>
    </div>
    <Modal
      :open="!!previewAttachment && pageActive"
      :title="previewAttachmentName"
      :footer="null"
      width="min(1000px, 95vw)"
      destroy-on-close
      @cancel="previewAttachment = undefined"
    >
      <template v-if="previewAttachment">
        <FilePreview
          :url="String(previewAttachment.attachmentUrl ?? '').trim()"
          :file-name="previewAttachmentName"
          downloadable
        />
        <div class="mt-3 text-right">
          <Button @click="handleDownloadAttachment(previewAttachment)">
            下载附件
          </Button>
        </div>
      </template>
    </Modal>
  </Page>
</template>
