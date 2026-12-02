<script setup lang="ts">
import type { Answer } from '#/api/fdmhrm/adviser';

import { Alert, Card, Empty, Tag } from 'ant-design-vue';
defineProps<{ answer: Answer }>();
const status: Record<string, string> = {
  PENDING: '模型处理中，可刷新草案。',
  MANUAL: '模型暂不可用，可根据原文人工办理。',
  INVALID: '模型返回的引用未通过校验，请查阅原文。',
  CONFLICT: '存在适用期重叠的同编号条款，请 HR 核对版本。',
  NO_SOURCE: '没有匹配的已批准条款，请调整关键词或联系 HR。',
  NARROW: '符合条件的条款较多，请补充关键词。',
};
</script>
<template>
  <div class="answer">
    <Alert
      v-if="status[answer.status]"
      :message="status[answer.status]"
      show-icon
    />
    <Card v-if="answer.status === 'SUCCEEDED'" title="AI 草案" size="small">
      <p v-for="(line, i) in answer.observations" :key="`o${i}`">{{ line }}</p>
      <p v-for="(line, i) in answer.actions" :key="`a${i}`">{{ line }}</p>
      <a
        v-for="ref in answer.cited"
        :key="ref"
        :href="`#adviser-evidence-${ref}`"
        class="mr-2"
        >查看 {{ ref }}</a>
    </Card>
    <article
      v-for="s in answer.sources"
      :id="`adviser-evidence-${s.ref}`"
      :key="s.ref"
    >
      <strong><Tag>{{ s.ref }}</Tag>{{ s.title }}</strong>
      <div class="context">
        {{ s.version }} · {{ s.sourceRef }} · {{ s.validity }}
      </div>
      <p>{{ s.excerpt }}</p>
    </article>
    <Empty
      v-if="!answer.sources.length && !status[answer.status]"
      description="暂无证据"
    />
  </div>
</template>
<style scoped>
.answer {
  display: grid;
  gap: 12px;
}

article {
  padding: 5px 12px;
  scroll-margin-top: 82px;
  border-inline-start: 3px solid var(--ant-color-primary, #1677ff);
}

.context {
  margin: 4px 0;
  color: #626b75;
}

p {
  margin: 5px 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
</style>
