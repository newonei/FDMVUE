<script setup lang="ts">
import type { PulseInvitation } from '#/api/fdmhrm/team-pulse';

import { onMounted, ref } from 'vue';

import {
  Alert,
  Button,
  Card,
  Checkbox,
  Form,
  FormItem,
  message,
  Modal,
  Select,
} from 'ant-design-vue';

import { myPolls, submitBallot } from '#/api/fdmhrm/team-pulse';
const busy = ref(false);
const consent = ref(false);
const current = ref<PulseInvitation>();
const failed = ref(false);
const items = ref<PulseInvitation[]>([]);
const questions = [
  '最近四周的工作量在我可以持续承担的范围内',
  '跨岗位交接时，责任和下一步安排清楚',
  '我知道如何获得与岗位相关的学习或轮岗机会',
];
const options = ['很不同意', '不同意', '一般', '同意', '很同意'].map(
  (label, i) => ({ value: i + 1, label }),
);
const scores = ref<(number | undefined)[]>([]);
async function load() {
  failed.value = false;
  try {
    items.value = await myPolls();
  } catch {
    failed.value = true;
  }
}
onMounted(load);
function show(item: PulseInvitation) {
  scores.value = [undefined, undefined, undefined];
  consent.value = false;
  current.value = item;
}
async function save() {
  if (!current.value || busy.value) return;
  const [workload, handover, growth] = scores.value;
  if (!consent.value || !workload || !handover || !growth) {
    message.warning('请完成三个问题并确认自愿提交');
    return;
  }
  busy.value = true;
  try {
    await submitBallot({
      pollId: current.value.id,
      consent: true,
      workload,
      handover,
      growth,
    });
    current.value = undefined;
    await load();
    message.success('已计入部门汇总');
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Card title="团队体验问卷" v-if="items.length || failed">
    <Alert v-if="failed" message="问卷载入失败" type="warning">
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>
    <div
      v-for="item in items"
      :key="item.id"
      class="flex items-center justify-between py-1"
    >
      <span>{{ item.department }} · {{ item.period }} · 截止
        {{ item.closesOn }}</span>
      <span v-if="item.responded">已提交</span><Button v-else size="small" @click="show(item)">自愿填写</Button>
    </div>
    <Modal
      :open="!!current"
      title="匿名团队体验问卷"
      :confirm-loading="busy"
      ok-text="提交汇总"
      @ok="save"
      @cancel="current = undefined"
    >
      <Form layout="vertical">
        <FormItem v-for="(q, i) in questions" :key="q" :label="q">
          <Select v-model:value="scores[i]" :options="options" />
        </FormItem>
      </Form>
      <p>
        答案直接累计到部门计数，系统在你的报名资格中只记是否提交。月末关闭后，符合人数门槛的部门可查看汇总比例。已汇总的个人答案无法找回、改写或单独撤出。
      </p>
      <Checkbox v-model:checked="consent">
        我了解以上用途，自愿提交本次答复
      </Checkbox>
    </Modal>
  </Card>
</template>
