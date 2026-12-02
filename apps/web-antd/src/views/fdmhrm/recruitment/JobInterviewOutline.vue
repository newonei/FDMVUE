<script setup lang="ts">
import type {
  Competency,
  JobOutline,
  JobSource,
  OutlineOptions,
  SelectedSource,
} from '#/api/fdmhrm/interview-outline';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import { Button, Select } from 'ant-design-vue';

import {
  getJobOutlineOptions,
  readJobOutline,
  saveJobOutline,
} from '#/api/fdmhrm/interview-outline';
const props = defineProps<{ interviewId: number; state: string }>();
const { hasAccessByCodes } = useAccess();
const canRead = computed(() =>
  ['fdmhrm:recruitment:query', 'fdmhrm:recruitment:manage'].every((code) =>
    hasAccessByCodes([code]),
  ),
);
const postRights = computed(() => hasAccessByCodes(['fdmhrm:employee:query']));
const sampleRights = computed(() =>
  hasAccessByCodes(['fdmhrm:assessment:query']),
);
const newAllowed = computed(() =>
  ['ATTENDED', 'CHANGE_REQUESTED', 'CONFIRMED', 'INVITED'].includes(
    props.state,
  ),
);
const sourceAllowed = (s: JobSource) =>
  s.type === 'WORK_SAMPLE' ? sampleRights.value : postRights.value;
const skills: Record<Competency, string> = {
  COLLABORATION: '岗位协作',
  COMMUNICATION: '沟通表达',
  DELIVERY: '任务交付',
  PROBLEM_SOLVING: '问题解决',
  CUSTOMER_SERVICE: '客户服务',
  QUALITY: '质量控制',
  PLANNING: '工作计划',
};
const skillOptions = Object.entries(skills).map(([value, label]) => ({
  value,
  label,
}));
const states: Record<string, string> = {
  STALE: '依据或权限已变化，请重新选版核对',
  PENDING: '模型处理中',
  SUCCEEDED: '模型提问待人工确认',
  INVALID: '模型提问引用未通过核验，使用人工提问',
  MANUAL: '人工提纲',
};
const busy = ref(false);
const catalog = ref<OutlineOptions>();
const errorMessage = ref('');
const result = ref<JobOutline>();
const selected = ref<SelectedSource[]>([]);
const skill = ref<Competency>();
const sourceKey = ref<string>();
const options = computed(() =>
  (catalog.value?.sources ?? []).filter((source) => sourceAllowed(source)),
);
const source = computed(() =>
  options.value.find((s) => s.stamp === sourceKey.value),
);
let version = 0;
function reset() {
  version++;
  catalog.value = undefined;
  result.value = undefined;
  selected.value = [];
  sourceKey.value = undefined;
  skill.value = undefined;
  errorMessage.value = '';
  busy.value = false;
}
watch(
  () => [
    props.interviewId,
    props.state,
    canRead.value,
    postRights.value,
    sampleRights.value,
  ],
  reset,
  { flush: 'sync' },
);
onBeforeUnmount(reset);
async function load() {
  reset();
  if (!canRead.value) return;
  const v = version;
  busy.value = true;
  try {
    const data = await getJobOutlineOptions(props.interviewId);
    if (v === version) catalog.value = data;
  } catch (error) {
    if (v === version)
      errorMessage.value =
        error instanceof Error ? error.message : '岗位依据读取失败';
  } finally {
    if (v === version) busy.value = false;
  }
}
function add() {
  const s = source.value;
  if (!s || !skill.value || selected.value.length >= 7) return;
  if (
    selected.value.some(
      (r) => r.stamp === s.stamp && r.competency === skill.value,
    )
  )
    return;
  selected.value.push({
    type: s.type,
    versionId: s.versionId,
    itemKey: s.itemKey,
    stamp: s.stamp,
    competency: skill.value,
  });
  result.value = undefined;
  skill.value = undefined;
}
function remove(index: number) {
  selected.value.splice(index, 1);
  result.value = undefined;
}
async function perform(generate: boolean, historyId?: number) {
  if (
    busy.value ||
    !canRead.value ||
    (!historyId && selected.value.length === 0)
  )
    return;
  const v = version;
  busy.value = true;
  errorMessage.value = '';
  result.value = undefined;
  try {
    const outline = historyId
      ? await readJobOutline(props.interviewId, historyId)
      : await saveJobOutline(props.interviewId, [...selected.value], generate);
    if (v !== version) return;
    if (outline.citations.some((x) => !sourceAllowed(x.source))) return;
    if (outline.status === 'STALE') {
      catalog.value = undefined;
      selected.value = [];
      sourceKey.value = undefined;
      skill.value = undefined;
      result.value = outline;
      return;
    }
    if (!historyId) {
      const data = await getJobOutlineOptions(props.interviewId);
      if (v !== version) return;
      catalog.value = data;
      if (
        outline.citations.some(
          (c) => !data.sources.some((s) => s.stamp === c.source.stamp),
        )
      ) {
        selected.value = [];
        sourceKey.value = undefined;
        skill.value = undefined;
        result.value = {
          id: outline.id,
          status: 'STALE',
          citations: [],
          observations: [],
          actions: [],
        };
        return;
      }
    }
    result.value = outline;
  } catch (error) {
    if (v === version) {
      catalog.value = undefined;
      selected.value = [];
      result.value = undefined;
      errorMessage.value =
        error instanceof Error ? error.message : '岗位依据未能核验，请重新读取';
    }
  } finally {
    if (v === version) busy.value = false;
  }
}
</script>
<template>
  <section v-if="canRead" class="my-4 rounded border p-3">
    <h4>按岗位依据准备面试提纲</h4>
    <Button :loading="busy" @click="load">读取岗位依据与我的提纲</Button>
    <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
    <template v-if="catalog">
      <p class="my-2">
        招聘岗位 #{{ catalog.postId }} · 职责编制核对日期
        {{ catalog.asOf }}。工作样本取当前已发布且许可覆盖面试日的版本。
      </p>
      <template v-if="newAllowed && options.length">
        <label>岗位依据<Select
            v-model:value="sourceKey"
            aria-label="岗位依据"
            class="w-full"
            :disabled="busy"
            :options="options.map((s) => ({ value: s.stamp, label: s.title }))"
        /></label>
        <p v-if="source">
          条目 {{ source.requirement }}<br />来源 {{ source.basis }}
        </p>
        <label>核对的能力<Select
            v-model:value="skill"
            aria-label="核对的能力"
            :disabled="busy"
            :options="skillOptions"
            class="mx-2 min-w-36"
        /></label>
        <Button
          :disabled="busy || !skill || !source || selected.length >= 7"
          @click="add"
        >
          加入已核对条目
        </Button>
        <ol class="my-2 list-decimal pl-5">
          <li
            v-for="(entry, index) in selected"
            :key="entry.stamp + entry.competency"
          >
            {{ options.find((s) => s.stamp === entry.stamp)?.title }} ·
            {{ skills[entry.competency] }}
            <Button :disabled="busy" @click="remove(index)">移除</Button>
          </li>
        </ol>
        <Button :disabled="!selected.length || busy" @click="perform(false)">
          保存人工提纲
</Button><Button :disabled="!selected.length || busy" @click="perform(true)">
          生成带依据的 AI 提问
        </Button>
      </template>
      <p v-else-if="!options.length">
        当前没有获准读取的适用版本，可继续人工准备面试。
      </p>
      <div v-if="catalog.history.length" class="my-2">
        <h5>我的提纲记录</h5>
        <Button
          v-for="item in catalog.history"
          :key="item.id"
          :disabled="busy"
          @click="perform(false, item.id)"
        >
          查看 #{{ item.id }} · {{ item.createdAt }}
        </Button>
      </div>
    </template>
    <section v-if="result">
      <h5>
        提纲 #{{ result.id }} · {{ states[result.status] || result.status }}
      </h5>
      <ol class="list-decimal pl-5">
        <li v-for="c in result.citations" :key="c.alias">
          <b>{{ c.alias }} · {{ skills[c.competency] }} ·
            {{ c.source.title }}</b>
          <p>{{ c.source.requirement }}（依据 {{ c.source.basis }}）</p>
          <p>结合该条目提问 {{ c.question }}</p>
        </li>
      </ol>
      <p
        v-for="line in [...result.observations, ...result.actions]"
        :key="line"
      >
        {{ line }}
      </p>
      <Button :disabled="busy" @click="perform(false, result.id)">
        重新核验并读取
      </Button>
    </section>
  </section>
</template>
