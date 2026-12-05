<script setup lang="ts">
import type {
  AssessmentKind,
  Question,
  QuestionProfile,
  Task,
  Ticket,
  Version,
} from '#/api/fdmhrm/assessment';
import type { HrmOption } from '#/api/fdmhrm/directory';

import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

import { useAccess } from '@vben/access';
import { useAppConfig } from '@vben/hooks';

import {
  Alert,
  Button,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
  Space,
  Table,
  TabPane,
  Tabs,
  Tag,
} from 'ant-design-vue';

import {
  getAssessmentTasks,
  getBanks,
  getVersion,
  issueAssessment,
  publishBank,
  rotateAssessmentLink,
  selfCatalog,
} from '#/api/fdmhrm/assessment';
import { getHrmUserOptions } from '#/api/fdmhrm/directory';

import HrmWorkspace from '../shared/HrmWorkspace.vue';
import BankEditor from './BankEditor.vue';
import QuestionProfileFields from './QuestionProfileFields.vue';
import TaskDetail from './TaskDetail.vue';

defineOptions({ name: 'FdmHrmAssessment' });
const route = useRoute();
const { hasAccessByCodes } = useAccess();
const has = (code: string) => hasAccessByCodes([`fdmhrm:assessment:${code}`]);
const read = computed(() => has('query'));
const manage = computed(() => has('manage'));
const personal = computed(() => has('self'));
const application = ref<number>(Number(route.query.applicationId) || 0);
const tab = ref(
  (() => {
    if (application.value && read.value) {
      return 'tasks';
    }
    if (personal.value) {
      return 'self';
    }
    return 'tasks';
  })(),
);
const banks = ref<Version[]>([]);
const catalog = ref<Version[]>([]);
const list = ref<Task[]>([]);
const total = ref(0);
const page = ref(1);
const detail = ref<number>();
watch(
  () => route.query.assessmentTaskId,
  (taskId) => {
    const id = typeof taskId === 'string' ? Number(taskId) : 0;
    if (!read.value || !Number.isSafeInteger(id) || id <= 0) return;
    application.value = Number(route.query.applicationId) || 0;
    tab.value = 'tasks';
    detail.value = id;
  },
  { immediate: true },
);
const editing = ref(false);
const version = ref<Version>();
const issuing = ref(false);
const issuingSelf = ref(false);
const selected = ref<number>();
const reviewer = ref<number>();
const second = ref<number>();
const days = ref(7);
const drawCount = ref<number>();
const filter = ref<QuestionProfile>();
const pool = ref<Question[]>();
const poolFailed = ref(false);
const matchingCount = computed(
  () =>
    pool.value?.filter((q) =>
      Object.entries(filter.value ?? {}).every(
        ([key, value]) =>
          !value || q.profile?.[key as keyof QuestionProfile] === value,
      ),
    ).length,
);
watch(
  [selected, issuing, issuingSelf],
  async ([id, open, self], _, onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    filter.value = undefined;
    pool.value = undefined;
    poolFailed.value = false;
    if (!open || self || !id) return;
    try {
      const version = await getVersion(id);
      if (current) pool.value = version.questions;
    } catch {
      if (current) poolFailed.value = true;
    }
  },
);
const reviewers = ref<HrmOption[]>([]);
const reviewSearch = ref('');
const busy = ref(false);
const loading = ref(false);
const failed = ref(false);
const shareLink = ref('');
const { apiURL } = useAppConfig(import.meta.env, import.meta.env.PROD);
let seq = 0;
let request = '';
let userSeq = 0;
const labels: Record<AssessmentKind, string> = {
  WORK_SAMPLE: '岗位工作样本',
  PREFERENCE: '自愿发展偏好问卷',
  LICENSED_MBTI: '授权 MBTI®',
};
const states: Record<string, string> = {
  ISSUED: '待作答',
  SUBMITTED: '已收件',
  REVIEWED: '面评完成',
  WITHDRAWN: '已撤回',
  DRAFT: '草稿',
  PUBLISHED: '已发布',
  RETIRED: '已停用',
};
const names = { label: 'name', value: 'id' };
const choices = computed(() =>
  (issuingSelf.value
    ? catalog.value
    : banks.value.filter(
        (v) => v.status === 'PUBLISHED' && v.kind === 'WORK_SAMPLE',
      )
  ).map((v) => ({ label: `${v.title} · V${v.versionNo}`, value: v.id })),
);
function randomKey() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
    n.toString(16).padStart(8, '0'),
  ).join('');
}
async function load() {
  const ticket = ++seq;
  loading.value = true;
  failed.value = false;
  list.value = [];
  total.value = 0;
  try {
    if (tab.value === 'bank') {
      const r = await getBanks();
      if (ticket === seq) banks.value = r;
      return;
    }
    if (tab.value === 'self') {
      const r = await selfCatalog();
      if (ticket !== seq) return;
      catalog.value = r;
    }
    const r = await getAssessmentTasks(
      tab.value === 'self',
      page.value,
      tab.value === 'tasks' && application.value
        ? application.value
        : undefined,
    );
    if (ticket === seq) {
      list.value = r.list;
      total.value = r.total;
    }
  } catch {
    if (ticket === seq) failed.value = true;
  } finally {
    if (ticket === seq) loading.value = false;
  }
}
onMounted(() => {
  if (read.value || personal.value) void load();
});
function tabChanged() {
  detail.value = undefined;
  page.value = 1;
  void load();
}
function editor(v?: Version) {
  version.value = v;
  editing.value = true;
}
async function setStatus(v: Version) {
  busy.value = true;
  try {
    await publishBank(v.id, v.status !== 'PUBLISHED');
    await load();
  } finally {
    busy.value = false;
  }
}
async function begin(self: boolean) {
  if (self) {
    catalog.value = await selfCatalog();
  } else {
    banks.value = await getBanks();
  }
  issuingSelf.value = self;
  selected.value = choices.value[0]?.value;
  reviewer.value = undefined;
  second.value = undefined;
  reviewSearch.value = '';
  reviewers.value = [];
  days.value = 7;
  drawCount.value = undefined;
  request = randomKey();
  issuing.value = true;
}
async function searchUsers() {
  const serial = ++userSeq;
  const version = banks.value.find((v) => v.id === selected.value);
  if (!version || !reviewSearch.value.trim()) return;
  const found = await getHrmUserOptions(
    version.companyId,
    version.deptId,
    reviewSearch.value.trim(),
  );
  if (serial === userSeq)
    reviewers.value = [
      ...new Map([...reviewers.value, ...found].map((x) => [x.id, x])).values(),
    ];
}
function showToken(ticket: Ticket) {
  if (!ticket.token) {
    message.info('任务已存在，需要新链接时可使用重新生成链接。');
    return;
  }
  const base = new URL(apiURL || '/admin-api', window.location.origin);
  base.pathname = `${base.pathname.replace(/\/$/, '')}/fdmhrm/assessment/session`;
  base.search = '';
  base.hash = `token=${encodeURIComponent(ticket.token)}`;
  shareLink.value = base.toString();
}
async function issue() {
  if (
    !selected.value ||
    (!issuingSelf.value && (!application.value || !reviewer.value))
  ) {
    message.warning('请补充测评版本、应聘编号及面评人');
    return;
  }
  if (
    !issuingSelf.value &&
    matchingCount.value !== undefined &&
    (matchingCount.value === 0 || (drawCount.value ?? 0) > matchingCount.value)
  ) {
    message.warning('请调整组卷条件或抽题数');
    return;
  }
  busy.value = true;
  try {
    const self = issuingSelf.value;
    const t = await issueAssessment(self, {
      versionId: selected.value,
      days: days.value,
      drawCount: self ? undefined : (drawCount.value ?? undefined),
      filter: self ? undefined : filter.value,
      requestId: request,
      applicationId: self ? undefined : application.value,
      reviewerId: self ? undefined : reviewer.value,
      secondReviewerId: self ? undefined : second.value,
    });
    issuing.value = false;
    await load();
    if (self) detail.value = t.id;
    else showToken(t);
  } finally {
    busy.value = false;
  }
}
async function rotate(id: number) {
  showToken(await rotateAssessmentLink(id));
}
async function copy() {
  try {
    await navigator.clipboard.writeText(shareLink.value);
    message.success('已复制');
  } catch {
    message.info('可选中链接后复制。');
  }
}
</script>
<template>
  <HrmWorkspace section="人才评估" title="岗位测评与发展问卷">
    <div class="rounded-lg bg-card px-5 py-2">
      <Tabs v-model:active-key="tab" @change="tabChanged">
        <TabPane v-if="personal" key="self" tab="我的自愿测评" />
        <TabPane v-if="read" key="tasks" tab="测评登记与面评" />
        <TabPane v-if="read" key="bank" tab="题库与授权" />
      </Tabs>
      <Alert
        v-if="failed"
        type="warning"
        class="mb-3"
        message="无法读取当前测评。自愿测评需要已核验账号及有效任职，管理功能需要人事数据范围。"
      />
      <template v-if="tab === 'bank' && read">
        <Space class="mb-3">
          <Button v-if="manage" type="primary" @click="editor()">
            新建题库
</Button><Button @click="load">刷新</Button>
        </Space>
        <Table
          :loading="loading"
          :data-source="banks"
          row-key="id"
          :columns="[
            { title: '题库', dataIndex: 'title' },
            { title: '类别', key: 'kind' },
            { title: '版本', dataIndex: 'versionNo' },
            { title: '用途', dataIndex: 'purpose' },
            { title: '状态', key: 'state' },
            { title: '操作', key: 'actions' },
          ]"
        >
          <template #bodyCell="{ column, record }">
            <span v-if="column.key === 'kind'">{{
              labels[(record as Version).kind]
            }}</span>
            <Tag v-else-if="column.key === 'state'">
              {{ states[record.status] }}
            </Tag>
            <Space v-else-if="column.key === 'actions' && manage">
              <Button type="link" @click="editor(record as Version)">
                修订
              </Button>
              <Button
                type="link"
                :disabled="busy"
                @click="setStatus(record as Version)"
              >
                {{ record.status === 'PUBLISHED' ? '停用' : '发布' }}
              </Button>
            </Space>
          </template>
        </Table>
      </template>
      <template
        v-else-if="(tab === 'self' && personal) || (tab === 'tasks' && read)"
      >
        <Space class="mb-3" wrap>
          <template v-if="tab === 'tasks'">
            <InputNumber
              v-model:value="application"
              :min="0"
              placeholder="应聘编号"
            /><Button
              @click="
                page = 1;
                load();
              "
            >
              按应聘记录查询
            </Button>
          </template>
          <Button
            v-if="tab === 'self' || manage"
            type="primary"
            @click="begin(tab === 'self')"
          >
            {{ tab === 'self' ? '自愿参加发展测评' : '登记岗位工作样本' }}
          </Button>
          <Button @click="load">刷新</Button>
        </Space>
        <Table
          :loading="loading"
          :data-source="list"
          row-key="id"
          :pagination="{
            current: page,
            total,
            pageSize: 15,
            showSizeChanger: false,
          }"
          :columns="[
            { title: '测评', dataIndex: 'title' },
            { title: '受测人', dataIndex: 'subjectName' },
            { title: '版本', dataIndex: 'versionNo' },
            { title: '有效至', dataIndex: 'expiresAt' },
            { title: '状态', key: 'state' },
            { title: '操作', key: 'action' },
          ]"
          @change="
            (p) => {
              page = p.current || 1;
              load();
            }
          "
        >
          <template #bodyCell="{ column, record }">
            <Tag v-if="column.key === 'state'">
              {{ states[record.status] }}
            </Tag>
            <Space v-else-if="column.key === 'action'">
              <Button type="link" @click="detail = record.id">查看</Button>
              <Button
                v-if="
                  tab === 'tasks' &&
                  manage &&
                  record.applicationId &&
                  record.status === 'ISSUED'
                "
                type="link"
                @click="rotate(record.id)"
              >
                重新生成链接
              </Button>
            </Space>
          </template>
        </Table>
      </template>
      <BankEditor
        v-if="editing"
        :version="version"
        @close="editing = false"
        @saved="
          editing = false;
          load();
        "
      />
      <TaskDetail
        v-if="detail"
        :key="detail"
        :id="detail"
        :self="tab === 'self'"
        :manage="manage"
        @close="detail = undefined"
        @changed="load"
      />
      <Modal
        :open="issuing"
        :title="issuingSelf ? '自愿参加发展测评' : '登记岗位工作样本'"
        :confirm-loading="busy"
        @ok="issue"
        @cancel="issuing = false"
      >
        <Form layout="vertical">
          <FormItem label="已发布版本" required>
            <Select
              v-model:value="selected"
              :options="choices"
              @change="
                reviewer = undefined;
                second = undefined;
                reviewers = [];
              "
            />
          </FormItem>
          <template v-if="!issuingSelf">
            <FormItem label="应聘记录编号" required>
              <InputNumber v-model:value="application" :min="1" />
            </FormItem>
            <FormItem label="按姓名检索授权部门的面评人">
              <Space>
                <Input
                  v-model:value="reviewSearch"
                  @press-enter="searchUsers"
                /><Button @click="searchUsers">搜索</Button>
              </Space>
            </FormItem>
            <QuestionProfileFields v-if="pool" v-model="filter" :pool="pool" />
            <p v-if="pool">
              符合当前条件
              {{ matchingCount }}
              题。留空抽题数将按原题序发放全部符合条件的题目。
            </p>
            <p v-else-if="poolFailed">
              本次未能读取组卷标签，可重新打开此窗口重试。
            </p>
            <FormItem label="随机抽题数">
              <InputNumber
                v-model:value="drawCount"
                :min="1"
                :max="40"
                :precision="0"
              />
            </FormItem>
            <FormItem label="主面评人" required>
              <Select
                v-model:value="reviewer"
                :options="reviewers"
                :field-names="names"
              />
            </FormItem>
            <FormItem label="第二位独立面评人（符合条件的题目含主观题时必选）">
              <Select
                v-model:value="second"
                :options="reviewers.filter((r) => r.id !== reviewer)"
                :field-names="names"
                allow-clear
              />
            </FormItem>
          </template>
          <FormItem label="答题期限（天）">
            <InputNumber v-model:value="days" :min="1" :max="30" />
          </FormItem>
        </Form>
      </Modal>
      <Modal
        :open="!!shareLink"
        title="候选人专属测评链接"
        ok-text="复制链接"
        @ok="copy"
        @cancel="shareLink = ''"
      >
        <p>请仅发给本场候选人。重新生成链接后，旧链接立即失效。</p>
        <Input :value="shareLink" readonly />
      </Modal>
    </div>
  </HrmWorkspace>
</template>
