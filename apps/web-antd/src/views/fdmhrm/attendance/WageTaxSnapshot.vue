<script setup lang="ts">
import type { WageTaxEvidence } from '#/api/fdmhrm/wage-tax';

import { modes, taxStates } from './wage-tax-format';
import WageTaxCalculation from './WageTaxCalculation.vue';
import WageTaxLedger from './WageTaxLedger.vue';
defineProps<{ evidence?: WageTaxEvidence }>();
</script>
<template>
  <h3>工薪个税核对</h3>
  <p v-if="!evidence">本试算沿用原工资行个税，尚无独立扣缴复算凭据。</p>
  <template v-else>
    <strong>{{ taxStates[evidence.status] ?? evidence.status }}</strong>
    <p>
      {{ evidence.payerRef }} · {{ modes[evidence.mode] }} · 工资所属
      {{ evidence.wageMonth }}，支付日 {{ evidence.paidOn }}，扣缴月
      {{ evidence.taxMonth }}。
    </p>
    <p>
      规则 #{{ evidence.ruleId }}（{{ evidence.ruleRef }}），申报 #{{
        evidence.filingId
      }}（{{ evidence.filingRef }}），来源试算 #{{ evidence.sourceTrialId }}。
    </p>
    <details>
      <summary>查看冻结的计税依据与计算</summary>
      <WageTaxLedger :ledger="evidence.ledger" /><WageTaxCalculation
        v-if="evidence.calculation"
        :calculation="evidence.calculation"
      />
    </details>
  </template>
</template>
