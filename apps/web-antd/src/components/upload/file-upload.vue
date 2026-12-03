<script lang="ts" setup>
import type { UploadFile, UploadProps } from 'ant-design-vue';
import type { UploadRequestOption } from 'ant-design-vue/lib/vc-upload/interface';

import type { FileUploadProps } from './typing';

import type { AxiosProgressEvent } from '#/api/infra/file';

import {
  computed,
  getCurrentInstance,
  onBeforeUnmount,
  ref,
  shallowRef,
  toRefs,
  useAttrs,
  watch,
} from 'vue';

import { IconifyIcon } from '@vben/icons';
import { $t } from '@vben/locales';
import {
  checkFileType,
  getFileNameFromUrl,
  isFunction,
  isObject,
  isString,
} from '@vben/utils';

import { Button, message, Modal, Upload } from 'ant-design-vue';

import { FilePreview } from '#/components/file-preview';

import { FILE_PASTE_HINT, takePastedFiles } from './clipboard-files';
import { UploadResultStatus } from './typing';
import { useUpload, useUploadType } from './use-upload';

defineOptions({ name: 'FileUpload', inheritAttrs: false });

const props = withDefaults(defineProps<FileUploadProps>(), {
  value: () => [],
  modelValue: undefined,
  directory: undefined,
  disabled: false,
  drag: false,
  helpText: '',
  maxSize: 2,
  maxNumber: 1,
  accept: () => [],
  multiple: false,
  api: undefined,
  resultField: '',
  returnText: false,
  showDescription: false,
  showDownloadIcon: true,
});
const emit = defineEmits([
  'change',
  'update:value',
  'update:modelValue',
  'delete',
  'returnText',
  'preview',
  'update:fileSize',
]);
const { accept, helpText, maxNumber, maxSize } = toRefs(props);
const isInnerOperate = ref<boolean>(false);
const { getStringAccept } = useUploadType({
  acceptRef: accept,
  helpTextRef: helpText,
  maxNumberRef: maxNumber,
  maxSizeRef: maxSize,
});

/** 计算当前绑定的值，优先使用 modelValue */
const currentValue = computed(() => {
  return props.modelValue === undefined ? props.value : props.modelValue;
});

/** 判断是否使用 modelValue */
const isUsingModelValue = computed(() => {
  return props.modelValue !== undefined;
});

const fileList = ref<UploadProps['fileList']>([]);
const uploadRoot = ref<HTMLElement>();
const remainingFiles = computed(
  () => props.maxNumber - (fileList.value?.length ?? 0),
);
const canPaste = computed(
  () => !props.disabled && !props.returnText && remainingFiles.value > 0,
);
const isLtMsg = ref<boolean>(true); // 文件大小错误提示
const isActMsg = ref<boolean>(true); // 文件类型错误提示
const isFirstRender = ref<boolean>(true); // 是否第一次渲染
const uploadNumber = ref<number>(0); // 上传文件计数器
const uploadList = ref<any[]>([]); // 临时上传列表

watch(
  currentValue,
  (v) => {
    if (isInnerOperate.value) {
      isInnerOperate.value = false;
      return;
    }
    let value: string[] = [];
    if (v) {
      if (Array.isArray(v)) {
        value = v;
      } else {
        value.push(v);
      }
      fileList.value = value
        .map((item, i) => {
          if (item && isString(item)) {
            return {
              uid: `${-i}`,
              name: getFileNameFromUrl(item),
              status: UploadResultStatus.DONE,
              url: item,
            };
          } else if (item && isObject(item)) {
            return item;
          }
          return null;
        })
        .filter(Boolean) as UploadProps['fileList'];
    }
    if (!isFirstRender.value) {
      emit('change', value);
      isFirstRender.value = false;
    }
  },
  {
    immediate: true,
    deep: true,
  },
);

/** 处理文件删除 */
async function handleRemove(file: UploadFile) {
  if (fileList.value) {
    const index = fileList.value.findIndex((item) => item.uid === file.uid);
    index !== -1 && fileList.value.splice(index, 1);
    const value = getValue();
    isInnerOperate.value = true;
    emit('update:value', value);
    emit('update:modelValue', value);
    emit('change', value);
    emit('delete', file);
  }
}

const instance = getCurrentInstance();
const attrs = useAttrs();
const previewOpen = ref(false);
const preview = shallowRef<{
  file: UploadFile;
  local: boolean;
  originalUrl: string;
  url: string;
}>();
const previewDownloadUrl = computed(() => {
  if (!preview.value) return undefined;
  try {
    const url = new URL(preview.value.originalUrl, document.baseURI);
    return ['blob:', 'http:', 'https:'].includes(url.protocol)
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
});
function releasePreview() {
  if (preview.value?.local) URL.revokeObjectURL(preview.value.url);
  preview.value = undefined;
}
onBeforeUnmount(releasePreview);

/** 文件名与预览按钮共用入口；已有自定义预览回调的页面沿用原行为。 */
function handlePreview(file: UploadFile) {
  emit('preview', file);
  if (instance?.vnode.props?.onPreview) return;
  const responseUrl = isString(file.response)
    ? file.response
    : file.response?.url;
  const remoteUrl =
    file.url ||
    (file.status === UploadResultStatus.DONE && isString(responseUrl)
      ? responseUrl
      : '');
  const originalUrl =
    remoteUrl ||
    (file.originFileObj instanceof Blob
      ? URL.createObjectURL(file.originFileObj)
      : '');
  if (!originalUrl) {
    message.warning('文件尚未准备好，请等待上传完成后预览');
    return;
  }
  releasePreview();
  preview.value = {
    file,
    local: !remoteUrl,
    originalUrl,
    url: remoteUrl
      ? props.previewUrlTransform?.(remoteUrl, 'preview') || remoteUrl
      : originalUrl,
  };
  previewOpen.value = true;
}

function handlePreviewDownload(event: MouseEvent) {
  if (preview.value && isFunction(attrs.onDownload)) {
    event.preventDefault();
    attrs.onDownload(preview.value.file);
  }
}

/** 处理文件数量超限 */
function handleExceed() {
  message.error($t('ui.upload.maxNumber', [maxNumber.value]));
}

function handlePaste(event: ClipboardEvent) {
  if (!canPaste.value) return;
  const input = uploadRoot.value?.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) return;

  const files = takePastedFiles(event);
  if (files.length === 0) return;
  const selection = props.multiple ? files : files.slice(0, 1);
  if (selection.length > remainingFiles.value) {
    handleExceed();
    return;
  }

  // 交给 Upload 的原生选择入口，复用校验、请求、进度和表单更新。
  const transfer = new DataTransfer();
  for (const file of selection) transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/** 处理上传错误 */
function handleUploadError(error: any) {
  console.error('上传错误:', error);
  message.error($t('ui.upload.uploadError'));
  // 上传失败时减少计数器
  uploadNumber.value = Math.max(0, uploadNumber.value - 1);
}

/**
 * 上传前校验
 * @param file 待上传的文件
 * @returns 是否允许上传
 */
async function beforeUpload(file: File) {
  // 检查文件数量限制
  if (fileList.value!.length >= props.maxNumber) {
    message.error($t('ui.upload.maxNumber', [props.maxNumber]));
    return Upload.LIST_IGNORE;
  }

  const { maxSize, accept } = props;
  const isAct = checkFileType(file, accept);
  if (!isAct) {
    message.error($t('ui.upload.acceptUpload', [accept]));
    isActMsg.value = false;
    // 防止弹出多个错误提示
    setTimeout(() => (isActMsg.value = true), 1000);
    return Upload.LIST_IGNORE;
  }
  const isLt = file.size / 1024 / 1024 > maxSize;
  if (isLt) {
    message.error($t('ui.upload.maxSizeMultiple', [maxSize]));
    isLtMsg.value = false;
    // 防止弹出多个错误提示
    setTimeout(() => (isLtMsg.value = true), 1000);
    return Upload.LIST_IGNORE;
  }

  // 只有在验证通过后才增加计数器
  uploadNumber.value++;
  if (props.returnText) {
    const fileContent = await file.text();
    emit('returnText', fileContent);
  }
  return true;
}

/** 自定义上传请求 */
async function customRequest(info: UploadRequestOption) {
  let { api } = props;
  if (!api || !isFunction(api)) {
    api = useUpload(props.directory).httpRequest;
  }
  try {
    // 上传文件
    const progressEvent: AxiosProgressEvent = (e) => {
      const percent = Math.trunc((e.loaded / e.total!) * 100);
      info.onProgress!({ percent });
    };
    const res = await api?.(info.file as File, progressEvent);

    // 处理上传成功后的逻辑
    handleUploadSuccess(res, info.file as File);

    info.onSuccess!(res);
    message.success($t('ui.upload.uploadSuccess'));
  } catch (error: any) {
    console.error(error);
    info.onError!(error);
    handleUploadError(error);
  }
}

/**
 * 处理上传成功
 * @param res 上传响应结果
 * @param file 上传的文件
 */
function handleUploadSuccess(res: any, file: File) {
  // 删除临时文件
  const index = fileList.value?.findIndex((item) => item.name === file.name);
  if (index !== -1) {
    fileList.value?.splice(index!, 1);
  }

  // 添加到临时上传列表
  const fileUrl = res?.url || res?.data || res;
  uploadList.value.push({
    name: file.name,
    url: fileUrl,
    status: UploadResultStatus.DONE,
    uid: file.name + Date.now(),
  });

  // 检查是否所有文件都上传完成
  if (uploadList.value.length >= uploadNumber.value) {
    fileList.value?.push(...uploadList.value);
    uploadList.value = [];
    uploadNumber.value = 0;

    // 更新值
    const value = getValue();
    isInnerOperate.value = true;
    emit('update:value', value);
    emit('update:modelValue', value);
    emit('change', value);
    // 通知调用方最新上传文件的大小（用于保存文件元数据）
    emit('update:fileSize', file.size);
  }
}

/**
 * 获取当前文件列表的值
 * @returns 文件 URL 列表或字符串
 */
function getValue() {
  const list = (fileList.value || [])
    .filter((item) => item?.status === UploadResultStatus.DONE)
    .map((item: any) => {
      if (item?.response && props?.resultField) {
        return item?.response;
      }
      return item?.url || item?.response?.url || item?.response;
    });

  // 单个文件的情况，根据输入参数类型决定返回格式
  if (props.maxNumber === 1) {
    const singleValue = list.length > 0 ? list[0] : '';
    // 如果原始值是字符串或 modelValue 是字符串，返回字符串
    if (
      isString(props.value) ||
      (isUsingModelValue.value && isString(props.modelValue))
    ) {
      return singleValue;
    }
    return singleValue;
  }

  // 多文件情况，根据输入参数类型决定返回格式
  if (isUsingModelValue.value) {
    return Array.isArray(props.modelValue) ? list : list.join(',');
  }

  return Array.isArray(props.value) ? list : list.join(',');
}
</script>

<template>
  <div
    ref="uploadRoot"
    class="file-upload"
    :tabindex="canPaste ? 0 : undefined"
    @paste="handlePaste"
  >
    <Upload
      v-bind="$attrs"
      v-model:file-list="fileList"
      :accept="getStringAccept"
      :before-upload="beforeUpload"
      :custom-request="customRequest"
      :disabled="disabled"
      :max-count="maxNumber"
      :multiple="multiple"
      list-type="text"
      :progress="{ showInfo: true }"
      :show-upload-list="{
        showPreviewIcon: true,
        showRemoveIcon: true,
        showDownloadIcon,
      }"
      @remove="handleRemove"
      @preview="handlePreview"
      @reject="handleExceed"
    >
      <template #itemRender="{ originNode, file }">
        <div class="flex items-center gap-2">
          <div class="min-w-0 flex-1"><component :is="originNode" /></div>
          <Button
            v-if="
              file.originFileObj ||
              (file.status === 'done' && (file.url || file.response))
            "
            type="link"
            size="small"
            @click.stop="handlePreview(file)"
          >
            预览
          </Button>
        </div>
      </template>
      <div v-if="drag" class="upload-drag-area">
        <p class="ant-upload-drag-icon">
          <IconifyIcon icon="lucide:cloud-upload" />
        </p>
        <p class="ant-upload-text">点击或拖拽文件到此区域上传</p>
        <p class="ant-upload-hint">
          支持{{ accept.join('/') }}格式文件，不超过{{ maxSize }}MB
        </p>
      </div>
      <div v-else-if="fileList && fileList.length < maxNumber">
        <Button>
          <IconifyIcon icon="lucide:cloud-upload" />
          {{ $t('ui.upload.upload') }}
        </Button>
      </div>
      <div
        v-if="showDescription && !drag"
        class="mt-2 flex flex-wrap items-center"
      >
        请上传不超过
        <div class="mx-1 font-bold text-primary">{{ maxSize }}MB</div>
        的
        <div class="mx-1 font-bold text-primary">{{ accept.join('/') }}</div>
        格式文件
      </div>
    </Upload>
    <p v-if="canPaste" class="file-upload-paste-hint">{{ FILE_PASTE_HINT }}</p>
    <Modal
      v-model:open="previewOpen"
      :title="preview?.file.name"
      :footer="null"
      width="96vw"
      :style="{ top: '20px' }"
      destroy-on-close
      @after-close="!previewOpen && releasePreview()"
    >
      <template v-if="preview">
        <FilePreview
          :url="preview.url"
          :file-name="preview.file.name"
          :file-type="preview.file.type || preview.file.originFileObj?.type"
          :downloadable="showDownloadIcon && Boolean(previewDownloadUrl)"
        />
        <div
          v-if="showDownloadIcon && previewDownloadUrl"
          class="mt-3 text-right"
        >
          <Button
            :href="previewDownloadUrl"
            :download="preview.file.name"
            target="_blank"
            rel="noopener noreferrer"
            @click="handlePreviewDownload"
          >
            下载原文件
          </Button>
        </div>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.file-upload:focus {
  outline: 2px solid hsl(var(--primary));
  outline-offset: 2px;
}

.file-upload :deep(.ant-upload-list-item-name) {
  cursor: pointer;
  color: hsl(var(--primary));
}

.file-upload :deep(.ant-upload-list-item-name:hover) {
  text-decoration: underline;
}

.file-upload-paste-hint {
  margin-top: 4px;
  color: hsl(var(--muted-foreground));
  font-size: 12px;
}

.upload-drag-area {
  padding: 20px;
  text-align: center;
  background-color: #fafafa;
  border: 2px dashed #d9d9d9;
  border-radius: 8px;
  transition: border-color 0.3s;
}

.upload-drag-area:hover {
  border-color: #1890ff;
}

.ant-upload-drag-icon {
  margin-bottom: 16px;
  font-size: 48px;
  color: #d9d9d9;
}

.ant-upload-text {
  margin-bottom: 8px;
  font-size: 16px;
  color: #666;
}

.ant-upload-hint {
  font-size: 14px;
  color: #999;
}
</style>
