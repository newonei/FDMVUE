<script setup lang="ts">
import type { Clause, Version } from '#/api/fdmhrm/adviser';
import type { HrmDirectory } from '#/api/fdmhrm/directory';

import { computed, onMounted, reactive, ref, watch } from 'vue';

import {
  Button,
  Card,
  DatePicker,
  Empty,
  Form,
  Input,
  message,
  Modal,
  Pagination,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Textarea,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  createPolicyClause,
  getPolicyVersions,
  transitionPolicy,
} from '#/api/fdmhrm/adviser';
import { getHrmDirectoryOptions } from '#/api/fdmhrm/directory';

import { departmentOptions } from '../employee/employment';
import { labels, topics } from './options';
const busy = ref(false);
const company = ref<number>();
const dept = ref<number>();
const detail = ref<Version>();
const dir = ref<HrmDirectory>();
const open = ref(false);
const page = ref(1);
const rows = ref<Version[]>([]);
const saving = ref(false);
const total = ref(0);
const departments = computed(() => departmentOptions(dir.value, company.value));
const states: Record<string, string> = {
  DRAFT: '待批准',
  APPROVED: '已批准',
  RETIRED: '已停用',
};
const form = reactive<Partial<Clause>>({});
let version = 0;
const fields = { label: 'name', value: 'id' };
async function load() {
  const token = ++version;
  rows.value = [];
  total.value = 0;
  if (!company.value || !dept.value) {
    busy.value = false;
    return;
  }
  busy.value = true;
  try {
    const res = await getPolicyVersions({
      companyId: company.value,
      deptId: dept.value,
      pageNo: page.value,
      pageSize: 10,
    });
    if (token === version) {
      rows.value = res.list;
      total.value = res.total;
    }
  } finally {
    if (token === version) busy.value = false;
  }
}
watch(company, () => {
  dept.value = departments.value[0]?.id;
  open.value = false;
  detail.value = undefined;
});
watch([company, dept], () => {
  page.value = 1;
  open.value = false;
  detail.value = undefined;
  void load();
});
onMounted(async () => {
  dir.value = await getHrmDirectoryOptions();
  company.value = dir.value.companies[0]?.id;
});
function edit() {
  Object.assign(form, {
    companyId: company.value,
    deptId: dept.value,
    postId: undefined,
    topic: 'LEAVE',
    code: '',
    version: '',
    title: '',
    sourceRef: '',
    body: '',
    validFrom: dayjs().format('YYYY-MM-DD'),
    validUntil: undefined,
  });
  open.value = true;
}
async function save() {
  if (
    !form.title?.trim() ||
    !form.body?.trim() ||
    !form.sourceRef?.trim() ||
    !form.version?.trim() ||
    !form.validFrom ||
    !form.code ||
    !/^[A-Za-z0-9_.-]{1,64}$/.test(form.code)
  ) {
    message.warning(
      '请补全条款、内部原文编号及有效版本，编号支持字母、数字、点、横线和下划线',
    );
    return;
  }
  saving.value = true;
  try {
    await createPolicyClause(form as Clause);
    open.value = false;
    await load();
  } finally {
    saving.value = false;
  }
}
async function transition(id: number, approve: boolean) {
  saving.value = true;
  try {
    await transitionPolicy(id, approve);
    await load();
  } finally {
    saving.value = false;
  }
}
const cols = [
  { title: '条款', dataIndex: 'title' },
  { title: '编号', dataIndex: 'clauseCode' },
  { title: '版本', dataIndex: 'versionNo' },
  { title: '岗位', dataIndex: 'postId' },
  { title: '状态', dataIndex: 'status' },
  { title: '操作', dataIndex: 'actions' },
];
</script>
<template>
  <Card title="制度版本">
    <Space wrap class="mb-3">
      <Select
        v-model:value="company"
        :field-names="fields"
        :options="dir?.companies"
        placeholder="选择公司"
        style="min-width: 160px"
      />
      <Select
        v-model:value="dept"
        :field-names="fields"
        :options="departments"
        placeholder="选择部门"
        style="min-width: 160px"
      />
      <Button type="primary" :disabled="!dept" @click="edit">
        登记条款版本
      </Button>
    </Space>
    <Empty v-if="!dept" description="没有可维护的公司和部门" />
    <Table
      v-else
      :columns="cols"
      :data-source="rows"
      :loading="busy"
      :pagination="false"
      :scroll="{ x: 800 }"
      row-key="id"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'postId'">
          {{
            record.postId
              ? dir?.posts.find((p) => p.id === record.postId)?.name ||
                `历史岗位 #${record.postId}`
              : '部门全部岗位'
          }}
        </template>
        <Tag v-else-if="column.dataIndex === 'status'">
          {{ states[record.status] }}
        </Tag>
        <Space v-else-if="column.dataIndex === 'actions'">
          <Button size="small" @click="detail = record as Version">
            查阅
          </Button>
          <Popconfirm
            v-if="record.status === 'DRAFT'"
            title="已核对原件并批准员工公开条款？"
            @confirm="transition(record.id, true)"
          >
            <Button size="small" :disabled="saving">批准</Button>
          </Popconfirm>
          <Popconfirm
            v-if="record.status !== 'RETIRED'"
            title="停用后该版本将退出制度问答，确认停用？"
            @confirm="transition(record.id, false)"
          >
            <Button size="small" :disabled="saving">停用</Button>
          </Popconfirm>
        </Space>
      </template>
    </Table>
    <Pagination
      v-if="total > 10"
      :current="page"
      :page-size="10"
      :total="total"
      @change="
        (n: number) => {
          page = n;
          load();
        }
      "
    />
    <Modal
      v-model:open="open"
      title="登记员工公开条款"
      :confirm-loading="saving"
      @ok="save"
    >
      <Form layout="vertical">
        <Form.Item label="主题和适用岗位">
          <Space>
            <Select
              v-model:value="form.topic"
              :options="labels(topics)"
              style="min-width: 100px"
            /><Select
              v-model:value="form.postId"
              :field-names="fields"
              :options="dir?.posts"
              allow-clear
              placeholder="部门全部岗位"
              style="min-width: 160px"
            />
          </Space>
        </Form.Item>
        <Form.Item label="稳定条款编号 / 版本号" required>
          <Space>
            <Input
              v-model:value="form.code"
              :maxlength="64"
              placeholder="例如 LEAVE-01"
            /><Input
              v-model:value="form.version"
              :maxlength="32"
              placeholder="例如 2026.1"
            />
          </Space>
        </Form.Item>
        <Form.Item label="标题" required>
          <Input v-model:value="form.title" :maxlength="128" />
        </Form.Item>
        <Form.Item label="已核对的内部原文编号或条款位置" required>
          <Input v-model:value="form.sourceRef" :maxlength="128" />
        </Form.Item>
        <Form.Item label="可公开的制度原文" required>
          <Textarea
            v-model:value="form.body"
            :rows="4"
            :maxlength="480"
            show-count
          />
        </Form.Item>
        <Form.Item label="生效日 / 有效至">
          <Space>
            <DatePicker
              v-model:value="form.validFrom"
              :allow-clear="false"
              value-format="YYYY-MM-DD"
            /><DatePicker
              v-model:value="form.validUntil"
              value-format="YYYY-MM-DD"
              placeholder="长期"
            />
          </Space>
        </Form.Item>
      </Form>
    </Modal>
    <Modal
      :open="!!detail"
      :title="detail?.title"
      :footer="null"
      @cancel="detail = undefined"
    >
      <template v-if="detail">
        <p>
          {{ detail.clauseCode }} · {{ detail.versionNo }} ·
          {{ detail.sourceRef }}
        </p>
        <p>{{ detail.validFrom }} 至 {{ detail.validUntil || '长期' }}</p>
        <p style="white-space: pre-wrap">{{ detail.body }}</p>
        <p>
          登记账号 #{{ detail.createdBy }}
          <span v-if="detail.approvedBy">
            · 批准账号 #{{ detail.approvedBy }}</span>
        </p>
      </template>
    </Modal>
  </Card>
</template>
