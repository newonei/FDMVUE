<script setup lang="ts">
import type {
  TaxCalculation,
  TaxContext,
  TaxFilingInput,
  TaxLedger,
  TaxRule,
} from '#/api/fdmhrm/wage-tax';

import { computed, reactive, ref, watch } from 'vue';

import { Alert, Button, Input, Select, Space } from 'ant-design-vue';

import { previewTaxFiling, proposeTaxFiling } from '#/api/fdmhrm/wage-tax';

import { money, payItems } from './format';
import { modes, monthBefore, taxCents, taxRequestKey } from './wage-tax-format';
import WageTaxCalculation from './WageTaxCalculation.vue';
const props = defineProps<{
  context: TaxContext;
  rule: TaxRule;
  trialId: number;
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const resident = computed(() => props.rule.mode === 'RESIDENT_CUMULATIVE');
const form = reactive({
  paidOn: '',
  incomeBasis: (props.rule.incomeCodes.length > 0
    ? 'PAYROLL_ITEMS'
    : 'EXTERNAL') as TaxLedger['incomeBasis'],
  income: '',
  incomeRef: '',
  socialBasis: (resident.value ? undefined : 'NONE') as
    | TaxLedger['socialBasis']
    | undefined,
  personalItems: [] as string[],
  social: '',
  socialRef: '',
  exempt: '',
  basic: '',
  additional: '',
  other: '',
  relief: '',
  priorIncome: '',
  priorDeductions: '',
  priorRelief: '',
  priorWithheld: '',
  priorRef: '',
  resolution: '',
  reference: '',
});
const moneyLabels = {
  exempt: '本期免税收入',
  basic: '本期减除费用',
  additional: '本期专项附加扣除',
  other: '本期其他扣除',
  relief: '本期减免税额',
};
const pastLabels = {
  priorIncome: '前期累计收入',
  priorDeductions: '前期累计扣除',
  priorRelief: '前期累计减免税额',
  priorWithheld: '前期实际已扣税额',
};
const priorMonth = computed(() => monthBefore(form.paidOn));
const busy = ref(false);
const calculation = ref<TaxCalculation>();
const errorMessage = ref('');
let key = taxRequestKey();
let version = 0;
watch(
  form,
  () => {
    version++;
    key = taxRequestKey();
    calculation.value = undefined;
    errorMessage.value = '';
  },
  { deep: true, flush: 'sync' },
);
function payload(): TaxFilingInput {
  if (
    !form.paidOn ||
    !form.incomeRef.trim() ||
    !form.socialRef.trim() ||
    !form.reference.trim() ||
    !form.socialBasis
  )
    throw new Error('请填写实际支付日、收入及缴费口径与核验凭据');
  if (
    form.socialBasis === 'VERIFIED_CONTRIBUTIONS' &&
    form.personalItems.length === 0
  )
    throw new Error('请选择已核准的个人缴费项');
  if (resident.value && !form.priorRef.trim())
    throw new Error('请填写同一扣缴主体本年度累计凭据，首月须确认零期初');
  const previous = resident.value
    ? {
        throughMonth: priorMonth.value || undefined,
        incomeCents: taxCents(form.priorIncome, pastLabels.priorIncome),
        deductionCents: taxCents(
          form.priorDeductions,
          pastLabels.priorDeductions,
        ),
        reliefCents: taxCents(form.priorRelief, pastLabels.priorRelief),
        withheldCents: taxCents(form.priorWithheld, pastLabels.priorWithheld),
        reference: form.priorRef.trim(),
      }
    : undefined;
  return {
    trialId: props.trialId,
    ruleId: props.rule.id,
    paidOn: form.paidOn,
    sourceHash: props.context.source.sourceHash,
    filingRef: form.reference.trim(),
    requestKey: key,
    ledger: {
      incomeBasis: form.incomeBasis,
      externalIncomeCents:
        form.incomeBasis === 'EXTERNAL'
          ? taxCents(form.income, '独立核准收入')
          : undefined,
      incomeRef: form.incomeRef.trim(),
      socialBasis: form.socialBasis,
      personalItems:
        form.socialBasis === 'VERIFIED_CONTRIBUTIONS'
          ? [...form.personalItems]
          : [],
      externalSocialCents:
        form.socialBasis === 'EXTERNAL'
          ? taxCents(form.social, '独立核准个人缴费')
          : undefined,
      socialRef: form.socialRef.trim(),
      basicCents: taxCents(form.basic, moneyLabels.basic),
      exemptCents: resident.value
        ? taxCents(form.exempt, moneyLabels.exempt)
        : 0,
      additionalCents: resident.value
        ? taxCents(form.additional, moneyLabels.additional)
        : 0,
      otherCents: resident.value ? taxCents(form.other, moneyLabels.other) : 0,
      reliefCents: resident.value
        ? taxCents(form.relief, moneyLabels.relief)
        : 0,
      previous,
      conflictingPlanId: form.resolution.trim()
        ? (props.context.source.taxPlanId ?? undefined)
        : undefined,
      resolutionRef: form.resolution.trim() || undefined,
    },
  };
}
async function act(submit: boolean) {
  if (busy.value || (submit && !calculation.value)) return;
  const anchor = version;
  errorMessage.value = '';
  busy.value = true;
  try {
    const input = payload();
    if (submit) {
      await proposeTaxFiling(input);
      if (anchor === version) emit('saved');
    } else {
      const result = await previewTaxFiling(input);
      if (anchor === version) calculation.value = result;
    }
  } catch (error) {
    if (anchor === version)
      errorMessage.value =
        error instanceof Error
          ? error.message
          : '核对未完成，请检查当前试算来源后重试';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <fieldset :disabled="busy">
    <legend>登记员工实际工薪扣缴资料</legend>
    <p>
      {{ rule.payerRef }} · {{ modes[rule.mode] }} · 规则 #{{
        rule.id
      }}。工资所属 {{ context.wageMonth }}，原工资行
      {{ context.source.payrollRowId }} v{{
        context.source.payrollVersion
      }}，原表个税 {{ money(context.source.sourceTaxCents) }} 元。
    </p>
    <Alert v-if="errorMessage" :message="errorMessage" type="error" />
    <label>实际支付日期<Input
        v-model:value="form.paidOn"
        type="date"
        aria-label="实际支付日期"
    /></label>
    <label>本期工薪收入依据<Select
        v-model:value="form.incomeBasis"
        :options="[
          {
            value: 'PAYROLL_ITEMS',
            label: '规则指定的核薪工资项',
            disabled: !rule.incomeCodes.length,
          },
          { value: 'EXTERNAL', label: '独立核准的实际收入资料' },
        ]"
    /></label>
    <p v-if="form.incomeBasis === 'PAYROLL_ITEMS'">
      本版取数：{{
        rule.incomeCodes
          .map(
            (code) =>
              `${payItems[code] ?? code} ${money(
                context.source.wageItems[code],
              )} 元`,
          )
          .join('、')
      }}
    </p>
    <label v-else>核准工薪收入（元）<Input v-model:value="form.income" /></label>
    <label>收入项目及实际计税口径依据<Input
        v-model:value="form.incomeRef"
        :maxlength="160"
        aria-label="收入依据"
    /></label>
    <label v-if="resident">个人专项缴费来源<Select
        v-model:value="form.socialBasis"
        :options="[
          {
            value: 'VERIFIED_CONTRIBUTIONS',
            label: '本次试算已核准的个人缴费',
            disabled: !Object.keys(context.source.verifiedPersonalItems).length,
          },
          { value: 'EXTERNAL', label: '独立核准的实缴凭据' },
          { value: 'NONE', label: '经凭据核实本次无此扣除' },
        ]"
    /></label>
    <label v-if="form.socialBasis === 'VERIFIED_CONTRIBUTIONS'">已核准的个人缴费项<Select
        v-model:value="form.personalItems"
        mode="multiple"
        :options="
          Object.entries(context.source.verifiedPersonalItems).map(
            ([value, n]) => ({
              value,
              label: `${payItems[value] ?? value} ${money(n)} 元`,
            }),
          )
        "
    /></label>
    <label v-if="form.socialBasis === 'EXTERNAL'">核准个人缴费额（元）<Input v-model:value="form.social" /></label>
    <label>{{ resident ? '个人缴费及适用扣除依据' : '月度一般工薪口径适用依据'
      }}<Input
        v-model:value="form.socialRef"
        :maxlength="160"
        aria-label="缴费适用依据"
    /></label>
    <template v-for="(label, k) in moneyLabels" :key="k">
      <label v-if="resident || k === 'basic'">{{ label }}（元）<Input v-model:value="form[k]" :aria-label="label" /></label>
    </template>
    <fieldset v-if="resident">
      <legend>
        {{
          priorMonth
            ? `同一主体截至 ${priorMonth} 的累计凭据`
            : '本年度期初核验'
        }}
      </legend>
      <p v-if="form.paidOn && !priorMonth">
        一月请逐项填写本年度零期初，并登记证明档号。
      </p>
      <label v-for="(label, k) in pastLabels" :key="k">{{ label }}（元）<Input v-model:value="form[k]" /></label>
      <label>前期实际扣缴汇总凭据<Input
          v-model:value="form.priorRef"
          :maxlength="160"
      /></label>
    </fieldset>
    <label v-if="context.source.taxPlanId">个人定薪 #{{ context.source.taxPlanId }} ·
      {{ money(context.source.taxPlanCents) }}
      元。与核验税额不同时填写差异处理依据<Input
        v-model:value="form.resolution"
        :maxlength="160"
    /></label>
    <label>本次付款、扣缴申报或更正的核准档号<Input
        v-model:value="form.reference"
        :maxlength="160"
        aria-label="申报依据"
    /></label>
    <WageTaxCalculation v-if="calculation" :calculation="calculation" />
    <Space wrap>
      <Button :loading="busy" @click="act(false)">按当前工资来源预览</Button><Button
        v-if="calculation"
        type="primary"
        :loading="busy"
        @click="act(true)"
      >
        确认并提交独立复核
</Button><Button @click="emit('close')">取消登记</Button>
    </Space>
  </fieldset>
</template>
<style scoped>
fieldset {
  padding: 12px;
  margin: 14px 0;
  border: 1px solid var(--ant-color-border-secondary, #ddd);
}

label {
  display: grid;
  gap: 4px;
  margin: 8px 0;
}
</style>
