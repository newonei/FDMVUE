<script setup lang="ts">
import type { Source } from '#/api/fdmhrm/candidate-dossier';
import type {
  IntakeDetail,
  IntakeItem,
  IntakeKind,
} from '#/api/fdmhrm/recruitment-intake';

import { ref } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Card,
  DatePicker,
  FormItem,
  Input,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';

import { correctResume, extractResume } from '#/api/fdmhrm/recruitment-intake';
const props = defineProps<{
  candidate: number;
  intake?: IntakeDetail;
  until: string;
  versionId?: number;
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const archive = ref('');
const busy = ref(false);
const errorMessage = ref('');
const reason = ref('');
const source = ref<Source>('CANDIDATE');
const text = ref('');
const until = ref(props.until);
const items = ref<IntakeItem[]>(
  props.intake?.items.map((r) => ({ ...r })) ?? [],
);
const types: Record<IntakeKind, string> = {
  EDUCATION: '教育',
  EMPLOYMENT: '工作经历',
  PROJECT: '项目',
  SKILL: '技能',
};
const options = Object.entries(types).map(([value, label]) => ({
  value,
  label,
}));
const sources = [
  { value: 'CANDIDATE', label: '候选人本人提供' },
  { value: 'REFERRAL', label: '人才推荐' },
  { value: 'RECRUITING_EVENT', label: '招聘活动' },
  { value: 'INTERNAL_ARCHIVE', label: '内部受控档案' },
];
let anchor = '';
let uuid = '';
function req(signature: unknown) {
  const k = JSON.stringify(signature);
  if (k !== anchor) {
    anchor = k;
    uuid = buildUUID();
  }
  return uuid;
}
async function readFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  errorMessage.value = '';
  try {
    if (!file.name.toLowerCase().endsWith('.txt') || file.size > 128_000)
      throw new Error('请选择128 KB以内的 UTF-8 TXT 文件');
    const s = new TextDecoder('utf-8', { fatal: true }).decode(
      await file.arrayBuffer(),
    );
    if (s.length > 32_000) throw new Error('文本超过32000字');
    text.value = s;
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '文件读取失败';
  }
}
async function save() {
  if (busy.value) return;
  busy.value = true;
  errorMessage.value = '';
  try {
    if (props.intake && props.versionId) {
      if (
        items.value.length === 0 ||
        !reason.value.trim() ||
        items.value.some((r) => !r.description.trim())
      )
        throw new Error('请核对条目并填写更正凭证');
      const data = {
        versionId: props.versionId,
        items: items.value.map((r) => ({
          ...r,
          description: r.description.trim(),
        })),
        evidenceRef: reason.value.trim(),
      };
      await correctResume(props.candidate, { ...data, requestKey: req(data) });
    } else {
      if (!text.value.trim() || !archive.value.trim() || !until.value)
        throw new Error('请填写授权的文本、档案编号和保留日期');
      const data = {
        text: text.value,
        source: source.value,
        archiveRef: archive.value.trim(),
        retainUntil: until.value,
      };
      await extractResume(props.candidate, { ...data, requestKey: req(data) });
      text.value = '';
    }
    emit('saved');
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '保存失败';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Card
    size="small"
    :title="intake ? '校正导入字段' : '导入授权简历文本'"
    class="mb-3"
  >
    <Alert
      v-if="errorMessage"
      :message="errorMessage"
      type="warning"
      show-icon
    />
    <template v-if="intake">
      <p>保留原版本。新增且没有原文行的条目请选择“人工补录”并填写依据。</p>
      <div v-for="(r, i) in items" :key="i" class="mb-2 grid gap-1">
        <Space>
          <Select
            v-model:value="r.kind"
            style="width: 100px"
            :options="options"
          /><Select
            v-model:value="r.line"
            style="width: 130px"
            :options="[
              { value: 0, label: '人工补录' },
              ...intake.evidence.map((e) => ({
                value: e.line,
                label: `原文第 ${e.line} 行`,
              })),
            ]"
          />
          <Button size="small" @click="items.splice(i, 1)">移除</Button>
        </Space>
        <Input v-model:value="r.description" :maxlength="180" /><small
          v-if="r.line"
          >来源
          {{ intake.evidence.find((x) => x.line === r.line)?.text }}</small>
      </div>
      <Button
        :disabled="items.length >= 60"
        @click="items.push({ kind: 'SKILL', description: '', line: 0 })"
      >
        添加核对项
      </Button>
      <FormItem label="更正凭证编号">
        <Input v-model:value="reason" :maxlength="80" />
      </FormItem>
    </template>
    <template v-else>
      <FormItem label="资料来源">
        <Select v-model:value="source" :options="sources" />
      </FormItem>
      <FormItem label="受控档案编号">
        <Input v-model:value="archive" :maxlength="80" />
      </FormItem>
      <FormItem label="保留至">
        <DatePicker
          v-model:value="until"
          value-format="YYYY-MM-DD"
          :allow-clear="false"
        />
      </FormItem>
      <FormItem label="选择本地 TXT（可选）">
        <input type="file" accept=".txt,text/plain" @change="readFile" />
      </FormItem>
      <FormItem label="简历文本">
        <Textarea
          v-model:value="text"
          :rows="6"
          :maxlength="32000"
          placeholder="工作经历：…&#10;教育背景：…&#10;技能：SQL、Excel"
        />
      </FormItem>
      <p>
        读取工作、教育、项目与技能标题下的条目，保留对应行供核对。请仅提交与岗位相关并已获授权的资料。
      </p>
    </template>
    <Space>
      <Button type="primary" :loading="busy" @click="save">
        {{ intake ? '保存更正版本' : '提取待核对草稿' }}
</Button><Button @click="emit('close')">关闭编辑</Button>
    </Space>
  </Card>
</template>
