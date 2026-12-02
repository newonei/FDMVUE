<script setup lang="ts">
import type { TaxLedger } from '#/api/fdmhrm/wage-tax';

import { money, payItems } from './format';
defineProps<{ ledger: TaxLedger }>();
</script>
<template>
  <div>
    <p>
      收入依据 {{ ledger.incomeRef }} ·
      {{
        ledger.incomeBasis === 'EXTERNAL'
          ? `独立核准 ${money(ledger.externalIncomeCents)} 元`
          : '规则指定工资项'
      }}。
    </p>
    <p>
      个人缴费依据 {{ ledger.socialRef }} ·
      {{
        ledger.socialBasis === 'NONE'
          ? '核准无此扣除'
          : ledger.socialBasis === 'EXTERNAL'
            ? `独立核准 ${money(ledger.externalSocialCents)} 元`
            : ledger.personalItems.map((i) => payItems[i] ?? i).join('、')
      }}。
    </p>
    <p>
      本期免税收入 {{ money(ledger.exemptCents) }} 元，减除费用
      {{ money(ledger.basicCents) }} 元，专项附加扣除
      {{ money(ledger.additionalCents) }} 元，其他扣除
      {{ money(ledger.otherCents) }} 元，减免税额
      {{ money(ledger.reliefCents) }} 元。
    </p>
    <p v-if="ledger.previous">
      截至 {{ ledger.previous.throughMonth || '本年度期初' }}，同主体累计收入
      {{ money(ledger.previous.incomeCents) }} 元、扣除
      {{ money(ledger.previous.deductionCents) }} 元、减免
      {{ money(ledger.previous.reliefCents) }} 元、实际已扣
      {{ money(ledger.previous.withheldCents) }} 元。凭据
      {{ ledger.previous.reference }}。
    </p>
    <p v-if="ledger.resolutionRef">
      个人定薪 #{{ ledger.conflictingPlanId }} 差异依据
      {{ ledger.resolutionRef }}。
    </p>
  </div>
</template>
