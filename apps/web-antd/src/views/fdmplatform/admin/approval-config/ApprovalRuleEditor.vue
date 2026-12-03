<script setup lang="ts">
import type {
  ApprovalCondition,
  ApprovalRule,
} from '#/api/fdmplatform/approval-config';

import {
  Alert,
  Button,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Select,
  Space,
  Switch,
} from 'ant-design-vue';

import ApprovalNodeTable from './ApprovalNodeTable.vue';
import { conditionOperators, dedupOptions, newCondition } from './model';

type Option = { label: string; value: number };

defineProps<{
  departmentOptions: Option[];
  editable: boolean;
  reimbursement?: boolean;
  roleOptions: Option[];
  supportsRuntime: boolean;
  userOptions: Option[];
}>();
const rule = defineModel<ApprovalRule>('rule', { required: true });

const conditionFields = [
  { label: '单据金额', value: 'AMOUNT' },
  { label: '币种', value: 'CURRENCY' },
];

function operators(field: string) {
  if (field !== 'CURRENCY') return conditionOperators;
  return conditionOperators.filter((operator) =>
    ['EQ', 'NE'].includes(operator.value),
  );
}

function changeField(condition: ApprovalCondition, field: string) {
  condition.field = field;
  condition.operator = field === 'CURRENCY' ? 'EQ' : 'GTE';
  condition.values = [''];
}

function changeOperator(condition: ApprovalCondition, operator: string) {
  condition.operator = operator;
  condition.values =
    operator === 'BETWEEN'
      ? [condition.values[0] ?? '', condition.values[1] ?? '']
      : [condition.values[0] ?? ''];
}
</script>

<template>
  <div class="rule-editor">
    <Alert
      v-if="rule.priorityReviewRequired"
      message="此规则与同类金智规则的发起范围重叠。请核对优先级。"
      type="warning"
      show-icon
    >
      <template v-if="editable && supportsRuntime" #action>
        <Popconfirm
          title="确认已核对与其他规则的执行顺序？"
          ok-text="确认"
          cancel-text="取消"
          @confirm="rule.priorityReviewRequired = false"
        >
          <Button size="small">确认优先级</Button>
        </Popconfirm>
      </template>
    </Alert>
    <Alert
      v-if="rule.importIssues?.length"
      message="此规则存在导入差异"
      type="warning"
      show-icon
    >
      <template #description>
        <ul class="issue-list">
          <li v-for="(issue, index) in rule.importIssues" :key="index">
            {{ issue }}
          </li>
        </ul>
        <Popconfirm
          v-if="editable && supportsRuntime"
          title="确认已逐项修正或核对导入差异？"
          ok-text="确认"
          cancel-text="取消"
          @confirm="rule.importIssues = []"
        >
          <Button size="small" style="margin-top: 8px"> 确认已核对差异 </Button>
        </Popconfirm>
      </template>
    </Alert>
    <Form layout="vertical">
      <Form.Item v-if="reimbursement" label="允许指定的跨组人员逐单查看">
        <Space>
          <Switch
            v-model:checked="rule.allowCrossGroupParticipants"
            :disabled="!editable"
          />
          <span>指定审批人可查看该单，抄送人可在通过后查看。报销列表按部门隔离。</span>
        </Space>
      </Form.Item>
      <div class="rule-fields">
        <Form.Item label="规则名称">
          <Input v-model:value="rule.name" :disabled="!editable" />
        </Form.Item>
        <Form.Item label="优先级">
          <InputNumber
            :value="rule.priority"
            :disabled="!editable"
            :min="0"
            :max="10000"
            :precision="0"
            style="width: 100%"
            @update:value="rule.priority = Number($event ?? 0)"
          />
        </Form.Item>
        <Form.Item label="启用此规则">
          <Space>
            <Switch
              v-model:checked="rule.enabled"
              :disabled="!editable || !supportsRuntime"
            />
            <span v-if="rule.sourceEnabled != null">
              金智{{ rule.sourceEnabled ? '启用' : '停用' }}
            </span>
          </Space>
        </Form.Item>
        <Form.Item label="申请部门">
          <Select
            v-model:value="rule.departmentIds"
            :disabled="!editable"
            :options="departmentOptions"
            mode="multiple"
            option-filter-prop="label"
            placeholder="不限部门"
          />
        </Form.Item>
        <Form.Item label="指定申请人">
          <Select
            v-model:value="rule.initiatorIds"
            :disabled="!editable"
            :options="userOptions"
            mode="multiple"
            option-filter-prop="label"
            placeholder="不限申请人"
          />
        </Form.Item>
        <Form.Item label="重复审批人">
          <Select
            v-model:value="rule.dedupMode"
            :disabled="!editable"
            :options="dedupOptions"
          />
        </Form.Item>
        <Form.Item label="排除申请人">
          <Switch v-model:checked="rule.removeCreator" :disabled="!editable" />
        </Form.Item>
        <Form.Item v-if="rule.allowChange != null" label="金智允许修改">
          <span class="muted">{{ rule.allowChange ? '允许' : '禁止' }}</span>
        </Form.Item>
      </div>
    </Form>

    <section aria-label="触发条件">
      <Space class="section-heading">
        <strong>触发条件</strong>
        <span class="muted">所有已填写条件同时满足时匹配。</span>
        <Button
          v-if="editable"
          size="small"
          @click="rule.conditions.push(newCondition())"
        >
          添加条件
        </Button>
      </Space>
      <div
        v-for="(condition, index) in rule.conditions"
        :key="index"
        class="condition-row"
      >
        <Select
          :value="condition.field"
          :disabled="!editable"
          :options="conditionFields"
          aria-label="条件字段"
          @update:value="changeField(condition, String($event))"
        />
        <Select
          :value="condition.operator"
          :disabled="!editable"
          :options="operators(condition.field)"
          aria-label="比较方式"
          @update:value="changeOperator(condition, String($event))"
        />
        <Input
          v-model:value="condition.values[0]"
          :disabled="!editable"
          :placeholder="condition.field === 'CURRENCY' ? '例如 CNY' : '金额'"
          aria-label="条件值"
        />
        <Input
          v-if="condition.operator === 'BETWEEN'"
          v-model:value="condition.values[1]"
          :disabled="!editable"
          placeholder="金额上限"
          aria-label="条件值上限"
        />
        <Button
          v-if="editable"
          danger
          type="link"
          @click="rule.conditions.splice(index, 1)"
        >
          删除
        </Button>
      </div>
    </section>

    <section aria-label="审批节点">
      <div class="section-heading">
        <strong>审批节点</strong>
        <span
          v-if="rule.nodes.some((node) => node.kind === 'CC')"
          class="muted"
        >
          抄送节点放在全部审批节点之后，钉钉在审批结束时抄送。
        </span>
      </div>
      <ApprovalNodeTable
        v-model="rule.nodes"
        :editable="editable"
        :role-options="roleOptions"
        :user-options="userOptions"
      />
    </section>
    <div v-if="rule.sourceId" class="muted">
      金智规则编号 {{ rule.sourceId }}
    </div>
    <details v-if="rule.sourceSettings">
      <summary>查看保留的金智设置</summary>
      <pre>{{ JSON.stringify(rule.sourceSettings, null, 2) }}</pre>
    </details>
  </div>
</template>

<style scoped>
.rule-editor {
  display: grid;
  gap: 16px;
}

.rule-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
  column-gap: 16px;
}

.condition-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
  gap: 8px;
  margin-bottom: 8px;
}

.section-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.muted {
  color: var(--ant-color-text-secondary, #8c8c8c);
}

.issue-list {
  padding-inline-start: 20px;
  margin: 0;
}

pre {
  max-height: 360px;
  overflow: auto;
  white-space: pre-wrap;
}
</style>
