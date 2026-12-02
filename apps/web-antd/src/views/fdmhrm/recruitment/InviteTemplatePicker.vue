<script setup lang="ts">
import type {
  InvitePreviewInput,
  InviteSessionText,
  InviteTemplate,
} from '#/api/fdmhrm/invitation-templates';

import { computed, onScopeDispose, ref, watch } from 'vue';

import { Alert, Button, FormItem, Select } from 'ant-design-vue';

import {
  inviteOptions,
  previewInvite,
} from '#/api/fdmhrm/invitation-templates';

const props = defineProps<{
  applicationId: number;
  endAt: string;
  previousId?: number;
  startAt: string;
  venue: string;
}>();
const options = ref<InviteTemplate[]>([]);
const selected = ref<number>();
const loaded = ref(false);
const errorMessage = ref('');
const preview = ref<InviteSessionText>();
const previewError = ref('');
const previewBusy = ref(false);
let listRequest = 0;
let previewRequest = 0;
const previewInput = computed<InvitePreviewInput | undefined>(() =>
  selected.value && props.startAt && props.endAt && props.venue.trim()
    ? {
        applicationId: props.applicationId,
        previousId: props.previousId,
        templateVersionId: selected.value,
        startAt: props.startAt,
        endAt: props.endAt,
        venue: props.venue.trim(),
      }
    : undefined,
);
async function loadOptions() {
  const request = ++listRequest;
  options.value = [];
  selected.value = undefined;
  loaded.value = false;
  errorMessage.value = '';
  try {
    const list = await inviteOptions(props.applicationId);
    if (request !== listRequest) return;
    options.value = list;
    loaded.value = true;
    if (list.length === 1) selected.value = list[0]?.id;
  } catch (error) {
    if (request === listRequest)
      errorMessage.value =
        error instanceof Error ? error.message : '读取适用模板失败。';
  }
}
function invalidatePreview() {
  ++previewRequest;
  preview.value = undefined;
  previewBusy.value = false;
  previewError.value = '';
}
async function renderPreview() {
  const input = previewInput.value;
  if (!input) return;
  const request = ++previewRequest;
  previewBusy.value = true;
  previewError.value = '';
  preview.value = undefined;
  try {
    const result = await previewInvite(input);
    if (request === previewRequest) {
      if (result.templateVersionId !== input.templateVersionId)
        throw new Error('邀约模板版本发生变化，请重新选取。');
      preview.value = result;
    }
  } catch (error) {
    if (request === previewRequest)
      previewError.value =
        error instanceof Error ? error.message : '预览失败，请重试。';
  } finally {
    if (request === previewRequest) previewBusy.value = false;
  }
}
watch(() => props.applicationId, loadOptions, {
  immediate: true,
  flush: 'sync',
});
watch(previewInput, invalidatePreview, { flush: 'sync' });
onScopeDispose(() => {
  ++listRequest;
  ++previewRequest;
});
function confirmedVersion() {
  if (!loaded.value) throw new Error('请先读取适用的面试邀约模板。');
  if (options.value.length === 0) return undefined;
  if (
    !selected.value ||
    !preview.value ||
    preview.value.templateVersionId !== selected.value
  )
    throw new Error('请选择模板并预览本场最终邀约文案。');
  return selected.value;
}
defineExpose({ confirmedVersion });
</script>
<template>
  <FormItem label="面试邀约文案">
    <Alert v-if="errorMessage" type="warning" :message="errorMessage" />
    <Button v-if="errorMessage" type="link" @click="loadOptions">
      重新读取适用模板
    </Button>
    <span v-else-if="!loaded">正在读取本岗位适用的模板…</span>
    <p v-else-if="!options.length">
      本岗位和部门尚无已发布文案，候选人将看到标准场次信息。
    </p>
    <template v-else>
      <Select
        v-model:value="selected"
        show-search
        option-filter-prop="label"
        placeholder="选择本岗位或本部门的已发布模板"
        :options="
          options.map((r) => ({
            value: r.id,
            label: `${r.name} · 第 ${r.version} 版 · ${
              r.postId ? '岗位专用' : '部门通用'
            }`,
          }))
        "
      />
      <Button
        size="small"
        class="mt-2"
        :disabled="!previewInput || previewBusy"
        @click="renderPreview"
      >
        预览候选人将看到的文案
      </Button>
      <Alert v-if="previewError" type="warning" :message="previewError" />
      <p v-if="preview" class="mt-2 whitespace-pre-wrap">
        {{ preview.templateText }}
      </p>
    </template>
    <Button v-if="loaded" type="link" size="small" @click="loadOptions">
      刷新适用版本
    </Button>
  </FormItem>
</template>
