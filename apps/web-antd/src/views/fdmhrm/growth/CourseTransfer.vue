<script setup lang="ts">
import type { WorkBook } from 'xlsx';

import type {
  CourseBatch,
  ExportPage,
  ReferencePage,
  ReferenceRow,
  TransferColumn,
  TransferInput,
  TransferPreview,
  TransferReceipt,
  TransferRow,
} from '#/api/fdmhrm/course-transfer';

import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  Modal,
  Select,
  Space,
  Table,
  Tag,
} from 'ant-design-vue';

import {
  confirmGrowthCourses,
  courseDictionaryVersion,
  exportGrowthCourses,
  growthReferences,
  growthTransferHistory,
  growthTransferReceipt,
  previewGrowthCourses,
} from '#/api/fdmhrm/course-transfer';

import {
  buildCourseWorkbook,
  readCourseRows,
  readCourseWorkbook,
} from './course-workbook';
const props = defineProps<{
  companyId: number;
  deptId: number;
  manage: boolean;
  scopeLabel: string;
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const batches = ref<CourseBatch[]>([]);
const busy = ref(false);
const confirmed = ref(false);
const loadError = ref('');
const fileRef = ref<HTMLInputElement>();
const input = ref<TransferInput>();
const notice = ref('');
const preview = ref<TransferPreview>();
const receipt = ref<TransferReceipt>();
const scope = computed(() => ({
  companyId: props.companyId,
  deptId: props.deptId,
}));
const sheet = ref('');
const sheets = ref<string[]>([]);
const wb = shallowRef<WorkBook>();
const hasMoreHistory = ref(false);
const created = computed(
  () => preview.value?.lines.filter((r) => r.action === 'CREATE').length ?? 0,
);
const kept = computed(
  () => preview.value?.lines.filter((r) => r.action === 'KEEP').length ?? 0,
);
const canCommit = computed(
  () =>
    props.manage &&
    input.value &&
    preview.value?.lines.length &&
    preview.value.lines.every((l) => l.issues.length === 0) &&
    confirmed.value,
);
let epoch = 0;
let fileEpoch = 0;
let workKey = '';
let historyEpoch = 0;
const exportCursor = ref<{ after: number; through: number }>();
const refCursor = ref<{ after: number; through: number }>();
function clearPreview() {
  input.value = undefined;
  preview.value = undefined;
  confirmed.value = false;
  workKey = '';
}
function reset() {
  ++epoch;
  ++fileEpoch;
  ++historyEpoch;
  wb.value = undefined;
  sheets.value = [];
  sheet.value = '';
  clearPreview();
  receipt.value = undefined;
  batches.value = [];
  hasMoreHistory.value = false;
  exportCursor.value = undefined;
  refCursor.value = undefined;
  loadError.value = '';
  notice.value = '';
  busy.value = false;
}
async function history(append = false) {
  const from = append ? (batches.value.at(-1)?.id ?? 0) : 0;
  const n = epoch;
  const seq = ++historyEpoch;
  try {
    const list = await growthTransferHistory(scope.value, from);
    if (n === epoch && seq === historyEpoch) {
      batches.value = append ? [...batches.value, ...list] : list;
      hasMoreHistory.value = list.length === 20;
    }
  } catch (error) {
    if (n === epoch && seq === historyEpoch)
      loadError.value =
        error instanceof Error ? error.message : '批次记录读取失败，请重试。';
  }
}
watch(
  [scope, () => props.manage],
  () => {
    reset();
    void history();
  },
  { immediate: true, flush: 'sync' },
);
onScopeDispose(reset);
async function run(fn: (n: number) => Promise<void>) {
  if (busy.value) return;
  const n = epoch;
  busy.value = true;
  loadError.value = '';
  notice.value = '';
  try {
    await fn(n);
  } catch (error) {
    if (n === epoch)
      loadError.value =
        error instanceof Error ? error.message : '操作失败，可重试。';
  } finally {
    if (n === epoch) busy.value = false;
  }
}
async function download(template: boolean, fresh: boolean) {
  await run(async (n) => {
    const cur = template ? refCursor : exportCursor;
    let after = fresh ? 0 : (cur.value?.after ?? 0);
    let through = fresh ? undefined : cur.value?.through;
    const rows: TransferRow[] = [];
    const standards: ReferenceRow[] = [];
    let columns: TransferColumn[] = [];
    let version = '';
    let next: null | number = after;
    for (
      let batch = 0;
      batch < 10 && next !== null && next !== undefined;
      batch++
    ) {
      const segment: ExportPage | ReferencePage = template
        ? await growthReferences(scope.value, next, through)
        : await exportGrowthCourses(scope.value, next, through);
      if (n !== epoch) return;
      columns = segment.columns;
      version = segment.dictionaryVersion;
      through = segment.throughId;
      if ('standards' in segment) standards.push(...segment.standards);
      else rows.push(...segment.rows);
      if (
        segment.nextId !== null &&
        segment.nextId !== undefined &&
        segment.nextId <= next
      )
        throw new Error('导出游标异常，请重新读取。');
      next = segment.nextId;
    }
    const output = await buildCourseWorkbook(columns, version, rows, standards);
    const x = await import('xlsx');
    if (n !== epoch) return;
    x.writeFile(
      output,
      `${template ? '岗位课程模板' : '岗位课程目录'}-${props.companyId}-${
        props.deptId
      }${fresh ? '' : `-续${after}`}.xlsx`,
    );
    cur.value =
      next !== null &&
      next !== undefined &&
      through !== null &&
      through !== undefined
        ? { after: next, through }
        : undefined;
    notice.value = template
      ? '已下载模板与本组织当期能力标准。'
      : `本册已导出 ${rows.length} 门课程。`;
  });
}
async function takeFile(ev: Event) {
  const target = ev.target as HTMLInputElement;
  const f = target.files?.[0];
  target.value = '';
  if (!f || !props.manage) return;
  const n = epoch;
  const turn = ++fileEpoch;
  clearPreview();
  wb.value = undefined;
  sheets.value = [];
  sheet.value = '';
  receipt.value = undefined;
  loadError.value = '';
  try {
    const result = await readCourseWorkbook(f);
    if (n !== epoch || turn !== fileEpoch) return;
    wb.value = result.wb;
    sheets.value = result.sheets;
    sheet.value = result.sheets[0] ?? '';
  } catch (error) {
    if (n === epoch && turn === fileEpoch)
      loadError.value =
        error instanceof Error ? error.message : '无法读取文件。';
  }
}
watch(sheet, () => {
  clearPreview();
  receipt.value = undefined;
});
async function inspect() {
  if (!props.manage || !wb.value || !sheet.value) return;
  const book = wb.value;
  const tab = sheet.value;
  const turn = fileEpoch;
  await run(async (n) => {
    clearPreview();
    const rows = await readCourseRows(book, tab);
    if (n !== epoch || turn !== fileEpoch || tab !== sheet.value) return;
    const next = {
      ...scope.value,
      dictionaryVersion: courseDictionaryVersion,
      rows,
    };
    const res = await previewGrowthCourses(next);
    if (n !== epoch || turn !== fileEpoch || tab !== sheet.value) return;
    input.value = next;
    preview.value = res;
    workKey =
      globalThis.crypto?.randomUUID?.() ??
      Array.from(crypto.getRandomValues(new Uint32Array(4)), (v) =>
        v.toString(16).padStart(8, '0'),
      ).join('');
  });
}
async function commit() {
  if (!canCommit.value || !input.value || !preview.value) return;
  const data = input.value;
  const hash = preview.value.previewHash;
  const key = workKey;
  await run(async (n) => {
    const result = await confirmGrowthCourses(data, hash, key);
    if (n !== epoch) return;
    receipt.value = result;
    clearPreview();
    await history();
    if (n === epoch) emit('saved');
  });
}
async function show(id: number) {
  await run(async (n) => {
    const result = await growthTransferReceipt(scope.value, id);
    if (n === epoch) receipt.value = result;
  });
}
const status: Record<string, string> = {
  DRAFT: '草稿',
  PUBLISHED: '已发布',
  RETIRED: '已停用',
};
</script>
<template>
  <Modal
    open
    title="岗位课程导入与导出"
    width="1100px"
    :footer="null"
    @cancel="emit('close')"
  >
    <p>
      {{ scopeLabel }} ·
      {{
        courseDictionaryVersion
      }}。每张课程表最多100行。导出课程保留编号，重新导入时核对原记录。新课程保存为草稿，回到目录后逐门发布。
    </p>
    <Space wrap>
      <Button :disabled="busy" @click="download(true, true)">
        下载 Excel 模板与岗位能力
      </Button>
      <Button v-if="refCursor" :disabled="busy" @click="download(true, false)">
        继续下载其余能力标准
      </Button>
      <Button :disabled="busy" @click="download(false, true)">
        导出本组织课程
      </Button>
      <Button
        v-if="exportCursor"
        :disabled="busy"
        @click="download(false, false)"
      >
        继续导出下一册课程
      </Button>
    </Space>
    <Alert v-if="loadError" type="error" :message="loadError" /><Alert
      v-if="notice"
      type="success"
      :message="notice"
    />
    <section v-if="manage">
      <h3>预览课程文件</h3>
      <Space wrap>
        <Button :disabled="busy" @click="fileRef?.click()">
          选择 XLSX 文件
        </Button>
        <input
          ref="fileRef"
          hidden
          type="file"
          accept=".xlsx"
          @change="takeFile"
        />
        <Select
          v-if="sheets.length"
          v-model:value="sheet"
          :disabled="busy"
          style="min-width: 150px"
          :options="sheets.map((s) => ({ label: s, value: s }))"
        />
        <Button :disabled="!sheet || busy" @click="inspect"> 逐行预览 </Button>
      </Space>
      <template v-if="preview && input">
        <p>预计建立 {{ created }} 门草稿，保留 {{ kept }} 门原课程。</p>
        <Table
          size="small"
          row-key="lineNo"
          :data-source="preview.lines"
          :columns="[
            { title: '表格行', dataIndex: 'lineNo' },
            { title: '课程', key: 'title' },
            { title: '岗位与标准依据', key: 'standard' },
            { title: '预览结果', key: 'result' },
          ]"
          :pagination="{ pageSize: 10 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'title'">
              {{ input?.rows[record.lineNo - 2]?.title }}
            </template>
            <template v-else-if="column.key === 'standard'">
              {{ record.postName }} ·
              {{ input?.rows[record.lineNo - 2]?.skill }} L{{
                input?.rows[record.lineNo - 2]?.targetLevel
              }}
              <p>{{ record.criterion }}</p>
            </template>
            <template v-else-if="column.key === 'result'">
              {{
                record.issues.length
                  ? record.issues.join('；')
                  : record.action === 'CREATE'
                    ? '新建草稿'
                    : `保留原课 #${record.existingId} · ${
                        status[record.existingStatus]
                      }`
              }}
            </template>
          </template>
        </Table>
        <Checkbox v-model:checked="confirmed" :disabled="busy">
          已核对本组织、岗位标准和全部预览行
        </Checkbox>
        <Button type="primary" :disabled="!canCommit || busy" @click="commit">
          确认本批导入
        </Button>
      </template>
    </section>
    <h3>本组织导入批次</h3>
    <p v-if="!batches.length">当前组织暂无课程导入批次。</p>
    <Space wrap>
      <Button
        v-for="b in batches"
        :key="b.id"
        size="small"
        :disabled="busy"
        @click="show(b.id)"
      >
        #{{ b.id }} · {{ b.createdAt }} · 新建 {{ b.createdCount }} /
        {{ b.rowCount }} 行
      </Button>
      <Button v-if="hasMoreHistory" @click="history(true)"> 更早批次 </Button>
    </Space>
    <section v-if="receipt">
      <h3>批次 #{{ receipt.id }} 回执</h3>
      <p>
        {{ receipt.createdAt }} · 经办账号 {{ receipt.actorId }} ·
        {{ receipt.dictionaryVersion }}
      </p>
      <details>
        <summary>查看本批字段字典</summary>
        <p v-for="c in receipt.columns" :key="c.field">
          {{ c.label }} · {{ c.description }}
        </p>
      </details>
      <Table
        size="small"
        row-key="lineNo"
        :data-source="receipt.lines"
        :columns="[
          { title: '表格行', dataIndex: 'lineNo' },
          { title: '课程编号', dataIndex: 'courseId' },
          { title: '课程', dataIndex: 'title' },
          { title: '当时依据', key: 'basis' },
          { title: '当时状态', key: 'state' },
        ]"
        :pagination="{ pageSize: 10 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'basis'">
            {{ record.postCode }} · {{ record.skill }} L{{
              record.targetLevel
            }}
            · {{ record.criterion }}
</template><template v-else-if="column.key === 'state'">
            {{ record.action === 'CREATE' ? '新建' : '保留' }} ·
            <Tag>{{ status[record.status] }}</Tag>
          </template>
        </template>
      </Table>
    </section>
  </Modal>
</template>
<style scoped>
h3 {
  margin-top: 16px;
}

p {
  margin: 8px 0;
}
</style>
