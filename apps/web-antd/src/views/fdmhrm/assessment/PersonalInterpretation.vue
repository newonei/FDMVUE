<script setup lang="ts">
import type { Method, PreferenceView } from '#/api/fdmhrm/preference';

import { ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  FormItem,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';

import {
  confirmPreference,
  getPreference,
  labels,
  options,
  setPreferenceUse,
} from '#/api/fdmhrm/preference';
const props = defineProps<{ seed?: Method[]; taskId: number }>();
const busy = ref(false);
const data = ref<PreferenceView>();
const error = ref('');
const methods = ref<Method[]>([]);
const note = ref('');
const recipient = ref<number>();
let seq = 0;
async function load() {
  const ticket = ++seq;
  busy.value = true;
  data.value = undefined;
  methods.value = [];
  note.value = '';
  recipient.value = undefined;
  error.value = '';
  try {
    const d = await getPreference(props.taskId);
    if (ticket === seq) {
      data.value = d;
      methods.value = [...(d.versions[0]?.methods ?? props.seed ?? [])];
      note.value = d.versions[0]?.explanation ?? '';
    }
  } catch {
    if (ticket === seq) error.value = '学习方式未载入，请重试。';
  } finally {
    if (ticket === seq) busy.value = false;
  }
}
watch(() => props.taskId, load, { immediate: true });
async function edit() {
  const d = data.value;
  const v = seq;
  if (!d || methods.value.length === 0 || busy.value) return;
  busy.value = true;
  try {
    await confirmPreference(
      props.taskId,
      d.state.revision,
      methods.value,
      note.value.trim(),
    );
    if (v === seq) await load();
  } catch {
    if (v === seq) error.value = '解释未确认，请刷新核对最新版本。';
  } finally {
    if (v === seq) busy.value = false;
  }
}
async function change(p: 'COURSE' | 'MENTOR', on: boolean) {
  const d = data.value;
  const v = seq;
  if (!d || !d.state.revision || busy.value) return;
  const m =
    p === 'MENTOR' && on
      ? d.mentors.find((r) => r.enrollmentId === recipient.value)
      : undefined;
  if (p === 'MENTOR' && on && !m) return;
  busy.value = true;
  try {
    await setPreferenceUse(
      props.taskId,
      d.state.revision,
      d.state.consentRevision,
      p,
      on,
      m?.enrollmentId,
      m?.mentorUser,
    );
    if (v === seq) await load();
  } catch {
    if (v === seq)
      error.value = '用途未更新，权限、解释或带教关系可能已有变化。';
  } finally {
    if (v === seq) busy.value = false;
  }
}
</script>
<template>
  <Card title="我对学习方式的解释" size="small" class="my-3">
    <Alert v-if="error" :message="error" type="warning" /><Button
      v-if="error"
      @click="load"
    >
      刷新
    </Button>
    <template v-if="data">
      <p>
        {{
          data.versions.length
            ? '本次更正会形成新版本，选课和导师用途需重新确认。'
            : '请核对自己的学习方式，可以更改选择和说明。确认后由你决定用途。'
        }}
      </p>
      <FormItem label="我实际偏好的学习方式">
        <Select v-model:value="methods" mode="multiple" :options="options" />
      </FormItem>
      <FormItem label="我希望怎样学习或沟通">
        <Textarea v-model:value="note" :maxlength="400" />
      </FormItem>
      <Button :disabled="busy || !methods.length" @click="edit">
        {{ data.versions.length ? '确认更正并清除原用途' : '确认我的解释' }}
      </Button>
      <template v-if="data.state.revision">
        <p class="mt-3">
          当前解释 V{{ data.state.revision }} · 选课用途{{
            data.state.courseEnabled ? '已启用' : '未启用'
          }}
          · 导师分享{{ data.state.enrollmentId ? '已登记' : '未启用' }}
        </p>
        <Space wrap>
          <Button
            v-if="data.growthAllowed || data.state.courseEnabled"
            :disabled="busy"
            @click="change('COURSE', !data.state.courseEnabled)"
          >
            {{
              data.state.courseEnabled
                ? '停止按我的解释选课'
                : '允许用于本人选课'
            }}
          </Button>
          <Button
            v-if="data.state.enrollmentId"
            :disabled="busy"
            @click="change('MENTOR', false)"
          >
            撤回导师分享
          </Button>
        </Space>
        <template v-if="data.growthAllowed">
          <FormItem class="mt-2" label="选定目前带教我的班级导师">
            <Select
              v-model:value="recipient"
              :options="
                data.mentors.map((m) => ({
                  value: m.enrollmentId,
                  label: `${m.mentorName} · ${m.title}`,
                }))
              "
            />
          </FormItem>
          <p v-if="!data.mentors.length">当前没有可分享的有效带教关系。</p>
          <Button
            :disabled="busy || !recipient"
            @click="change('MENTOR', true)"
          >
            只向所选导师分享当前解释
          </Button>
        </template>
        <details class="mt-2">
          <summary>本人确认记录（{{ data.versions.length }}）</summary>
          <p v-for="v in data.versions" :key="v.revision">
            V{{ v.revision }} · {{ v.confirmedAt }} ·
            {{ v.methods.map((m) => labels[m]).join('、') }} {{ v.explanation }}
          </p>
        </details>
      </template>
    </template>
  </Card>
</template>
