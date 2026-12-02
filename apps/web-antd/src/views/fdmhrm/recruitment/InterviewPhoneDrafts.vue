<script setup lang="ts">
import type { PhoneDraft } from '#/api/fdmhrm/interview-phone-drafts';

import { onScopeDispose, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Form,
  FormItem,
  Input,
  Modal,
  Space,
  Textarea,
} from 'ant-design-vue';

import {
  discardPhoneDraft,
  listPhoneDrafts,
  savePhoneDraft,
} from '#/api/fdmhrm/interview-phone-drafts';

const props = defineProps<{ active: boolean; application: number }>();
const emit = defineEmits<{ close: []; schedule: [draft: PhoneDraft] }>();
const rows = ref<PhoneDraft[]>([]);
const editing = ref<{
  contactNote: string;
  key: string;
  possibleTimes: string;
  retainUntil: string;
  revision: number;
}>();
const busy = ref(false);
const loaded = ref(false);
const errorMessage = ref('');
let generation = 0;
const labels = {
  DRAFT: '拟定中',
  SCHEDULED: '已定场',
  DISCARDED: '已作废',
  ERASED: '沟通资料已清理',
};
async function load() {
  const run = ++generation;
  loaded.value = false;
  busy.value = true;
  errorMessage.value = '';
  rows.value = [];
  try {
    const result = await listPhoneDrafts(props.application);
    if (run === generation) {
      rows.value = result;
      loaded.value = true;
    }
  } catch {
    if (run === generation) errorMessage.value = '未能读取本次应聘的拟稿。';
  } finally {
    if (run === generation) busy.value = false;
  }
}
watch(
  () => props.application,
  () => {
    editing.value = undefined;
    void load();
  },
  { immediate: true, flush: 'sync' },
);
onScopeDispose(() => {
  generation++;
});
function edit(row?: PhoneDraft) {
  errorMessage.value = '';
  editing.value = {
    key: row?.draftKey ?? buildUUID(),
    revision: row?.revision ?? 0,
    contactNote: row?.contactNote ?? '',
    possibleTimes: row?.possibleTimes ?? '',
    retainUntil: row?.retainUntil ?? '',
  };
}
async function change(discard?: PhoneDraft) {
  if (busy.value || !loaded.value) return;
  const run = generation;
  const form = editing.value;
  if (
    !discard &&
    (!form ||
      (!form.contactNote.trim() && !form.possibleTimes.trim()) ||
      !form.retainUntil)
  ) {
    errorMessage.value = '请填写电话沟通或备选时段，并选择沟通资料留存截止日。';
    return;
  }
  busy.value = true;
  errorMessage.value = '';
  try {
    if (discard) await discardPhoneDraft(props.application, discard);
    else if (form) {
      await savePhoneDraft(props.application, form.key, {
        revision: form.revision,
        contactNote: form.contactNote.trim(),
        possibleTimes: form.possibleTimes.trim(),
        retainUntil: form.retainUntil,
      });
    }
    if (generation === run) {
      editing.value = undefined;
      await load();
    }
  } catch (error) {
    if (generation === run)
      errorMessage.value =
        error instanceof Error
          ? error.message
          : '办理失败，可重试或刷新核对版本。';
  } finally {
    if (generation === run) busy.value = false;
  }
}
</script>
<template>
  <Modal open title="电话邀约拟稿" :footer="null" @cancel="emit('close')">
    <p>
      可先记录沟通和备选时段。确认正式时间、面试官及地点后，场次进入面试邀约，可生成回执。
    </p>
    <Alert v-if="errorMessage" :message="errorMessage" type="error" />
    <Space class="mb-3">
      <Button
        :disabled="busy"
        @click="
          editing = undefined;
          load();
        "
      >
        刷新拟稿
      </Button>
      <Button
        v-if="active && loaded && !editing"
        :disabled="busy"
        @click="edit()"
      >
        新建电话拟稿
      </Button>
    </Space>
    <Form v-if="editing && active" layout="vertical">
      <FormItem label="电话沟通">
        <Textarea
          v-model:value="editing.contactNote"
          aria-label="电话沟通"
          :maxlength="500"
        />
      </FormItem>
      <FormItem label="备选时段">
        <Input
          v-model:value="editing.possibleTimes"
          aria-label="备选时段"
          :maxlength="255"
        />
      </FormItem>
      <FormItem label="沟通资料留存截止日">
        <Input
          v-model:value="editing.retainUntil"
          aria-label="沟通资料留存截止日"
          type="date"
        />
      </FormItem>
      <Space>
        <Button type="primary" :loading="busy" @click="change()">
          保存拟稿
        </Button>
        <Button :disabled="busy" @click="editing = undefined">取消编辑</Button>
      </Space>
    </Form>
    <p v-if="loaded && !editing && !rows.length">本次应聘还没有电话拟稿。</p>
    <section v-for="row in rows" :key="row.draftKey" class="my-3 border-t pt-2">
      <strong>{{ labels[row.status] }} · 版本 {{ row.revision }}</strong>
      <p v-if="row.interviewId">正式场次 #{{ row.interviewId }}</p>
      <template v-if="row.status === 'DRAFT'">
        <p v-if="row.contactNote">{{ row.contactNote }}</p>
        <p v-if="row.possibleTimes">备选时段 {{ row.possibleTimes }}</p>
        <p>沟通资料留存至 {{ row.retainUntil }}</p>
        <Space v-if="!editing">
          <Button v-if="active" :disabled="busy" @click="edit(row)">
            继续拟定
          </Button>
          <Button v-if="active" :disabled="busy" @click="emit('schedule', row)">
            确认安排场次
          </Button>
          <Button :disabled="busy" @click="change(row)">作废并清理拟稿</Button>
        </Space>
      </template>
    </section>
  </Modal>
</template>
