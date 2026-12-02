<script setup lang="ts">
import type {
  AllowanceMode,
  SecondaryJob,
  SecondaryPolicy,
} from '#/api/fdmhrm/secondary-allowance';

import { computed, onScopeDispose, reactive, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Form,
  FormItem,
  Input,
  Modal,
  RadioButton,
  RadioGroup,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';

import {
  proposeSecondaryAllowance,
  reviewSecondaryAllowance,
  secondaryContext,
} from '#/api/fdmhrm/secondary-allowance';

import { money } from './format';

const props = defineProps<{
  employeeId: number;
  month: string;
  name: string;
  periodId: number;
}>();
const emit = defineEmits<{ close: [] }>();
const busy = ref(false);
const errorMessage = ref('');
const first = ref(props.month);
const last = ref(props.month);
const data = ref<Awaited<ReturnType<typeof secondaryContext>>>();
const labels: Record<string, string> = {
  PENDING: '待复核',
  APPROVED: '已核准',
  REJECTED: '已退回',
  SUPERSEDED: '历史版',
  SUM: '叠加',
  CAP: '兼岗合计封顶',
  STOP: '停用',
};
interface Amount {
  id: number;
  monthly: string;
  first: string;
  last: string;
}
const choice = ref<number>();
const checking = ref<SecondaryPolicy>();
const editing = ref(false);
const note = ref('');
const blank = () => ({
  prior: undefined as number | undefined,
  requestKey: '',
  mode: 'SUM' as AllowanceMode,
  base: '',
  cap: '',
  ref: '',
  basis: '',
  lines: [] as Amount[],
});
const form = reactive(blank());
const options = computed(() =>
  (data.value?.assignments ?? []).map((j) => ({
    value: j.assignment_id,
    label: `${j.dept_name} / ${j.post_name} · #${j.assignment_id}`,
  })),
);
function job(id: number) {
  return data.value?.assignments.find((r) => r.assignment_id === id);
}
const amount = (n: null | number) =>
  n === null || n === undefined ? '' : (n / 100).toFixed(2);
function cents(v: string) {
  const n = v.trim();
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(n))
    throw new Error('请明确填写非负金额，单位元，最多两位小数。');
  const [whole, frac = ''] = n.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}
function partial(j: SecondaryJob | undefined) {
  if (!j) return { first: false, last: false };
  const end = j.end_date;
  const start = j.start_date;
  const f = start.slice(0, 7) >= first.value && start.slice(8, 10) !== '01';
  const endMonth = end?.slice(0, 7);
  const monthLength = end
    ? new Date(
        Date.UTC(Number(end.slice(0, 4)), Number(end.slice(5, 7)), 0),
      ).getUTCDate()
    : 0;
  return {
    first: f,
    last:
      !!end &&
      !!endMonth &&
      endMonth <= last.value &&
      Number(end.slice(8, 10)) !== monthLength &&
      !(f && start.slice(0, 7) === endMonth),
  };
}
let serial = 0;
async function load() {
  const run = ++serial;
  data.value = undefined;
  editing.value = false;
  checking.value = undefined;
  errorMessage.value = '';
  if (!first.value || !last.value || last.value < first.value) {
    busy.value = false;
    errorMessage.value = '请选择有起止顺序的工资月。';
    return;
  }
  busy.value = true;
  try {
    const result = await secondaryContext(
      props.periodId,
      props.employeeId,
      first.value,
      last.value,
    );
    if (run === serial) data.value = result;
  } catch (error) {
    if (run === serial)
      errorMessage.value =
        error instanceof Error ? error.message : '读取兼岗方案失败。';
  } finally {
    if (run === serial) busy.value = false;
  }
}
watch(() => [props.periodId, props.employeeId, first.value, last.value], load, {
  immediate: true,
  flush: 'sync',
});
onScopeDispose(() => {
  serial++;
});
function start(p?: SecondaryPolicy, stop = false) {
  if (p && (first.value !== p.first_month || last.value !== p.last_month)) {
    errorMessage.value =
      '请将查询月份设为原核准版本的完整起止月，再更正或停用。';
    return;
  }
  const policyMode = p?.mode === 'CAP' ? 'CAP' : 'SUM';
  Object.assign(form, blank(), {
    requestKey: buildUUID(),
    prior: p?.id,
    mode: stop ? 'STOP' : policyMode,
    base: stop ? '0' : amount(p?.base_cents ?? null),
    cap: p && !stop ? amount(p.cap_cents) : '',
    lines:
      p && !stop
        ? p.lines
            .filter((l) => job(l.assignment_id))
            .map((l) => ({
              id: l.assignment_id,
              monthly: amount(l.monthly_cents),
              first: amount(l.first_partial_cents),
              last: amount(l.last_partial_cents),
            }))
        : [],
  });
  checking.value = undefined;
  choice.value = undefined;
  errorMessage.value = '';
  editing.value = true;
}
function add() {
  if (choice.value && !form.lines.some((l) => l.id === choice.value))
    form.lines.push({ id: choice.value, monthly: '', first: '', last: '' });
  choice.value = undefined;
}
async function save(decision?: boolean) {
  const run = serial;
  if (busy.value || !data.value) return;
  busy.value = true;
  errorMessage.value = '';
  try {
    if (decision !== null && decision !== undefined && checking.value) {
      if (!note.value.trim()) throw new Error('请填写复核依据。');
      await reviewSecondaryAllowance(
        checking.value.id,
        props.periodId,
        props.employeeId,
        decision,
        note.value.trim(),
      );
    } else {
      if (
        !form.ref.trim() ||
        !form.basis.trim() ||
        (form.lines.length === 0 && form.mode !== 'STOP')
      )
        throw new Error('请核对任职、批准档号和组成依据。');
      await proposeSecondaryAllowance({
        periodId: props.periodId,
        employeeId: props.employeeId,
        firstMonth: first.value,
        lastMonth: last.value,
        priorId: form.prior,
        mode: form.mode,
        baseCents: cents(form.base),
        capCents: form.mode === 'CAP' ? cents(form.cap) : null,
        approvalRef: form.ref.trim(),
        basis: form.basis.trim(),
        requestKey: form.requestKey,
        lines: form.lines.map((l) => ({
          assignmentId: l.id,
          monthlyCents: cents(l.monthly),
          firstPartialCents: partial(job(l.id)).first ? cents(l.first) : null,
          lastPartialCents: partial(job(l.id)).last ? cents(l.last) : null,
        })),
      });
    }
    if (run === serial) await load();
  } catch (error) {
    if (run === serial)
      errorMessage.value =
        error instanceof Error ? error.message : '办理失败，可使用原申请重试。';
  } finally {
    if (run === serial) busy.value = false;
  }
}
</script>
<template>
  <Modal
    open
    :title="`${name} · 兼岗津贴`"
    :footer="null"
    width="850px"
    @cancel="emit('close')"
  >
    <p>
      按付薪主体核对员工的兼岗及原工资项“其他津贴”。核准总额由非兼岗部分和各兼岗批准金额组成。
    </p>
    <Space>
      <label>生效月 <Input v-model:value="first" type="month" aria-label="生效月" /></label>
      <label>截止月 <Input v-model:value="last" type="month" aria-label="截止月" /></label>
      <Button :disabled="busy" @click="load">刷新方案</Button>
    </Space>
    <Alert v-if="errorMessage" type="error" :message="errorMessage" />
    <template v-if="data">
      <p v-if="!data.assignments.length">当前月份范围没有可核实的兼岗任职。</p>
      <p v-if="!data.policies.length">
        本范围没有可见的兼岗津贴方案。未设有效方案的月份按原工资项核对。
      </p>
      <Button
        v-if="data.assignments.length && !editing"
        :disabled="busy"
        @click="start()"
      >
        提报兼岗津贴方案
      </Button>
      <Form v-if="editing" layout="vertical" class="my-3">
        <strong>{{ form.prior ? `源版本 #${form.prior}` : '新方案' }} ·
          {{ first }} 至 {{ last }}</strong>
        <template v-if="form.mode !== 'STOP'">
          <FormItem label="兼岗合计方式">
            <RadioGroup v-model:value="form.mode">
              <RadioButton value="SUM">叠加</RadioButton><RadioButton value="CAP">兼岗合计封顶</RadioButton>
            </RadioGroup>
          </FormItem>
          <FormItem v-if="form.mode === 'CAP'" label="每月兼岗合计上限（元）">
            <Input v-model:value="form.cap" />
          </FormItem>
          <FormItem label="原其他津贴中每月非兼岗部分（元）">
            <Input
              v-model:value="form.base"
              placeholder="无此部分时明确填写 0"
            />
          </FormItem>
          <FormItem label="有效兼岗任职">
            <Space>
              <Select
                v-model:value="choice"
                style="min-width: 240px"
                :options="options"
              /><Button @click="add">加入任职</Button>
            </Space>
          </FormItem>
          <section
            v-for="(line, i) in form.lines"
            :key="line.id"
            class="my-2 border-t pt-2"
          >
            <p>
              {{ job(line.id)?.dept_name }} / {{ job(line.id)?.post_name }} ·
              任职 #{{ line.id }} · {{ job(line.id)?.start_date }} 至
              {{ job(line.id)?.end_date ?? '持续有效' }}
            </p>
            <Space wrap>
              <FormItem label="完整月批准金额（元）">
                <Input v-model:value="line.monthly" />
              </FormItem>
              <FormItem
                v-if="partial(job(line.id)).first"
                label="起始部分月批准总额（元）"
              >
                <Input v-model:value="line.first" />
              </FormItem>
              <FormItem
                v-if="partial(job(line.id)).last"
                label="结束部分月批准总额（元）"
              >
                <Input v-model:value="line.last" />
              </FormItem>
              <Button @click="form.lines.splice(i, 1)">移除任职</Button>
            </Space>
          </section>
        </template>
        <FormItem label="企业批准档号">
          <Input v-model:value="form.ref" :maxlength="180" />
        </FormItem>
        <FormItem label="工资项组成、叠加封顶或更正依据">
          <Textarea v-model:value="form.basis" :maxlength="300" />
        </FormItem>
        <Space>
          <Button type="primary" :loading="busy" @click="save()">
            提交独立复核
</Button><Button :disabled="busy" @click="editing = false"> 取消提报 </Button>
        </Space>
      </Form>
      <section
        v-for="p in data.policies"
        :key="p.id"
        class="my-3 border-t pt-2"
      >
        <strong>#{{ p.id }} {{ labels[p.status] }} · {{ labels[p.mode] }} ·
          {{ p.first_month }} 至 {{ p.last_month }}</strong>
        <p>
          核准档号 {{ p.approval_ref }} · {{ p.basis }} · 提报人 #{{
            p.submitted_by
          }}<span v-if="p.reviewed_by">
            · 复核人 #{{ p.reviewed_by }} · {{ p.review_note }}</span>
        </p>
        <p v-if="p.mode !== 'STOP'">
          非兼岗部分 {{ money(p.base_cents) }} 元<span
            v-if="p.cap_cents !== null && p.cap_cents !== undefined"
            >，兼岗合计上限 {{ money(p.cap_cents) }} 元</span>
        </p>
        <p v-for="line in p.lines" :key="line.assignment_id">
          {{ line.dept_name }} / {{ line.post_name }} · 任职 #{{
            line.assignment_id
          }}
          · {{ line.start_date }} 至 {{ line.end_date ?? '持续有效' }} · 完整月
          {{ money(line.monthly_cents) }} 元<span
            v-if="
              line.first_partial_cents !== null &&
              line.first_partial_cents !== undefined
            "
            >，起始部分月 {{ money(line.first_partial_cents) }} 元</span><span
            v-if="
              line.last_partial_cents !== null &&
              line.last_partial_cents !== undefined
            "
            >，结束部分月 {{ money(line.last_partial_cents) }} 元</span>
        </p>
        <Space v-if="!editing && !checking">
          <Button
            v-if="p.status === 'PENDING'"
            @click="
              checking = p;
              note = '';
            "
          >
            复核本版
          </Button>
          <Button v-if="p.status === 'APPROVED'" @click="start(p)">
            更正本版
</Button><Button
            v-if="p.status === 'APPROVED' && p.mode !== 'STOP'"
            @click="start(p, true)"
          >
            提报停用
          </Button>
        </Space>
        <Form v-if="checking?.id === p.id" layout="vertical">
          <FormItem label="独立复核依据">
            <Input v-model:value="note" :maxlength="255" />
          </FormItem>
          <Space>
            <Button :loading="busy" @click="save(true)">核准此版</Button><Button :disabled="busy" @click="save(false)">退回</Button><Button @click="checking = undefined">取消复核</Button>
          </Space>
        </Form>
      </section>
    </template>
  </Modal>
</template>
