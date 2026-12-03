<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { downloadFileFromBlobPart, downloadFileFromUrl } from '@vben/utils';

import { Button, message, Modal } from 'ant-design-vue';

import { FilePreview } from '#/components/file-preview';
import {
  fileExtension,
  resolvePreview,
} from '#/components/file-preview/formats';

import { errorText } from '../data';
import { previewMimeType } from './attachment-preview';

defineOptions({ inheritAttrs: false });

/** 单据附件在弹窗里查看，图片支持放大；待上传的本地文件传 file。 */
const props = withDefaults(
  defineProps<{
    disabled?: boolean;
    file?: Blob;
    fileType?: string;
    load?: () => Promise<Blob>;
    name: string;
    showName?: boolean;
    size?: 'middle' | 'small';
    type?: 'default' | 'link';
    url?: string;
  }>(),
  {
    disabled: false,
    file: undefined,
    fileType: undefined,
    load: undefined,
    size: undefined,
    type: 'link',
    url: undefined,
  },
);
const sourceUrl = computed(() => {
  if (!props.url?.trim()) return '';
  try {
    const url = new URL(props.url, window.location.href);
    return ['blob:', 'http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
});
const fileType = computed(
  () => props.fileType || fileExtension(sourceUrl.value) || props.file?.type,
);
const canPreview = computed(
  () => resolvePreview(props.name, fileType.value).kind !== 'unsupported',
);
const open = ref(false);
const loading = ref(false);
const downloading = ref(false);
const blobUrl = ref('');
let previewBlob: Blob | undefined;
let sequence = 0;

function release() {
  if (blobUrl.value) URL.revokeObjectURL(blobUrl.value);
  blobUrl.value = '';
  previewBlob = undefined;
}
async function show() {
  if (props.disabled || loading.value) return;
  if (!canPreview.value || (!props.file && !props.load && sourceUrl.value)) {
    open.value = true;
    return;
  }
  const run = ++sequence;
  loading.value = true;
  try {
    const blob = props.file ?? (await props.load?.());
    if (!blob) return;
    if (run !== sequence) return;
    release();
    // 下载接口常返回 octet-stream，补上文件类型供浏览器内嵌显示
    const { extension } = resolvePreview(props.name, fileType.value);
    const mimeType = previewMimeType(`file.${extension}`) ?? blob.type;
    blobUrl.value = URL.createObjectURL(
      blob.type === mimeType ? blob : new Blob([blob], { type: mimeType }),
    );
    previewBlob = blob;
    open.value = true;
  } catch (error) {
    if (run === sequence) message.error(errorText(error));
  } finally {
    if (run === sequence) loading.value = false;
  }
}
async function download() {
  if (downloading.value) return;
  const run = sequence;
  const fileName = props.name;
  downloading.value = true;
  try {
    const blob = previewBlob ?? props.file ?? (await props.load?.());
    if (run !== sequence) return;
    if (blob) downloadFileFromBlobPart({ fileName, source: blob });
    else if (sourceUrl.value)
      await downloadFileFromUrl({ fileName, source: sourceUrl.value });
  } catch (error) {
    if (run === sequence) message.error(errorText(error));
  } finally {
    if (run === sequence) downloading.value = false;
  }
}
function close() {
  sequence++;
  open.value = false;
  loading.value = false;
  downloading.value = false;
  release();
}
watch(() => [props.name, props.file, props.url], close, { flush: 'sync' });
onBeforeUnmount(close);
</script>

<template>
  <template v-if="showName || canPreview">
    <Button
      v-bind="$attrs"
      :type="type"
      :size="size"
      :disabled="disabled || (!file && !load && !sourceUrl)"
      :loading="loading"
      :class="{ 'file-preview-name': showName }"
      :title="showName ? name : undefined"
      @click.stop="show"
    >
      {{ showName ? name : '预览' }}
    </Button>
    <Modal
      :open="open"
      :title="name"
      :footer="null"
      :z-index="2100"
      width="min(1000px, 95vw)"
      destroy-on-close
      @cancel="close"
    >
      <FilePreview
        v-if="open"
        :url="blobUrl || sourceUrl"
        :file-name="name"
        :file-type="fileType"
        :downloadable="showName"
      />
      <div v-if="showName" class="mt-3 text-right">
        <Button :loading="downloading" @click="download">下载</Button>
      </div>
    </Modal>
  </template>
</template>

<style scoped>
.file-preview-name {
  max-width: 100%;
  height: auto;
  padding: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: left;
}
</style>
