<script setup lang="ts">
import type {
  ContributionScope,
  EmployeePick,
  PayPlanPick,
  Rate,
  Resolution,
  Rule,
} from '#/api/fdmhrm/pay-contribution';

import { computed, onScopeDispose, ref, watch } from 'vue';

import {
  Alert,
  Button,
  FormItem,
  Input,
  InputNumber,
  Select,
  Space,
} from 'ant-design-vue';

import {
  contributionPlans,
  submitContributionFiling,
} from '#/api/fdmhrm/pay-contribution';

import { money, payItems } from './format';
const props = defineProps<{
  employee: EmployeePick;
  month: string;
  rule: Rule;
  scope: ContributionScope;
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const rates = computed<Rate[]>(() => props.rule.rates);
const approval = ref('');
const bases = ref<Record<string, number | undefined>>({});
const busy = ref(false);
const errorMessage = ref('');
const planError = ref('');
const plans = ref<PayPlanPick[]>([]);
const basis = ref<Record<string, 'EMPLOYEE_PLAN' | 'REGIONAL' | undefined>>({});
const refs = ref<Record<string, string>>({});
const selected = ref<Record<string, number | undefined>>({});
const items = computed(() =>
  props.rule.family === 'FUND'
    ? ['employerFund', 'personalFund']
    : ['employerSocial', 'personalSocial'],
);
let key = '';
let last = '';
let seq = 0;
watch(
  () => [props.scope, props.month, props.employee.id, props.rule.id],
  async () => {
    const n = ++seq;
    bases.value = {};
    selected.value = {};
    basis.value = {};
    refs.value = {};
    approval.value = '';
    errorMessage.value = '';
    plans.value = [];
    planError.value = '';
    try {
      const rows = await contributionPlans(
        props.scope,
        props.employee.id,
        props.month,
        props.rule.family,
      );
      if (n === seq) plans.value = rows;
    } catch {
      if (n === seq)
        planError.value = '个人批准定薪单加载失败，可重新打开核对。';
    }
  },
  { immediate: true },
);
onScopeDispose(() => ++seq);
async function submit() {
  if (busy.value) return;
  errorMessage.value = '';
  const n = seq;
  try {
    if (!approval.value.trim())
      throw new Error('请登记本月参保及基数批准依据。');
    const amounts: Record<string, number> = {};
    for (const r of rates.value) {
      const b = bases.value[r.code];
      if (b === null || b === undefined || !Number.isFinite(b) || b < 0)
        throw new Error('须为每个险种填写已核准的实际基数，不能把缺项当零。');
      amounts[r.code] = Math.round(b * 100);
    }
    const decisions: Record<string, Resolution> = {};
    for (const item of items.value) {
      const plan = selected.value[item];
      const use = basis.value[item];
      const ref = refs.value[item]?.trim();
      if (plan || use || ref) {
        if (!plan || !use || !ref)
          throw new Error('冲突处置须选择定薪单、采用口径并填写依据。');
        decisions[item] = { planId: plan, basis: use, approvalRef: ref };
      }
    }
    const data = {
      ...props.scope,
      employeeId: props.employee.id,
      month: props.month,
      ruleId: props.rule.id,
      bases: amounts,
      resolutions: decisions,
      approvalRef: approval.value.trim(),
    };
    const digest = JSON.stringify(data);
    if (last !== digest) {
      last = digest;
      key =
        globalThis.crypto?.randomUUID?.() ??
        Array.from(crypto.getRandomValues(new Uint32Array(4)), (v) =>
          v.toString(16).padStart(8, '0'),
        ).join('');
    }
    busy.value = true;
    await submitContributionFiling({ ...data, requestKey: key });
    if (n === seq) emit('saved');
  } catch (error) {
    if (n === seq)
      errorMessage.value =
        error instanceof Error ? error.message : '申报失败，可重试';
  } finally {
    if (n === seq) busy.value = false;
  }
}
</script>
<template>
  <fieldset>
    <legend>
      {{ employee.name }}（{{ employee.employee_no }}） · {{ month }} 缴费申报
    </legend>
    <p>
      {{ rule.region }} ·
      {{ rule.family === 'FUND' ? '住房公积金' : '社会保险' }} · 规则 #{{
        rule.id
      }}
      · {{ rule.approval_ref }}
    </p>
    <FormItem
      v-for="r in rates"
      :key="r.code"
      :label="`${r.label}实际申报基数（元）`"
    >
      <InputNumber
        v-model:value="bases[r.code]"
        :min="0"
        :precision="2"
      />&emsp;下限 {{ money(r.minCents) }}，上限
      {{
        r.maxCents === null || r.maxCents === undefined
          ? '未设'
          : money(r.maxCents)
      }}；单位 {{ r.employerPercent }}%，个人 {{ r.personalPercent }}%。
    </FormItem>
    <FormItem label="本月申报档号或依据">
      <Input v-model:value="approval" :maxlength="160" />
    </FormItem>
    <Alert v-if="planError" type="warning" :message="planError" />
    <details v-if="plans.length">
      <summary>与已批准的个人定薪存在冲突时，登记本月处理依据</summary>
      <div v-for="item in items" :key="item">
        <p>{{ payItems[item] }}</p>
        <Space wrap>
          <Select
            v-model:value="selected[item]"
            allow-clear
            placeholder="关联定薪单"
            style="min-width: 230px"
            :options="
              plans
                .filter((p) => p.item_code === item)
                .map((p) => ({
                  value: p.id,
                  label: `#${p.id} · ${p.effective_date} · 月额 ${money(
                    p.monthly_cents,
                  )} 元`,
                }))
            "
          />
          <Select
            v-model:value="basis[item]"
            allow-clear
            placeholder="本月采用口径"
            style="min-width: 160px"
            :options="[
              { value: 'REGIONAL', label: '地区复算金额' },
              { value: 'EMPLOYEE_PLAN', label: '批准的个人定薪金额' },
            ]"
          />
          <Input
            v-model:value="refs[item]"
            placeholder="冲突处置批准依据"
            :maxlength="160"
          />
        </Space>
      </div>
    </details>
    <Alert v-if="errorMessage" type="error" :message="errorMessage" /><Space>
      <Button type="primary" :loading="busy" @click="submit">
        提交申报待复核
</Button><Button @click="emit('close')">取消</Button>
    </Space>
  </fieldset>
</template>
