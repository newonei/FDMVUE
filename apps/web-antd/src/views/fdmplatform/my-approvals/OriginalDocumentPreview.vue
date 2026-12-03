<script setup lang="ts">
import type { PurchaseRequestApprovalDocument } from '#/api/fdmplatform/document-approval';
import type { MyApprovalRow } from '#/api/fdmplatform/my-approvals';

import { onBeforeUnmount, ref, shallowRef, watch } from 'vue';

import { downloadFileFromBlobPart } from '@vben/utils';

import { Alert, Button, message, Popconfirm, Spin } from 'ant-design-vue';

import {
  downloadInvoiceApprovalFile,
  downloadPurchaseRequestApprovalFile,
  downloadReceiptApprovalFile,
  downloadRefundApprovalFile,
  getInvoiceApprovalDocument,
  getInvoiceApprovalFiles,
  getPurchaseRequestApprovalDocument,
  getPurchaseRequestApprovalFiles,
  getReceiptApprovalDocument,
  getReceiptApprovalFiles,
  getRefundApprovalDocument,
  getRefundApprovalFiles,
  getWarehouseApprovalDocument,
} from '#/api/fdmplatform/document-approval';
import { withdrawWarehouseApprovalRequest } from '#/api/fdmplatform/warehouse';

import FilePreviewButton from '../components/FilePreviewButton.vue';
import {
  errorText,
  invoiceStatusLabel,
  label,
  money,
  receiptStatusLabel,
} from '../data';
import { formatTemporalField } from '../date-display';
import {
  requestApprovalLabel,
  requestHistoricalLabel,
} from '../purchase/request-approval';

const props = defineProps<{
  target: Partial<Pick<MyApprovalRow, 'docType'>> &
    Pick<MyApprovalRow, 'approvalId' | 'id'>;
}>();
const emit = defineEmits<{ updated: [] }>();

interface PreviewFile {
  key: string;
  name: string;
  read: () => Promise<Blob>;
}

interface PreviewDocument {
  canWithdraw?: boolean;
  fields: [string, unknown][];
  items?: PurchaseRequestApprovalDocument['items'];
  currency?: string;
  readFiles?: () => Promise<PreviewFile[]>;
}

const preview = shallowRef<PreviewDocument>();
const files = shallowRef<PreviewFile[]>([]);
const loading = ref(false);
const loadingFiles = ref(false);
const loadError = ref('');
const fileError = ref('');
const downloadError = ref('');
const downloading = ref('');
const withdrawError = ref('');
const withdrawing = ref(false);
let sequence = 0;

function display(value: unknown) {
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' && value.trim() ? value : '—';
}

async function readDocument({
  approvalId,
  docType,
  id,
}: typeof props.target): Promise<PreviewDocument> {
  if (docType === 'STOCK_IN' || docType === 'STOCK_OUT') {
    const document = await getWarehouseApprovalDocument(approvalId);
    if (document.id !== id || document.docType !== docType)
      throw new Error('仓储原单与审批记录不匹配');
    const statuses = {
      PENDING_APPROVAL: '审批中',
      POSTED: '已过账',
      REJECTED: '审批驳回',
      WITHDRAWN: '审批已撤回',
    };
    return {
      canWithdraw:
        document.status === 'PENDING_APPROVAL' && document.canWithdraw === true,
      fields: [
        ['单据编号', document.code],
        ['单据名称', document.title],
        ['单据状态', statuses[document.status]],
        ['仓库', document.warehouseName],
        ['来源', label(document.source)],
        ['业务日期', formatTemporalField('date', document.date)],
        ['金额', money(document.amount, document.currency, '—')],
        ['单据摘要', document.summary],
        ['审批说明', document.approvalRemark],
      ],
    };
  }
  if (docType === 'SALES_INVOICE') {
    const invoice = await getInvoiceApprovalDocument(approvalId);
    if (invoice.id !== id) throw new Error('开票原单与审批记录不匹配');
    return {
      fields: [
        ['开票单号', invoice.docNo],
        ['发票号码', invoice.invoiceNumber],
        ['关联合同', invoice.contractName || invoice.contractCode],
        ['客户', invoice.customerName],
        ['开票主体', invoice.issuerName],
        ['开票状态', invoiceStatusLabel(invoice.status)],
        ['发票类型', label(invoice.type)],
        ['票据类型', label(invoice.ticketKind)],
        ['开票内容', invoice.content],
        ['开票金额', money(invoice.amount, invoice.currency, '—')],
        ['税额', money(invoice.taxAmount, invoice.currency, '—')],
        ['开票日期', formatTemporalField('issuedAt', invoice.issuedAt)],
        ['备注', invoice.remark],
        ['审批说明', invoice.approvalRemark],
      ],
      async readFiles() {
        const { items } = await getInvoiceApprovalFiles(approvalId);
        return items.map(({ id, name }) => ({
          key: id,
          name,
          read: () => downloadInvoiceApprovalFile(approvalId, id),
        }));
      },
    };
  }
  if (docType === 'PURCHASE_REQUEST') {
    const request = await getPurchaseRequestApprovalDocument(approvalId);
    if (request.id !== id) throw new Error('采购申请原单与审批记录不匹配');
    const status =
      requestHistoricalLabel(request.historicalApproval) ??
      requestApprovalLabel(request.status) ??
      label(request.status);
    const fields: PreviewDocument['fields'] = [
      ['采购申请单号', request.docNo],
      ['申请主题', request.name],
      ['关联合同', request.contractName || request.contractCode],
      ['客户', request.customerName],
      ['申请状态', status],
      ['审批参考金额', money(request.amount, request.currency, '—')],
      ['申请说明', request.remark],
    ];
    if (request.historicalApproval)
      fields.push([
        '办理说明',
        '审批结果保留于历史档案，采购派单和转采购单入口仍禁用。',
      ]);
    return {
      fields,
      items: request.items,
      currency: request.currency,
      async readFiles() {
        const { items } = await getPurchaseRequestApprovalFiles(approvalId);
        return items.map(({ id, name }) => ({
          key: id,
          name,
          read: () => downloadPurchaseRequestApprovalFile(approvalId, id),
        }));
      },
    };
  }
  if (docType === 'CUSTOMER_REFUND') {
    const refund = await getRefundApprovalDocument(approvalId);
    if (refund.id !== id) throw new Error('退款原单与审批记录不匹配');
    return {
      fields: [
        ['退款单号', refund.docNo],
        ['关联合同', refund.contractName || refund.contractCode],
        ['客户', refund.customerName],
        ['单据状态', receiptStatusLabel(refund.status)],
        ['退款金额', money(refund.amount, refund.currency, '—')],
        ['原回款日期', formatTemporalField('receivedAt', refund.receivedAt)],
        [
          '退款日期',
          formatTemporalField('cashMovementDate', refund.cashMovementDate),
        ],
        ['退款原因', refund.reason],
        ['审批说明', refund.approvalRemark],
      ],
      async readFiles() {
        const { items } = await getRefundApprovalFiles(approvalId);
        return items.map(({ id, name }) => ({
          key: id,
          name,
          read: () => downloadRefundApprovalFile(approvalId, id),
        }));
      },
    };
  }
  const receipt = await getReceiptApprovalDocument(approvalId);
  if (receipt.id !== id) throw new Error('回款原单与审批记录不匹配');
  return {
    fields: [
      ['回款单号', receipt.docNo],
      ['关联合同', receipt.contractName || receipt.contractCode],
      ['客户', receipt.customerName],
      ['单据状态', receiptStatusLabel(receipt.status)],
      ['回款金额', money(receipt.amount, receipt.currency, '—')],
      ['折人民币', money(receipt.rmbAmount, 'CNY', '—')],
      ['到账日期', formatTemporalField('receivedAt', receipt.receivedAt)],
      ['到款方式', receipt.paymentMethod],
      ['收款账户', receipt.accountRef],
      ['实际到账账户', receipt.actualAccountName],
    ],
    async readFiles() {
      const { items } = await getReceiptApprovalFiles(approvalId);
      return items.map(({ id, name }) => ({
        key: id,
        name,
        read: () => downloadReceiptApprovalFile(approvalId, id),
      }));
    },
  };
}

async function loadFiles() {
  const document = preview.value;
  if (!document?.readFiles || loadingFiles.value) return;
  const run = sequence;
  loadingFiles.value = true;
  fileError.value = '';
  try {
    const result = await document.readFiles();
    if (run === sequence) files.value = result;
  } catch (error) {
    if (run === sequence) fileError.value = errorText(error);
  } finally {
    if (run === sequence) loadingFiles.value = false;
  }
}

async function load() {
  const run = ++sequence;
  preview.value = undefined;
  files.value = [];
  loading.value = true;
  loadingFiles.value = false;
  loadError.value = '';
  fileError.value = '';
  downloadError.value = '';
  downloading.value = '';
  withdrawError.value = '';
  withdrawing.value = false;
  try {
    const result = await readDocument(props.target);
    if (run === sequence) {
      preview.value = result;
      void loadFiles();
    }
  } catch (error) {
    if (run === sequence) loadError.value = errorText(error);
  } finally {
    if (run === sequence) loading.value = false;
  }
}

async function withdraw() {
  if (!preview.value?.canWithdraw || withdrawing.value) return;
  const run = sequence;
  withdrawing.value = true;
  withdrawError.value = '';
  try {
    await withdrawWarehouseApprovalRequest(props.target.id);
    if (run !== sequence) return;
    message.success('仓储审批已撤回');
    emit('updated');
    await load();
  } catch (error) {
    if (run === sequence) withdrawError.value = errorText(error);
  } finally {
    if (run === sequence) withdrawing.value = false;
  }
}

async function download(file: PreviewFile) {
  if (downloading.value) return;
  const run = sequence;
  downloading.value = file.key;
  downloadError.value = '';
  try {
    const blob = await file.read();
    if (run === sequence)
      downloadFileFromBlobPart({ fileName: file.name, source: blob });
  } catch (error) {
    if (run === sequence) downloadError.value = errorText(error);
  } finally {
    if (run === sequence) downloading.value = '';
  }
}

watch(() => props.target.approvalId, load, { immediate: true });
onBeforeUnmount(() => sequence++);
</script>

<template>
  <section class="source-preview" aria-label="原单预览">
    <div v-if="loading" class="source-loading" role="status">
      <Spin size="small" /> 正在读取原单
    </div>
    <Alert
      v-else-if="loadError"
      :description="loadError"
      message="暂时无法查看原单"
      show-icon
      type="warning"
    >
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>
    <template v-else-if="preview">
      <Alert
        v-if="withdrawError"
        :message="withdrawError"
        show-icon
        type="error"
      />
      <div v-if="preview.canWithdraw">
        <Popconfirm
          title="确认撤回这笔仓储审批？"
          ok-text="确认撤回"
          cancel-text="取消"
          @confirm="withdraw"
        >
          <Button :loading="withdrawing" danger>撤回审批</Button>
        </Popconfirm>
      </div>
      <dl class="source-fields">
        <div v-for="[name, value] in preview.fields" :key="name">
          <dt>{{ name }}</dt>
          <dd>{{ display(value) }}</dd>
        </div>
      </dl>

      <section
        v-if="preview.items?.length"
        class="source-section"
        aria-label="采购申请明细"
      >
        <h3>采购申请明细</h3>
        <div class="source-table-scroll">
          <table class="source-table">
            <thead>
              <tr>
                <th scope="col">产品</th>
                <th scope="col">规格</th>
                <th scope="col">数量</th>
                <th scope="col">预计单价</th>
                <th scope="col">期望到货日</th>
                <th scope="col">备注</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in preview.items" :key="item.id">
                <td>
                  {{
                    display(
                      [item.skuName, item.skuCode].filter(Boolean).join(' · '),
                    )
                  }}
                </td>
                <td>{{ display(item.specification || item.model) }}</td>
                <td>{{ display(item.quantity) }} {{ item.unit }}</td>
                <td>{{ money(item.unitPrice, preview.currency, '—') }}</td>
                <td>
                  {{
                    display(
                      formatTemporalField('requiredDate', item.requiredDate),
                    )
                  }}
                </td>
                <td>{{ display(item.remark) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section
        v-if="preview.readFiles"
        class="source-section"
        aria-label="原单附件"
      >
        <h3>原单附件</h3>
        <div v-if="loadingFiles" class="source-loading" role="status">
          <Spin size="small" /> 正在读取附件
        </div>
        <Alert
          v-else-if="fileError"
          :message="fileError"
          show-icon
          type="warning"
        >
          <template #action>
            <Button size="small" @click="loadFiles">重试</Button>
          </template>
        </Alert>
        <p v-else-if="!files.length" class="source-muted">暂无附件</p>
        <Alert
          v-if="downloadError"
          :message="downloadError"
          show-icon
          type="error"
        />
        <ul v-if="files.length" class="source-files">
          <li v-for="file in files" :key="file.key">
            <FilePreviewButton
              :load="file.read"
              :name="file.name"
              show-name
              size="small"
            />
            <div>
              <Button
                :disabled="!!downloading && downloading !== file.key"
                :loading="downloading === file.key"
                size="small"
                type="link"
                @click="download(file)"
              >
                下载
              </Button>
            </div>
          </li>
        </ul>
      </section>
    </template>
  </section>
</template>

<style scoped>
.source-preview,
.source-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.source-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
  gap: 12px;
  margin: 0;
}

.source-table-scroll {
  overflow: auto;
}

.source-table {
  width: 100%;
  min-width: 640px;
  border-collapse: collapse;
}

.source-table th,
.source-table td {
  padding: 6px 8px;
  text-align: left;
  border-bottom: 1px solid hsl(var(--border));
}

.source-fields > div {
  min-width: 0;
  padding: 10px 12px;
  background: hsl(var(--muted));
  border-radius: 8px;
}

.source-fields dt,
.source-muted {
  color: hsl(var(--muted-foreground));
}

.source-fields dt {
  font-size: 12px;
}

.source-fields dd {
  margin: 4px 0 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.source-section h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.source-files {
  padding: 0;
  margin: 0;
  list-style: none;
}

.source-files li,
.source-loading {
  display: flex;
  gap: 8px;
  align-items: center;
}

.source-files li {
  flex-wrap: wrap;
  justify-content: space-between;
  padding: 8px 0;
  overflow-wrap: anywhere;
  border-bottom: 1px solid hsl(var(--border));
}
</style>
