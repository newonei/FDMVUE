<script setup lang="ts">
import type {
  StaffPracticeSource,
  StaffStandardItem,
  StaffStandardPage,
} from '#/api/fdmhrm/workbench';

import { onMounted, onScopeDispose, ref } from 'vue';

import { Alert, Button, Card, Space, Tag } from 'ant-design-vue';

import {
  getStaffPracticeSource,
  getStaffStandards,
} from '#/api/fdmhrm/workbench';

const pageSize = 10;
const page = ref(1);
const data = ref<StaffStandardPage>();
const detail = ref<StaffPracticeSource>();
const loading = ref(false);
const readingId = ref<number>();
const error = ref('');
let listRequest = 0;
let sourceRequest = 0;
const messages = {
  UNBOUND: '尚未绑定本人员工档案。',
  NEEDS_VERIFICATION: '当前主岗需要人事核实。请联系经办人核对。',
  NO_CURRENT_PRIMARY: '当前没有生效的主岗。',
  POST_DISABLED: '当前主岗在岗位目录中已停用或无法核实。',
};
const statuses = {
  UNOBSERVED: '待观察',
  RETRY: '待补充实践',
  VERIFIED: '独立复评通过',
};
function closeSource() {
  sourceRequest++;
  detail.value = undefined;
  readingId.value = undefined;
}
async function load(next = 1) {
  const seq = ++listRequest;
  closeSource();
  page.value = next;
  data.value = undefined;
  error.value = '';
  loading.value = true;
  try {
    const result = await getStaffStandards(next, pageSize);
    if (seq !== listRequest) return;
    if (next > 1 && result.items.length === 0) {
      await load(
        Math.min(next - 1, Math.max(1, Math.ceil(result.total / pageSize))),
      );
      return;
    }
    data.value = result;
  } catch {
    if (seq === listRequest) error.value = '岗位要求暂时无法读取，请重试。';
  } finally {
    if (seq === listRequest) loading.value = false;
  }
}
async function source(standard: StaffStandardItem) {
  const id = standard.evidenceId;
  if (!id) return;
  const seq = ++sourceRequest;
  detail.value = undefined;
  readingId.value = id;
  error.value = '';
  try {
    const result = await getStaffPracticeSource(standard.standardId, id);
    if (
      seq === sourceRequest &&
      result.standardId === standard.standardId &&
      result.evidenceId === id
    )
      detail.value = result;
  } catch {
    if (seq === sourceRequest) {
      await load(page.value);
      if (!disposed)
        error.value = '该实践依据暂不可读，请核对更新后的岗位要求。';
    }
  } finally {
    if (seq === sourceRequest) readingId.value = undefined;
  }
}
let disposed = false;
onMounted(() => void load());
onScopeDispose(() => {
  disposed = true;
  listRequest++;
  closeSource();
});
</script>
<template>
  <Card size="small" title="当前主岗能力要求">
    <Button size="small" :loading="loading" @click="load(page)">
      刷新岗位要求
    </Button>
    <Alert v-if="error" type="warning" :message="error" />
    <p v-if="loading">正在核对当前主岗。</p>
    <template v-if="data">
      <p v-if="data.status !== 'READY'">{{ messages[data.status] }}</p>
      <template v-else>
        <p>
          {{ data.postName }} · 截至 {{ data.asOf }} ·
          {{ data.total }} 项岗位标准
        </p>
        <p v-if="!data.total">本岗尚未登记能力标准。</p>
        <article v-for="row in data.items" :key="row.standardId">
          <strong>{{ row.skill }} · 岗位要求 L{{ row.targetLevel }}</strong>
          <p>行为标准 #{{ row.standardId }}&#12288;{{ row.criterion }}</p>
          <Space wrap>
            <Tag>{{ statuses[row.evidenceStatus] }}</Tag>
            <span v-if="row.reviewedAt">复评于 {{ row.reviewedAt }}</span>
            <Button
              v-if="row.evidenceId"
              :loading="readingId === row.evidenceId"
              size="small"
              @click="source(row)"
            >
              查看本次实践与复评
            </Button>
          </Space>
          <section v-if="detail && detail.evidenceId === row.evidenceId">
            <p>成长计划 #{{ detail.planId }}</p>
            <p>
              本人提交 #{{ detail.submissionId }} · {{ detail.submittedAt }}
            </p>
            <p>{{ detail.submission }}</p>
            <p>独立复评 #{{ detail.evidenceId }} · {{ detail.reviewedAt }}</p>
            <p>{{ detail.conclusion }}</p>
            <Button size="small" @click="closeSource">收起依据</Button>
          </section>
        </article>
        <Space v-if="data.total > pageSize">
          <Button size="small" :disabled="page === 1" @click="load(page - 1)">
            上一页
          </Button>
          <span>第 {{ page }} / {{ Math.ceil(data.total / pageSize) }} 页</span>
          <Button
            size="small"
            :disabled="page * pageSize >= data.total"
            @click="load(page + 1)"
          >
            下一页
          </Button>
        </Space>
      </template>
    </template>
  </Card>
</template>
<style scoped>
article {
  padding: 10px 0;
  border-top: 1px solid var(--ant-color-border-secondary, #ddd);
}

p {
  margin: 5px 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

section {
  margin: 8px 0 0 12px;
}
</style>
