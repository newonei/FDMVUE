<script setup lang="ts">
import type {
  FactoryPostOptions,
  FactoryPostSnapshot,
  FactoryPreview,
  ProcessRule,
} from '#/api/fdmhrm/factory-process-post';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import { Button, Input, Select } from 'ant-design-vue';

import {
  captureFactoryPosts,
  getFactoryPostHistory,
  getFactoryPostOptions,
  getProcessRules,
  previewFactoryPosts,
  saveProcessRule,
} from '#/api/fdmhrm/factory-process-post';

import FactoryPostEvidence from './FactoryPostEvidence.vue';
const props = defineProps<{ factory: number; id: number }>();
const { hasAccessByCodes } = useAccess();
const read = computed(() =>
  [
    'fdmhrm:attendance:payroll',
    'fdmplatform:payroll:query',
    'fdmgongchang:work-record:query',
  ].every((c) => hasAccessByCodes([c])),
);
const config = computed(
  () => read.value && hasAccessByCodes(['fdmhrm:attendance:factory-post']),
);
const busy = ref(false);
const dept = ref<number>();
const err = ref('');
const history = ref<FactoryPostSnapshot[]>([]);
const options = ref<FactoryPostOptions>();
const preview = ref<FactoryPreview>();
const rules = ref<ProcessRule[]>([]);
const saved = ref('');
const basis = ref('');
const from = ref('');
const mode = ref<'DISABLE' | 'MAP'>('MAP');
const post = ref<number>();
const process = ref<string>();
const until = ref('');
const processes = computed(() => {
  const active = new Map<string, string>(
    mode.value === 'MAP'
      ? options.value?.processes.map((s) => [s.code, s.name])
      : [],
  );
  if (mode.value === 'DISABLE')
    for (const r of rules.value)
      if (!active.has(r.processCode)) active.set(r.processCode, r.processName);
  return [...active].map(([value, name]) => ({
    value,
    label: `${name} · ${value}`,
  }));
});
let generation = 0;
let section = 0;
function resetForm() {
  process.value = undefined;
  post.value = undefined;
  from.value = '';
  until.value = '';
  basis.value = '';
  mode.value = 'MAP';
}
function clearSection() {
  section++;
  rules.value = [];
  history.value = [];
  preview.value = undefined;
  busy.value = false;
  saved.value = '';
  err.value = '';
  resetForm();
}
async function open() {
  const g = ++generation;
  dept.value = undefined;
  options.value = undefined;
  clearSection();
  if (!read.value) return;
  busy.value = true;
  try {
    const data = await getFactoryPostOptions(props.id, props.factory);
    if (g !== generation) return;
    options.value = data;
    if (data.departments.length === 1) dept.value = data.departments[0]!.id;
  } catch (error) {
    if (g === generation)
      err.value =
        error instanceof Error ? error.message : '工序核对范围读取失败';
  } finally {
    if (g === generation && !dept.value) busy.value = false;
  }
}
watch(
  () => [props.id, props.factory, read.value, config.value],
  () => {
    generation++;
    options.value = undefined;
    dept.value = undefined;
    clearSection();
  },
  { flush: 'sync' },
);
onBeforeUnmount(() => {
  generation++;
  section++;
});
async function details() {
  clearSection();
  if (!dept.value || !read.value) return;
  const v = section;
  busy.value = true;
  try {
    const [r, h] = await Promise.all([
      getProcessRules(props.id, props.factory, dept.value),
      getFactoryPostHistory(props.id, props.factory, dept.value),
    ]);
    if (v === section) {
      rules.value = r;
      history.value = h;
    }
  } catch (error) {
    if (v === section)
      err.value =
        error instanceof Error ? error.message : '读取部门工序资料失败';
  } finally {
    if (v === section) busy.value = false;
  }
}
watch(
  mode,
  () => {
    process.value = undefined;
    post.value = undefined;
    until.value = '';
  },
  { flush: 'sync' },
);
watch(
  dept,
  () => {
    void details();
  },
  { flush: 'sync' },
);
async function inspect() {
  if (!dept.value || busy.value) return;
  const v = section;
  preview.value = undefined;
  err.value = '';
  busy.value = true;
  saved.value = '';
  try {
    const result = await previewFactoryPosts(
      props.id,
      props.factory,
      dept.value,
    );
    if (v === section) preview.value = result;
  } catch (error) {
    if (v === section)
      err.value = error instanceof Error ? error.message : '核对失败';
  } finally {
    if (v === section) busy.value = false;
  }
}
async function save() {
  if (
    !dept.value ||
    !process.value ||
    !config.value ||
    busy.value ||
    !from.value ||
    !basis.value.trim() ||
    (mode.value === 'MAP' && !post.value)
  )
    return;
  const v = section;
  busy.value = true;
  err.value = '';
  saved.value = '';
  let prior = 0;
  for (const rule of rules.value) {
    if (rule.processCode === process.value)
      prior = Math.max(prior, rule.revision);
  }
  try {
    await saveProcessRule(props.id, props.factory, {
      deptId: dept.value,
      processCode: process.value,
      action: mode.value,
      expectedRevision: prior,
      effectiveDate: from.value,
      validUntil: mode.value === 'MAP' ? until.value || null : null,
      postId: mode.value === 'MAP' ? post.value! : null,
      basisRef: basis.value.trim(),
    });
    if (v === section) {
      await details();
      if (v + 1 === section && !err.value)
        saved.value = '已保存新的生效版本，可重新核对工序。';
    }
  } catch (error) {
    if (v === section)
      err.value =
        error instanceof Error ? error.message : '版本保存失败，请刷新后核对';
  } finally {
    if (v === section) busy.value = false;
  }
}
async function capture() {
  if (
    !dept.value ||
    busy.value ||
    !preview.value?.fingerprint ||
    preview.value.result.status !== 'AVAILABLE'
  )
    return;
  const v = section;
  busy.value = true;
  err.value = '';
  try {
    await captureFactoryPosts(
      props.id,
      props.factory,
      dept.value,
      preview.value.fingerprint,
    );
    if (v === section) {
      await details();
      if (v + 1 === section && !err.value)
        saved.value = '已保存工序与任职的核验快照。';
    }
  } catch (error) {
    if (v === section) {
      err.value =
        error instanceof Error ? error.message : '留档前核验失败，请重新核对';
      preview.value = undefined;
    }
  } finally {
    if (v === section) busy.value = false;
  }
}
</script>
<template>
  <section v-if="read" class="my-4 rounded border p-3">
    <h4>工厂工序与人事岗位</h4>
    <p>
      按锁账报工保存的工序编码，在工作日核对本部门映射和试算冻结的任职。此项用于复核岗位归属。
    </p>
    <Button :loading="busy" @click="open">读取工序与岗位核对资料</Button>
    <p v-if="err" role="alert">{{ err }}</p>
    <p v-if="saved" role="status">{{ saved }}</p>
    <template v-if="options">
      <p>工资主体 #{{ options.companyId }} · 工厂 #{{ factory }}</p>
      <label>任职部门<Select
          v-model:value="dept"
          aria-label="任职部门"
          class="mx-2 min-w-36"
          :options="
            options.departments.map((d) => ({
              value: d.id,
              label: `${d.name} #${d.id}`,
            }))
          "
      /></label>
      <template v-if="dept">
        <Button :disabled="busy" @click="details">刷新部门资料</Button>
        <details v-if="rules.length || config" class="my-2">
          <summary>配置与历史版本</summary>
          <p>
            映射适用于所选公司、部门和工厂工序的员工。按报工日取最近生效的版本，同一生效日取最后修订版。已留档的核验保留当时依据。
          </p>
          <ul>
            <li v-for="r in rules" :key="r.id">
              {{ r.processName }} {{ r.processCode }} · V{{ r.revision }} ·
              {{ r.effectiveDate }} 至 {{ r.validUntil || '后续版本生效前' }} ·
              {{ r.postName || '停用' }}
              <span v-if="r.postId">#{{ r.postId }}</span> · {{ r.basisRef }}
            </li>
          </ul>
          <form
            v-if="config"
            class="my-2 grid max-w-xl gap-2"
            @submit.prevent="save"
          >
            <label>变更方式<Select
                v-model:value="mode"
                aria-label="映射变更方式"
                class="w-full"
                :options="[
                  { value: 'MAP', label: '配置人事岗位' },
                  { value: 'DISABLE', label: '自指定日期停用' },
                ]"
            /></label>
            <label>工厂工序<Select
                v-model:value="process"
                aria-label="工厂工序"
                class="w-full"
                :options="processes"
            /></label>
            <label v-if="mode === 'MAP'">人事岗位<Select
                v-model:value="post"
                aria-label="人事岗位"
                class="w-full"
                :options="
                  options.posts.map((p) => ({
                    value: p.id,
                    label: `${p.name} #${p.id}`,
                  }))
                "
            /></label>
            <label>生效日期<Input
                v-model:value="from"
                aria-label="映射生效日"
                type="date"
/></label><label v-if="mode === 'MAP'">截止日期（含，可空）<Input
                v-model:value="until"
                aria-label="映射截止日"
                type="date"
/></label><label>映射依据编号<Input
                v-model:value="basis"
                aria-label="映射依据编号"
                :maxlength="160"
            /></label>
            <Button
              html-type="submit"
              :disabled="
                busy ||
                !process ||
                !from ||
                !basis.trim() ||
                (mode === 'MAP' && !post)
              "
            >
              保存映射版本
            </Button>
          </form>
        </details>
        <Button :disabled="busy" @click="inspect">核对已锁账工序与任职</Button><FactoryPostEvidence v-if="preview" :result="preview.result" />
        <Button
          v-if="preview?.result.status === 'AVAILABLE'"
          :disabled="busy"
          @click="capture"
        >
          保存本次核验快照
        </Button>
        <details v-for="s in history" :key="s.id" class="my-2">
          <summary>核验快照 #{{ s.id }} · {{ s.createdAt }}</summary>
          <FactoryPostEvidence :result="s.result" />
        </details>
      </template>
    </template>
  </section>
</template>
