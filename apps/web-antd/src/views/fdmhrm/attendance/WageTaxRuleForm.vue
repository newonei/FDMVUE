<script setup lang="ts">
import type {
  TaxRuleInput,
  TaxScope,
  WageTaxMode,
} from '#/api/fdmhrm/wage-tax';

import { ref, watch } from 'vue';

import { Alert, Button, Input, Select, Space } from 'ant-design-vue';

import { proposeTaxRule } from '#/api/fdmhrm/wage-tax';

import { payItems } from './format';
import { modes, taxCents, taxRequestKey } from './wage-tax-format';

const props = defineProps<{ incomeCodes: string[]; scope: TaxScope }>();
const emit = defineEmits<{ close: []; saved: [] }>();
const brackets = ref([{ upper: '', rate: '', quick: '' }]);
const busy = ref(false);
const end = ref('');
const errorMessage = ref('');
const mode = ref<WageTaxMode>();
const payer = ref('');
const reference = ref('');
const selected = ref<string[]>([]);
const start = ref('');
let key = taxRequestKey();
watch(
  [payer, mode, start, end, reference, selected, brackets],
  () => {
    key = taxRequestKey();
    errorMessage.value = '';
  },
  { deep: true, flush: 'sync' },
);
async function save() {
  errorMessage.value = '';
  try {
    if (
      !mode.value ||
      !payer.value.trim() ||
      !start.value ||
      !reference.value.trim()
    )
      throw new Error('请填写扣缴主体、适用口径、生效月和批准依据');
    const parts = brackets.value.map((b, i) => {
      const last = i === brackets.value.length - 1;
      if (last && b.upper.trim()) throw new Error('最后一档请留空含税基上限');
      if (
        !/^\d{1,3}(?:\.\d{1,4})?$/.test(b.rate.trim()) ||
        Number(b.rate) > 100
      )
        throw new Error(`请填写第 ${i + 1} 档批准税率（0 至 100%）`);
      return {
        upperCents: last ? null : taxCents(b.upper, `第 ${i + 1} 档上限`),
        ratePercent: Number(b.rate),
        quickCents: taxCents(b.quick, `第 ${i + 1} 档速算扣除数`),
      };
    });
    const body: TaxRuleInput = {
      ...props.scope,
      payerRef: payer.value.trim(),
      mode: mode.value,
      startMonth: start.value,
      endMonth: end.value || undefined,
      approvalRef: reference.value.trim(),
      brackets: parts,
      incomeCodes: selected.value,
      requestKey: key,
    };
    busy.value = true;
    await proposeTaxRule(body);
    emit('saved');
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '规则提交失败，可重试';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <fieldset :disabled="busy">
    <legend>登记扣缴规则版本</legend>
    <Alert v-if="errorMessage" type="error" :message="errorMessage" />
    <label>扣缴主体（企业档号）<Input v-model:value="payer" :maxlength="100" /></label>
    <label>适用口径<Select
        v-model:value="mode"
        :options="
          Object.entries(modes).map(([value, label]) => ({ value, label }))
        "
    /></label>
    <label>生效扣缴月<Input v-model:value="start" type="month" /></label><label>截止扣缴月（可选）<Input v-model:value="end" type="month" /></label>
    <label>纳入应税收入的工资项<Select
        v-model:value="selected"
        mode="multiple"
        :options="
          incomeCodes.map((value) => ({
            value,
            label: payItems[value] ?? value,
          }))
        "
        placeholder="无选项时只能按经核准的独立收入凭据登记"
    /></label>
    <label>企业批准文件或核验档号<Input v-model:value="reference" :maxlength="160" /></label>
    <table>
      <thead>
        <tr>
          <th>档次</th>
          <th>含上限（元）</th>
          <th>税率（%）</th>
          <th>速算扣除数（元）</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(b, i) in brackets" :key="i">
          <td>{{ i + 1 }}</td>
          <td>
            <Input
              v-model:value="b.upper"
              :placeholder="i === brackets.length - 1 ? '无上限' : ''"
            />
          </td>
          <td><Input v-model:value="b.rate" aria-label="税率" /></td>
          <td><Input v-model:value="b.quick" aria-label="速算扣除数" /></td>
          <td>
            <Button v-if="brackets.length > 1" @click="brackets.splice(i, 1)">
              移除
            </Button>
          </td>
        </tr>
      </tbody>
    </table>
    <Space wrap>
      <Button
        v-if="brackets.length < 24"
        @click="brackets.push({ upper: '', rate: '', quick: '' })"
      >
        增加税档
</Button><Button type="primary" :loading="busy" @click="save">提交规则复核</Button><Button @click="emit('close')">取消</Button>
    </Space>
  </fieldset>
</template>
<style scoped>
label {
  display: grid;
  gap: 4px;
  margin: 8px 0;
}

table {
  width: 100%;
  margin: 12px 0;
}

th {
  text-align: left;
}
</style>
