<script setup lang="ts">
import type { FactoryPostResult } from '#/api/fdmhrm/factory-process-post';
defineProps<{ result: FactoryPostResult }>();
const status = {
  MONTH_UNLOCKED: '该工厂工资月尚未锁定',
  NO_FROZEN_ASSIGNMENT: '冻结的岗位、账号或日期不完整，无法归属工序',
  NO_PROCESS_RECORDS: '有效任职日没有该员工已结算的工序计件记录',
  AVAILABLE: '可核对',
};
const outcomes = {
  MATCH: '岗位一致',
  MISMATCH: '岗位不同，待核实',
  EXPIRED: '对应版本已过期',
  DISABLED: '映射已停用',
  NO_PROCESS: '报工未保存工序',
  NO_MAPPING: '当日没有映射',
};
</script>
<template>
  <div>
    <p v-if="result.settlementId">
      工厂锁账单 #{{ result.settlementId }} · {{ result.settledAt }}
    </p>
    <p v-if="result.status !== 'AVAILABLE'">{{ status[result.status] }}</p>
    <div v-if="result.lines.length" class="overflow-auto">
      <table class="w-full text-left">
        <thead>
          <tr>
            <th>报工来源</th>
            <th>冻结任职</th>
            <th>工序映射</th>
            <th>核验</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in result.lines" :key="r.workRecordId">
            <td>
              {{ r.workDate }} · 报工 #{{ r.workRecordId }}<br />{{
                r.processName || '未登记工序'
              }}
              {{ r.processCode }}
            </td>
            <td>
              HR 岗位 #{{ r.actualPostId }}
              <span v-if="r.actualPostName">（核对时名称 {{ r.actualPostName }}）</span>
              · 任职 #{{ r.assignmentId }}<br />{{
                r.assignmentBasis === 'LOCKED_DAY'
                  ? '试算冻结日'
                  : '试算冻结任职区间'
              }}
            </td>
            <td v-if="r.mapping">
              V{{ r.mapping.revision }} · {{ r.mapping.postName || '停用' }}
              <span v-if="r.mapping.postId">#{{ r.mapping.postId }}</span><br />{{ r.mapping.basisRef }}
            </td>
            <td v-else>未配置</td>
            <td>{{ outcomes[r.result] }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
