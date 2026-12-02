<script setup lang="ts">
import type { TaxCalculation } from '#/api/fdmhrm/wage-tax';

import { money } from './format';
defineProps<{ calculation: TaxCalculation }>();
</script>
<template>
  <div class="tax-result">
    <strong>本期核验应扣 {{ money(calculation.taxCents) }} 元</strong>
    <p>
      本期收入 {{ money(calculation.currentIncomeCents) }} 元，扣除合计
      {{ money(calculation.currentDeductionsCents) }} 元，其中个人缴费
      {{ money(calculation.personalDeductionCents) }} 元。
    </p>
    <p>
      计税收入累计 {{ money(calculation.cumulativeIncomeCents) }} 元，扣除累计
      {{ money(calculation.cumulativeDeductionsCents) }} 元，应税基数
      {{ money(calculation.taxableCents) }} 元。适用第
      {{ calculation.bracketNo }} 档，税率
      {{ calculation.bracket.ratePercent }}%，速算扣除
      {{ money(calculation.bracket.quickCents) }} 元。
    </p>
    <p>
      减免前税额 {{ money(calculation.taxBeforeReliefCents) }} 元，核准减免
      {{ money(calculation.reliefCents) }} 元，前期实扣
      {{ money(calculation.previousWithheldCents) }} 元，余额
      {{ money(calculation.signedBalanceCents) }} 元。<template
        v-if="calculation.signedBalanceCents < 0"
      >
        本期应扣记零，负余额保留在本次核对记录中。
      </template>
    </p>
  </div>
</template>
<style scoped>
.tax-result {
  margin: 12px 0;
}

.tax-result p {
  margin: 4px 0;
}
</style>
