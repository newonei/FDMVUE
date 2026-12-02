<script setup lang="ts">
import type { ContributionSource } from '#/api/fdmhrm/pay-contribution';

import { money, payItems } from './format';
defineProps<{ sources?: ContributionSource[] }>();
const families = [
  { code: 'SOCIAL', label: '社会保险' },
  { code: 'FUND', label: '住房公积金' },
];
</script>
<template>
  <section aria-label="社保公积金冻结依据">
    <h3>社保、公积金的试算依据</h3>
    <section v-for="f in families" :key="f.code">
      <strong>{{ f.label }}</strong>
      <p v-if="!sources?.some((x) => x.family === f.code)">
        此版未记录已批准的当月缴费申报，金额从原工资表带入，未独立复算。
      </p>
      <template
        v-for="s in sources?.filter((x) => x.family === f.code)"
        :key="s.filingId"
      >
        <p>
          {{ s.region }} · 申报 #{{ s.filingId }}（{{ s.filingRef }}） · 规则
          #{{ s.ruleId }}（{{ s.ruleRef }}）
        </p>
        <p v-if="s.status === 'RULE_CHANGED'">
          申报引用的规则已到期或已换版，当前试算不能确认。请在「社保与公积金核对」选择本月有效规则，重新登记基数、由另一人批准后再试算。此版沿用原表，未独立复算。
        </p>
        <ul v-else>
          <li v-for="r in s.rates" :key="r.rate.code">
            {{ r.rate.label }}：申报
            {{ money(r.declaredBaseCents) }} 元，按上下限核准基数
            {{ money(r.appliedBaseCents) }} 元；单位
            {{ r.rate.employerPercent }}% 计
            {{ money(r.employerCents) }} 元，个人 {{ r.rate.personalPercent }}%
            计 {{ money(r.personalCents) }} 元。
          </li>
        </ul>
        <p v-for="i in s.items" :key="i.item">
          {{ payItems[i.item] ?? i.item }} · 地区复算
          {{ money(i.regionalCents) }} 元
          <template v-if="i.planId">
            ，定薪 #{{ i.planId }}（{{
              i.planCents === null || i.planCents === undefined
                ? '当月总额待核'
                : `${money(i.planCents)} 元`
            }}）
          </template>
          <strong v-if="i.status === 'PLAN_CONFLICT'">；存在冲突，须在员工缴费申报中补充本期批准依据并复核。</strong>
          <template v-else>
            ；本版采用{{
              i.status === 'EMPLOYEE_PLAN' ? '个人定薪' : '地区规则'
            }}
            {{ money(i.appliedCents) }} 元<span v-if="i.resolutionRef">，冲突处理依据 {{ i.resolutionRef }}</span>。
          </template>
        </p>
      </template>
    </section>
  </section>
</template>
