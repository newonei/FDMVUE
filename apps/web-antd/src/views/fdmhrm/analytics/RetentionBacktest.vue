<script setup lang="ts">
import type { TeamPeriod } from '#/api/fdmhrm/analytics';
import type { RetentionBacktest } from '#/api/fdmhrm/retention-backtest';

import { onBeforeUnmount, ref, watch } from 'vue';

import { Alert, Button, Card } from 'ant-design-vue';

import { getRetentionBacktest } from '#/api/fdmhrm/retention-backtest';

const props = defineProps<{ scope: TeamPeriod }>();
const loadError = ref('');
const loading = ref(false);
const result = ref<RetentionBacktest>();
let version = 0;
function reset() {
  version++;
  result.value = undefined;
  loadError.value = '';
  loading.value = false;
}
watch(
  () => [props.scope.companyId, props.scope.deptId, props.scope.period],
  reset,
  { flush: 'sync' },
);
onBeforeUnmount(reset);

async function evaluate() {
  const current = ++version;
  loading.value = true;
  result.value = undefined;
  loadError.value = '';
  try {
    const data = await getRetentionBacktest({ ...props.scope });
    if (current === version) result.value = data;
  } catch (error) {
    if (current === version)
      loadError.value =
        error instanceof Error ? error.message : '回测读取失败，请重试';
  } finally {
    if (current === version) loading.value = false;
  }
}
</script>
<template>
  <Card :bordered="false" class="mb-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="m-0 font-semibold">组织留任 · 未来90天历史验证</h3>
      <Button :loading="loading" @click="evaluate">运行组织回测</Button>
    </div>
    <p class="mt-2">
      每个窗口开始前冻结本部门主岗人员，观察其后90天在该段任职上办理并核实的主动离职，占起点人数的比例。内部调动不计为离职。
    </p>
    <p>
      固定90天窗口互不重叠。前4个窗口的合格离职率均值作为历史基线，之后3个窗口逐期检验。近期估计取训练基线和上一窗口实际离职率的均值。任职和离职分类按当时已登记的版本取数。
    </p>
    <Alert v-if="loadError" type="error" :message="loadError" show-icon />
    <template v-if="result">
      <p>
        训练期 {{ result.training.start }} 至 {{ result.training.end }}，合格
        {{ result.training.eligible }}/{{ result.training.total }} 个窗口（{{
          result.training.percent
        }}%）。
      </p>
      <p>
        验证期 {{ result.validation.start }} 至
        {{ result.validation.end }}，可比较 {{ result.validation.eligible }}/{{
          result.validation.total
        }}
        个窗口（{{ result.validation.percent }}%）。
      </p>
      <template v-if="result.status === 'OK'">
        <p>训练基线主动离职率 {{ result.baselineRate }}%。</p>
        <table class="w-full text-left">
          <caption>
            同一验证期的平均绝对误差，数值越低代表该期间误差越小
          </caption>
          <thead>
            <tr>
              <th>估计方法</th>
              <th>平均绝对误差（百分点）</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>训练期历史基线</td>
              <td>{{ result.baselineMae }}</td>
            </tr>
            <tr>
              <td>训练基线与上一窗口各占一半</td>
              <td>{{ result.estimateMae }}</td>
            </tr>
          </tbody>
        </table>
      </template>
      <Alert
        v-else
        type="info"
        message="历史资料不足，当前无法比较误差"
        show-icon
      />
      <ul v-if="result.reasons.length">
        <li v-for="reason in result.reasons" :key="reason">{{ reason }}</li>
      </ul>
    </template>
  </Card>
</template>
