<script setup lang="ts">
import type { Answer, Assignment } from '#/api/fdmhrm/adviser';

import { onMounted, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  Empty,
  Form,
  Input,
  Select,
  Space,
} from 'ant-design-vue';

import { askPolicy, getAdviserAssignments } from '#/api/fdmhrm/adviser';

import AnswerPanel from './AnswerPanel.vue';
import { intents, labels, topics } from './options';
const assignment = ref<number>();
const intent = ref('GENERAL');
const question = ref('');
const rows = ref<Assignment[]>([]);
const topic = ref('LEAVE');
const answer = ref<Answer>();
const busy = ref(false);
const loaded = ref(false);
const failed = ref(false);
let generation = 0;
watch(
  [assignment, topic, intent, question],
  () => {
    generation++;
    answer.value = undefined;
    busy.value = false;
  },
  { flush: 'sync' },
);
async function load() {
  failed.value = false;
  try {
    rows.value = await getAdviserAssignments();
    assignment.value = rows.value[0]?.id;
    loaded.value = true;
  } catch {
    failed.value = true;
  }
}
async function search(generate: boolean) {
  if (!assignment.value) return;
  const token = ++generation;
  busy.value = true;
  try {
    const found = await askPolicy({
      assignmentId: assignment.value,
      topic: topic.value,
      intent: intent.value,
      question: question.value.trim(),
      generate,
    });
    if (token === generation) answer.value = found;
  } finally {
    if (token === generation) busy.value = false;
  }
}
onMounted(load);
</script>
<template>
  <Card title="本人适用的制度">
    <Empty
      v-if="loaded && !rows.length"
      description="当前账号尚无已生效且核验绑定的任职"
    />
    <Form v-else layout="vertical">
      <Form.Item label="本人当前任职">
        <Select
          v-model:value="assignment"
          :options="
            rows.map((r) => ({
              value: r.id,
              label: [
                r.companyName,
                r.deptName,
                r.postName,
                r.kind === 'PRIMARY' ? '主岗' : '兼岗',
              ].join(' / '),
            }))
          "
        />
      </Form.Item>
      <Space wrap>
        <Form.Item label="制度主题">
          <Select
            v-model:value="topic"
            :options="labels(topics)"
            style="min-width: 120px"
          />
        </Form.Item>
        <Form.Item label="想了解的问题">
          <Select
            v-model:value="intent"
            :options="labels(intents)"
            style="min-width: 140px"
          />
        </Form.Item>
      </Space>
      <Form.Item label="问题或关键词">
        <Input
          v-model:value="question"
          :maxlength="160"
          allow-clear
          placeholder="例如：年假申请、报销时限"
          @press-enter="search(false)"
        />
      </Form.Item>
      <Space wrap>
        <Button :disabled="!assignment" :loading="busy" @click="search(false)">
          查阅生效条款
        </Button>
        <Button
          :disabled="!assignment"
          :loading="busy"
          type="primary"
          @click="search(true)"
        >
          {{ answer?.status === 'PENDING' ? '刷新草案' : '生成制度解读' }}
        </Button>
      </Space>
    </Form>
    <AnswerPanel v-if="answer" :answer="answer" class="mt-4" />
    <Alert v-if="failed" type="error" message="任职读取失败">
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>
    <Alert v-else-if="!loaded" message="正在读取当前任职" />
  </Card>
</template>
