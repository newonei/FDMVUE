<script setup lang="ts">
import type {
  AttendanceRow,
  DayProof,
  PaySources,
} from '#/api/fdmhrm/attendance';
import type { HrmDirectory } from '#/api/fdmhrm/directory';

import { computed, onMounted, reactive, ref } from 'vue';

import {
  Alert,
  Checkbox,
  CheckboxGroup,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
  Textarea,
} from 'ant-design-vue';

import {
  attendancePeriodAction,
  attendanceProofs,
  createAttendancePeriod,
  paySources,
  preparePayTrial,
  reconcileAttendanceDay,
  retireAttendanceDay,
  savePayRule,
  timeOffDay,
} from '#/api/fdmhrm/attendance';

import { clockText, editableDay } from './format';
const props = defineProps<{
  directory: HrmDirectory;
  mode: string;
  period?: AttendanceRow;
  row?: AttendanceRow;
}>();
const emit = defineEmits<{ close: []; saved: [trialId?: number] }>();
const labels: Record<string, string> = {
  period: '建立部门考勤月',
  day: '维护日记录',
  reopen: '重开考勤月',
  retire: '移除失效任职记录',
  rule: '登记薪酬规则版本',
  prepare: '工资试算与追补',
};
const grades = ['A+', 'A', 'B', 'C+', 'C'];
const weekdays = ['一', '二', '三', '四', '五', '六', '日'].map((d, i) => ({
  label: `周${d}`,
  value: i + 1,
}));
const dates = [
  'scheduledStart',
  'scheduledEnd',
  'breakStart',
  'breakEnd',
  'clockIn',
  'clockOut',
] as const;
const day = reactive(editableDay(props.row ?? { id: 0 }));
const dateLabels = [
  '排班开始',
  '排班结束',
  '休息开始',
  '休息结束',
  '上班打卡',
  '下班打卡',
];
const form = reactive({
  companyId: props.period?.company_id
    ? Number(props.period.company_id)
    : (undefined as number | undefined),
  deptId: props.period?.dept_id
    ? Number(props.period.dept_id)
    : (undefined as number | undefined),
  month: String(props.period?.period ?? ''),
  label: '',
  weekdays: [1, 2, 3, 4, 5],
  start: '09:00',
  end: '18:00',
  breakStart: '12:00',
  breakEnd: '13:00',
  reason: '',
  factors: {} as Record<string, number | undefined>,
  costBasis: undefined as string | undefined,
  unpaid: undefined as number | undefined,
  ot: undefined as number | undefined,
  ruleId: undefined as number | undefined,
  resultId: undefined as number | undefined,
  payrollId: undefined as string | undefined,
});
const depts = computed(() =>
  props.directory.departments.filter((d) =>
    props.directory.scopes.some(
      (s) =>
        s.companyId === form.companyId &&
        (s.deptId === null || s.deptId === d.id),
    ),
  ),
);
const busy = ref(false);
const errorMessage = ref('');
const sources = ref<PaySources>();
const available = ref<DayProof[]>();
const claims = ref<Record<number, number>>({});
const proofLabels: Record<string, string> = {
  LEAVE: '请假',
  TIME_OFF: '调休',
  OVERTIME: '加班',
  CLOCK_CORRECTION: '补卡',
};
const dayPolicy = ref<Awaited<ReturnType<typeof timeOffDay>>>();
const overtimeMode = ref('PAY');
function selectProof(p: DayProof, selected: boolean) {
  if (!selected) {
    claims.value = Object.fromEntries(
      Object.entries(claims.value).filter(([id]) => Number(id) !== p.id),
    );
    return;
  }
  const minutes =
    p.category === 'CLOCK_CORRECTION'
      ? 0
      : Math.min(
          1440,
          Math.max(0, Number(p.minutes) - Number(p.used_elsewhere)),
        );
  claims.value[p.id] = minutes;
}
onMounted(async () => {
  if (props.mode === 'day' && props.period && props.row) {
    try {
      const [proofs, policy] = await Promise.all([
        attendanceProofs(props.period.id, props.row.id),
        timeOffDay(props.period.id, props.row.id),
      ]);
      available.value = proofs;
      dayPolicy.value = policy;
      overtimeMode.value = policy.allocation.mode ?? 'PAY';
      for (const p of available.value)
        if (p.on_day !== null && p.on_day !== undefined)
          claims.value[p.id] = p.on_day;
    } catch {
      errorMessage.value = '读取本日审批凭证失败，请重新打开记录。';
    }
  }
  if (props.mode === 'prepare' && props.period && props.row) {
    try {
      const r = await paySources(
        props.period.id,
        Number(props.row.employee_id),
      );
      sources.value = r;
      if (r.rules.length === 1) form.ruleId = r.rules[0]?.id;
      if (r.results.length === 1) form.resultId = r.results[0]?.id;
      if (r.payroll.length === 1) form.payrollId = r.payroll[0]?.id;
    } catch {
      errorMessage.value = '试算来源读取失败，请核对员工账号及跨部门授权。';
    }
  }
});
async function submit() {
  if (busy.value) return;
  busy.value = true;
  errorMessage.value = '';
  try {
    let trialId: number | undefined;
    switch (props.mode) {
      case 'day': {
        for (const k of dates) day[k] = day[k] || null;
        if (!available.value)
          throw new Error('审批凭证尚未加载，请重新打开日记录。');
        const proofIds = Object.keys(claims.value);
        if (!day.evidence.trim() && proofIds.length > 0)
          day.evidence = `工作台审批 ${proofIds.map((id) => `#${id}`).join('、')}`;
        await reconcileAttendanceDay(
          props.period!.id,
          day,
          claims.value,
          day.overtimeMinutes > 0 ? overtimeMode.value : 'PAY',
        );
        break;
      }
      case 'period': {
        await createAttendancePeriod({
          companyId: form.companyId,
          deptId: form.deptId,
          month: form.month,
          ruleLabel: form.label,
          weekdays: form.weekdays,
          shiftStart: form.start,
          shiftEnd: form.end,
          breakStart: form.breakStart || null,
          breakEnd: form.breakEnd || null,
        });
        break;
      }
      case 'prepare': {
        if (!form.ruleId || !form.resultId || !form.payrollId)
          throw new Error('请选定工资行、已确认绩效和生效规则。');
        trialId = await preparePayTrial({
          periodId: props.period!.id,
          employeeId: props.row!.employee_id,
          ruleId: form.ruleId,
          resultId: form.resultId,
          payrollRowId: form.payrollId,
          bookingPeriod: form.month,
        });
        break;
      }
      case 'reopen': {
        await attendancePeriodAction(props.period!.id, 'reopen', form.reason);
        break;
      }
      case 'retire': {
        await retireAttendanceDay(props.period!.id, props.row!.id, form.reason);
        break;
      }
      case 'rule': {
        if (form.unpaid === null || form.unpaid === undefined)
          throw new Error('请填写审批规则中的扣薪小时标准。');
        const coefficients = Object.fromEntries(
          Object.entries(form.factors).filter(
            ([, v]) => v !== null && v !== undefined,
          ),
        );
        await savePayRule({
          companyId: form.companyId,
          deptId: form.deptId,
          startPeriod: form.month,
          label: form.label,
          coefficients,
          costBasis: form.costBasis,
          unpaidHourCents: Math.round(form.unpaid * 100),
          overtimeHourCents:
            form.ot === null || form.ot === undefined
              ? null
              : Math.round(form.ot * 100),
          overtimeSource:
            form.ot === null || form.ot === undefined ? null : 'shiftAllowance',
        });
        break;
      }
    }
    message.success('已保存');
    emit('saved', trialId);
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '保存失败，请核对输入数据。';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Modal
    open
    :title="labels[mode]"
    width="680px"
    :confirm-loading="busy"
    @cancel="emit('close')"
    @ok="submit"
  >
    <Form layout="vertical">
      <template v-if="mode === 'period' || mode === 'rule'">
        <div class="cols">
          <FormItem label="公司" required>
            <Select
              v-model:value="form.companyId"
              :options="
                directory.companies.map((d) => ({ label: d.name, value: d.id }))
              "
              @change="form.deptId = undefined"
            />
          </FormItem>
          <FormItem label="部门" required>
            <Select
              v-model:value="form.deptId"
              :options="depts.map((d) => ({ label: d.name, value: d.id }))"
            />
          </FormItem>
        </div>
        <div class="cols">
          <FormItem
            :label="mode === 'period' ? '考勤月' : '规则生效月'"
            required
          >
            <Input v-model:value="form.month" type="month" />
          </FormItem>
          <FormItem
            :label="mode === 'period' ? '排班方案名称' : '批准的规则名称及版本'"
            required
          >
            <Input v-model:value="form.label" :maxlength="100" />
          </FormItem>
        </div>
      </template>
      <template v-if="mode === 'period'">
        <FormItem label="每周排班日" required>
          <CheckboxGroup v-model:value="form.weekdays" :options="weekdays" />
        </FormItem>
        <div class="cols">
          <FormItem label="上班时间">
            <Input v-model:value="form.start" type="time" />
</FormItem><FormItem label="下班时间">
            <Input v-model:value="form.end" type="time" />
          </FormItem>
          <FormItem label="休息开始">
            <Input v-model:value="form.breakStart" type="time" />
</FormItem><FormItem label="休息结束">
            <Input v-model:value="form.breakEnd" type="time" />
          </FormItem>
        </div>
      </template>
      <template v-else-if="mode === 'rule'">
        <FormItem
          label="批准的跨部门应发成本分摊依据"
          help="跨部门结算必须选择公司批准的依据；未配置时仅可结算单一部门。"
        >
          <Select
            v-model:value="form.costBasis"
            allow-clear
            placeholder="选择批准的分摊依据"
            :options="[
              { value: 'ASSIGNMENT_DAYS', label: '按主岗有效任职日' },
              { value: 'WORKED_MINUTES', label: '按日实际班内出勤分钟' },
              { value: 'SCHEDULED_MINUTES', label: '按日排班分钟' },
            ]"
          />
        </FormItem>
        <FormItem label="已批准的绩效等级系数">
          <div class="factors">
            <label v-for="g in grades" :key="g">{{ g
              }}<InputNumber
                v-model:value="form.factors[g]"
                :min="0"
                :max="100"
                :precision="4"
            /></label>
          </div>
        </FormItem>
        <div class="cols">
          <FormItem label="缺勤与扣薪假标准（元/小时）" required>
            <InputNumber v-model:value="form.unpaid" :min="0" :precision="2" />
          </FormItem>
          <FormItem
            label="已批加班折入岗位工时补贴（元/小时）"
            help="留空时沿用原工资表补贴。"
          >
            <InputNumber v-model:value="form.ot" :min="0" :precision="2" />
          </FormItem>
        </div>
      </template>
      <template v-else-if="mode === 'day'">
        <p>
          {{ row?.name }} · {{ clockText(row?.work_date, true) }} · 版本
          {{ row?.revision }}
        </p>
        <div class="cols">
          <FormItem v-for="(key, i) in dates" :key="key" :label="dateLabels[i]">
            <input v-model="day[key]" type="datetime-local" class="clock" />
          </FormItem>
        </div>
        <div class="cols">
          <FormItem label="已批请假（分钟）">
            <InputNumber
              v-model:value="day.leaveMinutes"
              :min="0"
              :max="1440"
            />
</FormItem><FormItem label="其中扣薪假（分钟）">
            <InputNumber
              v-model:value="day.unpaidMinutes"
              :min="0"
              :max="1440"
            />
          </FormItem>
          <FormItem label="已批加班（分钟）">
            <InputNumber
              v-model:value="day.overtimeMinutes"
              :min="0"
              :max="1440"
            />
          </FormItem>
          <FormItem label="剩余缺勤处理">
            <Select
              v-model:value="day.disposition"
              :options="[
                { label: '待核对', value: 'PENDING' },
                { label: '核准缺勤扣薪', value: 'ABSENT' },
                { label: '有据豁免', value: 'EXCUSED' },
              ]"
            />
          </FormItem>
        </div>
        <FormItem
          v-if="available?.length"
          label="本日有效的员工自助审批"
          help="请假、调休和加班的核销合计需与上方日记录一致。"
        >
          <div v-for="p in available" :key="p.id">
            <Checkbox
              :checked="claims[p.id] !== null && claims[p.id] !== undefined"
              @change="selectProof(p, $event.target.checked)"
            >
              #{{ p.id }} {{ proofLabels[p.category] }} ·
              {{ clockText(p.date_from, true) }} 至
              {{ clockText(p.date_to, true) }}
            </Checkbox>
            <template v-if="p.category !== 'CLOCK_CORRECTION'">
              可分配 {{ Number(p.minutes) - Number(p.used_elsewhere) }} 分钟
              <InputNumber
                v-if="claims[p.id] !== null && claims[p.id] !== undefined"
                v-model:value="claims[p.id]"
                :min="1"
                :max="
                  Math.min(1440, Number(p.minutes) - Number(p.used_elsewhere))
                "
              />
            </template>
          </div>
        </FormItem>
        <FormItem
          v-if="
            Number(dayPolicy?.policy.enabled) === 1 && day.overtimeMinutes > 0
          "
          label="已批加班结算方式"
        >
          <Select
            v-model:value="overtimeMode"
            :options="[
              { value: 'PAY', label: '工资结算' },
              {
                value: 'TIME_OFF',
                label: `折入调休余额（系数 ${dayPolicy?.policy.factor}）`,
              },
            ]"
          />
        </FormItem>
        <FormItem label="打卡、假单或加班审批凭证">
          <Input v-model:value="day.evidence" :maxlength="255" />
        </FormItem>
        <FormItem label="异常处理依据">
          <Textarea v-model:value="day.reviewNote" :maxlength="500" />
        </FormItem>
      </template>
      <template v-else-if="mode === 'prepare'">
        <p>{{ row?.name }} · 工资期 {{ period?.period }}</p>
        <Alert
          v-if="
            sources &&
            (!sources.rules.length ||
              !sources.payroll.length ||
              !sources.results.length)
          "
          type="warning"
          show-icon
          :message="
            [
              sources.rules.length ? '' : '请为结算部门登记生效规则',
              sources.payroll.length
                ? ''
                : '请在薪酬管理中核对本公司工资行和已绑定账号',
              sources.results.length
                ? ''
                : '未找到可确认公司归属且已公示、员工确认的当月绩效',
            ]
              .filter(Boolean)
              .join('。')
          "
        />
        <FormItem label="结算部门适用规则" required>
          <Select
            v-model:value="form.ruleId"
            :options="
              sources?.rules.map((r) => ({
                label: `${r.label} · ${r.start_period}`,
                value: r.id,
              }))
            "
          />
        </FormItem>
        <FormItem label="已公示且员工确认的月度绩效" required>
          <Select
            v-model:value="form.resultId"
            :options="
              sources?.results.map((r) => ({
                label: `批次 ${r.batch_id} · ${r.grade} · ${
                  r.company_basis === 'FROZEN_ASSIGNMENT'
                    ? '期末主岗快照'
                    : '历史唯一部门归属'
                }`,
                value: r.id,
              }))
            "
          />
        </FormItem>
        <FormItem label="已核验账号的工资来源" required>
          <Select
            v-model:value="form.payrollId"
            :options="
              sources?.payroll.map((r) => ({
                label: `${r.department} · v${r.version} · ${r.id}`,
                value: r.id,
              }))
            "
          />
        </FormItem>
        <FormItem
          label="入账月"
          help="首次试算选择原工资月，已复核工资更正选择后续月份。"
        >
          <Input v-model:value="form.month" type="month" />
        </FormItem>
      </template>
      <FormItem v-else label="办理原因" required>
        <Textarea v-model:value="form.reason" :maxlength="500" />
      </FormItem>
      <Alert
        v-if="errorMessage"
        type="error"
        :message="errorMessage"
        show-icon
      />
    </Form>
  </Modal>
</template>
<style scoped>
.cols {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 0 14px;
}

.factors {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.factors label {
  display: grid;
}

.clock {
  width: 100%;
  padding: 4px 8px;
  border: 1px solid #c8c8c8;
  border-radius: 5px;
}
</style>
