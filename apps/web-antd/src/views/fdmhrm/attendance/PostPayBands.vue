<script setup lang="ts">
import type {
  BandCareerGrade,
  BandRecord,
  BandScope,
  CoefficientRule,
  PlanOption,
} from '#/api/fdmhrm/post-pay-band';

import { computed, onScopeDispose, ref, watch } from 'vue';

import {
  Alert,
  Button,
  DatePicker,
  Form,
  FormItem,
  Input,
  InputNumber,
  Modal,
  Pagination,
  Select,
  Space,
  Table,
} from 'ant-design-vue';

import {
  bandCareerGrades,
  bandHistory,
  bandItems,
  bandPosts,
  coefficientRules,
  proposeBand,
  reviewBand,
} from '#/api/fdmhrm/post-pay-band';

import { money } from './format';
const props = defineProps<{
  asOf?: string;
  companyId?: number;
  deptId?: number;
  month?: string;
  periodId?: number;
  postId?: number;
  scopeLabel?: string;
}>();
const emit = defineEmits<{ close: [] }>();
const scope = computed<BandScope | undefined>(() => {
  if (props.periodId && !props.companyId && !props.deptId)
    return { periodId: props.periodId };
  if (!props.periodId && props.companyId && props.deptId)
    return { companyId: props.companyId, deptId: props.deptId };
  return undefined;
});
const page = ref(1);
const plans = ref<PlanOption[]>([]);
const rows = ref<BandRecord[]>([]);
const total = ref(0);
const ruleError = ref('');
const rules = ref<CoefficientRule[]>([]);
const careerGrades = ref<BandCareerGrade[]>([]);
const gradeError = ref('');
const limitGrade = ref(false);
let gradeTicket = 0;
let ruleTicket = 0;
const busy = ref(false);
const editing = ref(false);
const errorMessage = ref('');
const loadError = ref('');
const loading = ref(false);
const loadingPosts = ref(false);
const note = ref('');
const postError = ref('');
const reviewing = ref<BandRecord>();
const fresh = () => ({
  postPlanId: undefined as number | undefined,
  bandCode: '',
  label: '',
  item: 'base',
  coefficientRuleId: undefined as number | undefined,
  careerGradeVersionId: undefined as number | undefined,
  effectiveDate: props.asOf || (props.month ? `${props.month}-01` : ''),
  endDate: undefined as string | undefined,
  min: undefined as number | undefined,
  max: undefined as number | undefined,
  approvalRef: '',
});
const form = ref(fresh());
let contextRevision = 0;
let key = '';
let listTicket = 0;
let postTicket = 0;
const valid = computed(() =>
  Boolean(
    scope.value &&
    form.value.postPlanId &&
    (!limitGrade.value ||
      careerGrades.value.some(
        (g) => g.versionId === form.value.careerGradeVersionId,
      )) &&
    form.value.label.trim() &&
    /^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(form.value.bandCode) &&
    form.value.min !== null &&
    form.value.min !== undefined &&
    form.value.max !== null &&
    form.value.max !== undefined &&
    form.value.max >= form.value.min &&
    form.value.approvalRef.trim() &&
    form.value.effectiveDate &&
    (!form.value.endDate || form.value.endDate >= form.value.effectiveDate),
  ),
);
async function load() {
  const ticket = ++listTicket;
  loadError.value = '';
  rows.value = [];
  total.value = 0;
  loading.value = !!scope.value;
  if (!scope.value) return;
  try {
    const result = await bandHistory(scope.value, page.value, props.postId);
    if (ticket === listTicket) {
      rows.value = result.list;
      total.value = result.total;
    }
  } catch (error) {
    if (ticket === listTicket)
      loadError.value = error instanceof Error ? error.message : '薪档读取失败';
  } finally {
    if (ticket === listTicket) loading.value = false;
  }
}
watch(
  [scope, () => props.postId, () => props.month, () => props.asOf],
  () => {
    ++contextRevision;
    ++listTicket;
    rows.value = [];
    total.value = 0;
    page.value = 1;
    busy.value = false;
    editing.value = false;
    reviewing.value = undefined;
    note.value = '';
    errorMessage.value = '';
    form.value = fresh();
  },
  { flush: 'sync' },
);
watch(
  [scope, () => props.postId, () => props.month, () => props.asOf, page],
  load,
  { immediate: true },
);
onScopeDispose(() => {
  ++contextRevision;
  ++listTicket;
  ++postTicket;
  ++ruleTicket;
  ++gradeTicket;
});
watch(
  () => [
    editing.value,
    scope.value,
    form.value.postPlanId,
    form.value.effectiveDate,
    limitGrade.value,
  ],
  async () => {
    const ticket = ++gradeTicket;
    careerGrades.value = [];
    gradeError.value = '';
    form.value.careerGradeVersionId = undefined;
    if (
      !editing.value ||
      !limitGrade.value ||
      !scope.value ||
      !form.value.postPlanId ||
      !form.value.effectiveDate
    )
      return;
    try {
      const result = await bandCareerGrades(
        scope.value,
        form.value.postPlanId,
        form.value.effectiveDate,
      );
      if (ticket === gradeTicket) careerGrades.value = result;
    } catch (error) {
      if (ticket === gradeTicket)
        gradeError.value =
          error instanceof Error ? error.message : '读取本岗核准职级失败';
    }
  },
  { flush: 'sync' },
);
watch(
  () => [editing.value, form.value.effectiveDate, scope.value, props.postId],
  async () => {
    const ticket = ++postTicket;
    plans.value = [];
    form.value.postPlanId = undefined;
    postError.value = '';
    loadingPosts.value = false;
    if (!editing.value || !form.value.effectiveDate || !scope.value) return;
    loadingPosts.value = true;
    try {
      const list = await bandPosts(
        scope.value,
        form.value.effectiveDate,
        props.postId,
      );
      if (ticket === postTicket) {
        plans.value = props.postId
          ? list.filter((plan) => plan.post_id === props.postId)
          : list;
        if (props.postId && plans.value.length === 1)
          form.value.postPlanId = plans.value[0]?.id;
      }
    } catch (error) {
      if (ticket === postTicket)
        postError.value =
          error instanceof Error ? error.message : '岗位版本读取失败';
    } finally {
      if (ticket === postTicket) loadingPosts.value = false;
    }
  },
  { flush: 'sync' },
);
function openForm() {
  limitGrade.value = false;
  form.value = fresh();
  reviewing.value = undefined;
  errorMessage.value = '';
  key = Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) =>
    part.toString(16).padStart(8, '0'),
  ).join('');
  editing.value = true;
}
watch(
  () => [editing.value, form.value.effectiveDate, form.value.item, scope.value],
  async () => {
    const ticket = ++ruleTicket;
    rules.value = [];
    form.value.coefficientRuleId = undefined;
    ruleError.value = '';
    if (
      !editing.value ||
      form.value.item !== 'performanceBase' ||
      !form.value.effectiveDate ||
      !scope.value
    )
      return;
    try {
      const list = await coefficientRules(
        scope.value,
        form.value.effectiveDate,
      );
      if (ticket === ruleTicket) rules.value = list;
    } catch (error) {
      if (ticket === ruleTicket)
        ruleError.value =
          error instanceof Error ? error.message : '系数规则读取失败';
    }
  },
  { flush: 'sync' },
);
async function transact(action: () => Promise<unknown>) {
  if (busy.value || !scope.value) return;
  const revision = contextRevision;
  busy.value = true;
  errorMessage.value = '';
  try {
    await action();
    if (contextRevision !== revision) return;
    editing.value = false;
    reviewing.value = undefined;
    await load();
  } catch (error) {
    if (contextRevision === revision)
      errorMessage.value = error instanceof Error ? error.message : '办理失败';
  } finally {
    if (contextRevision === revision) busy.value = false;
  }
}
function submit() {
  const f = form.value;
  if (!valid.value || !scope.value) return;
  void transact(() =>
    proposeBand({
      ...scope.value,
      postPlanId: f.postPlanId,
      bandCode: f.bandCode,
      label: f.label.trim(),
      item: f.item,
      effectiveDate: f.effectiveDate,
      endDate: f.endDate || null,
      minCents: Math.round(f.min! * 100),
      maxCents: Math.round(f.max! * 100),
      approvalRef: f.approvalRef.trim(),
      requestKey: key,
      coefficientRuleId: f.coefficientRuleId,
      ...(limitGrade.value && { careerGradeVersionId: f.careerGradeVersionId }),
    }),
  );
}
function review(approve: boolean) {
  if (approve && !canApprove.value) return;
  const id = reviewing.value?.id;
  if (id && note.value.trim())
    void transact(() => reviewBand(id, approve, note.value.trim()));
}
const canApprove = computed(
  () =>
    !reviewing.value?.coefficient_rule_id ||
    Object.keys(reviewing.value.band_coefficients || {}).length > 0,
);
const columns = [
  { title: '岗位 / 职级', key: 'post' },
  { title: '薪档 / 工资项', key: 'band' },
  { title: '生效期间 / 月标准（元）', key: 'range' },
  { title: '审批依据 / 复核', key: 'action' },
];
const states: Record<string, string> = {
  PENDING: '待复核',
  APPROVED: '已核准',
  REJECTED: '已退回',
};
</script>
<template>
  <Modal
    open
    title="岗位薪档"
    :footer="null"
    :width="850"
    @cancel="emit('close')"
  >
    <Space direction="vertical" style="width: 100%">
      <p v-if="scopeLabel">适用范围 {{ scopeLabel }}</p>
      <Alert
        v-if="errorMessage || loadError || postError"
        type="error"
        show-icon
        :message="errorMessage || loadError || postError"
      />
      <Button v-if="scope && !editing && !reviewing" @click="openForm">
        提报岗位薪档
      </Button>
      <Form v-if="editing" layout="vertical" @finish="submit">
        <Space wrap>
          <FormItem label="生效日" required>
            <DatePicker
              v-model:value="form.effectiveDate"
              value-format="YYYY-MM-DD"
            />
          </FormItem>
          <FormItem label="截止日">
            <DatePicker
              v-model:value="form.endDate"
              allow-clear
              value-format="YYYY-MM-DD"
            />
          </FormItem>
          <FormItem label="生效日已核准的岗位 / 职级" required>
            <Select
              v-model:value="form.postPlanId"
              style="min-width: 210px"
              :options="
                plans.map((p) => ({
                  value: p.id,
                  label: `${p.post_name} · ${p.grade}（版本 #${p.id}）`,
                }))
              "
              not-found-content="该日期没有已核准的岗位说明"
            />
          </FormItem>
          <label><input
              v-model="limitGrade"
              type="checkbox"
              :disabled="!form.postPlanId"
            />
            限定员工正式职级</label>
          <FormItem v-if="limitGrade" label="适用的个人职级" required>
            <Select
              v-model:value="form.careerGradeVersionId"
              style="min-width: 200px"
              :options="
                careerGrades.map((g) => ({
                  value: g.versionId,
                  label: `${g.label}（${g.code}）`,
                }))
              "
              not-found-content="该岗位在生效日没有可选的已核准职级"
            />
            <Alert v-if="gradeError" :message="gradeError" type="error" />
          </FormItem>
          <p v-if="!form.effectiveDate">
            请选择薪档生效日，以核对当日已批准的岗位说明和职级。
          </p>
          <p v-else-if="!loadingPosts && !postError && !plans.length">
            该日期没有适用的已核准岗位说明。请核对生效日，或在「岗位说明与编制」提报并复核岗位版本。
          </p>
          <FormItem label="薪档编码" required>
            <Input
              v-model:value="form.bandCode"
              :maxlength="40"
              placeholder="大写字母、数字、下划线或短横线"
            />
          </FormItem>
          <FormItem label="薪档名称" required>
            <Input v-model:value="form.label" :maxlength="80" />
          </FormItem>
          <FormItem label="工资项" required>
            <Select
              v-model:value="form.item"
              :options="
                Object.entries(bandItems).map(([value, label]) => ({
                  value,
                  label,
                }))
              "
              style="width: 134px"
            />
          </FormItem>
          <FormItem
            v-if="form.item === 'performanceBase'"
            label="此岗位职级的绩效系数来源（可选）"
          >
            <Select
              v-model:value="form.coefficientRuleId"
              allow-clear
              style="min-width: 230px"
              placeholder="沿用结算部门规则"
              :options="
                rules.map((r) => ({
                  value: r.id,
                  label: `${r.label} · ${r.start_period}（#${r.id}）`,
                }))
              "
            />
            <Alert v-if="ruleError" type="warning" :message="ruleError" />
            <div v-if="form.coefficientRuleId">
              等级系数
              {{
                Object.entries(
                  rules.find((r) => r.id === form.coefficientRuleId)
                    ?.coefficients || {},
                )
                  .map(([grade, factor]) => `${grade} × ${factor}`)
                  .join('，')
              }}
            </div>
          </FormItem>
          <FormItem label="月标准下限（元）" required>
            <InputNumber
              v-model:value="form.min"
              :min="0"
              :max="9999999999.99"
              :precision="2"
            />
          </FormItem>
          <FormItem label="月标准上限（元）" required>
            <InputNumber
              v-model:value="form.max"
              :min="0"
              :max="9999999999.99"
              :precision="2"
            />
          </FormItem>
          <FormItem label="批准文件编号" required>
            <Input v-model:value="form.approvalRef" :maxlength="160" />
          </FormItem>
</Space><Space>
          <Button
            type="primary"
            html-type="submit"
            :loading="busy"
            :disabled="!valid"
          >
            提报复核
</Button><Button :disabled="busy" @click="editing = false"> 取消 </Button>
        </Space>
      </Form>
      <p v-if="scope && !loading && !loadError && !rows.length && !editing">
        当前范围尚无岗位薪档。可按已核准的岗位说明提报月标准。
      </p>
      <Table
        :loading="loading"
        size="small"
        row-key="id"
        :columns="columns"
        :data-source="rows"
        :pagination="false"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'post'">
            {{ record.post_name || `岗位 #${record.post_id}` }} ·
            {{ record.grade }}<br />岗位说明 #{{ record.post_plan_id
            }}<span v-if="record.career_grade_code"><br />适用个人职级 {{ record.career_grade_label }}（{{
                record.career_grade_code
              }}）</span>
          </template>
          <template v-else-if="column.key === 'band'">
            {{ record.label }}（{{ record.band_code }}）<br />{{
              bandItems[record.item_code]
            }}<span v-if="record.coefficient_rule_id">
              · 系数规则 #{{ record.coefficient_rule_id }}</span>
          </template>
          <template v-else-if="column.key === 'range'">
            {{ record.effective_date }} 至 {{ record.end_date || '长期'
            }}<br />{{ money(record.min_cents) }} 至
            {{ money(record.max_cents) }}
          </template>
          <template v-else>
            {{ record.approval_ref }} · {{ states[record.status] }}<br />{{
              record.review_note
            }}
            <Button
              v-if="record.status === 'PENDING'"
              type="link"
              @click="
                reviewing = record as BandRecord;
                editing = false;
                note = '';
                errorMessage = '';
              "
            >
              复核
            </Button>
          </template>
        </template>
</Table><Pagination
        v-model:current="page"
        :total="total"
        :page-size="10"
        :show-size-changer="false"
      />
      <template v-if="reviewing">
        <p v-if="reviewing.coefficient_rule_id && canApprove">
          本次复核的绩效系数为 {{ reviewing.coefficient_rule_name }}（#{{
            reviewing.coefficient_rule_id
          }}），{{
            Object.entries(reviewing.band_coefficients || {})
              .map(([grade, factor]) => `${grade} × ${factor}`)
              .join('，')
          }}
        </p>
        <Alert
          v-else-if="!canApprove"
          type="warning"
          message="该档引用的等级系数已不可核验，可填写意见退回"
        />
        <FormItem :label="`复核 ${reviewing.label}`" required>
          <Input
            v-model:value="note"
            :maxlength="200"
            placeholder="复核意见与依据"
          />
        </FormItem>
        <Space>
          <Button
            :disabled="!note.trim() || busy || !canApprove"
            @click="review(true)"
          >
            核准
</Button><Button :disabled="!note.trim() || busy" @click="review(false)">
            退回
</Button><Button @click="reviewing = undefined">取消</Button>
        </Space>
      </template>
    </Space>
  </Modal>
</template>
