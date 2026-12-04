<script setup lang="ts">
import type { LineColumn } from '../components/line-table-model';
import type { ActionDefinition } from '../data';
import type { DocumentKind } from './model';

import type { Contract, Directory } from '#/api/fdmplatform';
import type {
  BusinessDocument,
  BusinessDocumentFile,
} from '#/api/fdmplatform/business-documents';

import { computed, onBeforeUnmount, provide, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import {
  Alert,
  Button,
  Card,
  Descriptions,
  message,
  Modal,
  Space,
  Spin,
  Table,
  Tag,
} from 'ant-design-vue';
import BigNumber from 'bignumber.js';

import {
  getContract,
  getDirectory,
  newIdempotencyKey,
} from '#/api/fdmplatform';
import {
  deleteBusinessDocumentFile,
  downloadBusinessDocumentFile,
  getBusinessDocument,
  getBusinessDocumentFiles,
  renameBusinessDocumentFile,
  uploadBusinessDocumentFile,
} from '#/api/fdmplatform/business-documents';
import { getProcurementSettings } from '#/api/fdmplatform/procurement';
import { attachmentSize } from '#/api/fdmplatform/submission-files';
import { businessDocumentActionWithAttachments } from '#/api/fdmplatform/submissions';
import { FdmResizableDrawer } from '#/components/fdm-resizable-drawer';
import {
  FILE_PASTE_HINT,
  takePastedFiles,
} from '#/components/upload/clipboard-files';
import AiCheckPanel from '#/views/fdmaicheck/components/AiCheckPanel.vue';

import ActionDialog from '../components/ActionDialog.vue';
import AttachmentActions from '../components/AttachmentActions.vue';
import AttachmentPreview from '../components/AttachmentPreview.vue';
import CreationAttachments from '../components/CreationAttachments.vue';
import { filePreviewKind } from '../components/file-preview';
import LineTable from '../components/LineTable.vue';
import RecordTable from '../components/RecordTable.vue';
import RenameFileDialog from '../components/RenameFileDialog.vue';
import { errorText, label, money, rows } from '../data';
import { contractLabel, documentRowLabel } from '../document-label';
import DocumentPrintButton from '../printing/DocumentPrintButton.vue';
import { downloadBlob, purchaseRowLabels } from '../purchase/manage/model';
import { standaloneAiCheckType } from './ai-check-types';
import {
  businessDocumentActionDefinition,
  businessDocumentActionDisabled,
  businessDocumentActionTitle,
  businessDocumentLines,
  nativeTypeLabels,
  requireBusinessDocumentKind,
} from './business-document-model';
import ContractPicker from './ContractPicker.vue';
import { contractReferenceText, nativeMoney } from './migration-display';
import MigrationSource from './MigrationSource.vue';
import { contractTarget, entityTarget, withoutDetailQuery } from './navigation';
import RelatedLink from './RelatedLink.vue';
import { useOwnedRoute } from './useOwnedRoute';

const props = defineProps<{
  contractId?: string;
  embedded?: boolean;
  expectedType?: string;
  id?: string;
  kind?: DocumentKind;
  open: boolean;
  readOnly?: boolean;
}>();
const emit = defineEmits<{ close: []; updated: [BusinessDocument] }>();
const route = useOwnedRoute();
const router = useRouter();
const view = ref<BusinessDocument>();
const printTarget = computed(() => {
  if (!view.value) return undefined;
  const { id, type } = view.value;
  if (type === 'PURCHASE_PAYMENT') return { type: 'PAYMENT', id } as const;
  if (type === 'PURCHASE_ORDER') return { type, id } as const;
  return undefined;
});
const directory = ref<Directory>();
provide('fdmPlatformDirectory', directory);
const loading = ref(false);
const saving = ref(false);
const pageError = ref('');
const actionError = ref('');
const actionOpen = ref(false);
const pickerOpen = ref(false);
const childOpen = computed(
  () => saving.value || actionOpen.value || pickerOpen.value,
);
const selectedContract = ref<Contract>();
const definition = ref<ActionDefinition>();
const draftFiles = ref<File[]>([]);
const fileInput = ref<HTMLInputElement>();
const attachments = ref<Awaited<ReturnType<typeof getBusinessDocumentFiles>>>();
const fileError = ref('');
const preview = ref<InstanceType<typeof AttachmentPreview>>();
const uploadKeys = new WeakMap<File, string>();
const supportsAttachments = computed(() =>
  [
    'CONFIRM_INVOICE',
    'CONFIRM_PAYMENT_SOURCE',
    'CONFIRM_REFUND_SOURCE',
    'MATCH_SOURCE',
    'RECORD_ARRIVAL',
    'SAVE_DETAILS',
    'VOID_INVOICE',
  ].includes(definition.value?.action ?? ''),
);
let sequence = 0;
let actionSequence = 0;
const lines = computed(() =>
  view.value ? businessDocumentLines(view.value) : [],
);
const lineColumns: LineColumn[] = [
  { key: 'product', title: '产品名称', width: 220, locked: true },
  { key: 'skuCode', title: '产品编号', width: 140, optional: true },
  { key: 'specification', title: '规格', width: 200 },
  { key: 'material', title: '材质', optional: true },
  { key: 'size', title: '尺寸', optional: true },
  { key: 'color', title: '颜色', optional: true },
  { key: 'shape', title: '形状', width: 110, optional: true },
  { key: 'printing', title: '印刷', optional: true },
  { key: 'packaging', title: '包装', optional: true },
  { key: 'unit', title: '单位', width: 80 },
  { key: 'quantity', title: '数量', width: 110, align: 'right' },
  { key: 'unitPrice', title: '单价', width: 110, align: 'right' },
  { key: 'amount', title: '金额', width: 130, align: 'right' },
  { key: 'arrivedQuantity', title: '已到货', width: 100, align: 'right' },
  { key: 'returnedQuantity', title: '已退货', width: 100, align: 'right' },
  { key: 'cancelledQuantity', title: '已取消', width: 100, align: 'right' },
  { key: 'requiredDate', title: '需求日期', width: 120, optional: true },
  { key: 'remark', title: '备注', width: 200, optional: true },
];
const purchaseTitle = computed(() =>
  view.value?.type === 'PURCHASE_ORDER'
    ? purchaseRowLabels({ ...view.value }).title
    : undefined,
);
function subjectOf(detail: BusinessDocument, fallback: string) {
  return documentRowLabel(
    detail,
    detail.type === 'PURCHASE_REQUEST'
      ? contractLabel({ name: detail.contractName }, fallback)
      : fallback,
  );
}
const title = computed(() => {
  const detail = view.value;
  if (!detail) return '单据详情';
  const type = nativeTypeLabels[detail.type] ?? '业务单据';
  const subject = purchaseTitle.value ?? subjectOf(detail, '');
  return subject ? `${type} · ${subject}` : type;
});
const actions = computed(() =>
  props.readOnly
    ? []
    : (view.value?.allowedActions.filter((action) =>
        businessDocumentActionTitle(action),
      ) ?? []),
);
const record = computed(() => view.value?.record);
const aiCheckType = computed(() =>
  view.value ? standaloneAiCheckType(view.value) : undefined,
);
async function load() {
  const run = ++sequence;
  view.value = undefined;
  attachments.value = undefined;
  preview.value?.close();
  fileError.value = '';
  draftFiles.value = [];
  pageError.value = '';
  actionOpen.value = false;
  pickerOpen.value = false;
  ++actionSequence;
  if (!props.open || !props.id) return;
  loading.value = true;
  try {
    const [value, people] = await Promise.all([
      getBusinessDocument(props.id),
      getDirectory(0),
    ]);
    if (run !== sequence || !props.open) return;
    if (
      props.embedded &&
      props.contractId &&
      value.contractId !== props.contractId
    )
      throw new Error('此单据不属于当前合同，请刷新后重新选择');
    view.value = requireBusinessDocumentKind(
      value,
      props.kind,
      props.expectedType,
    );
    directory.value = people;
    await loadFiles();
  } catch (error) {
    if (run === sequence) pageError.value = errorText(error);
  } finally {
    if (run === sequence) loading.value = false;
  }
}
async function loadFiles() {
  const id = view.value?.id;
  if (!id) return;
  fileError.value = '';
  try {
    const value = await getBusinessDocumentFiles(id);
    if (view.value?.id === id) attachments.value = value;
  } catch (error) {
    if (view.value?.id === id) fileError.value = errorText(error);
  }
}
async function transfer(
  file: BusinessDocumentFile,
  mode: 'download' | 'preview',
) {
  if (mode === 'preview' && !filePreviewKind(file.name)) {
    preview.value?.show(undefined, file.name, () => transfer(file, 'download'));
    return;
  }
  const run = sequence;
  try {
    const blob = await downloadBusinessDocumentFile(file.documentId, file.id);
    if (run !== sequence) return;
    if (mode === 'preview') preview.value?.show(blob, file.name);
    else downloadBlob(blob, file.name);
  } catch (error) {
    if (run === sequence) fileError.value = errorText(error);
  }
}
async function removeUploadedFile(file: BusinessDocumentFile) {
  if (saving.value) throw new Error('请等待当前单据操作完成');
  const run = sequence;
  saving.value = true;
  try {
    await deleteBusinessDocumentFile(file.documentId, file.id);
    if (run !== sequence || !view.value) return;
    if (attachments.value) {
      attachments.value.items = attachments.value.items.filter(
        ({ id }) => id !== file.id,
      );
    }
    try {
      const value = await getBusinessDocument(file.documentId);
      if (run !== sequence) return;
      view.value = requireBusinessDocumentKind(
        value,
        props.kind,
        props.expectedType,
      );
      emit('updated', view.value);
      await loadFiles();
    } catch (error) {
      if (run === sequence) fileError.value = errorText(error);
    }
  } finally {
    saving.value = false;
  }
}
const renaming = ref<BusinessDocumentFile>();
const renameOpen = ref(false);
const renameKey = ref('');
function startRename(file: BusinessDocumentFile) {
  renaming.value = file;
  renameKey.value = newIdempotencyKey();
  renameOpen.value = true;
}
async function saveRename(name: string) {
  const current = view.value;
  if (!renaming.value || !current) return;
  await renameBusinessDocumentFile(
    current.id,
    renaming.value.id,
    name,
    renameKey.value,
  );
  message.success('文件名称已修改');
  await loadFiles();
}
function chooseFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) void upload(file);
}
function pasteFile(event: ClipboardEvent) {
  if (
    saving.value ||
    !attachments.value?.canUpload ||
    !attachments.value.enabled
  )
    return;
  const files = takePastedFiles(event);
  if (files.length > 1) {
    fileError.value = '每次请粘贴一个单据附件';
    return;
  }
  if (files[0]) void upload(files[0]);
}
async function upload(file: File) {
  const current = view.value;
  if (!current) return;
  saving.value = true;
  fileError.value = '';
  try {
    let key = uploadKeys.get(file);
    if (!key) {
      key = newIdempotencyKey();
      uploadKeys.set(file, key);
    }
    const result = await uploadBusinessDocumentFile(current.id, file, {
      expectedVersion: current.version,
      idempotencyKey: key,
    });
    if (view.value?.id === current.id) {
      view.value = { ...current, version: result.version };
      emit('updated', view.value);
      await loadFiles();
    }
  } catch (error) {
    fileError.value = errorText(error);
  } finally {
    saving.value = false;
  }
}
watch(
  () => [
    props.open,
    props.id,
    props.kind,
    props.contractId,
    props.embedded,
    props.expectedType,
  ],
  () => {
    void load();
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  ++sequence;
  ++actionSequence;
});
function discardFiles(done: () => void) {
  if (saving.value) return;
  if (draftFiles.value.length > 0)
    Modal.confirm({
      title: '关闭当前办理？',
      content: `${draftFiles.value.length} 个附件尚未提交，关闭后将清除。`,
      okText: '关闭',
      onOk: () => {
        draftFiles.value = [];
        done();
      },
    });
  else done();
}
function closeAction() {
  discardFiles(() => {
    actionOpen.value = false;
  });
}
function close() {
  if (!childOpen.value) {
    discardFiles(() => {
      ++sequence;
      ++actionSequence;
      actionOpen.value = false;
      pickerOpen.value = false;
      emit('close');
    });
  }
}
async function openAction(action: string) {
  if (!view.value || childOpen.value) return;
  actionError.value = '';
  selectedContract.value = undefined;
  draftFiles.value = [];
  if (action === 'MATCH_SOURCE') {
    if (view.value.contractId) {
      void chooseContract({ id: view.value.contractId } as Contract);
      return;
    }
    if (props.embedded) {
      pageError.value = '此单据未关联当前合同，请刷新后重新选择';
      return;
    }
    pickerOpen.value = true;
    return;
  }
  if (action === 'CONFIRM_REFUND_SOURCE') {
    const id = view.value.id;
    const run = ++actionSequence;
    if (!view.value.contractId) {
      pageError.value = '请先关联此退款的真实合同';
      return;
    }
    try {
      const value = await getContract(view.value.contractId);
      if (run !== actionSequence || view.value?.id !== id || !props.open)
        return;
      selectedContract.value = value;
    } catch (error) {
      pageError.value = errorText(error);
      return;
    }
  }
  definition.value = businessDocumentActionDefinition(
    view.value,
    action,
    directory.value,
    selectedContract.value,
  );
  if (action === 'CONFIRM_PAYMENT_SOURCE' && definition.value) {
    const id = view.value.id;
    const run = ++actionSequence;
    try {
      const entities = await getProcurementSettings('entities', {
        active: true,
        usage: 'PAY',
      });
      if (run !== actionSequence || view.value?.id !== id || !props.open)
        return;
      definition.value.fields = definition.value.fields.map((field) =>
        field.key === 'payerEntityId'
          ? {
              ...field,
              options: entities.map((entity) => ({
                value: entity.id,
                label: entity.name,
              })),
            }
          : field,
      );
    } catch (error) {
      pageError.value = errorText(error);
      return;
    }
  }
  if (definition.value) {
    definition.value = {
      ...definition.value,
      fields: definition.value.fields.map((field) =>
        field.key === 'evidenceRef'
          ? {
              ...field,
              options: (attachments.value?.items ?? []).map((file) => ({
                value: file.id,
                label: file.name,
              })),
              hint: '选择本单已上传凭据，或在下方添加本次附件。',
            }
          : field,
      ),
    };
  }
  actionOpen.value = Boolean(definition.value);
}
async function chooseContract(row: Contract) {
  if (props.embedded && row.id !== props.contractId) return;
  const run = ++actionSequence;
  pickerOpen.value = false;
  loading.value = true;
  pageError.value = '';
  try {
    const contract = await getContract(row.id);
    if (run !== actionSequence || !view.value || !props.open) return;
    selectedContract.value = contract;
    definition.value = businessDocumentActionDefinition(
      view.value,
      'MATCH_SOURCE',
      directory.value,
      contract,
    );
    actionOpen.value = Boolean(definition.value);
  } catch (error) {
    if (run === actionSequence) pageError.value = errorText(error);
  } finally {
    if (run === actionSequence) loading.value = false;
  }
}
async function submit(
  payload: Record<string, unknown>,
  idempotencyKey: string,
) {
  if (!view.value || !definition.value) return;
  const id = view.value.id;
  saving.value = true;
  actionError.value = '';
  try {
    if (
      ['CONFIRM_PAYMENT_SOURCE', 'CONFIRM_REFUND_SOURCE'].includes(
        definition.value.action,
      ) &&
      payload.confirmExecuted !== true
    )
      throw new Error('请先核实款项确已实际付出，再勾选确认');
    if (
      definition.value.action === 'RECORD_ARRIVAL' &&
      new BigNumber(String(payload.acceptedQuantity ?? 0)).isPositive() &&
      !payload.stockPoolId
    )
      throw new Error('有合格入库数量时请选择对应库存');
    const clean = { ...payload };
    delete clean.selectedSkuId;
    delete clean.selectedSpecVersion;
    const value = await businessDocumentActionWithAttachments(
      id,
      {
        action: definition.value.action,
        expectedVersion: view.value.version,
        idempotencyKey,
        payload: clean,
      },
      draftFiles.value,
    );
    if (view.value?.id !== id) return;
    view.value = value;
    actionOpen.value = false;
    draftFiles.value = [];
    emit('updated', value);
    void loadFiles();
    if (
      !props.embedded &&
      (value.status === 'LINKED' || value.record.status === 'LINKED') &&
      value.type === 'PURCHASE_PAYMENT'
    ) {
      await router.replace({
        path: '/caiwu/platform-procurement-payments',
        query: { financeId: value.id },
      });
    } else if (
      !props.embedded &&
      (value.status === 'LINKED' || value.record.status === 'LINKED') &&
      value.contractId
    ) {
      await router.replace({
        query: {
          ...withoutDetailQuery(route.query),
          contractId: value.contractId,
          documentId: value.record.id,
        },
      });
    }
    message.success('单据已更新');
  } catch (error) {
    actionError.value = errorText(error);
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <FdmResizableDrawer
    resize-key="business-document"
    :open="open"
    :title="title"
    :width="1140"
    :closable="!childOpen"
    :mask-closable="!childOpen"
    :keyboard="!childOpen"
    @close="close"
  >
    <Spin :spinning="loading">
      <Space direction="vertical" size="middle" style="width: 100%">
        <Alert v-if="pageError" type="error" show-icon :message="pageError" />
        <template v-if="view">
          <AiCheckPanel
            v-if="open && aiCheckType"
            :doc-type="aiCheckType"
            :doc-id="view.id"
            :revision="view.version"
            default-collapsed
          />
          <Space wrap>
            <DocumentPrintButton
              v-if="printTarget"
              :target="printTarget"
              :disabled="childOpen"
            />
            <Button
              v-for="action in actions"
              :key="action"
              :disabled="
                saving || Boolean(businessDocumentActionDisabled(view, action))
              "
              :title="businessDocumentActionDisabled(view, action)"
              @click="openAction(action)"
            >
              {{ businessDocumentActionTitle(action) }}
</Button><Button :disabled="childOpen" @click="load">刷新</Button>
          </Space>
          <Card size="small" title="单据概要">
            <Descriptions :column="3" size="small">
              <Descriptions.Item
                :label="purchaseTitle ? '采购主题' : '单据主题'"
              >
                {{ purchaseTitle ?? subjectOf(view, '未填写') }}
              </Descriptions.Item>
              <Descriptions.Item label="当前状态">
                <Tag>{{ label(record?.status) }}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="公司">
                {{
                  directory?.companies.find(
                    (item) => item.companyId === view?.companyId,
                  )?.companyName ||
                  view.companyName ||
                  '待补齐'
                }}
              </Descriptions.Item>
              <Descriptions.Item label="金额">
                {{ money(view.amount ?? record?.amount, '', '未注明') }}
                {{ view.currency || record?.currency || '（币种待补齐）' }}
              </Descriptions.Item>
              <Descriptions.Item label="关联合同">
                <RelatedLink :target="contractTarget(view.contractId)">
                  {{
                    contractReferenceText(
                      view.contractCode,
                      view.contractName,
                      view.contractId,
                    )
                  }}
                </RelatedLink>
              </Descriptions.Item>
              <Descriptions.Item
                v-if="record?.sourceBookAmount != null"
                label="原账面金额"
              >
                {{
                  nativeMoney(
                    record.sourceBookAmount,
                    record.sourceBookCurrency,
                  )
                }}
              </Descriptions.Item>
              <Descriptions.Item label="客户">
                <RelatedLink
                  :target="
                    entityTarget(
                      'customer',
                      view.customerId ?? record?.customerId,
                    )
                  "
                >
                  {{ view.customerName || record?.customerName || '未注明' }}
                </RelatedLink>
              </Descriptions.Item>
              <Descriptions.Item label="供应商">
                <RelatedLink
                  :target="
                    entityTarget(
                      'supplier',
                      view.supplierId ?? record?.supplierId,
                    )
                  "
                >
                  {{ view.supplierName || record?.supplierName || '未注明' }}
                </RelatedLink>
              </Descriptions.Item>
              <Descriptions.Item
                v-if="record?.invoiceNumber || record?.invoiceNo"
                label="发票号码"
              >
                {{ record.invoiceNumber || record.invoiceNo }}
              </Descriptions.Item>
            </Descriptions>
          </Card>
          <MigrationSource
            :native-source="{ kind: 'BUSINESS_DOCUMENT', nativeId: view.id }"
            :migration="view.migration"
            :block-reasons="view.blockReasons"
          />
          <Card v-if="lines.length" size="small">
            <LineTable
              table="business-document"
              :columns="lineColumns"
              :data-source="lines"
              :pagination="{ pageSize: 20 }"
            >
              <template #bodyCell="{ column, record: line }">
                <RelatedLink
                  v-if="column.key === 'product'"
                  :target="entityTarget('product', line.skuId)"
                >
                  {{
                    line.skuName ||
                    line.productName ||
                    line.name ||
                    '待关联产品'
                  }}
                </RelatedLink>
                <span v-else-if="column.key === 'specification'">{{
                  line.specification ||
                  line.specificationSnapshot?.specification ||
                  '未注明'
                }}</span>
              </template>
            </LineTable>
          </Card>
          <Card
            v-if="rows(record?.arrivals).length"
            size="small"
            title="到货记录"
          >
            <RecordTable
              :data="rows(record?.arrivals)"
              :columns="[
                { key: 'quantity', title: '到货数量' },
                { key: 'acceptedQuantity', title: '合格数量' },
                { key: 'batchNo', title: '批次' },
                { key: 'evidenceRef', title: '凭证' },
                { key: 'occurredAt', title: '登记时间' },
              ]"
            />
          </Card>
          <Card v-if="view.history?.length" title="办理记录" size="small">
            <RecordTable
              :data="
                view.history.map((entry, index) => ({
                  ...entry,
                  id: entry.id ?? String(index),
                  action:
                    businessDocumentActionTitle(String(entry.action)) ??
                    label(entry.action),
                }))
              "
              :columns="[
                { key: 'action', title: '操作' },
                { key: 'reason', title: '原因 / 依据' },
                { key: 'actorId', title: '操作人' },
                { key: 'occurredAt', title: '时间' },
              ]"
            />
          </Card>
          <Card title="单据附件" size="small">
            <Alert v-if="fileError" type="error" :message="fileError" /><Button
              v-if="!readOnly && attachments?.canUpload"
              :disabled="saving || !attachments.enabled"
              @click="fileInput?.click()"
              @paste="pasteFile"
            >
              上传附件
            </Button>
            <span
              v-if="!readOnly && attachments?.canUpload && attachments.enabled"
              :tabindex="saving ? undefined : 0"
              class="ml-2 text-muted-foreground text-xs"
              @paste="pasteFile"
            >
              {{ FILE_PASTE_HINT }}
            </span>
            <input ref="fileInput" type="file" hidden @change="chooseFile" />
            <Table
              :data-source="attachments?.items ?? []"
              row-key="id"
              size="small"
              :columns="[
                { title: '文件', key: 'name', ellipsis: true },
                { title: '大小', key: 'size', width: 90 },
                { title: '操作', key: 'action', width: 74 },
              ]"
            >
              <template #bodyCell="{ column, record: file }">
                <Button
                  v-if="column.key === 'name'"
                  type="link"
                  class="!h-auto max-w-full truncate !p-0 text-left"
                  :disabled="saving"
                  :title="file.name"
                  @click.stop="
                    transfer(file as BusinessDocumentFile, 'preview')
                  "
                >
                  {{ file.name }}
                </Button>
                <span v-else-if="column.key === 'size'">
                  {{ attachmentSize(Number(file.size)) }}
                </span>
                <AttachmentActions
                  v-else-if="column.key === 'action' && view"
                  :name="file.name"
                  :context-key="view.id"
                  :disabled="saving"
                  :download="
                    () => transfer(file as BusinessDocumentFile, 'download')
                  "
                  :preview="
                    filePreviewKind(file.name)
                      ? () => transfer(file as BusinessDocumentFile, 'preview')
                      : undefined
                  "
                  :rename="
                    !readOnly && attachments?.canUpload
                      ? () => startRename(file as BusinessDocumentFile)
                      : undefined
                  "
                  :remove="
                    !readOnly && file.canDelete
                      ? () => removeUploadedFile(file as BusinessDocumentFile)
                      : undefined
                  "
                />
              </template>
            </Table>
          </Card>
        </template>
      </Space>
    </Spin>
  </FdmResizableDrawer>
  <AttachmentPreview ref="preview" @download="downloadBlob" />
  <RenameFileDialog
    v-model:open="renameOpen"
    :name="renaming?.name"
    :save="saveRename"
  />
  <ContractPicker
    :open="pickerOpen && open"
    @close="pickerOpen = false"
    @select="chooseContract"
  />
  <ActionDialog
    :open="actionOpen && open"
    :definition="definition"
    :saving="saving"
    :error="actionError"
    :evidence-ready="draftFiles.length > 0"
    @close="closeAction"
    @submit="submit"
  >
    <template #context>
      <Alert
        v-if="selectedContract"
        type="info"
        :message="`将关联 ${contractLabel(selectedContract)}，请逐项核对对应产品。`"
      />
</template><template #attachments>
      <CreationAttachments
        v-if="supportsAttachments"
        v-model:files="draftFiles"
        :disabled="saving"
      />
    </template>
  </ActionDialog>
</template>
