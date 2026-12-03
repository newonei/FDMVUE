<script setup lang="ts">
import type { ReimbursementLine } from './reimbursement-form';

import type {
  ExpenseContext,
  ExpenseSourceRow,
} from '#/api/fdmplatform/expense';
import type {
  ProcurementFinanceFile,
  ProcurementFinanceRecord,
  ProcurementFinanceType,
} from '#/api/fdmplatform/procurement-finance';

import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';

import { formatDate } from '@vben/utils';

import {
  Alert,
  Button,
  Form,
  Input,
  InputNumber,
  Select,
  Tag,
  Textarea,
} from 'ant-design-vue';

import { newIdempotencyKey } from '#/api/fdmplatform';
import { getExpenseContext, getExpenseSource } from '#/api/fdmplatform/expense';
import { downloadProcurementFinanceFile } from '#/api/fdmplatform/procurement-finance';
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_FORMAT_TEXT,
  ATTACHMENT_LIMIT_TEXT,
  attachmentSize,
  submissionFilesError,
} from '#/api/fdmplatform/submission-files';
import {
  FILE_PASTE_HINT,
  takePastedFiles,
} from '#/components/upload/clipboard-files';

import FilePreviewButton from '../../../components/FilePreviewButton.vue';
import { errorText, expenseCategories } from '../../../data';
import { documentLabel } from '../../../document-label';
import { currencyOptions } from '../../../products/model';
import { downloadBlob } from '../../../purchase/manage/model';
import { reimbursementGroupLabels } from '../reimbursements/groups';
import ExpenseSourcePicker from './ExpenseSourcePicker.vue';
import {
  copyReimbursementLine,
  localDate,
  reimbursementDraft,
  reimbursementFiles,
  reimbursementLine,
  reimbursementPayload,
  reimbursementTotal,
  validateReimbursement,
} from './reimbursement-form';

const props = defineProps<{
  context?: Record<string, unknown>;
  files: ProcurementFinanceFile[];
  pendingFilesCount?: number;
  record?: ProcurementFinanceRecord;
  saving: boolean;
  type?: ProcurementFinanceType;
}>();
const emit = defineEmits<{
  pendingFiles: [files: File[]];
  save: [payload: Record<string, unknown>];
  submit: [payload: Record<string, unknown>];
}>();
const root = ref<HTMLElement>();
const section = ref<'expenses' | 'payment'>('expenses');
const lineDetail = ref<{ key: string; kind: 'source' | 'voucher' }>();
const form = reactive(reimbursementDraft({}, newIdempotencyKey));
const me = ref<ExpenseContext>();
const reimbursementGroup = computed(() =>
  props.record
    ? (props.record.reimbursementGroup ?? 'GENERAL')
    : me.value?.reimbursementGroup,
);
const requiresContract = computed(
  () => reimbursementGroup.value === 'CONTRACT',
);
const pageError = ref('');
const lookupError = ref('');
const loadingOptions = ref(false);
const errorField = ref('');
const baseline = ref('');
const pickerKey = ref('');
const pickerType = ref<'CONTRACT' | 'ORDER'>('CONTRACT');
const pickerOpen = ref(false);
const sourceLabels = reactive<Record<string, string>>({});
const productChoices = reactive<
  Record<string, { label: string; value: string }[]>
>({});
const total = computed(() => reimbursementTotal(form));
const categoryOptions = expenseCategories.filter(
  ({ value }) => value !== 'PURCHASE',
);
const pending = computed(() => reimbursementFiles(form));
const attachmentCount = computed(() =>
  form.expenses.reduce((count, line) => count + voucherCount(line), 0),
);
const filesById = computed(
  () => new Map(props.files.map((file) => [file.id, file])),
);
const applicant = computed(() =>
  props.record
    ? String(props.record.applicantName ?? `用户 #${props.record.createdBy}`)
    : (me.value?.userName ?? '当前账号'),
);
const applicantDept = computed(() =>
  props.record
    ? String(props.record.applicantDeptName ?? '')
    : (me.value?.departmentName ?? ''),
);
const applicationDate = computed(() =>
  formatDate(props.record?.createdAt ?? localDate()),
);
function pendingFileKey(file: File) {
  return JSON.stringify([file.name, file.size, file.lastModified, file.type]);
}
function fingerprint() {
  return JSON.stringify({
    payload: payload(),
    files: pending.value.map(pendingFileKey),
  });
}
function payload() {
  return reimbursementPayload(form);
}
function pendingAttachments() {
  return [...pending.value];
}
function isDirty() {
  return fingerprint() !== baseline.value;
}
function markSaved() {
  baseline.value = fingerprint();
}
function sourceKey(line: ReimbursementLine) {
  return line.orderId
    ? `order:${line.contractId}:${line.orderId}`
    : `contract:${line.contractId}`;
}
function sourceLabel(line: ReimbursementLine) {
  return sourceLabels[sourceKey(line)] || '已关联单据';
}
function voucherCount(line: ReimbursementLine) {
  return line.evidenceRefs.length + line.pendingFiles.length;
}
function showsDetail(line: ReimbursementLine, kind: 'source' | 'voucher') {
  return (
    lineDetail.value?.key === line.localKey && lineDetail.value.kind === kind
  );
}
function detailId(line: ReimbursementLine, kind: 'source' | 'voucher') {
  return `expense-${line.localKey}-${kind}`;
}
async function toggleDetail(
  line: ReimbursementLine,
  kind: 'source' | 'voucher',
) {
  if (showsDetail(line, kind)) {
    lineDetail.value = undefined;
    return;
  }
  lineDetail.value = { key: line.localKey, kind };
  await nextTick();
  document
    .querySelector(`#${CSS.escape(detailId(line, kind))}`)
    ?.scrollIntoView({ block: 'nearest' });
}
function productOptions(line: ReimbursementLine) {
  return productChoices[sourceKey(line)] ?? [];
}
async function loadSource(line: ReimbursementLine) {
  if (!line.contractId) return;
  const key = sourceKey(line);
  if (productChoices[key]) return;
  try {
    const source = await getExpenseSource(line.contractId, line.orderId);
    sourceLabels[key] = documentLabel(
      { name: source.label },
      line.orderId ? '已关联采购单' : '已关联合同',
    );
    productChoices[key] = source.products;
  } catch (error) {
    pageError.value = errorText(error);
  }
}
/** 新单带出申请人和上次的收款信息，大多数人不用再填。 */
function applyPayeeDefaults() {
  if (props.record || !me.value) return;
  const wasClean = !isDirty();
  form.advanceUserName ||= me.value.userName;
  form.payeeName ||= me.value.lastPayee?.payeeName || me.value.userName;
  form.payeeAccount ||= me.value.lastPayee?.payeeAccount || '';
  if (wasClean) markSaved();
}
async function loadOptions() {
  loadingOptions.value = true;
  lookupError.value = '';
  try {
    me.value = await getExpenseContext();
    applyPayeeDefaults();
  } catch (error) {
    lookupError.value = `基础资料加载失败：${errorText(error)}`;
  }
  loadingOptions.value = false;
}
watch(
  () => [props.record, props.context],
  () => {
    Object.assign(
      form,
      reimbursementDraft(
        props.record ?? props.context ?? {},
        newIdempotencyKey,
      ),
    );
    pageError.value = '';
    errorField.value = '';
    lineDetail.value = undefined;
    markSaved();
    for (const line of form.expenses) void loadSource(line);
    applyPayeeDefaults();
  },
  { immediate: true },
);
watch(pending, (files) => emit('pendingFiles', files), { immediate: true });
onMounted(loadOptions);
async function addLine() {
  const line = reimbursementLine(newIdempotencyKey(), {
    contractId: form.contractId,
    orderId: form.orderId,
  });
  form.expenses.push(line);
  lineDetail.value = undefined;
  void loadSource(line);
  await focusField(`line-${line.localKey}-date`);
}
async function duplicate(index: number) {
  const line = form.expenses[index];
  if (!line) return;
  const copy = copyReimbursementLine(line, newIdempotencyKey());
  form.expenses.splice(index + 1, 0, copy);
  await focusField(`line-${copy.localKey}-amount`);
}
function removeLine(index: number) {
  const [line] = form.expenses.splice(index, 1);
  if (!line) return;
  if (lineDetail.value?.key === line.localKey) lineDetail.value = undefined;
  if (errorField.value.startsWith(`line-${line.localKey}-`)) {
    errorField.value = '';
    pageError.value = '';
  }
}
function openPicker(line: ReimbursementLine, type: 'CONTRACT' | 'ORDER') {
  pickerKey.value = line.localKey;
  pickerType.value = type;
  pickerOpen.value = true;
}
async function selectedSource(row: ExpenseSourceRow) {
  pickerOpen.value = false;
  const line = form.expenses.find(
    (entry) => entry.localKey === pickerKey.value,
  );
  if (!line) return;
  line.contractId = row.contractId;
  line.orderId = row.orderId ?? '';
  line.contractItemId = '';
  await loadSource(line);
  if (productOptions(line).length === 1)
    line.contractItemId = productOptions(line)[0]!.value;
}
function clearSource(line: ReimbursementLine) {
  line.contractId = '';
  line.orderId = '';
  line.contractItemId = '';
}
function chooseFiles(event: Event, line: ReimbursementLine) {
  const input = event.target as HTMLInputElement;
  const selected = [...(input.files ?? [])];
  input.value = '';
  addFiles(selected, line);
}
function pasteFiles(event: ClipboardEvent, line: ReimbursementLine) {
  if (props.saving) return;
  addFiles(takePastedFiles(event), line);
}
function addFiles(selected: File[], line: ReimbursementLine) {
  if (selected.length === 0 || props.saving) return;
  const seen = new Set(line.pendingFiles.map(pendingFileKey));
  const added = selected.filter((file) => {
    const key = pendingFileKey(file);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  pageError.value = submissionFilesError([...pending.value, ...added]);
  errorField.value = pageError.value ? `line-${line.localKey}-file` : '';
  if (!pageError.value) line.pendingFiles.push(...added);
}
function existingFileOptions(line: ReimbursementLine) {
  return props.files
    .filter((file) => !line.evidenceRefs.includes(file.id))
    .map((file) => ({ label: file.name, value: file.id }));
}
function addExistingFile(line: ReimbursementLine, value: unknown) {
  if (typeof value !== 'string' || line.evidenceRefs.includes(value)) return;
  line.evidenceRefs.push(value);
  if (errorField.value === `line-${line.localKey}-file`) {
    pageError.value = '';
    errorField.value = '';
  }
}
async function download(fileId: string) {
  const file = filesById.value.get(fileId);
  if (!props.record || !file) return;
  try {
    downloadBlob(
      await downloadProcurementFinanceFile(props.record.id, file.id),
      file.name,
    );
  } catch (error) {
    pageError.value = errorText(error);
  }
}
async function focusField(name: string) {
  await nextTick();
  const field = root.value?.querySelector<HTMLElement>(
    `[data-field="${name}"]`,
  );
  field?.scrollIntoView({ block: 'nearest' });
  field
    ?.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, button')
    ?.focus({ preventScroll: true });
}
function validation(field: string) {
  return errorField.value === field
    ? { help: pageError.value, validateStatus: 'error' as const }
    : {};
}
async function save(submit = false) {
  if (props.saving || (submit && !reimbursementGroup.value)) return;
  const error = validateReimbursement(
    form,
    submit,
    localDate(),
    reimbursementGroup.value,
  );
  pageError.value = error?.message ?? submissionFilesError(pending.value);
  errorField.value = error?.field ?? '';
  if (pageError.value) {
    const field = errorField.value;
    const line = form.expenses.find(({ localKey }) =>
      field.startsWith(`line-${localKey}-`),
    );
    if (line || field === 'expenses') {
      section.value = 'expenses';
      if (line && field.endsWith('-file')) {
        lineDetail.value = { key: line.localKey, kind: 'voucher' };
      } else if (line && /-(product|source)$/.test(field)) {
        lineDetail.value = { key: line.localKey, kind: 'source' };
      }
    } else if (
      ['advanceUserName', 'payeeAccount', 'payeeName'].includes(field)
    ) {
      section.value = 'payment';
    }
    if (field) await focusField(field);
    return;
  }
  if (submit) emit('submit', payload());
  else emit('save', payload());
}
defineExpose({ payload, pendingAttachments, isDirty, markSaved });
</script>

<template>
  <div ref="root" class="reimbursement-editor">
    <Form layout="vertical" class="editor-form">
      <div class="editor-basic">
        <div class="editor-meta">
          <span v-if="reimbursementGroup" class="group-label">
            {{ reimbursementGroupLabels[reimbursementGroup] }}
          </span>
          <span>申请人 {{ applicant
            }}<template v-if="applicantDept">
              · {{ applicantDept }}</template></span>
          <span>{{ applicationDate }}</span>
        </div>
        <div class="basic-fields">
          <Form.Item
            label="报销主题"
            required
            data-field="name"
            v-bind="validation('name')"
          >
            <Input
              v-model:value="form.name"
              :disabled="saving"
              :maxlength="200"
              placeholder="例如：办公用品采购"
              aria-label="报销主题"
            />
          </Form.Item>
          <Form.Item
            label="报销币种"
            required
            data-field="currency"
            v-bind="validation('currency')"
          >
            <Select
              v-model:value="form.currency"
              :disabled="saving"
              :options="currencyOptions"
              show-search
              option-filter-prop="label"
              aria-label="报销币种"
            />
          </Form.Item>
        </div>
      </div>
      <Alert
        v-if="pageError"
        :message="pageError"
        type="error"
        show-icon
        class="editor-alert"
      />
      <Alert
        v-if="lookupError"
        :message="lookupError"
        type="warning"
        show-icon
        class="editor-alert"
      >
        <template #action>
          <Button size="small" :loading="loadingOptions" @click="loadOptions">
            重新加载
          </Button>
        </template>
      </Alert>

      <div class="editor-toolbar">
        <nav class="section-nav" aria-label="报销单填写区域">
          <button
            type="button"
            :aria-pressed="section === 'expenses'"
            @click="section = 'expenses'"
          >
            费用明细 <span>{{ form.expenses.length }}</span>
          </button>
          <button
            type="button"
            :aria-pressed="section === 'payment'"
            @click="section = 'payment'"
          >
            收款与说明
          </button>
        </nav>
        <Button
          v-if="section === 'expenses'"
          size="small"
          :disabled="saving"
          @click="addLine"
        >
          ＋ 添加费用
        </Button>
      </div>

      <section
        v-show="section === 'expenses'"
        class="expense-list"
        aria-label="费用明细"
      >
        <div
          v-if="form.expenses.length"
          class="expense-grid expense-columns"
          aria-hidden="true"
        >
          <span>序号</span>
          <span>费用日期 <em>*</em></span>
          <span>费用类别 <em>*</em></span>
          <span>金额（{{ form.currency }}） <em>*</em></span>
          <span>用途说明</span>
          <span>关联业务 <em v-if="requiresContract">*</em></span>
          <span>凭证 <em>*</em></span>
          <span>操作</span>
        </div>
        <div v-else class="empty-expenses" data-field="expenses">
          <p>还没有费用明细</p>
          <Button size="small" :disabled="saving" @click="addLine">
            添加第一项费用
          </Button>
        </div>
        <article
          v-for="(line, index) in form.expenses"
          :key="line.localKey"
          class="expense-line"
          :class="{
            'line-error': errorField.startsWith(`line-${line.localKey}-`),
          }"
          :aria-label="`第 ${index + 1} 项费用`"
        >
          <div class="expense-grid expense-row">
            <span class="line-index">{{ index + 1 }}</span>
            <Form.Item
              class="line-date"
              label="费用日期"
              required
              :data-field="`line-${line.localKey}-date`"
              v-bind="validation(`line-${line.localKey}-date`)"
            >
              <Input
                v-model:value="line.expenseDate"
                type="date"
                :max="localDate()"
                :disabled="saving"
                aria-label="费用日期"
              />
            </Form.Item>
            <Form.Item
              class="line-category"
              label="费用类别"
              required
              :data-field="`line-${line.localKey}-category`"
              v-bind="validation(`line-${line.localKey}-category`)"
            >
              <Select
                :value="line.category || undefined"
                :disabled="saving"
                :options="categoryOptions"
                placeholder="请选择"
                aria-label="费用类别"
                @update:value="line.category = String($event ?? '')"
              />
            </Form.Item>
            <Form.Item
              class="line-amount"
              label="金额"
              required
              :data-field="`line-${line.localKey}-amount`"
              v-bind="validation(`line-${line.localKey}-amount`)"
            >
              <InputNumber
                v-model:value="line.amount"
                :disabled="saving"
                string-mode
                :min="0"
                placeholder="0.00"
                aria-label="金额"
                class="line-amount-input"
              />
            </Form.Item>
            <Form.Item
              class="line-remark"
              label="用途说明"
              :required="line.category === 'OTHER'"
              :data-field="`line-${line.localKey}-remark`"
              v-bind="validation(`line-${line.localKey}-remark`)"
            >
              <Input
                v-model:value="line.remark"
                :disabled="saving"
                :maxlength="1000"
                placeholder="填写用途"
                aria-label="用途说明"
              />
            </Form.Item>
            <Button
              type="link"
              size="small"
              class="line-source detail-toggle"
              :aria-expanded="showsDetail(line, 'source')"
              :aria-controls="
                showsDetail(line, 'source')
                  ? detailId(line, 'source')
                  : undefined
              "
              :disabled="saving"
              :title="line.contractId ? sourceLabel(line) : undefined"
              @click="toggleDetail(line, 'source')"
            >
              {{ line.contractId ? sourceLabel(line) : '关联单据' }}
            </Button>
            <Button
              type="link"
              size="small"
              class="line-voucher detail-toggle"
              :aria-expanded="showsDetail(line, 'voucher')"
              :aria-controls="
                showsDetail(line, 'voucher')
                  ? detailId(line, 'voucher')
                  : undefined
              "
              :disabled="saving"
              @click="toggleDetail(line, 'voucher')"
            >
              {{
                voucherCount(line) ? `${voucherCount(line)} 份凭证` : '添加凭证'
              }}
            </Button>
            <div class="line-actions">
              <Button
                type="text"
                size="small"
                :disabled="saving"
                @click="duplicate(index)"
              >
                复制
              </Button>
              <Button
                type="text"
                size="small"
                danger
                :disabled="saving"
                @click="removeLine(index)"
              >
                删除
              </Button>
            </div>
          </div>
          <div
            v-if="showsDetail(line, 'source')"
            :id="detailId(line, 'source')"
            class="line-detail source-detail"
          >
            <Form.Item
              :label="requiresContract ? '关联合同' : '关联业务'"
              :required="requiresContract"
              :data-field="`line-${line.localKey}-source`"
              v-bind="validation(`line-${line.localKey}-source`)"
            >
              <div class="expense-source">
                <span class="source-label">
                  {{
                    line.contractId
                      ? sourceLabel(line)
                      : requiresContract
                        ? '请选择合同或采购单'
                        : '不关联业务单据'
                  }}
                </span>
                <div class="source-actions">
                  <Button
                    size="small"
                    :disabled="saving"
                    @click="openPicker(line, 'CONTRACT')"
                  >
                    选择合同
                  </Button>
                  <Button
                    size="small"
                    :disabled="saving"
                    @click="openPicker(line, 'ORDER')"
                  >
                    选择采购单
                  </Button>
                  <Button
                    v-if="line.contractId"
                    type="text"
                    size="small"
                    :disabled="saving"
                    @click="clearSource(line)"
                  >
                    清除
                  </Button>
                </div>
              </div>
            </Form.Item>
            <Form.Item
              v-if="line.contractId"
              label="归属产品"
              required
              :data-field="`line-${line.localKey}-product`"
              v-bind="validation(`line-${line.localKey}-product`)"
              class="source-product"
            >
              <Select
                v-model:value="line.contractItemId"
                :disabled="saving"
                :options="productOptions(line)"
                show-search
                option-filter-prop="label"
                placeholder="选择这笔费用对应的产品"
              />
            </Form.Item>
          </div>
          <div
            v-if="showsDetail(line, 'voucher')"
            :id="detailId(line, 'voucher')"
            class="line-detail expense-voucher"
            :data-field="`line-${line.localKey}-file`"
          >
            <div
              class="voucher-heading"
              :tabindex="saving ? undefined : 0"
              @paste="pasteFiles($event, line)"
            >
              <div>
                <strong>报销凭证 <span class="required-mark">*</span></strong>
                <p>
                  可多选，单份不超过 {{ ATTACHMENT_LIMIT_TEXT }}。{{
                    ATTACHMENT_FORMAT_TEXT
                  }}。{{ FILE_PASTE_HINT }}。
                </p>
              </div>
              <label class="upload-control" :class="{ disabled: saving }">
                <span>{{
                  voucherCount(line) ? '继续添加凭证' : '上传凭证'
                }}</span>
                <input
                  type="file"
                  multiple
                  :accept="ATTACHMENT_ACCEPT"
                  :disabled="saving"
                  :aria-label="`上传第 ${index + 1} 项费用凭证`"
                  @change="chooseFiles($event, line)"
                />
              </label>
            </div>
            <ul v-if="voucherCount(line)" class="voucher-list">
              <li
                v-for="(fileId, fileIndex) in line.evidenceRefs"
                :key="fileId"
                class="voucher-row"
              >
                <span class="voucher-name">
                  <FilePreviewButton
                    v-if="record && filesById.has(fileId)"
                    show-name
                    size="small"
                    :disabled="saving"
                    :name="filesById.get(fileId)!.name"
                    :load="
                      () => downloadProcurementFinanceFile(record!.id, fileId)
                    "
                  />
                  <template v-else>{{
                    filesById.get(fileId)?.name || '已有凭证（保留原引用）'
                  }}</template>
                </span>
                <div class="voucher-actions">
                  <template v-if="record && filesById.has(fileId)">
                    <Button
                      size="small"
                      :disabled="saving"
                      @click="download(fileId)"
                    >
                      下载
                    </Button>
                  </template>
                  <Button
                    type="text"
                    size="small"
                    :disabled="saving"
                    :aria-label="`移除凭证 ${filesById.get(fileId)?.name || fileId}`"
                    @click="line.evidenceRefs.splice(fileIndex, 1)"
                  >
                    移除
                  </Button>
                </div>
              </li>
              <li
                v-for="(file, fileIndex) in line.pendingFiles"
                :key="pendingFileKey(file)"
                class="voucher-row"
              >
                <span class="voucher-name">
                  <FilePreviewButton
                    show-name
                    size="small"
                    :disabled="saving"
                    :name="file.name"
                    :file="file"
                  />
                  <span class="muted"> · {{ attachmentSize(file.size) }}</span>
                </span>
                <div class="voucher-actions">
                  <Tag color="processing">待保存上传</Tag>
                  <Button
                    type="text"
                    size="small"
                    :disabled="saving"
                    :aria-label="`移除凭证 ${file.name}`"
                    @click="line.pendingFiles.splice(fileIndex, 1)"
                  >
                    移除
                  </Button>
                </div>
              </li>
            </ul>
            <Select
              v-if="existingFileOptions(line).length"
              mode="multiple"
              :value="[]"
              :disabled="saving"
              :options="existingFileOptions(line)"
              show-search
              option-filter-prop="label"
              placeholder="添加本单已有附件"
              class="existing-voucher"
              @select="addExistingFile(line, $event)"
            />
            <p
              v-if="errorField === `line-${line.localKey}-file`"
              role="alert"
              class="voucher-error"
            >
              {{ pageError }}
            </p>
          </div>
        </article>
      </section>

      <section
        v-show="section === 'payment'"
        class="payment-panel"
        aria-label="收款与说明"
      >
        <div class="field-grid">
          <Form.Item
            label="垫付人"
            required
            data-field="advanceUserName"
            v-bind="validation('advanceUserName')"
          >
            <Input
              v-model:value="form.advanceUserName"
              :disabled="saving"
              placeholder="实际垫付本次费用的人"
            />
          </Form.Item>
          <Form.Item
            label="收款人 / 收款单位"
            required
            data-field="payeeName"
            v-bind="validation('payeeName')"
          >
            <Input
              v-model:value="form.payeeName"
              :disabled="saving"
              placeholder="填写收款账户户名"
            />
          </Form.Item>
          <Form.Item
            label="收款账户"
            required
            data-field="payeeAccount"
            v-bind="validation('payeeAccount')"
          >
            <Input
              v-model:value="form.payeeAccount"
              :disabled="saving"
              autocomplete="off"
              placeholder="银行名称及账号，或其他准确收款信息"
            />
          </Form.Item>
        </div>
        <Form.Item label="补充说明" class="remark-field">
          <Textarea
            v-model:value="form.remark"
            :disabled="saving"
            :maxlength="2000"
            :rows="3"
            placeholder="需要说明的其他事项（选填）"
          />
        </Form.Item>
      </section>
    </Form>
    <footer class="editor-bottom">
      <div class="editor-summary">
        <span class="summary-caption">报销合计</span>
        <strong>{{ form.currency }} {{ total }}</strong>
        <span class="summary-count">{{ form.expenses.length }} 项费用 ·
          {{ attachmentCount }} 份凭证</span>
      </div>
      <div class="editor-actions">
        <Button :disabled="saving" :loading="saving" @click="save()">
          保存草稿
        </Button>
        <Button
          type="primary"
          :disabled="saving || !reimbursementGroup"
          :loading="saving"
          @click="save(true)"
        >
          提交审批
        </Button>
      </div>
    </footer>
    <ExpenseSourcePicker
      :open="pickerOpen"
      :type="pickerType"
      @close="pickerOpen = false"
      @select="selectedSource"
    />
  </div>
</template>

<style scoped>
.reimbursement-editor {
  --expense-muted: hsl(var(--muted-foreground));
  --expense-border: hsl(var(--border));
  --expense-soft: hsl(var(--muted) / 50%);
  --expense-accent: hsl(var(--primary));

  display: flex;
  flex-direction: column;
  min-width: 0;
  height: 100%;
  min-height: 0;
  container-type: inline-size;
  color: hsl(var(--foreground));
}

.editor-form {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.editor-basic {
  padding-bottom: 12px;
}

.editor-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  align-items: center;
  margin-bottom: 10px;
  font-size: 12px;
  color: var(--expense-muted);
}

.group-label {
  padding: 2px 8px;
  font-weight: 600;
  color: var(--expense-accent);
  background: hsl(var(--primary) / 8%);
  border-radius: 4px;
}

.basic-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 9rem;
  gap: 12px;
}

.basic-fields :deep(.ant-form-item),
.expense-row :deep(.ant-form-item) {
  min-width: 0;
  margin-bottom: 0;
}

.basic-fields :deep(.ant-form-item-label),
.payment-panel :deep(.ant-form-item-label),
.source-detail :deep(.ant-form-item-label) {
  padding-bottom: 4px;
}

.editor-alert {
  padding-block: 4px;
  margin-bottom: 8px;
}

.editor-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--expense-border);
}

.section-nav {
  display: flex;
  gap: 16px;
}

.section-nav button {
  padding: 8px 2px;
  font-size: 14px;
  font-weight: 500;
  color: var(--expense-muted);
  white-space: nowrap;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-bottom: 2px solid transparent;
}

.section-nav button[aria-pressed='true'] {
  color: var(--expense-accent);
  border-bottom-color: var(--expense-accent);
}

.section-nav span {
  margin-left: 2px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.expense-list,
.payment-panel {
  flex: 1;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
}

.expense-list {
  flex: 0 1 auto;
  margin-top: 12px;
  scroll-padding-top: 40px;
  border: 1px solid var(--expense-border);
  border-radius: 8px;
}

.expense-grid {
  display: grid;
  grid-template-columns:
    2.1rem minmax(8.5rem, 0.9fr) minmax(7.5rem, 1fr) minmax(6.2rem, 0.75fr)
    minmax(8.5rem, 1.6fr) minmax(5.4rem, 0.7fr) 5rem 5.25rem;
  gap: 8px;
  align-items: start;
  padding-inline: 12px;
}

.expense-columns {
  position: sticky;
  top: 0;
  z-index: 2;
  align-items: center;
  min-height: 38px;
  font-size: 12px;
  font-weight: 600;
  color: var(--expense-muted);
  background: hsl(var(--muted));
  border-bottom: 1px solid var(--expense-border);
}

.expense-columns em,
.required-mark {
  font-style: normal;
  color: #ff4d4f;
}

.expense-line {
  border-bottom: 1px solid var(--expense-border);
}

.expense-line:last-child {
  border-bottom: 0;
}

.expense-line:nth-child(odd) {
  background: hsl(var(--muted) / 20%);
}

.expense-line:focus-within {
  background: hsl(var(--primary) / 4%);
}

.expense-line.line-error {
  box-shadow: inset 2px 0 #ff4d4f;
}

.expense-row {
  padding-block: 7px;
}

.line-index {
  align-self: start;
  padding-block: 6px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--expense-muted);
}

.expense-row :deep(.ant-form-item-label) {
  display: none;
}

.line-amount-input,
.existing-voucher {
  width: 100%;
}

.line-actions,
.editor-actions,
.source-actions,
.voucher-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.line-actions,
.detail-toggle {
  margin-top: 4px;
}

.line-actions {
  flex-wrap: nowrap;
  gap: 0;
}

.detail-toggle {
  justify-self: start;
  max-width: 100%;
  padding-inline: 4px;
  text-align: left;
}

.detail-toggle[aria-expanded='true'] {
  background: hsl(var(--primary) / 10%);
}

.detail-toggle :deep(span) {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
}

.line-detail {
  padding: 10px 12px;
  margin: 0 12px 10px;
  background: var(--expense-soft);
  border-radius: 6px;
}

.source-detail {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  gap: 12px;
}

.source-detail :deep(.ant-form-item) {
  margin-bottom: 0;
}

.expense-source {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  align-items: center;
  min-height: 32px;
}

.source-label {
  font-size: 12px;
  overflow-wrap: anywhere;
}

.expense-voucher,
.voucher-list {
  display: grid;
  gap: 8px;
}

.voucher-heading,
.voucher-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  align-items: center;
}

.voucher-heading > div,
.voucher-name {
  flex: 1;
  min-width: 150px;
  overflow-wrap: anywhere;
}

.expense-voucher p {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--expense-muted);
}

.expense-voucher .voucher-error {
  color: #ff4d4f;
}

.voucher-list {
  padding: 0;
  margin: 0;
  list-style: none;
}

.voucher-row {
  padding-top: 8px;
  font-size: 12px;
  border-top: 1px solid var(--expense-border);
}

.upload-control {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 28px;
  padding: 2px 10px;
  overflow: hidden;
  color: var(--expense-accent);
  cursor: pointer;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--primary) / 45%);
  border-radius: 6px;
}

.upload-control:focus-within {
  outline: 2px solid var(--expense-accent);
  outline-offset: 2px;
}

.upload-control.disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.upload-control input {
  position: absolute;
  inset: 0;
  width: 100%;
  cursor: inherit;
  opacity: 0;
}

.empty-expenses {
  padding: 36px 12px;
  color: var(--expense-muted);
  text-align: center;
}

.empty-expenses p {
  margin-bottom: 10px;
}

.payment-panel {
  width: 100%;
  max-width: 48rem;
  padding: 16px 2px 0;
}

.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 12px;
}

.field-grid :deep([data-field='payeeAccount']) {
  grid-column: 1 / -1;
}

.editor-bottom {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  align-items: center;
  justify-content: space-between;
  padding: 12px 0 0;
}

.editor-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  align-items: baseline;
  font-size: 12px;
  color: var(--expense-muted);
}

.editor-summary strong {
  font-size: 18px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: hsl(var(--foreground));
  overflow-wrap: anywhere;
}

@container (max-width: 900px) {
  .expense-list {
    scroll-padding-top: 0;
  }

  .expense-columns {
    display: none;
  }

  .expense-row {
    grid-template-areas:
      'index date category amount remark'
      '. source voucher actions actions';
    grid-template-columns: 1.5rem repeat(4, minmax(0, 1fr));
    row-gap: 4px;
  }

  .expense-row :deep(.ant-form-item-label) {
    display: block;
    padding-bottom: 2px;
  }

  .expense-row :deep(.ant-form-item-label label) {
    font-size: 12px;
  }

  .line-index {
    grid-area: index;
  }

  .line-date {
    grid-area: date;
  }

  .line-category {
    grid-area: category;
  }

  .line-amount {
    grid-area: amount;
  }

  .line-remark {
    grid-area: remark;
  }

  .line-source {
    grid-area: source;
  }

  .line-voucher {
    grid-area: voucher;
  }

  .line-actions {
    grid-area: actions;
    justify-self: end;
  }
}

@container (max-width: 620px) {
  .expense-row {
    grid-template-areas:
      'index actions'
      'date category'
      'amount remark'
      'source voucher';
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .line-index {
    padding-block: 2px;
  }

  .line-index::before {
    content: '#';
  }

  .source-detail,
  .field-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .basic-fields {
    grid-template-columns: minmax(0, 1fr) minmax(5.5rem, 28%);
    gap: 8px;
  }

  .editor-actions {
    margin-left: auto;
  }
}
</style>
