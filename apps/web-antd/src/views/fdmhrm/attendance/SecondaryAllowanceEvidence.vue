<script setup lang="ts">
import type { SecondaryEvidence } from '#/api/fdmhrm/secondary-allowance';

import { money } from './format';
defineProps<{ evidence?: SecondaryEvidence }>();
const states: Record<string, string> = {
  APPLIED: '按核准组成复算',
  STOP: '核准停用，恢复原工资项口径',
  OUTSIDE_MONTH: '当月无适用兼岗，保留原工资项',
  ASSIGNMENT_CHANGED: '兼岗任职日期或归属已变化，须重新核准',
  POST_INACTIVE: '当前或未来适用的岗位目录已停用',
  PLAN_CONFLICT: '与个人其他津贴定薪不同，须更正方案或个人定薪',
  FULL_MONTH: '核准整月金额',
  APPROVED_PARTIAL: '核准部分月金额',
};
</script>
<template>
  <section v-if="evidence" class="my-3">
    <strong>兼岗津贴与原其他津贴 · 核准版本 #{{ evidence.id }}</strong>
    <p>
      {{ states[evidence.status] }}。原工资项
      {{ money(evidence.sourceCents) }} 元，非兼岗部分
      {{ money(evidence.base_cents) }} 元； 各兼岗核准合计
      {{ money(evidence.sumCents) }} 元<span
        v-if="evidence.cap_cents !== null && evidence.cap_cents !== undefined"
        >，兼岗封顶 {{ money(evidence.cap_cents) }} 元</span>。
      <span
        v-if="
          evidence.expectedCents !== null &&
          evidence.expectedCents !== undefined
        "
        >核准其他津贴总额 {{ money(evidence.expectedCents) }} 元。</span>
    </p>
    <p>
      核准档号 {{ evidence.approval_ref }} · {{ evidence.basis }} · 复核人 #{{
        evidence.reviewed_by
      }}
    </p>
    <p v-if="evidence.employeePlanId">
      同项个人定薪 #{{ evidence.employeePlanId }} ·
      {{
        evidence.employeePlanCents === null ||
        evidence.employeePlanCents === undefined
          ? '该月总额待明确'
          : `${money(evidence.employeePlanCents)} 元`
      }}
    </p>
    <p v-for="line in evidence.assignments" :key="line.assignment_id">
      {{ line.dept_name }} / {{ line.post_name }} · 任职 #{{
        line.assignment_id
      }}
      · {{ states[line.status ?? ''] }}
      <span v-if="line.from">（{{ line.from }} 至 {{ line.to }}）</span>
      <span v-if="line.monthCents !== null && line.monthCents !== undefined">
        · {{ money(line.monthCents) }} 元</span>
    </p>
  </section>
</template>
