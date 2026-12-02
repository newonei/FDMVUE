<script setup lang="ts">
import type { InternalTodo, TodoKind } from '#/api/fdmhrm/internal-todo';

import { ref, watch } from 'vue';

import { Alert, Button, Modal, Select, Space } from 'ant-design-vue';

import { getInternalTodo, syncInternalTodo } from '#/api/fdmhrm/internal-todo';
const props = defineProps<{ id: number; kind: TodoKind }>();
const emit = defineEmits<{ close: [] }>();
const busy = ref(false);
const loadError = ref('');
const todo = ref<InternalTodo>();
const user = ref<number>();
const states: Record<string, string> = {
  QUEUED: '待同步',
  OPEN: '钉钉待办已生成',
  DONE: '钉钉待办已完成',
  FAILED: '同步失败，可用原事项重试',
};
let version = 0;
async function load(keyword = '') {
  let seq = ++version;
  try {
    const r = await getInternalTodo(props.kind, props.id, keyword);
    if (seq === version) {
      todo.value = r;
      loadError.value = '';
    }
  } catch (error) {
    if (seq === version)
      loadError.value = error instanceof Error ? error.message : '未能读取待办';
  }
}
watch(
  () => [props.kind, props.id],
  () => {
    todo.value = undefined;
    user.value = undefined;
    void load();
  },
  { immediate: true },
);
async function sync() {
  if (busy.value) return;
  busy.value = true;
  loadError.value = '';
  ++version;
  try {
    todo.value = await syncInternalTodo(
      props.kind,
      props.id,
      todo.value?.status === 'NONE' ? user.value : undefined,
    );
  } catch (error) {
    loadError.value =
      error instanceof Error ? error.message : '同步失败，可重试';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Modal open title="钉钉内部待办" :footer="null" @cancel="emit('close')">
    <Space direction="vertical" style="width: 100%">
      <Alert v-if="loadError" type="error" :message="loadError">
        <template #action>
          <Button size="small" @click="load()">重新读取</Button>
        </template>
      </Alert>
      <Alert
        v-if="todo && !todo.enabled"
        type="info"
        message="企业未启用人事钉钉待办，或内部链接尚未配置。人事事项可在此页面照常办理。"
      />
      <template v-if="todo?.enabled">
        <template v-if="todo.status === 'NONE' && todo.open">
          <label>受理人</label>
          <Select
            v-model:value="user"
            show-search
            :filter-option="false"
            :options="
              todo.handlers.map((h) => ({ value: h.id, label: h.name }))
            "
            placeholder="搜索已绑定钉钉并有经办权限的同事"
            style="width: 100%"
            @search="load"
          />
          <Button
            type="primary"
            :disabled="!user"
            :loading="busy"
            @click="sync"
          >
            生成内部待办
          </Button>
        </template>
        <p v-else-if="todo.status === 'NONE'">原事项已结束。</p>
        <template v-else>
          <p>{{ states[todo.status] }} · 受理账号 #{{ todo.executorId }}</p>
          <Button
            v-if="
              todo.status !== 'DONE' && (!todo.open || todo.status !== 'OPEN')
            "
            :loading="busy"
            @click="sync"
          >
            {{ todo.open ? '重试同步' : '同步为已完成' }}
          </Button>
        </template>
      </template>
    </Space>
  </Modal>
</template>
