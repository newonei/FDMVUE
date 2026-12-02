<script setup lang="ts">
import type { Matches, ResourceOption } from '#/api/fdmhrm/growth-resources';
import type { WeekState } from '#/api/fdmhrm/weekly-budget';

import { ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import { Alert, Button, Card, Input, Space } from 'ant-design-vue';

import {
  bookResource,
  getResourceMatches,
  suggestPlanCourses,
} from '#/api/fdmhrm/growth-resources';

import WeekBudget from './WeekBudget.vue';
const props = defineProps<{ active: boolean; planId: number }>();
const data = ref<Matches>();
const intent = ref('');
const weekState = ref<WeekState>({ ready: false });
const chosen = ref<ResourceOption>();
const busy = ref(false);
const error = ref('');
const receipt = ref('');
const kind = { CLASS: '学习班', MENTOR: '导师带教', ROTATION: '实践轮岗' };
const states: Record<string, string> = {
  BOOKED: '已报名',
  ATTENDED: '已签到',
  PASSED: '已通过',
  FAILED: '未通过',
  WITHDRAWN: '已撤回',
  APPLIED: '待甄选',
  SELECTED: '已入选',
  DECLINED: '未入选',
  PLACED: '已开始',
};
let aiKey = buildUUID();
let version = 0;
async function refresh() {
  const v = ++version;
  chosen.value = undefined;
  error.value = '';
  busy.value = true;
  try {
    const r = await getResourceMatches(props.planId);
    if (v === version) data.value = r;
  } catch {
    if (v === version) {
      data.value = undefined;
      error.value = '匹配资源未载入，请重试。';
    }
  } finally {
    if (v === version) busy.value = false;
  }
}
watch(
  () => props.planId,
  () => {
    ++version;
    data.value = undefined;
    chosen.value = undefined;
    intent.value = '';
    receipt.value = '';
    error.value = '';
    aiKey = buildUUID();
    busy.value = false;
  },
  { immediate: true },
);
async function ai() {
  const v = version;
  busy.value = true;
  error.value = '';
  try {
    await suggestPlanCourses(props.planId, aiKey);
    if (v === version) await refresh();
  } catch {
    if (v === version)
      error.value = '模型课程建议暂不可用，可继续按岗位和能力选择资源。';
  } finally {
    if (v === version) busy.value = false;
  }
}
async function apply() {
  const item = chosen.value;
  if (
    !item ||
    !weekState.value.ready ||
    busy.value ||
    (item.type !== 'CLASS' && !intent.value.trim())
  )
    return;
  const v = version;
  busy.value = true;
  error.value = '';
  try {
    const id = await bookResource(
      props.planId,
      item.id,
      item.type === 'CLASS' ? undefined : intent.value.trim(),
      weekState.value.confirmation,
    );
    if (v === version) {
      receipt.value = `已登记原报名凭证 #${id}。`;
      intent.value = '';
      await refresh();
    }
  } catch {
    if (v === version)
      error.value =
        '报名未确认。名额、期限或个人计划可能已变化，请刷新匹配资源。';
  } finally {
    if (v === version) busy.value = false;
  }
}
</script>
<template>
  <Card size="small" title="匹配班次、导师与实践机会" class="mb-3">
    <Space wrap>
      <Button :loading="busy" @click="refresh">
        {{ data ? '刷新匹配资源' : '查看匹配资源' }}
      </Button>
      <Button v-if="data && active" :disabled="busy" @click="ai">
        参考模型课程建议
      </Button>
    </Space>
    <Alert v-if="error" type="warning" :message="error" class="my-2" />
    <p v-if="receipt">{{ receipt }}</p>
    <template v-if="data">
      <p v-if="data.aiStatus === 'MANUAL'">
        当前按实际岗位、课程和可报名名额匹配。可直接手动选择。
      </p>
      <p v-if="data.aiStatus === 'PENDING'">
        模型正在生成课程建议。可先选择资源，或稍后刷新。
      </p>
      <p v-if="!data.options.length">
        当前没有符合本计划、时间和有效名额的班次或机会。企业可发布相应课程班次，或为导师、轮岗机会设置名额。
      </p>
      <section v-for="o in data.options" :key="o.id" class="my-3">
        <strong>{{ kind[o.type] }} · {{ o.title }}</strong>
        <p>
          {{ o.type === 'CLASS' ? '开课' : '报名截止' }} {{ o.when }} ·
          {{ o.type === 'CLASS' ? '课时' : '每周' }} {{ o.minutes }} 分钟 · 剩余
          {{ o.remaining }} 个名额
        </p>
        <p>{{ o.reasons.join('，') }}</p>
        <p class="text-gray-500">来源 {{ o.refs.join(' · ') }}</p>
        <Button
          v-if="chosen?.id !== o.id"
          :disabled="busy"
          @click="
            weekState = { ready: false };
            chosen = o;
            intent = '';
          "
        >
          选择此项
        </Button>
        <template v-else>
          <WeekBudget
            :source-id="o.sourceId"
            :type="o.type === 'CLASS' ? 'CLASS' : 'OPPORTUNITY'"
            :report="o.weekly"
            @state="weekState = $event"
          />
          <Input
            v-if="o.type !== 'CLASS'"
            v-model:value="intent"
            placeholder="本人愿意报名的理由"
            :maxlength="500"
          />
          <Space>
            <Button
              type="primary"
              :disabled="
                busy ||
                !weekState.ready ||
                (o.type !== 'CLASS' && !intent.trim())
              "
              @click="apply"
            >
              确认报名
</Button><Button :disabled="busy" @click="chosen = undefined">
              取消
            </Button>
          </Space>
        </template>
      </section>
      <section
        v-for="o in data.unavailable"
        :key="`${o.type}-${o.sourceId}`"
        class="my-3"
      >
        <strong>{{ kind[o.type] }} · {{ o.title }} · 当前时间安排不可报名</strong><WeekBudget
          :source-id="o.sourceId"
          :type="o.type === 'CLASS' ? 'CLASS' : 'OPPORTUNITY'"
          :report="o.weekly"
        />
      </section>
      <div v-for="b in data.bookings" :key="b.id" class="my-2">
        <strong>{{ b.title }}</strong> · {{ states[b.status] ?? b.status }} ·
        原报名 #{{ b.bookingId }}
        <p>
          {{ b.reasons.split('|').join('，') }} ·
          {{ b.refs.split('|').join(' · ') }}
        </p>
      </div>
    </template>
  </Card>
</template>
