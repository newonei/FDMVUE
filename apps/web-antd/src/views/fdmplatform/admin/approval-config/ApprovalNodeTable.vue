<script setup lang="ts">
import type { TableColumnsType } from 'ant-design-vue';

import type { ApprovalNode } from '#/api/fdmplatform/approval-config';

import {
  Button,
  Input,
  InputNumber,
  Select,
  Space,
  Table,
} from 'ant-design-vue';

import { actionTypes, moveNode, newNode, nodeTypes } from './model';

defineProps<{
  editable: boolean;
  roleOptions: { label: string; value: number }[];
  userOptions: { label: string; value: number }[];
}>();

const nodes = defineModel<ApprovalNode[]>({ required: true });

const columns: TableColumnsType = [
  { title: '节点名称', key: 'name', width: 150 },
  { title: '节点类型', key: 'kind', width: 120 },
  { title: '人员来源', key: 'type', width: 180 },
  { title: '审批人', key: 'people' },
  { title: '多人时', key: 'actionType', width: 190 },
  { title: '人民币低于此金额跳过', key: 'minAmount', width: 170 },
  { title: '操作', key: 'operation', width: 150 },
];

const kindOptions = [
  { label: '审批', value: 'REVIEW' },
  { label: '抄送', value: 'CC' },
];
</script>

<template>
  <Table
    :columns="columns"
    :data-source="nodes"
    :pagination="false"
    :row-key="(_: unknown, index?: number) => index ?? 0"
    :scroll="{ x: 1000 }"
    size="small"
  >
    <template #bodyCell="{ column, record, index }">
      <Input
        v-if="column.key === 'name'"
        v-model:value="record.name"
        :disabled="!editable"
        :placeholder="`审批${index + 1}`"
      />
      <Select
        v-else-if="column.key === 'kind'"
        :value="record.kind ?? 'REVIEW'"
        :disabled="!editable"
        :options="kindOptions"
        style="width: 100%"
        @update:value="record.kind = $event"
      />
      <Select
        v-else-if="column.key === 'type'"
        v-model:value="record.type"
        :disabled="!editable"
        :options="nodeTypes"
        style="width: 100%"
      />
      <template v-else-if="column.key === 'people'">
        <span v-if="record.type === 'DEPT_LEADER'" class="muted">
          从申请人部门往上找第一个负责人，找不到时跳过
        </span>
        <Select
          v-else-if="record.type === 'USERS'"
          v-model:value="record.userIds"
          :disabled="!editable"
          :options="userOptions"
          mode="multiple"
          option-filter-prop="label"
          placeholder="选择审批人"
          style="width: 100%"
        />
        <Select
          v-else
          v-model:value="record.roleId"
          :disabled="!editable"
          :options="roleOptions"
          option-filter-prop="label"
          placeholder="选择角色"
          show-search
          style="width: 100%"
        />
      </template>
      <template v-else-if="column.key === 'actionType'">
        <span
          v-if="record.type === 'DEPT_LEADER' || record.kind === 'CC'"
          class="muted"
          >—</span>
        <Select
          v-else
          v-model:value="record.actionType"
          :disabled="!editable"
          :options="actionTypes"
          style="width: 100%"
        />
      </template>
      <InputNumber
        v-else-if="column.key === 'minAmount'"
        v-model:value="record.minAmount"
        :disabled="!editable"
        :min="0"
        placeholder="总是经过"
        string-mode
        style="width: 100%"
      />
      <Space v-else-if="column.key === 'operation' && editable" :size="4">
        <Button
          :disabled="index === 0"
          size="small"
          type="link"
          @click="nodes = moveNode(nodes, index, -1)"
        >
          上移
        </Button>
        <Button
          :disabled="index === nodes.length - 1"
          size="small"
          type="link"
          @click="nodes = moveNode(nodes, index, 1)"
        >
          下移
        </Button>
        <Button danger size="small" type="link" @click="nodes.splice(index, 1)">
          删除
        </Button>
      </Space>
    </template>
  </Table>
  <Button
    v-if="editable"
    size="small"
    style="margin-top: 8px"
    @click="nodes.push(newNode())"
  >
    添加节点
  </Button>
</template>

<style scoped>
.muted {
  color: var(--ant-color-text-secondary, #8c8c8c);
}
</style>
