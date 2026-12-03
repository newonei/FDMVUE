<script setup lang="ts">
import type { EmployeeDirectory } from './employment';

import type {
  RosterAccountCandidate,
  RosterImportMode,
  RosterInput,
  RosterPreview,
  RosterReceipt,
  RosterReceiptLine,
  RosterRow,
} from '#/api/fdmhrm/roster';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  Input,
  RadioButton,
  RadioGroup,
  Select,
  Space,
  Table,
  Textarea,
} from 'ant-design-vue';

import {
  confirmRoster,
  getRosterHistory,
  getRosterReceiptLines,
  previewRoster,
} from '#/api/fdmhrm/roster';

import { departmentOptions } from './employment';
import { appendRoster, rosterFile, rosterWorkbook } from './roster-file';
import { columnsForRoster, parseRoster } from './roster-text';
import RosterAccountPicker from './RosterAccountPicker.vue';
import RosterEntry from './RosterEntry.vue';

const props = defineProps<{
  companyId?: number;
  deptId?: number;
  directory: EmployeeDirectory;
  postId?: number;
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const company = ref(props.companyId);
const department = ref(props.deptId);
const mode = ref<RosterImportMode>('ENTRY');
const existing = computed(() => mode.value === 'EXISTING_STAFF');
const dateLabel = computed(() =>
  existing.value ? '在岗确认日' : '入职生效日',
);
const templateName = computed(() =>
  existing.value ? '存量在岗主岗模板' : '首批员工主岗模板',
);
const departments = computed(() =>
  departmentOptions(props.directory, company.value),
);
const checked = ref(false);
const evidence = ref('');
const text = ref('');
const history = ref<RosterReceipt[]>([]);
const preview = ref<RosterPreview>();
const submitted = ref<RosterInput>();
const busy = ref(false);
const errorMessage = ref('');
const notice = ref('');
const historyError = ref(false);
const entering = ref(false);
const uploading = ref(false);
const fileInput = ref<HTMLInputElement>();
const choosingAccount = ref(false);
const seed = ref<RosterAccountCandidate>();
const receiptError = ref('');
const receiptId = ref<number>();
const receiptLines = ref<RosterReceiptLine[]>([]);
const receiptLoading = ref(false);
let receiptVersion = 0;
const drafts = new Map<string, { evidence: string; text: string }>();
let historyVersion = 0;
let requestKey = '';
let revision = 0;

watch(
  company,
  () => {
    department.value = undefined;
  },
  { flush: 'sync' },
);
watch(
  [company, department, mode],
  ([companyId, deptId, currentMode], [oldCompany, oldDept, oldMode]) => {
    if (oldCompany && oldDept) {
      drafts.set(`${oldCompany}/${oldDept}/${oldMode}`, {
        text: text.value,
        evidence: evidence.value,
      });
    }
    const draft =
      companyId && deptId
        ? drafts.get(`${companyId}/${deptId}/${currentMode}`)
        : undefined;
    text.value = draft?.text ?? '';
    evidence.value = draft?.evidence ?? '';
    entering.value = false;
    choosingAccount.value = false;
    seed.value = undefined;
    receiptId.value = undefined;
    receiptLines.value = [];
    receiptError.value = '';
    receiptLoading.value = false;
    ++receiptVersion;
  },
);
watch(
  [text, evidence, company, department, mode],
  () => {
    ++revision;
    submitted.value = undefined;
    preview.value = undefined;
    checked.value = false;
    errorMessage.value = '';
    notice.value = '';
  },
  { flush: 'sync' },
);
async function loadHistory() {
  const version = ++historyVersion;
  history.value = [];
  historyError.value = false;
  if (!company.value || !department.value) return;
  try {
    const data = await getRosterHistory(company.value, department.value);
    if (version === historyVersion) history.value = data;
  } catch {
    if (version === historyVersion) historyError.value = true;
  }
}
watch([company, department], loadHistory, { immediate: true });
async function inspect() {
  if (
    !company.value ||
    !department.value ||
    !evidence.value.trim() ||
    busy.value
  )
    return;
  const version = revision;
  busy.value = true;
  errorMessage.value = '';
  notice.value = '';
  preview.value = undefined;
  submitted.value = undefined;
  checked.value = false;
  try {
    const input: RosterInput = {
      companyId: company.value,
      deptId: department.value,
      evidenceRef: evidence.value.trim(),
      ...(existing.value ? { importMode: 'EXISTING_STAFF' as const } : {}),
      rows: parseRoster(text.value, mode.value),
    };
    const result = await previewRoster(input);
    if (version === revision) {
      if ((result.importMode ?? 'ENTRY') !== mode.value)
        throw new Error(
          '服务未确认所选建档类型，本次不能提交。请核对服务版本后重新预览。',
        );
      preview.value = result;
      submitted.value = input;
      requestKey =
        globalThis.crypto?.randomUUID?.() ??
        `roster-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
  } catch (error) {
    if (version === revision)
      errorMessage.value =
        error instanceof Error ? error.message : '预览失败，请核对资料后重试';
  } finally {
    busy.value = false;
  }
}
async function confirm() {
  if (
    !checked.value ||
    !submitted.value ||
    !preview.value?.previewHash ||
    (preview.value.importMode ?? 'ENTRY') !== mode.value ||
    (submitted.value.importMode ?? 'ENTRY') !== mode.value ||
    busy.value
  )
    return;
  busy.value = true;
  errorMessage.value = '';
  try {
    const count = submitted.value.rows.length;
    const id = await confirmRoster({
      roster: submitted.value,
      previewHash: preview.value.previewHash,
      requestKey,
      verified: checked.value,
    });
    text.value = '';
    notice.value = existing.value
      ? `批次 #${id} 已为 ${count} 人登记存量在岗，实际入职日期留空。`
      : `批次 #${id} 已为 ${count} 人建立主岗任职`;
    emit('saved');
    await loadHistory();
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '提交失败，可使用原预览重试';
  } finally {
    busy.value = false;
  }
}
function template() {
  const url = URL.createObjectURL(
    new Blob([`\uFEFF${columnsForRoster(mode.value).join('\t')}\r\n`], {
      type: 'text/tab-separated-values;charset=utf-8',
    }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = `${templateName.value}.tsv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function downloadWorkbook() {
  const selectedMode = mode.value;
  const filename = templateName.value;
  try {
    const x = await import('xlsx');
    x.writeFile(
      await rosterWorkbook(props.directory.posts, selectedMode),
      `${filename}.xlsx`,
    );
  } catch {
    errorMessage.value = '生成主岗工作簿失败，请重试或下载 TSV 模板';
  }
}
function addRows(rows: RosterRow[]) {
  try {
    text.value = appendRoster(text.value, rows, mode.value);
    errorMessage.value = '';
    entering.value = false;
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '无法加入待核名单';
  }
}
function openEntry(account?: RosterAccountCandidate) {
  seed.value = account;
  choosingAccount.value = false;
  entering.value = true;
}
async function importFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || !company.value || !department.value) return;
  const version = revision;
  uploading.value = true;
  try {
    const rows = await rosterFile(file, mode.value);
    if (version === revision) {
      addRows(rows);
      if (!errorMessage.value)
        notice.value = `文件已追加 ${rows.length} 行，请预览分岗。`;
    }
  } catch (error) {
    if (version === revision)
      errorMessage.value =
        error instanceof Error ? error.message : '文件读取失败';
  } finally {
    uploading.value = false;
  }
}
async function readReceipt(id: number) {
  if (!company.value || !department.value) return;
  const version = ++receiptVersion;
  receiptId.value = id;
  receiptLines.value = [];
  receiptError.value = '';
  receiptLoading.value = true;
  try {
    const rows = await getRosterReceiptLines(
      company.value,
      department.value,
      id,
    );
    if (version === receiptVersion) receiptLines.value = rows;
  } catch {
    if (version === receiptVersion) receiptError.value = '批次明细暂时无法读取';
  } finally {
    if (version === receiptVersion) receiptLoading.value = false;
  }
}
const lines = computed(
  () =>
    preview.value?.lines.map((line) => ({
      ...submitted.value?.rows[line.lineNo - 1],
      ...line,
      check: line.issues.join('；') || '可建档',
    })) ?? [],
);
function receiptReason(row: Pick<RosterReceiptLine, 'entryDate' | 'reason'>) {
  if (row.reason === 'EXISTING_STAFF') return '存量在岗登记';
  if (row.reason === 'ENTRY' || (!row.reason && row.entryDate))
    return '入职建档';
  return '—';
}
</script>

<template>
  <Drawer
    open
    title="批量建立员工主岗"
    width="min(920px, 100vw)"
    :closable="!busy"
    :mask-closable="!busy"
    :keyboard="!busy"
    @close="emit('close')"
  >
    <div class="flex flex-col gap-4">
      <Space wrap>
        <Select
          v-model:value="company"
          class="w-48"
          :disabled="busy"
          placeholder="公司"
          :options="directory.companies"
          :field-names="{ label: 'name', value: 'id' }"
        />
        <Select
          v-model:value="department"
          class="w-48"
          :disabled="busy || !company"
          placeholder="部门"
          :options="departments"
          :field-names="{ label: 'name', value: 'id' }"
        />
        <Button @click="downloadWorkbook">下载 Excel 模板</Button>
        <Button @click="template">下载 TSV 模板</Button>
      </Space>
      <Space wrap>
        <span>建档类型</span>
        <RadioGroup
          v-model:value="mode"
          :disabled="busy || uploading"
          aria-label="建档类型"
        >
          <RadioButton value="ENTRY">入职建档</RadioButton>
          <RadioButton value="EXISTING_STAFF">存量在岗登记</RadioButton>
        </RadioGroup>
      </Space>
      <Alert
        v-if="existing"
        type="info"
        show-icon
        message="存量在岗登记按核准名单的在岗确认日建立首段主岗，实际入职日期留空。"
      />
      <label>核验依据编号<Input
          v-model:value="evidence"
          :disabled="busy"
          :maxlength="120"
          placeholder="例如经批准的部门任职名单编号"
      /></label>
      <label>从表格粘贴工号、姓名、主岗编码、{{ dateLabel }}、账号
        ID（可空），每批最多 50 人
        <Textarea
          v-model:value="text"
          :disabled="busy"
          :rows="6"
          :placeholder="`用制表符分列，每人一行，${dateLabel}填写 YYYY-MM-DD`"
        />
      </label>
      <Space wrap>
        <Button
          :disabled="busy || !department || !company || uploading"
          @click="entering ? (entering = false) : openEntry()"
        >
          选择岗位逐人录入
        </Button>
        <Button
          v-if="!entering"
          :disabled="busy || !department || !company || uploading"
          @click="choosingAccount = !choosingAccount"
        >
          从本部门未建档账号选人
        </Button>
        <Button
          :disabled="busy || !department || !company || uploading"
          :loading="uploading"
          @click="fileInput?.click()"
        >
          从文件追加名单
        </Button>
        <input
          ref="fileInput"
          hidden
          type="file"
          accept=".tsv,.xlsx"
          @change="importFile"
        />
      </Space>
      <RosterAccountPicker
        v-if="choosingAccount && company && department"
        :key="`${company}-${department}-${mode}`"
        :company-id="company"
        :dept-id="department"
        @choose="openEntry"
        @close="choosingAccount = false"
      />
      <RosterEntry
        v-if="entering && company && department"
        :key="`${company}-${department}-${mode}`"
        :date-label="dateLabel"
        :company-id="company"
        :dept-id="department"
        :posts="directory.posts"
        :post-id="props.postId"
        :seed="seed"
        :disabled="busy || uploading"
        @add="addRows([$event])"
        @close="entering = false"
      />
      <div>
        <Button
          :disabled="
            !company ||
            !department ||
            !text.trim() ||
            !evidence.trim() ||
            busy ||
            uploading
          "
          @click="inspect"
        >
          预览分岗
        </Button>
      </div>
      <Alert
        v-if="errorMessage"
        :message="errorMessage"
        type="error"
        show-icon
      />
      <Alert v-if="notice" :message="notice" type="success" show-icon />
      <template v-if="preview">
        <Table
          size="small"
          row-key="lineNo"
          :pagination="false"
          :scroll="{ x: 790 }"
          :data-source="lines"
          :columns="[
            { title: '工号', dataIndex: 'employeeNo' },
            { title: '姓名', dataIndex: 'name' },
            { title: '岗位', dataIndex: 'postName' },
            { title: dateLabel, dataIndex: 'effectiveDate' },
            { title: '账号 ID', dataIndex: 'userId' },
            { title: '账号名称', dataIndex: 'accountName' },
            { title: '核对结果', dataIndex: 'check' },
          ]"
        />
        <Checkbox
          v-model:checked="checked"
          :disabled="!preview.previewHash || busy"
        >
          已对照任职名单逐人核验岗位、{{ dateLabel }}及所填账号
        </Checkbox>
        <div>
          <Button
            type="primary"
            :disabled="!checked || !preview.previewHash || busy"
            @click="confirm"
          >
            {{ existing ? '确认登记存量在岗' : '确认整批建档' }}
          </Button>
        </div>
      </template>
      <template v-if="company && department">
        <h3>本部门最近导入</h3>
        <Alert
          v-if="historyError"
          type="warning"
          message="导入历史暂时无法读取"
        />
        <Table
          v-else
          size="small"
          row-key="id"
          :pagination="{ pageSize: 5 }"
          :data-source="history"
          :columns="[
            { title: '批次', dataIndex: 'id' },
            { title: '核验依据', dataIndex: 'evidenceRef' },
            { title: '人数', dataIndex: 'rowCount' },
            { title: '经办账号', dataIndex: 'actorId' },
            { title: '创建时间', dataIndex: 'createdAt' },
            { title: '建档结果', key: 'receipt' },
          ]"
        >
          <template #bodyCell="{ column, record }">
            <Button
              v-if="column.key === 'receipt'"
              type="link"
              @click="readReceipt(record.id)"
            >
              查看批次明细
            </Button>
          </template>
        </Table>
        <template v-if="receiptId">
          <h4>批次 #{{ receiptId }} 的建档结果</h4>
          <Alert v-if="receiptError" :message="receiptError" type="error" />
          <Table
            v-else
            size="small"
            row-key="lineNo"
            :loading="receiptLoading"
            :pagination="false"
            :data-source="receiptLines"
            :columns="[
              { title: '批次行号', dataIndex: 'lineNo' },
              { title: '工号', dataIndex: 'employeeNo' },
              { title: '姓名', key: 'name' },
              { title: '建档类型', key: 'reason' },
              { title: '首段主岗', dataIndex: 'entryPost' },
              { title: '在岗确认日', key: 'confirmedOn' },
              { title: '入职生效日', key: 'entryDate' },
            ]"
          >
            <template #bodyCell="{ column, record }">
              <span v-if="column.key === 'name'">{{
                record.name ?? '当前部门范围不可见'
              }}</span>
              <span v-else-if="column.key === 'reason'">{{
                receiptReason({
                  reason: record.reason,
                  entryDate: record.entryDate,
                })
              }}</span>
              <span v-else-if="column.key === 'confirmedOn'">{{
                record.reason === 'EXISTING_STAFF'
                  ? (record.effectiveDate ?? '—')
                  : '—'
              }}</span>
              <span v-else-if="column.key === 'entryDate'">{{
                record.reason === 'EXISTING_STAFF'
                  ? '—'
                  : (record.entryDate ?? '—')
              }}</span>
            </template>
          </Table>
        </template>
      </template>
    </div>
  </Drawer>
</template>
