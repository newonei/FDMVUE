<script setup lang="ts">
import type { MyApprovalRow } from '#/api/fdmplatform/my-approvals';
import type { ProcurementFinanceRecord } from '#/api/fdmplatform/procurement-finance';

import { onBeforeUnmount, ref, shallowRef, watch } from 'vue';

import { downloadFileFromBlobPart } from '@vben/utils';

import { Alert, Button, Empty, Spin } from 'ant-design-vue';

import {
  downloadAttachment,
  getAttachments,
  getContract,
} from '#/api/fdmplatform';
import {
  downloadBusinessDocumentFile,
  getBusinessDocumentFiles,
} from '#/api/fdmplatform/business-documents';
import {
  downloadReceiptApprovalFile,
  getReceiptApprovalDocument,
  getReceiptApprovalFiles,
} from '#/api/fdmplatform/document-approval';
import {
  downloadProcurementFile,
  getProcurementOrder,
} from '#/api/fdmplatform/procurement';
import {
  downloadProcurementFinanceFile,
  getProcurementFinance,
  getProcurementFinanceFiles,
} from '#/api/fdmplatform/procurement-finance';

import FilePreviewButton from '../components/FilePreviewButton.vue';
import {
  errorText,
  expenseCategoryLabel,
  label,
  money,
  receiptStatusLabel,
  rows,
} from '../data';
import { formatTemporalField } from '../date-display';
import {
  expenseStatus,
  financeRecordStatus,
  procurementLineValue,
  procurementOrderAmount,
  procurementUnitPrice,
} from '../finance/procurement/model';

const props = defineProps<{ target: MyApprovalRow }>();

interface PreviewFile {
  key: string;
  name: string;
  read: () => Promise<Blob>;
}

interface PreviewDocument {
  fields: [string, unknown][];
  readFiles: () => Promise<PreviewFile[]>;
  lines?: { columns: string[]; title: string; values: unknown[][] };
}

const preview = shallowRef<PreviewDocument>();
const files = shallowRef<PreviewFile[]>([]);
const loading = ref(false);
const loadingFiles = ref(false);
const loadError = ref('');
const fileError = ref('');
const downloadError = ref('');
const downloading = ref('');
let sequence = 0;

const productColumns = ['产品名称', '产品编号', '规格', '数量', '单价'];

function display(value: unknown) {
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' && value.trim() ? value : '—';
}

function fileLinks(
  entries: { id: string; name: string }[],
  source: string,
  read: (id: string) => Promise<Blob>,
): PreviewFile[] {
  return entries.map(({ id, name }) => ({
    key: `${source}-${id}`,
    name,
    read: () => read(id),
  }));
}

function financePreview(record: ProcurementFinanceRecord): PreviewDocument {
  const expense = record.type === 'REIMBURSEMENT';
  const fields: PreviewDocument['fields'] = [
    ['单号', record.code],
    ['单据状态', expense ? expenseStatus(record) : financeRecordStatus(record)],
    [
      expense ? '报销金额' : '付款金额',
      money(record.amount, record.currency, '—'),
    ],
    ['关联合同', record.contractInternalOrderNo || record.contractCode],
  ];
  if (expense) {
    fields.push(['报销主体', record.expenseEntitySnapshot?.name]);
  } else {
    fields.push(
      ['关联采购单', record.orderSubject || record.orderCode],
      ['供应商', record.supplierName],
      ['付款主体', record.payerSnapshot?.name],
      ['收款方', record.payeeName],
      ['付款方式', record.paymentMethod],
      ['付款日期', formatTemporalField('paidAt', record.paidAt)],
    );
  }
  fields.push(['备注', record.remark]);

  return {
    fields,
    ...(expense && {
      lines: {
        columns: ['费用类别', '费用日期', '金额', '用途说明'],
        title: '费用明细',
        values: rows(record.expenses).map((item) => [
          expenseCategoryLabel(item.category),
          formatTemporalField('expenseDate', item.expenseDate),
          money(item.amount, record.currency, '—'),
          item.remark,
        ]),
      },
    }),
    async readFiles() {
      const { items } = await getProcurementFinanceFiles(record.id);
      const source = record.sourceAttachmentDocumentId;
      return [
        ...fileLinks(items, 'finance', (id) =>
          downloadProcurementFinanceFile(record.id, id),
        ),
        ...(source
          ? fileLinks(record.sourceAttachments ?? [], 'source', (id) =>
              downloadBusinessDocumentFile(source, id),
            )
          : []),
      ];
    },
  };
}

async function readDocument(target: MyApprovalRow): Promise<PreviewDocument> {
  const { docType, id } = target;
  if (docType === 'CUSTOMER_RECEIPT') {
    const { approvalId } = target;
    const receipt = await getReceiptApprovalDocument(approvalId);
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
        return fileLinks(items, 'receipt', (fileId) =>
          downloadReceiptApprovalFile(approvalId, fileId),
        );
      },
    };
  }
  if (docType === 'SALES_CONTRACT') {
    const contract = await getContract(id);
    if (!contract?.id) throw new Error('未找到对应合同订单');
    return {
      fields: [
        ['合同编号', contract.code],
        ['内部单号', contract.name],
        ['客户', contract.customerName],
        ['签约主体', contract.companyName],
        ['单据状态', label(contract.status)],
        ['合同金额', money(contract.amount, contract.currency, '—')],
        ['签单日期', formatTemporalField('signedDate', contract.signedDate)],
        ['付款条件', contract.paymentTerms],
        ['备注', contract.remark],
      ],
      lines: {
        columns: [...productColumns, '要求交期', '备注'],
        title: '产品明细',
        values: (contract.items ?? []).map((item) => [
          item.skuName,
          item.skuCode,
          item.specification,
          [item.quantity ?? '—', item.unit].filter(Boolean).join(' '),
          money(item.unitPrice, contract.currency, '—'),
          formatTemporalField('requiredDate', item.requiredDate),
          item.remark,
        ]),
      },
      async readFiles() {
        const { items } = await getAttachments(id);
        return fileLinks(items, 'contract', (fileId) =>
          downloadAttachment(id, fileId),
        );
      },
    };
  }
  if (docType === 'PURCHASE_ORDER') {
    const contractId = target.contractId || 'standalone';
    const value = await getProcurementOrder(contractId, id);
    if (!value?.id) throw new Error('未找到对应采购单');
    const { details, order } = value;
    const currency =
      typeof order.currency === 'string' ? order.currency : 'CNY';
    const lines = rows(order.lines);
    const amount =
      lines.length > 0
        ? procurementOrderAmount(lines, currency, order.additionalAmount)
        : order.amount;
    return {
      fields: [
        ['采购单号', order.code],
        ['采购主题', details.subject || order.name],
        ['供应商', order.supplierName],
        ['单据状态', label(order.status)],
        ['关联合同', value.contractName || value.contractCode],
        ['采购单金额', money(amount, currency, '—')],
        ['采购日期', details.purchaseDate],
        ['交付日期', formatTemporalField('deliveryDate', details.deliveryDate)],
        ['交货地址', details.deliveryAddress],
        ['订单备注', details.orderRemark || details.remark],
      ],
      lines: {
        columns: [...productColumns, '有效金额'],
        title: '采购明细',
        values: lines.map((line) => {
          const item = (line.specificationSnapshot ?? line) as Record<
            string,
            unknown
          >;
          return [
            item.skuName,
            item.skuCode,
            item.specification,
            [line.quantity ?? '—', item.unit].filter(Boolean).join(' '),
            procurementUnitPrice(line.unitPrice),
            money(procurementLineValue(line, currency), currency, '—'),
          ];
        }),
      },
      async readFiles() {
        const orderFiles = fileLinks(
          value.files ?? value.exports ?? [],
          'order',
          (fileId) => downloadProcurementFile(contractId, id, fileId),
        );
        if (contractId === 'standalone') {
          const { items } = await getBusinessDocumentFiles(id);
          return [
            ...orderFiles,
            ...fileLinks(items, 'standalone', (fileId) =>
              downloadBusinessDocumentFile(id, fileId),
            ),
          ];
        }
        const { items } = await getAttachments(contractId, {
          targetKind: 'purchaseOrders',
          targetId: id,
        });
        return [
          ...orderFiles,
          ...fileLinks(items, 'contract', (fileId) =>
            downloadAttachment(contractId, fileId),
          ),
        ];
      },
    };
  }
  const record = await getProcurementFinance(id);
  if (!record?.id || record.type !== docType)
    throw new Error('未找到对应财务单据');
  return financePreview(record);
}

async function loadFiles() {
  const document = preview.value;
  if (!document || loadingFiles.value) return;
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
      <dl class="source-fields">
        <div v-for="[name, value] in preview.fields" :key="name">
          <dt>{{ name }}</dt>
          <dd>{{ display(value) }}</dd>
        </div>
      </dl>

      <section v-if="preview.lines" class="source-section">
        <h3>{{ preview.lines.title }}</h3>
        <div v-if="preview.lines.values.length" class="source-table-wrap">
          <table>
            <thead>
              <tr>
                <th
                  v-for="column in preview.lines.columns"
                  :key="column"
                  scope="col"
                >
                  {{ column }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(line, index) in preview.lines.values" :key="index">
                <td v-for="(value, column) in line" :key="column">
                  {{ display(value) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <Empty
          v-else
          description="暂无明细"
          :image="Empty.PRESENTED_IMAGE_SIMPLE"
        />
      </section>

      <section class="source-section" aria-label="原单附件">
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
            <span>{{ file.name }}</span>
            <div>
              <FilePreviewButton
                :load="file.read"
                :name="file.name"
                size="small"
              />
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

.source-table-wrap {
  overflow: auto;
  border: 1px solid hsl(var(--border));
  border-radius: 8px;
}

.source-table-wrap table {
  width: 100%;
  min-width: 520px;
  border-collapse: collapse;
}

.source-table-wrap th,
.source-table-wrap td {
  padding: 9px 12px;
  text-align: start;
  overflow-wrap: anywhere;
}

.source-table-wrap th {
  background: hsl(var(--muted));
}

.source-table-wrap td {
  border-top: 1px solid hsl(var(--border));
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
