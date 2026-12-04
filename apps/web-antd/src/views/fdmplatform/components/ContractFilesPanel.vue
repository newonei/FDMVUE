<script setup lang="ts">
import type { ContractFileFilter } from './contract-files';

import type { Directory } from '#/api/fdmplatform';
import type {
  ContractFile,
  ContractFileListing,
} from '#/api/fdmplatform/contract-files';

import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';

import { Upload } from '@vben/icons';

import {
  Alert,
  Button,
  Checkbox,
  Empty,
  Input,
  message,
  Radio,
  Select,
  Space,
  Table,
  Tag,
} from 'ant-design-vue';

import { newIdempotencyKey, uploadAttachment } from '#/api/fdmplatform';
import {
  contractFileRenamable,
  deleteContractFile,
  downloadContractFile,
  renameContractFile,
} from '#/api/fdmplatform/contract-files';
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_FORMAT_TEXT,
  attachmentSize,
  submissionFilesError,
} from '#/api/fdmplatform/submission-files';
import {
  FILE_PASTE_HINT,
  takePastedFiles,
} from '#/components/upload/clipboard-files';

import { errorText } from '../data';
import { attachmentTime, previewMimeType } from './attachment-preview';
import AttachmentActions from './AttachmentActions.vue';
import AttachmentPreview from './AttachmentPreview.vue';
import {
  contractAttachmentCategories,
  contractFileCounts,
  contractFileGroups,
  contractFileSubject,
  filterContractFiles,
} from './contract-files';
import RenameFileDialog from './RenameFileDialog.vue';

const props = defineProps<{
  contractId: string;
  contractName?: string;
  directory?: Directory;
  error: string;
  listing?: ContractFileListing;
  loading: boolean;
  readOnly?: boolean;
  /** 合同详情可上传合同资料；单据详情里仅查看 */
  uploadable?: boolean;
}>();
const emit = defineEmits<{
  busy: [value: boolean];
  refresh: [];
  removed: [];
}>();

const filter = reactive<ContractFileFilter>({
  group: 'ALL',
  keyword: '',
  showSuperseded: false,
});
watch(
  () => props.contractId,
  () => {
    filter.group = 'ALL';
    filter.keyword = '';
    filter.showSuperseded = false;
  },
);
const items = computed(() => props.listing?.items ?? []);
const counts = computed(() =>
  contractFileCounts(items.value, filter.showSuperseded),
);
const groups = computed(() =>
  contractFileGroups.filter(
    (group) => counts.value[group.key] > 0 || filter.group === group.key,
  ),
);
const hasSuperseded = computed(() =>
  items.value.some((item) => item.superseded),
);
const visible = computed(() =>
  filterContractFiles(items.value, filter, props.contractName),
);
const groupColors: Record<string, string> = {
  CONTRACT: 'blue',
  PRODUCT: 'cyan',
  PURCHASE: 'orange',
  CUSTOMS: 'purple',
  LOGISTICS: 'green',
  FINANCE: 'gold',
};
const categories = computed(() =>
  props.uploadable && props.listing?.enabled
    ? props.listing.uploadCategories
    : [],
);

const category = ref<string>();
interface PendingFile {
  file: File;
  key: string;
  error?: string;
}
const selectedFiles = ref<PendingFile[]>([]);
const selectedBytes = computed(() =>
  selectedFiles.value.reduce((total, item) => total + item.file.size, 0),
);
const fileInput = ref<HTMLInputElement>();
const uploading = ref(false);
const downloading = ref('');
const operationError = ref('');
const progress = ref<{
  done: number;
  failed: number;
  success: number;
  total: number;
}>();
let contextSequence = 0;
watch(uploading, (value) => emit('busy', value), { flush: 'sync' });
onBeforeUnmount(() => {
  contextSequence++;
  emit('busy', false);
});
watch(
  () => props.contractId,
  () => {
    contextSequence++;
    selectedFiles.value = [];
    progress.value = undefined;
    operationError.value = '';
    uploading.value = false;
    dragging.value = false;
  },
);
watch(categories, selectDefaultCategory, { immediate: true });

function selectDefaultCategory(values: string[]) {
  if (
    uploading.value ||
    values.length === 0 ||
    (category.value && values.includes(category.value))
  )
    return;
  category.value = values.includes('SALES') ? 'SALES' : values[0];
  changeCategory();
}
function addFiles(files: File[]) {
  if (uploading.value || categories.value.length === 0) return;
  const existing = new Set(
    selectedFiles.value.map(({ file }) =>
      JSON.stringify([file.name, file.size, file.lastModified]),
    ),
  );
  const added = files.filter((file) => {
    const identity = JSON.stringify([file.name, file.size, file.lastModified]);
    if (existing.has(identity)) return false;
    existing.add(identity);
    return true;
  });
  operationError.value = submissionFilesError([
    ...selectedFiles.value.map((item) => item.file),
    ...added,
  ]);
  if (operationError.value) return;
  selectedFiles.value.push(
    ...added.map((file) => ({ file, key: newIdempotencyKey() })),
  );
  progress.value = undefined;
}
function chooseFile(event: Event) {
  const input = event.target as HTMLInputElement;
  addFiles([...(input.files ?? [])]);
  input.value = '';
}
function removeFile(key: string) {
  if (uploading.value) return;
  selectedFiles.value = selectedFiles.value.filter((item) => item.key !== key);
  operationError.value = '';
}
function changeCategory() {
  selectedFiles.value = selectedFiles.value.map((item) => ({
    file: item.file,
    key: newIdempotencyKey(),
  }));
  progress.value = undefined;
}
/** 也可把文件直接拖到上传区，效果同「选择文件」 */
const dragging = ref(false);
function dropFile(event: DragEvent) {
  dragging.value = false;
  addFiles([...(event.dataTransfer?.files ?? [])]);
}
function pasteFiles(event: ClipboardEvent) {
  if (uploading.value || categories.value.length === 0) return;
  const files = takePastedFiles(event);
  if (files.length > 0) addFiles(files);
}
async function upload() {
  if (
    uploading.value ||
    selectedFiles.value.length === 0 ||
    !category.value ||
    !categories.value.includes(category.value)
  )
    return;
  const context = contextSequence;
  const contractId = props.contractId;
  const selectedCategory = category.value;
  const pending = [...selectedFiles.value];
  uploading.value = true;
  operationError.value = '';
  progress.value = { done: 0, failed: 0, success: 0, total: pending.length };
  try {
    for (const item of pending) {
      if (context !== contextSequence) return;
      if (!categories.value.includes(selectedCategory)) {
        operationError.value =
          '上传权限或文件存储配置已变化，剩余附件已保留，请刷新后重试。';
        break;
      }
      item.error = undefined;
      try {
        await uploadAttachment(
          contractId,
          item.file,
          selectedCategory,
          item.key,
        );
        if (context !== contextSequence) return;
        selectedFiles.value = selectedFiles.value.filter(
          (entry) => entry.key !== item.key,
        );
        progress.value!.success++;
      } catch (error) {
        if (context !== contextSequence) return;
        item.error = errorText(error);
        progress.value!.failed++;
      }
      progress.value!.done++;
    }
    if (progress.value!.success > 0) {
      message.success(`已新增 ${progress.value!.success} 个合同附件`);
      emit('refresh');
    }
    if (progress.value!.failed > 0)
      operationError.value = `${progress.value!.failed} 个附件上传失败，失败文件已保留，可重试。`;
  } finally {
    if (context === contextSequence) {
      uploading.value = false;
      selectDefaultCategory(categories.value);
    }
  }
}
const preview = ref<InstanceType<typeof AttachmentPreview>>();
async function fetchFile(file: ContractFile) {
  downloading.value = `${file.source}:${file.id}`;
  operationError.value = '';
  try {
    return await downloadContractFile(props.contractId, file);
  } catch (error) {
    operationError.value = errorText(error);
  } finally {
    downloading.value = '';
  }
}
async function show(file: ContractFile) {
  if (!previewMimeType(file.name)) {
    preview.value?.show(undefined, file.name, () => download(file));
    return;
  }
  const blob = await fetchFile(file);
  if (!blob) return;
  preview.value?.show(blob, file.name);
}
async function download(file: ContractFile) {
  const blob = await fetchFile(file);
  if (blob) saveFile(blob, file.name);
}
function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const renaming = ref<ContractFile>();
const renameOpen = ref(false);
const renameKey = ref('');
function startRename(file: ContractFile) {
  renaming.value = file;
  renameKey.value = newIdempotencyKey();
  renameOpen.value = true;
}
async function saveRename(name: string) {
  if (!renaming.value) return;
  await renameContractFile(
    props.contractId,
    renaming.value,
    name,
    renameKey.value,
  );
  message.success('文件名称已修改');
  emit('refresh');
}
async function removeFileRecord(file: ContractFile) {
  const context = contextSequence;
  await deleteContractFile(props.contractId, file, newIdempotencyKey());
  if (context === contextSequence) {
    emit('refresh');
    emit('removed');
  }
}
function uploader(id?: null | number) {
  if (!id) return '—';
  return (
    props.directory?.users.find((user) => user.id === id)?.nickname ??
    `用户 #${id}`
  );
}
const columns = [
  { title: '操作', key: 'action', width: 80, fixed: 'left' as const },
  { title: '附件名称', key: 'name', ellipsis: true },
  { title: '来源单据', key: 'source', width: 260 },
  { title: '资料分类', dataIndex: 'categoryLabel', width: 140 },
  { title: '大小', key: 'size', width: 90 },
  { title: '上传人', key: 'uploadedBy', width: 100 },
  { title: '上传时间', key: 'createdAt', width: 140 },
];
</script>

<template>
  <div class="contract-files">
    <Alert
      v-if="error || operationError"
      type="error"
      show-icon
      :message="error || operationError"
    />
    <div
      v-if="uploadable && categories.length"
      class="upload-row"
      :class="{ dragging: dragging && !uploading }"
      @dragover.prevent="dragging = !uploading"
      @dragleave.prevent="dragging = false"
      @drop.prevent="dropFile"
    >
      <input
        ref="fileInput"
        type="file"
        multiple
        :accept="ATTACHMENT_ACCEPT"
        hidden
        aria-label="选择新增合同附件"
        :disabled="uploading"
        @change="chooseFile"
      />
      <Space wrap>
        <strong>补充合同附件</strong>
        <Select
          v-model:value="category"
          :options="
            categories.map((value) => ({
              value,
              label: contractAttachmentCategories[value] ?? value,
            }))
          "
          aria-label="合同附件资料分类"
          placeholder="资料分类"
          style="width: 150px"
          :disabled="uploading"
          @change="changeCategory"
        />
        <Button
          :disabled="uploading"
          @click="fileInput?.click()"
          @paste="pasteFiles"
        >
          <template #icon>
            <Upload class="mr-1 inline-block size-4" aria-hidden="true" />
          </template>
          {{ selectedFiles.length ? '继续添加附件' : '新增附件' }}
        </Button>
        <span
          class="inline-block align-middle"
          :class="{ 'text-muted-foreground': !selectedFiles.length }"
          role="status"
        >
          {{
            selectedFiles.length
              ? `待上传 ${selectedFiles.length} 个文件，共 ${attachmentSize(selectedBytes)}`
              : '可多选文件，也可将文件拖到这里'
          }}
        </span>
        <span
          :tabindex="uploading ? undefined : 0"
          class="text-muted-foreground text-xs"
          @paste="pasteFiles"
        >
          {{ FILE_PASTE_HINT }}
        </span>
        <Button
          type="primary"
          :loading="uploading"
          :disabled="!selectedFiles.length || !category"
          @click="upload"
        >
          {{
            uploading
              ? '上传中'
              : `上传${selectedFiles.length ? `（${selectedFiles.length}）` : ''}`
          }}
        </Button>
      </Space>
      <p class="text-muted-foreground text-sm">
        可随时新增附件，已上传的文件会保留。这里新增的资料归属合同本身，关联单据的附件也会汇总到下方列表。
      </p>
      <p class="text-muted-foreground text-xs">
        {{ ATTACHMENT_FORMAT_TEXT }}；每次最多 10 个，合计不超过 1 GB。
      </p>
    </div>
    <Alert
      v-else-if="uploadable && listing && !listing.enabled"
      type="warning"
      show-icon
      message="系统文件存储暂不可用，请检查基础设施中的文件配置。"
    />
    <ul
      v-if="selectedFiles.length"
      class="attachment-pending"
      aria-label="待上传合同附件"
    >
      <li v-for="item in selectedFiles" :key="item.key">
        <div class="pending-file-info">
          <Button
            class="file-link"
            type="link"
            :title="item.file.name"
            @click.stop="preview?.show(item.file, item.file.name)"
          >
            <span class="file-link-name">{{ item.file.name }}</span>
          </Button>
          <span class="text-muted-foreground">{{
            attachmentSize(item.file.size)
          }}</span>
          <span v-if="item.error" class="text-red-500" role="alert">{{
            item.error
          }}</span>
        </div>
        <Button
          type="link"
          size="small"
          :disabled="uploading"
          :aria-label="`移除 ${item.file.name}`"
          @click="removeFile(item.key)"
        >
          移除
        </Button>
      </li>
    </ul>
    <div v-if="progress" role="status" class="text-muted-foreground text-sm">
      {{ uploading ? '上传进度' : '本次上传结果' }}：{{ progress.done }}/{{
        progress.total
      }}
      个，成功 {{ progress.success }} 个，失败 {{ progress.failed }} 个
    </div>
    <div class="toolbar">
      <Radio.Group
        v-model:value="filter.group"
        button-style="solid"
        size="small"
      >
        <Radio.Button value="ALL">全部 {{ counts.ALL }}</Radio.Button>
        <Radio.Button
          v-for="group in groups"
          :key="group.key"
          :value="group.key"
        >
          {{ group.label }} {{ counts[group.key] }}
        </Radio.Button>
      </Radio.Group>
      <Space wrap>
        <Checkbox v-if="hasSuperseded" v-model:checked="filter.showSuperseded">
          显示已替换的旧版本
        </Checkbox>
        <Input.Search
          v-model:value="filter.keyword"
          placeholder="文件名 / 来源 / 分类"
          allow-clear
          style="width: 200px"
        />
        <Button
          :loading="loading"
          :disabled="uploading"
          @click="emit('refresh')"
        >
          刷新
        </Button>
      </Space>
    </div>
    <Table
      :data-source="visible"
      :row-key="(record: ContractFile) => `${record.source}:${record.id}`"
      :loading="loading"
      :columns="columns"
      :pagination="{ pageSize: 20, hideOnSinglePage: true, size: 'small' }"
      :scroll="{ x: 980 }"
      size="small"
    >
      <template #emptyText>
        <Empty
          :description="
            items.length ? '没有符合筛选条件的附件' : '该合同及关联单据暂无附件'
          "
        />
      </template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'name'">
          <Button
            type="link"
            class="file-link"
            :title="record.name"
            :disabled="uploading"
            :loading="downloading === `${record.source}:${record.id}`"
            @click.stop="show(record as ContractFile)"
          >
            <span class="file-link-name">{{ record.name }}</span>
          </Button>
          <Tag v-if="record.revision" class="ml-2">
            第 {{ record.revision }} 版
          </Tag>
          <Tag v-if="record.superseded" color="default">已替换</Tag>
        </template>
        <span
          v-else-if="column.key === 'source'"
          class="source-cell"
          :title="contractFileSubject(record as ContractFile, contractName)"
        >
          <Tag :color="groupColors[record.group]">{{ record.sourceTitle }}</Tag>
          {{ contractFileSubject(record as ContractFile, contractName) }}
        </span>
        <span v-else-if="column.key === 'size'">
          {{ attachmentSize(Number(record.size)) }}
        </span>
        <span v-else-if="column.key === 'uploadedBy'">
          {{ uploader(record.uploadedBy) }}
        </span>
        <span v-else-if="column.key === 'createdAt'">
          {{ attachmentTime(record.createdAt) }}
        </span>
        <AttachmentActions
          v-else-if="column.key === 'action'"
          :name="record.name"
          :context-key="`${contractId}/${record.source}/${record.id}`"
          :loading="downloading === `${record.source}:${record.id}`"
          :disabled="
            uploading || downloading === `${record.source}:${record.id}`
          "
          :download="() => download(record as ContractFile)"
          :preview="
            previewMimeType(record.name)
              ? () => show(record as ContractFile)
              : undefined
          "
          :rename="
            !readOnly && contractFileRenamable(record as ContractFile)
              ? () => startRename(record as ContractFile)
              : undefined
          "
          :remove="
            !readOnly && record.canDelete
              ? () => removeFileRecord(record as ContractFile)
              : undefined
          "
        />
      </template>
    </Table>
    <AttachmentPreview ref="preview" @download="saveFile" />
    <RenameFileDialog
      v-model:open="renameOpen"
      :name="renaming?.name"
      :save="saveRename"
    />
  </div>
</template>

<style scoped>
.contract-files {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.upload-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  background: hsl(var(--accent));
  border-radius: 6px;
}

.upload-row p {
  margin: 0;
}

.file-link {
  max-width: 100%;
  height: auto;
  padding: 0;
  vertical-align: middle;
  text-align: left;
}

.file-link-name {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.source-cell {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attachment-pending {
  padding: 0;
  margin: 0;
  list-style: none;
  border: 1px solid hsl(var(--border));
  border-radius: 6px;
}

.attachment-pending li {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
}

.attachment-pending li + li {
  border-top: 1px solid hsl(var(--border));
}

.pending-file-info {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.upload-row.dragging {
  outline: 1px dashed #1677ff;
  outline-offset: 2px;
  background: #e6f4ff;
}
</style>
