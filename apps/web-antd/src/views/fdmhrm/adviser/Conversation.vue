<script setup lang="ts">
import type {
  Answer,
  Pick,
  Result,
  ResultDetail,
  Source,
} from '#/api/fdmhrm/adviser';

import { computed, onMounted, ref, watch } from 'vue';

import {
  Button,
  Card,
  Drawer,
  Empty,
  Input,
  List,
  message,
  Pagination,
  Select,
  Space,
  Table,
  Textarea,
} from 'ant-design-vue';

import {
  getAdviserResult,
  getAdviserResults,
  prepareConversation,
  saveConversation,
} from '#/api/fdmhrm/adviser';

import AnswerPanel from './AnswerPanel.vue';
import { competencies, labels } from './options';
const answer = ref<Answer>();
const busy = ref(false);
const detail = ref<ResultDetail>();
const drawer = ref(false);
const keyword = ref('');
const loading = ref(false);
const note = ref('');
const page = ref(1);
const rows = ref<Result[]>([]);
const total = ref(0);
const chosen = ref<Record<number, string | undefined>>({});
let caseSeq = 0;
let draftSeq = 0;
let loadSeq = 0;
const evidence = computed<Pick[]>(() =>
  Object.entries(chosen.value).flatMap(([id, value]) =>
    value ? [{ indicatorId: Number(id), competency: value }] : [],
  ),
);
watch(
  evidence,
  () => {
    draftSeq++;
    answer.value = undefined;
    note.value = '';
    busy.value = false;
  },
  { flush: 'sync' },
);
function close() {
  caseSeq++;
  draftSeq++;
  drawer.value = false;
  detail.value = undefined;
  answer.value = undefined;
  note.value = '';
  chosen.value = {};
  busy.value = false;
}
async function load() {
  const seq = ++loadSeq;
  loading.value = true;
  try {
    const data = await getAdviserResults({
      keyword: keyword.value,
      pageNo: page.value,
      pageSize: 10,
    });
    if (seq === loadSeq) {
      rows.value = data.list;
      total.value = data.total;
    }
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}
async function inspect(id: number) {
  close();
  const seq = caseSeq;
  drawer.value = true;
  const data = await getAdviserResult(id);
  if (seq === caseSeq) detail.value = data;
}
async function prepare(generate: boolean) {
  if (
    !detail.value ||
    evidence.value.length === 0 ||
    evidence.value.length > 8
  ) {
    message.warning('请选择 1 至 8 条已有评分记录的指标并标注面谈主题');
    return;
  }
  const seq = ++draftSeq;
  busy.value = true;
  try {
    const data = await prepareConversation(
      detail.value.result.id,
      evidence.value,
      generate,
    );
    if (seq === draftSeq) answer.value = data;
  } finally {
    if (seq === draftSeq) busy.value = false;
  }
}
async function save() {
  if (!detail.value || !answer.value || !note.value.trim()) return;
  const seq = caseSeq;
  const id = detail.value.result.id;
  busy.value = true;
  try {
    await saveConversation({
      resultId: id,
      evidence: evidence.value,
      evidenceVersion: answer.value.evidenceVersion,
      discussionNote: note.value.trim(),
    });
    if (seq === caseSeq) {
      const data = await getAdviserResult(id);
      if (seq === caseSeq) {
        detail.value = data;
        note.value = '';
        message.success('已保存面谈准备记录');
      }
    }
  } finally {
    if (seq === caseSeq) busy.value = false;
  }
}
function sources(json: string) {
  try {
    return (JSON.parse(json).sources as Source[])
      .map((s) => `${s.title}（${s.sourceRef}）`)
      .join('、');
  } catch {
    return '';
  }
}
const cols = [
  { title: '姓名', dataIndex: 'employeeName' },
  { title: '工号', dataIndex: 'employeeNo' },
  { title: '考核周期', dataIndex: 'periodKey' },
  { title: '发布时主岗', dataIndex: 'postName' },
  { title: '操作', dataIndex: 'actions' },
];
onMounted(load);
</script>
<template>
  <Card title="已发布且本人确认的考核">
    <Input.Search
      v-model:value="keyword"
      allow-clear
      class="mb-3"
      placeholder="姓名、工号或考核周期"
      style="max-width: 320px"
      @search="
        () => {
          page = 1;
          load();
        }
      "
    />
    <Table
      :data-source="rows"
      :columns="cols"
      :loading="loading"
      :pagination="false"
      row-key="id"
    >
      <template #bodyCell="{ column, record }">
        <Button
          v-if="column.dataIndex === 'actions'"
          size="small"
          @click="inspect(record.id)"
        >
          准备面谈
        </Button>
      </template>
</Table><Pagination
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
    <Drawer
      :open="drawer"
      title="面谈准备"
      width="min(850px, 98vw)"
      @close="close"
    >
      <template v-if="detail">
        <h3>
          {{ detail.result.employeeName }} · {{ detail.result.employeeNo }} ·
          {{ detail.result.periodKey }}
        </h3>
        <p>
          发布时主岗 · {{ detail.result.companyName }} /
          {{ detail.result.deptName }} / {{ detail.result.postName }}
        </p>
        <List :data-source="detail.indicators" bordered>
          <template #renderItem="{ item }">
            <List.Item>
              <div>
                <strong>{{ item.name }}</strong>
                <p>{{ item.standard }}</p>
                <small>已归档 {{ item.stages }} 类评分环节</small>
              </div>
              <Select
                v-model:value="chosen[item.id]"
                allow-clear
                :disabled="item.stages < 1 || busy"
                placeholder="选择面谈主题"
                :options="labels(competencies)"
                style="min-width: 140px"
              />
            </List.Item>
          </template>
        </List>
        <Space class="my-3">
          <Button
            :disabled="!evidence.length"
            :loading="busy"
            @click="prepare(false)"
          >
            核对证据
</Button><Button
            :disabled="!evidence.length"
            :loading="busy"
            type="primary"
            @click="prepare(true)"
          >
            {{ answer?.status === 'PENDING' ? '刷新草案' : '生成面谈草案' }}
          </Button>
        </Space>
        <AnswerPanel v-if="answer" :answer="answer" />
        <template v-if="answer?.evidenceVersion">
          <h4 class="mt-4">经办人确认的面谈要点</h4>
          <Button
            v-if="answer.status === 'SUCCEEDED'"
            size="small"
            class="mb-2"
            :disabled="!!note"
            @click="
              note = [...answer.observations, ...answer.actions]
                .join('\n')
                .slice(0, 1500)
            "
          >
            载入草案以便编辑
          </Button>
          <Textarea
            v-model:value="note"
            :maxlength="1500"
            :rows="4"
            placeholder="记录拟讨论的问题、双方可核实的事实及下次跟进安排"
          />
          <Button
            :disabled="!note.trim()"
            :loading="busy"
            class="my-2"
            @click="save"
          >
            确认并保存我的记录
          </Button>
        </template>
        <h4>我的历史面谈记录</h4>
        <List :data-source="detail.notes">
          <template #renderItem="{ item }">
            <List.Item>
              <div>
                <small>{{ item.createTime }}</small>
                <p style="white-space: pre-wrap">{{ item.discussionNote }}</p>
                <small>{{ sources(item.evidenceSnapshot) }}</small>
              </div>
            </List.Item>
          </template>
        </List>
</template><Empty v-else description="正在读取授权的绩效证据" />
    </Drawer>
  </Card>
</template>
