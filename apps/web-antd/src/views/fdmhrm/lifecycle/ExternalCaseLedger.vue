<script setup lang="ts">
import type { CaseDetail } from '#/api/fdmhrm/lifecycle';
import type {
  ExternalDecision,
  ExternalExpectation,
  ExternalHistory,
  ExternalKind,
  ExternalResult,
} from '#/api/fdmhrm/lifecycle-external';

import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';

import { useUserStore } from '@vben/stores';
import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  DatePicker,
  FormItem,
  Input,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';

import {
  addExternalExpectation,
  decideExternalReceipt,
  externalEvents,
  externalKinds,
  externalResults,
  externalStates,
  getExternalExpectations,
  getExternalHistory,
  putExternalReceipt,
} from '#/api/fdmhrm/lifecycle-external';
const props = defineProps<{ canManage: boolean; detail: CaseDetail }>();
const me = useUserStore();
const myId = computed(() => Number(me.userInfo?.id ?? me.userInfo?.userId));
const editable = computed(
  () => props.canManage && props.detail.status === 'OPEN',
);
const tasks = computed(() =>
  props.detail.tasks
    .filter((t) => t.status === 'OPEN')
    .map((t) => ({ value: t.id, label: t.title })),
);
const busy = ref(false);
const error = ref('');
const events = ref<ExternalHistory[]>([]);
const historyId = ref<number>();
const rows = ref<ExternalExpectation[]>([]);
const selected = ref<ExternalExpectation>();
type Mode = 'EXPECT' | 'RECEIPT' | ExternalDecision;
const mode = ref<Mode>();
const empty = () => ({
  taskId: undefined as number | undefined,
  kind: undefined as ExternalKind | undefined,
  systemCode: '',
  expectedOp: '',
  basis: '',
  receiptNo: '',
  receiptDate: '',
  result: undefined as ExternalResult | undefined,
  actualOp: '',
  note: '',
});
const form = reactive(empty());
let hist = 0;
let last = '';
let request = '';
let serial = 0;
const options = (o: Record<string, string>) =>
  Object.entries(o).map(([value, label]) => ({ value, label }));
function fail(e: unknown) {
  error.value = e instanceof Error ? e.message : '对账操作失败，请核对后重试';
}
async function load() {
  const v = ++serial;
  rows.value = [];
  selected.value = undefined;
  mode.value = undefined;
  historyId.value = undefined;
  events.value = [];
  ++hist;
  error.value = '';
  try {
    const a = await getExternalExpectations(props.detail.id);
    if (v === serial) rows.value = a;
  } catch (error) {
    if (v === serial) fail(error);
  }
}
watch(() => props.detail.id, load, { immediate: true });
onBeforeUnmount(() => {
  serial++;
  hist++;
});
async function history(id: number) {
  const v = ++hist;
  historyId.value = id;
  events.value = [];
  error.value = '';
  try {
    const a = await getExternalHistory(props.detail.id, id);
    if (v === hist) events.value = a;
  } catch (error) {
    if (v === hist) fail(error);
  }
}
function start(m: Mode, row?: ExternalExpectation) {
  selected.value = row;
  mode.value = m;
  error.value = '';
  Object.assign(form, empty());
  if (row) void history(row.id);
}
function key(body: object) {
  const s = JSON.stringify(body);
  if (s !== last) {
    last = s;
    request = buildUUID();
  }
  return request;
}
function allowedReview(r: ExternalExpectation) {
  return (
    myId.value > 0 && myId.value !== r.reporterId && r.status === 'REPORTED'
  );
}
async function submit() {
  if (!editable.value || busy.value || !mode.value) return;
  const r = selected.value;
  error.value = '';
  if (!form.basis.trim()) {
    error.value = '请填写审批或核对凭据编号';
    return;
  }
  const caseId = props.detail.id;
  const v = serial;
  busy.value = true;
  try {
    let id: number;
    if (mode.value === 'EXPECT') {
      if (
        !form.taskId ||
        !form.kind ||
        !form.systemCode.trim() ||
        !form.expectedOp.trim()
      )
        throw new Error('请选择办理清单、系统及期望操作');
      const b = {
        caseId,
        taskId: form.taskId,
        kind: form.kind,
        systemCode: form.systemCode.trim(),
        expectedOp: form.expectedOp.trim(),
        approvalRef: form.basis.trim(),
      };
      id = await addExternalExpectation({ ...b, requestKey: key(b) });
    } else if (r && mode.value === 'RECEIPT') {
      if (
        !form.receiptNo.trim() ||
        !form.receiptDate ||
        !form.result ||
        !form.actualOp.trim()
      )
        throw new Error('请按外部原始凭据填写编号、日期、实际结果与操作');
      const b = {
        caseId,
        id: r.id,
        expectedRevision: r.revision,
        attempt: r.attempt,
        receiptNo: form.receiptNo.trim(),
        receiptDate: form.receiptDate,
        result: form.result,
        actualOp: form.actualOp.trim(),
        basisRef: form.basis.trim(),
        note: form.note.trim() || undefined,
      };
      id = await putExternalReceipt({ ...b, requestKey: key(b) });
    } else if (r && mode.value !== 'RECEIPT') {
      if (!form.note.trim())
        throw new Error('请填写独立核对结论或差异处置记录');
      const b = {
        caseId,
        id: r.id,
        expectedRevision: r.revision,
        decision: mode.value,
        basisRef: form.basis.trim(),
        note: form.note.trim(),
      };
      id = await decideExternalReceipt({ ...b, requestKey: key(b) });
    } else return;
    if (v === serial) {
      await load();
      if (caseId === props.detail.id) await history(id);
    }
  } catch (error) {
    if (v === serial) fail(error);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="my-3 border p-3">
    <h3>外部执行与回执对账</h3>
    <p>在实际外部执行后登记凭据。核对通过后，经办人仍需验收原办理清单。</p>
    <Space>
      <Button @click="load">刷新对账记录</Button><Button v-if="editable && tasks.length" @click="start('EXPECT')">
        登记期望操作
      </Button>
    </Space>
    <Alert v-if="error" class="my-2" type="error" :message="error" />
    <p v-if="!rows.length && !error">此单尚无外部执行登记</p>
    <div v-for="r in rows" :key="r.id" class="my-3 border-b py-2">
      <strong>{{ r.taskTitle }} · {{ externalStates[r.status] }}</strong>
      <p>
        {{ externalKinds[r.kind] }} / {{ r.systemCode }} · 第 {{ r.attempt }} 次
        · v{{ r.revision }}
      </p>
      <p>
        期望操作 {{ r.expectedOp }} · 原审批 {{ r.approvalRef }} ·
        {{
          r.templateId
            ? `冻结模板 #${r.templateId} v${r.templateRevision}`
            : '原始清单'
        }}
      </p>
      <Space wrap>
        <Button size="small" @click="history(r.id)">对账历史</Button>
        <Button
          v-if="editable && r.status === 'WAITING'"
          @click="start('RECEIPT', r)"
        >
          登记实际回执
        </Button>
        <Button v-if="editable && allowedReview(r)" @click="start('VERIFY', r)">
          独立复核通过
</Button><Button
          v-if="editable && allowedReview(r)"
          @click="start('DISPUTE', r)"
        >
          登记复核差异
        </Button>
        <Button
          v-if="editable && ['FAILED', 'DIFFERENCE'].includes(r.status)"
          @click="start('RETRY', r)"
        >
          登记处置并重办
        </Button>
      </Space>
      <p v-if="editable && r.status === 'REPORTED' && !allowedReview(r)">
        等待其他经办人独立核对原始回执
      </p>
    </div>
    <div v-if="mode && editable">
      <h4>
        {{
          mode === 'EXPECT'
            ? '登记预期操作'
            : mode === 'RECEIPT'
              ? '登记实际回执'
              : externalEvents[mode]
        }}
      </h4>
      <template v-if="mode === 'EXPECT'">
        <FormItem label="关联待办清单">
          <Select v-model:value="form.taskId" :options="tasks" />
</FormItem><FormItem label="外部系统类型">
          <Select
            v-model:value="form.kind"
            :options="options(externalKinds)"
          />
</FormItem><FormItem label="企业系统编码">
          <Input
            v-model:value="form.systemCode"
            :maxlength="40"
            placeholder="企业配置使用的字母、数字、下划线或连字符"
          />
</FormItem><FormItem label="批准的期望操作">
          <Input v-model:value="form.expectedOp" :maxlength="100" />
        </FormItem>
      </template>
      <template v-else-if="mode === 'RECEIPT'">
        <FormItem label="外部回执编号">
          <Input v-model:value="form.receiptNo" :maxlength="100" />
</FormItem><FormItem label="外部回执日期">
          <DatePicker
            v-model:value="form.receiptDate"
            class="w-full"
            value-format="YYYY-MM-DD"
          />
</FormItem><FormItem label="外部记录结果">
          <Select
            v-model:value="form.result"
            :options="options(externalResults)"
          />
</FormItem><FormItem label="外部实际操作">
          <Input v-model:value="form.actualOp" :maxlength="100" />
        </FormItem>
      </template>
      <FormItem label="审批或核对凭据编号">
        <Input v-model:value="form.basis" :maxlength="100" />
</FormItem><FormItem v-if="mode !== 'EXPECT'" label="核对或处置说明">
        <Textarea v-model:value="form.note" :maxlength="300" />
      </FormItem>
      <Space>
        <Button type="primary" :loading="busy" @click="submit">
          保存对账记录
</Button><Button :disabled="busy" @click="mode = undefined">取消</Button>
      </Space>
    </div>
    <section v-if="historyId">
      <h4>记录 #{{ historyId }} 的对账历史</h4>
      <p v-for="e in events" :key="e.revision">
        v{{ e.revision }} · 第 {{ e.attempt }} 次 ·
        {{ externalEvents[e.action] }} · {{ externalStates[e.status] }}<br />
        <span v-if="e.receiptNo">回执 {{ e.receiptNo }} · {{ e.receiptDate }} ·
          {{ e.result && externalResults[e.result] }} · 实际操作 {{ e.actualOp
          }}<br /></span>
        依据 {{ e.basisRef }} · 经办 #{{ e.actorId }} · {{ e.createTime
        }}<span v-if="e.note"> · {{ e.note }}</span>
      </p>
    </section>
  </section>
</template>
