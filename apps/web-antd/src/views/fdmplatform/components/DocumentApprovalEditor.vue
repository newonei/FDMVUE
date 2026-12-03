<script setup lang="ts">
import type {
  AdditionalApprovalNode,
  ApprovalCustomization,
  DocumentApprovalPreview,
} from '#/api/fdmplatform/document-approval';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Drawer,
  Input,
  Radio,
  Select,
  Space,
  Spin,
  Tag,
} from 'ant-design-vue';

import { getSimpleUserList } from '#/api/system/user';

import { errorText } from '../data';

const props = defineProps<{
  customization?: ApprovalCustomization;
  initiatorId?: number;
  loading: boolean;
  open: boolean;
  preview?: DocumentApprovalPreview | null;
  previewError: string;
}>();
const emit = defineEmits<{
  close: [];
  save: [customization: ApprovalCustomization | undefined];
}>();

interface DraftNode extends AdditionalApprovalNode {
  key: number;
}

const modes = { AND: '会签', NONE: '单人审批', OR: '或签' };
const modeOptions = [
  { label: modes.AND, value: 'AND' },
  { label: modes.OR, value: 'OR' },
];
const maxUsersPerNode = 200;
const additions = ref<DraftNode[]>([]);
let nextKey = 0;
const users = ref<{ label: string; value: number }[]>([]);
const loadingUsers = ref(false);
const loadedUsers = ref(false);
const userError = ref('');
const tokenChanged = computed(
  () =>
    !!props.customization?.additionalNodes.length &&
    props.customization.baselineToken !== props.preview?.baselineToken,
);
const nodesByPosition = computed(() => {
  const groups = new Map<number, DraftNode[]>();
  for (const node of additions.value) {
    const group = groups.get(node.afterIndex) ?? [];
    group.push(node);
    groups.set(node.afterIndex, group);
  }
  return groups;
});
const canAdd = computed(
  () => additions.value.length < (props.preview?.maxAdditionalNodes ?? 0),
);
const invalid = computed(
  () =>
    additions.value.length > (props.preview?.maxAdditionalNodes ?? 0) ||
    additions.value.some(
      (entry) =>
        !entry.name.trim() ||
        entry.userIds.length === 0 ||
        entry.userIds.length > maxUsersPerNode ||
        entry.userIds.some((id) => id === props.initiatorId),
    ),
);

async function loadUsers() {
  if (loadedUsers.value || loadingUsers.value) return;
  loadingUsers.value = true;
  userError.value = '';
  try {
    const simpleUsers = await getSimpleUserList();
    users.value = simpleUsers.flatMap((user) =>
      user.id === undefined
        ? []
        : [
            {
              label: user.deptName
                ? `${user.nickname}（${user.deptName}）`
                : user.nickname,
              value: user.id,
            },
          ],
    );
    loadedUsers.value = true;
  } catch (error) {
    userError.value = errorText(error);
  } finally {
    loadingUsers.value = false;
  }
}

function userOptions(selected: number[]) {
  return users.value.map((entry) => ({
    ...entry,
    disabled:
      entry.value === props.initiatorId ||
      (selected.length >= maxUsersPerNode && !selected.includes(entry.value)),
  }));
}

watch(
  [() => props.open, () => props.preview],
  ([open, preview]) => {
    if (!open || !preview || tokenChanged.value) {
      additions.value = [];
      return;
    }
    additions.value = (props.customization?.additionalNodes ?? []).map(
      (entry) => ({ ...entry, key: ++nextKey, userIds: [...entry.userIds] }),
    );
    if (additions.value.length > 0) void loadUsers();
  },
  { immediate: true },
);

function addNode(afterIndex: number) {
  if (!canAdd.value) return;
  additions.value.push({
    actionType: 'AND',
    afterIndex,
    key: ++nextKey,
    name: '',
    userIds: [],
  });
  void loadUsers();
}

function removeNode(key: number) {
  additions.value = additions.value.filter((entry) => entry.key !== key);
}

function save() {
  if (!props.preview || props.loading || invalid.value) return;
  const additionalNodes = additions.value
    .toSorted((a, b) => a.afterIndex - b.afterIndex)
    .map(({ actionType, afterIndex, name, userIds }) => ({
      actionType,
      afterIndex,
      name: name.trim(),
      userIds: [...userIds],
    }));
  emit(
    'save',
    additionalNodes.length > 0 || props.customization
      ? { additionalNodes, baselineToken: props.preview.baselineToken }
      : undefined,
  );
}

function clear() {
  emit('save', { additionalNodes: [], baselineToken: '' });
}
</script>

<template>
  <Drawer
    :open="open"
    title="编辑本单审批流程"
    width="min(510px, 100vw)"
    :mask-closable="false"
    :z-index="2100"
    @close="emit('close')"
  >
    <template #footer>
      <Space>
        <Button @click="emit('close')">取消</Button>
        <Button
          v-if="preview"
          type="primary"
          :disabled="loading || !!previewError || invalid"
          @click="save"
        >
          保存流程
        </Button>
        <Button
          v-else-if="
            !loading &&
            (preview === null || previewError) &&
            customization?.additionalNodes.length
          "
          @click="clear"
        >
          清除本单新增节点
        </Button>
      </Space>
    </template>
    <div v-if="loading" class="flow-loading" role="status">
      <Spin /> 正在读取审批流程
    </div>
    <Alert
      v-else-if="previewError"
      type="error"
      :message="previewError"
      show-icon
    />
    <Alert
      v-else-if="preview === null"
      type="info"
      :message="
        customization?.additionalNodes.length
          ? '按当前单据内容无需走钉钉审批，请清除已添加的节点后再提交。'
          : '按当前单据内容无需走钉钉审批。'
      "
      show-icon
    />
    <div v-else-if="preview" class="flow-content">
      <Alert
        v-if="tokenChanged"
        type="warning"
        message="固定审批流程已有变化，请按下方流程重新添加需要的节点。"
        show-icon
      />
      <Alert
        v-if="preview.maxAdditionalNodes === 0"
        type="info"
        message="当前流程已没有可新增的审批节点。"
        show-icon
      />
      <Alert
        v-if="userError && additions.length"
        type="error"
        :message="userError"
        show-icon
      >
        <template #action>
          <Button size="small" @click="loadUsers">重试</Button>
        </template>
      </Alert>
      <ol class="flow-list" aria-label="审批顺序">
        <li
          v-for="(node, index) in preview.nodes"
          :key="index"
          class="flow-group"
        >
          <div class="flow-card">
            <div class="flow-card-header">
              <strong>{{ node.name || `审批节点 ${index + 1}` }}</strong>
              <Tag>固定节点</Tag>
            </div>
            <div class="flow-node-users">
              <span class="flow-node-mode">{{ modes[node.actionType] }}</span>
              <span>{{
                node.users.map((entry) => entry.name).join('、')
              }}</span>
            </div>
          </div>
          <div
            v-for="addition in nodesByPosition.get(index + 1)"
            :key="addition.key"
            class="flow-card flow-card-new"
          >
            <div class="flow-card-header">
              <strong>本单新增</strong>
              <Button
                type="link"
                size="small"
                :aria-label="
                  addition.name ? `移除${addition.name}` : '移除新增审批节点'
                "
                @click="removeNode(addition.key)"
              >
                移除
              </Button>
            </div>
            <div class="flow-fields">
              <div class="flow-field">
                <label :for="`approval-name-${addition.key}`">节点名称</label>
                <Input
                  :id="`approval-name-${addition.key}`"
                  v-model:value="addition.name"
                  :maxlength="120"
                  aria-required="true"
                  placeholder="如：成本复核"
                />
              </div>
              <fieldset class="flow-field flow-radio">
                <legend>审批方式</legend>
                <Radio.Group
                  v-model:value="addition.actionType"
                  :options="modeOptions"
                />
              </fieldset>
              <div class="flow-field">
                <label :for="`approval-users-${addition.key}`">审批人</label>
                <Select
                  :id="`approval-users-${addition.key}`"
                  v-model:value="addition.userIds"
                  :loading="loadingUsers"
                  :options="userOptions(addition.userIds)"
                  :get-popup-container="
                    (trigger) => trigger.parentElement ?? trigger
                  "
                  aria-required="true"
                  option-filter-prop="label"
                  mode="multiple"
                  show-search
                  placeholder="搜索姓名或部门"
                />
                <span v-if="addition.userIds.some((id) => id === initiatorId)">
                  请移除当前发起人，发起人不能审批自己的单据。
                </span>
              </div>
            </div>
          </div>
          <div v-if="preview.maxAdditionalNodes > 0" class="flow-insert">
            <Button
              type="dashed"
              size="small"
              :aria-label="`在${node.name || `节点 ${index + 1}`}之后添加审批节点`"
              :disabled="!canAdd"
              @click="addNode(index + 1)"
            >
              ＋ 添加审批节点
            </Button>
          </div>
        </li>
      </ol>
    </div>
  </Drawer>
</template>

<style scoped>
.flow-loading,
.flow-node-users,
.flow-card-header {
  display: flex;
  gap: 8px;
  align-items: center;
}

.flow-content,
.flow-fields,
.flow-field {
  display: grid;
  gap: 12px;
}

.flow-list {
  padding: 0;
  margin: 0;
  list-style: none;
}

.flow-card {
  padding: 10px 12px;
  border: 1px solid hsl(var(--border));
  border-radius: 8px;
}

.flow-card + .flow-card {
  margin-top: 8px;
}

.flow-card-new {
  border-color: hsl(var(--primary) / 30%);
}

.flow-card-header {
  justify-content: space-between;
  margin-bottom: 6px;
}

.flow-node-users {
  align-items: baseline;
  overflow-wrap: anywhere;
}

.flow-node-mode {
  flex-shrink: 0;
  color: hsl(var(--muted-foreground));
}

.flow-field {
  gap: 4px;
  min-width: 0;
}

.flow-radio {
  padding: 0;
  margin: 0;
  border: 0;
}

.flow-radio legend {
  margin-bottom: 4px;
  font-size: inherit;
}

.flow-insert {
  position: relative;
  display: flex;
  justify-content: center;
  padding: 10px 0;
}

.flow-insert::before {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  pointer-events: none;
  content: '';
  border-left: 1px solid hsl(var(--border));
}

.flow-insert :deep(button) {
  position: relative;
}
</style>
