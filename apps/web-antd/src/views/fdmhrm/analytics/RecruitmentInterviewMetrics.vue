<script setup lang="ts">
import type { TeamPeriod, TeamValue } from '#/api/fdmhrm/analytics';
import type {
  FeedbackWindow,
  InterviewOperations,
  InterviewRound,
} from '#/api/fdmhrm/recruitment-metrics';

import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { Alert, Button, Select, Space } from 'ant-design-vue';

import { getInterviewMetrics } from '#/api/fdmhrm/recruitment-metrics';

import RecheckTrend from '../recruitment/RecheckTrend.vue';
const props = defineProps<{ scope: TeamPeriod }>();
const routeName = 'FdmHrmRecruitment';
const router = useRouter();
const canOpen = computed(() => router?.hasRoute?.(routeName));
const busy = ref(false);
const data = ref<InterviewOperations>();
const loadError = ref('');
const hours = ref<FeedbackWindow>(48);
const post = ref<number>();
const round = ref<number>();
const focused = ref<InterviewRound>();
watch(
  [post, round],
  () => {
    focused.value = undefined;
  },
  { flush: 'sync' },
);
let version = 0;
function reset() {
  version++;
  focused.value = undefined;
  post.value = undefined;
  round.value = undefined;
  data.value = undefined;
  busy.value = false;
  loadError.value = '';
}
watch(
  () => [
    props.scope.companyId,
    props.scope.deptId,
    props.scope.period,
    hours.value,
  ],
  reset,
  { flush: 'sync' },
);
onBeforeUnmount(reset);
async function load() {
  reset();
  const v = version;
  busy.value = true;
  try {
    const result = await getInterviewMetrics({
      ...props.scope,
      windowHours: hours.value,
    });
    if (v === version) data.value = result;
  } catch (error) {
    if (v === version)
      loadError.value =
        error instanceof Error ? error.message : '岗位轮次指标读取失败';
  } finally {
    if (v === version) busy.value = false;
  }
}
const posts = computed(() =>
  [
    ...new Map(data.value?.rounds.map((r) => [r.postId, r.postName])).entries(),
  ].map(([value, name]) => ({ value, label: `${name} (#${value})` })),
);
const forPost = computed(
  () =>
    data.value?.rounds.filter((r) => !post.value || r.postId === post.value) ??
    [],
);
const rounds = computed(() =>
  [...new Set(forPost.value.map((r) => r.roundNo))]
    .toSorted((a, b) => a - b)
    .map((value) => ({ value, label: `第 ${value} 轮` })),
);
const shown = computed(() =>
  forPost.value.filter((r) => !round.value || r.roundNo === round.value),
);
function show(v: TeamValue) {
  if (v.status === 'SMALL_SAMPLE') return '样本不足';
  return v.value === null || v.value === undefined || v.status !== 'OK'
    ? '资料不足'
    : `${Number(v.value).toLocaleString('zh-CN', {
        maximumFractionDigits: 2,
      })}%`;
}
</script>
<template>
  <section class="mt-4 border-t pt-3">
    <h4>岗位与面试轮次</h4>
    <Space wrap>
      <label>面评分析窗口
        <Select
          v-model:value="hours"
          aria-label="面评分析窗口"
          :options="
            [24, 48, 72].map((value) => ({ value, label: `${value} 小时` }))
          "
          class="min-w-28"
/></label><Button :loading="busy" @click="load">查询轮次指标</Button><Button v-if="canOpen" @click="router.push({ name: routeName })">
        进入招聘办理
      </Button>
    </Space>
    <Alert v-if="loadError" type="error" :message="loadError" /><template
      v-if="data"
    >
      <p class="my-2">
        {{ data.period }} · 时限采用本次选择的
        {{ data.windowHours }} 小时，以月末已登记记录为准。
      </p>
      <template v-if="data.rounds.length">
        <Space wrap class="mb-2">
          <label>招聘岗位
            <Select
              v-model:value="post"
              aria-label="招聘岗位"
              allow-clear
              :options="posts"
              placeholder="全部可显示岗位"
              class="min-w-44"
              @change="round = undefined"
/></label><label>面试轮次
            <Select
              v-model:value="round"
              aria-label="面试轮次"
              allow-clear
              :options="rounds"
              placeholder="全部轮次"
              class="min-w-32"
          /></label>
        </Space>
        <div class="overflow-auto">
          <table class="w-full text-left">
            <thead>
              <tr>
                <th>招聘岗位</th>
                <th>轮次</th>
                <th>实际改期率</th>
                <th>到面率</th>
                <th>爽约率</th>
                <th>面评超窗率</th>
                <th>月末超窗仍未结率</th>
                <th>趋势复查</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in shown" :key="`${r.postId}-${r.roundNo}`">
                <th>{{ r.postName }} #{{ r.postId }}</th>
                <td>第 {{ r.roundNo }} 轮</td>
                <td>{{ show(r.rescheduleRate) }}</td>
                <td>{{ show(r.attendanceRate) }}</td>
                <td>{{ show(r.noShowRate) }}</td>
                <td>{{ show(r.lateFeedbackRate) }}</td>
                <td>{{ show(r.unreviewedRate) }}</td>
                <td><Button @click="focused = r">查看三月走势</Button></td>
              </tr>
            </tbody>
          </table>
        </div>
        <RecheckTrend
          v-if="focused"
          :name="focused.postName"
          :scope="{
            ...scope,
            postId: focused.postId,
            roundNo: focused.roundNo,
          }"
        />
      </template>
      <p v-else>
        {{
          data.status === 'SMALL_SAMPLE'
            ? '岗位或轮次样本不足'
            : '没有可用的场次来源'
        }}
      </p>
      <details class="mt-3">
        <summary>指标定义与样本范围</summary>
        <ul>
          <li>
            实际改期率按原定本月结束的应聘轮次统计。以该轮第一场关联到替代场次为实际改期；多次换场仍只计一轮，仅提出改期请求不计入分子。
          </li>
          <li>
            到面率与爽约率按本月结束、有效确认的最终场次统计，分别认登记到场或登记未到。未出结果且随后撤销的场次排除；有效场次结果待补时显示资料不足。
          </li>
          <li>
            面评取最终通过或未通过的登记时刻。时钟从排定结束和登记到场二者较晚者起算，含周末。只计月末前已完整经过72小时的到场场次，使三个窗口分母一致。已撤销且未形成面评的场次排除。跨窗才出结论或截至月末仍未结案均计超窗。
          </li>
          <li>
            岗位取应聘关联招聘需求的岗位。只展示至少10名不同候选人的岗位轮次，各结果与可相减推出的时长档须达到样本门槛。使用招聘办理中的授权面试历史复查原因。
          </li>
        </ul>
      </details>
    </template>
  </section>
</template>
