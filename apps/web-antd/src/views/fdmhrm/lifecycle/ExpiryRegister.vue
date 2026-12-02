<script setup lang="ts">
import type { HrmOption } from '#/api/fdmhrm/directory';
import type {
  DocAction,
  DocHistory,
  DocItem,
  DocKind,
  DocStatus,
  HandleDocument,
} from '#/api/fdmhrm/document-register';
import type { LifecycleEmployee } from '#/api/fdmhrm/lifecycle';

import { computed, onMounted, reactive, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Drawer,
  FormItem,
  Input,
  Modal,
  Pagination,
  Select,
  Space,
  Table,
  Tag,
  Textarea,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import { getHrmUserOptions } from '#/api/fdmhrm/directory';
import {
  getHrmDocument,
  getHrmDocuments,
  handleHrmDocument,
  registerHrmDocument,
} from '#/api/fdmhrm/document-register';

import EmployeePicker from './EmployeePicker.vue';
const props = defineProps<{ canManage: boolean; refreshKey: number }>();
const emit = defineEmits<{ changed: [] }>();
const kinds: Record<DocKind, string> = {
  CONTRACT: '劳动合同',
  CERTIFICATE: '证照年审',
  MISSING: '档案缺件',
};
const states: Record<DocStatus, string> = {
  OPEN: '待办理',
  IN_PROGRESS: '办理中',
  COMPLETED: '已办结',
};
const actions: Record<DocAction, string> = {
  ASSIGN: '分派责任人',
  REVIEW: '完成本期年审',
  CLOSE: '办结留档',
  RENEW: '登记续签',
};
const options = (m: Record<string, string>) =>
  Object.entries(m).map(([value, label]) => ({ value, label }));
const today = dayjs().format('YYYY-MM-DD');
const filter = reactive({
  from: undefined as string | undefined,
  to: dayjs().add(30, 'day').format('YYYY-MM-DD') as string | undefined,
  kind: undefined as DocKind | undefined,
  status: 'PENDING' as 'PENDING' | DocStatus | undefined,
  mine: false,
});
const busy = ref(false);
const creating = ref(false);
const drawer = ref(false);
const failure = ref('');
const page = ref(1);
const rows = ref<DocItem[]>([]);
const saveError = ref('');
const saving = ref(false);
const total = ref(0);
const history = ref<DocHistory[]>([]);
const item = ref<DocItem>();
const person = ref<LifecycleEmployee>();
const owner = ref<number>();
const owners = ref<HrmOption[]>([]);
const ownerBusy = ref(false);
const blank = () => ({
  kind: 'CERTIFICATE' as 'CERTIFICATE' | 'MISSING',
  title: '',
  referenceNo: '',
  dueDate: '',
  action: 'ASSIGN' as DocAction,
  note: '',
  nextDate: '',
  contractNo: '',
  type: '',
  startDate: '',
  endDate: '',
  reference: '',
});
const form = reactive(blank());
let last = { payload: '', id: '' };
let nextDetail = 0;
let nextList = 0;
let nextOwners = 0;
const key = (body: object) => {
  const payload = JSON.stringify(body);
  if (payload !== last.payload) last = { payload, id: buildUUID() };
  return last.id;
};
const actionOptions = computed(() =>
  options(actions).filter(
    (a) =>
      a.value === 'ASSIGN' ||
      a.value === 'CLOSE' ||
      (a.value === 'REVIEW' && item.value?.kind === 'CERTIFICATE') ||
      (a.value === 'RENEW' &&
        item.value?.kind === 'CONTRACT' &&
        item.value.initialDue),
  ),
);
async function load() {
  const token = ++nextList;
  busy.value = true;
  failure.value = '';
  try {
    const data = await getHrmDocuments({
      ...filter,
      from: filter.from || undefined,
      to: filter.to || undefined,
      pageNo: page.value,
      pageSize: 10,
    });
    if (token === nextList) {
      rows.value = data.list;
      total.value = data.total;
    }
  } catch (error) {
    if (token === nextList) {
      rows.value = [];
      total.value = 0;
      failure.value =
        error instanceof Error ? error.message : '提醒清单读取失败';
    }
  } finally {
    if (token === nextList) busy.value = false;
  }
}
function search() {
  page.value = 1;
  void load();
}
onMounted(load);
watch(() => props.refreshKey, load);
function close() {
  nextDetail++;
  nextOwners++;
  creating.value = false;
  drawer.value = false;
  item.value = undefined;
  history.value = [];
  person.value = undefined;
  owner.value = undefined;
  owners.value = [];
  saveError.value = '';
  Object.assign(form, blank());
  last = { payload: '', id: '' };
}
function create() {
  close();
  creating.value = true;
}
async function inspect(kind: DocKind, id: number) {
  close();
  drawer.value = true;
  const token = nextDetail;
  try {
    const data = await getHrmDocument(kind, id);
    if (token !== nextDetail) return;
    item.value = data.item;
    history.value = data.history;
    form.type = data.item.title;
    form.startDate = data.item.initialDue
      ? dayjs(data.item.initialDue).add(1, 'day').format('YYYY-MM-DD')
      : '';
    owner.value = data.item.ownerId;
    if (owner.value)
      owners.value = [
        {
          id: owner.value,
          name: data.item.ownerName || `责任账号 #${owner.value}`,
        },
      ];
  } catch (error) {
    if (token === nextDetail)
      saveError.value =
        error instanceof Error ? error.message : '办理历史读取失败';
  }
}
watch(
  () => person.value?.id,
  () => {
    nextOwners++;
    owner.value = undefined;
    owners.value = [];
  },
);
async function findOwners(word = '') {
  const c = creating.value ? person.value?.companyId : item.value?.companyId;
  const d = creating.value ? person.value?.deptId : item.value?.deptId;
  if (!c || !d) return;
  const token = ++nextOwners;
  ownerBusy.value = true;
  try {
    const found = await getHrmUserOptions(c, d, word.trim());
    if (token === nextOwners) owners.value = found;
  } catch {
    if (token === nextOwners)
      saveError.value = '责任人选项读取失败，请重新搜索';
  } finally {
    if (token === nextOwners) ownerBusy.value = false;
  }
}
async function save() {
  if (!props.canManage || saving.value) return;
  saveError.value = '';
  if (!owner.value) {
    saveError.value = '请选择档案归属部门的责任人';
    return;
  }
  saving.value = true;
  try {
    if (creating.value) {
      if (
        !person.value ||
        !form.title.trim() ||
        !form.referenceNo.trim() ||
        !form.dueDate
      ) {
        saveError.value = '请补全员工、档案名称、依据和办理期限';
        return;
      }
      const body = {
        kind: form.kind,
        employeeId: person.value.id,
        ownerId: owner.value,
        title: form.title.trim(),
        referenceNo: form.referenceNo.trim(),
        dueDate: form.dueDate,
      };
      await registerHrmDocument({ ...body, requestId: key(body) });
      close();
    } else if (item.value) {
      const r = item.value;
      if (
        !form.note.trim() ||
        (form.action === 'REVIEW' && !form.nextDate) ||
        (form.action === 'RENEW' &&
          (!form.contractNo.trim() || !form.type.trim() || !form.startDate))
      ) {
        saveError.value = '请填写办理记录及当前操作所需的日期、合同编号和类型';
        return;
      }
      const body: Omit<HandleDocument, 'requestId'> = {
        kind: r.kind,
        id: r.id,
        expectedRevision: r.revision,
        action: form.action,
        ownerId: owner.value,
        note: form.note.trim(),
        ...(form.action === 'REVIEW' ? { nextDueDate: form.nextDate } : {}),
        ...(form.action === 'RENEW'
          ? {
              renewal: {
                employeeId: r.employeeId,
                contractNo: form.contractNo.trim(),
                type: form.type.trim(),
                startDate: form.startDate,
                endDate: form.endDate || undefined,
                reference: form.reference.trim() || undefined,
              },
            }
          : {}),
      };
      await handleHrmDocument({ ...body, requestId: key(body) });
      await inspect(r.kind, r.id);
    }
    await load();
    emit('changed');
  } catch (error) {
    saveError.value =
      error instanceof Error ? error.message : '档案办理失败，请核对后重试';
  } finally {
    saving.value = false;
  }
}
const cols = [
  { title: '档案', dataIndex: 'title' },
  { title: '类型', dataIndex: 'kind' },
  { title: '员工', dataIndex: 'employeeName' },
  { title: '到期日', dataIndex: 'dueDate' },
  { title: '责任人', dataIndex: 'ownerName' },
  { title: '状态', dataIndex: 'status' },
  { title: '办理记录', dataIndex: 'action' },
];
</script>
<template>
  <Card title="到期提醒与档案办理" size="small" class="mb-4">
    <Space wrap class="mb-3">
      <DatePicker
        v-model:value="filter.from"
        value-format="YYYY-MM-DD"
        placeholder="到期日起"
      /><DatePicker
        v-model:value="filter.to"
        value-format="YYYY-MM-DD"
        placeholder="到期日止"
      />
      <Select
        v-model:value="filter.kind"
        :options="options(kinds)"
        placeholder="全部档案类型"
        allow-clear
        style="min-width: 135px"
      />
      <Select
        v-model:value="filter.status"
        :options="options({ PENDING: '全部未办结', ...states })"
        placeholder="全部状态"
        allow-clear
        style="min-width: 115px"
      />
      <Checkbox v-model:checked="filter.mine">我负责的</Checkbox><Button @click="search">查询到期清单</Button>
      <Button v-if="canManage" type="primary" @click="create">
        登记证照或缺件
      </Button>
    </Space>
    <Alert v-if="failure" :message="failure" type="error" />
    <Table
      :data-source="rows"
      :columns="cols"
      :row-key="(r: DocItem) => `${r.kind}-${r.id}`"
      :loading="busy"
      :scroll="{ x: 820 }"
      :pagination="false"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'kind'">
          {{ kinds[record.kind as DocKind] }}
        </template>
        <template v-else-if="column.dataIndex === 'employeeName'">
          {{ record.employeeName }} · {{ record.employeeNo }}
        </template>
        <template v-else-if="column.dataIndex === 'dueDate'">
          {{ record.dueDate || '长期' }}
          <Tag
            v-if="
              record.dueDate &&
              record.dueDate < today &&
              record.status !== 'COMPLETED'
            "
            color="red"
          >
            已逾期
          </Tag>
        </template>
        <template v-else-if="column.dataIndex === 'ownerName'">
          {{ record.ownerName || '待分派' }}
        </template>
        <Tag v-else-if="column.dataIndex === 'status'">
          {{ states[record.status as DocStatus] }}
        </Tag>
        <Button
          v-else-if="column.dataIndex === 'action'"
          size="small"
          @click="inspect(record.kind, record.id)"
        >
          查看办理
        </Button>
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
      v-if="creating"
      :open="creating"
      title="登记证照或档案缺件"
      :confirm-loading="saving"
      @cancel="close"
      @ok="save"
    >
      <FormItem label="员工">
        <EmployeePicker v-model:value="person" :as-of="today" />
      </FormItem>
      <FormItem label="档案类型">
        <Select
          v-model:value="form.kind"
          :options="
            options({ CERTIFICATE: kinds.CERTIFICATE, MISSING: kinds.MISSING })
          "
        />
      </FormItem>
      <FormItem label="档案或待补材料名称">
        <Input v-model:value="form.title" :maxlength="128" />
</FormItem><FormItem label="内部依据编号">
        <Input v-model:value="form.referenceNo" :maxlength="160" />
      </FormItem>
      <FormItem label="年审或补件期限">
        <DatePicker v-model:value="form.dueDate" value-format="YYYY-MM-DD" />
      </FormItem>
      <FormItem label="归属部门责任人">
        <Select
          v-model:value="owner"
          :disabled="!person?.deptId"
          :loading="ownerBusy"
          :options="
            owners.map((u) => ({ label: `${u.name} · #${u.id}`, value: u.id }))
          "
          show-search
          :filter-option="false"
          @search="findOwners"
          @dropdown-visible-change="(open: boolean) => open && findOwners()"
        />
      </FormItem>
      <Alert v-if="saveError" :message="saveError" type="warning" />
    </Modal>
    <Drawer
      v-if="drawer"
      :open="drawer"
      title="档案办理与历史"
      width="min(650px, 95vw)"
      @close="close"
    >
      <template v-if="item">
        <h3>
          {{ item.employeeName }} · {{ item.employeeNo }} · {{ item.title }}
        </h3>
        <p>
          {{ item.referenceNo }} · {{ item.sourceRef }} ·
          {{ item.dueDate || '长期' }} · {{ states[item.status] }}
        </p>
        <p v-if="item.previousNo">续自合同 {{ item.previousNo }}</p>
        <template v-if="canManage && item.status !== 'COMPLETED'">
          <FormItem label="操作">
            <Select v-model:value="form.action" :options="actionOptions" />
          </FormItem>
          <FormItem label="归属部门责任人">
            <Select
              v-model:value="owner"
              :loading="ownerBusy"
              :options="
                owners.map((u) => ({
                  label: `${u.name} · #${u.id}`,
                  value: u.id,
                }))
              "
              show-search
              :filter-option="false"
              @search="findOwners"
              @dropdown-visible-change="(open: boolean) => open && findOwners()"
            />
          </FormItem>
          <FormItem v-if="form.action === 'REVIEW'" label="下次证照年审日">
            <DatePicker
              v-model:value="form.nextDate"
              value-format="YYYY-MM-DD"
            />
          </FormItem>
          <template v-if="form.action === 'RENEW'">
            <FormItem label="新合同编号与类型">
              <Space>
                <Input
                  v-model:value="form.contractNo"
                  placeholder="新合同编号"
                  :maxlength="80"
                /><Input
                  v-model:value="form.type"
                  placeholder="合同类型"
                  :maxlength="64"
                />
              </Space>
            </FormItem>
            <FormItem label="新合同起止日期">
              <Space>
                <DatePicker
                  v-model:value="form.startDate"
                  value-format="YYYY-MM-DD"
                /><DatePicker
                  v-model:value="form.endDate"
                  value-format="YYYY-MM-DD"
                  placeholder="长期"
                />
              </Space>
            </FormItem>
            <FormItem label="新合同档案引用">
              <Input v-model:value="form.reference" :maxlength="160" />
            </FormItem>
          </template>
          <FormItem label="办理记录">
            <Textarea v-model:value="form.note" :rows="2" :maxlength="400" />
          </FormItem>
          <Button :loading="saving" type="primary" @click="save">
            保存办理记录
          </Button>
        </template>
        <h4 class="mt-4">历史记录</h4>
        <p v-if="!history.length">暂无办理记录</p>
        <div v-for="row in history" :key="row.revision" class="mb-2">
          <strong>{{ actions[row.action] }} · 第 {{ row.revision }} 版</strong>
          <p>
            {{ row.note }}
            <span v-if="row.successorNo">· 续签新合同 {{ row.successorNo }}</span>
          </p>
          <small>{{ row.createTime }} · 经办 #{{ row.actorId }} · 责任人
            {{ row.ownerName || `#${row.ownerId}` }}</small>
        </div>
</template><Alert v-if="saveError" :message="saveError" type="warning" /><Button
        v-if="item && saveError"
        @click="inspect(item.kind, item.id)"
      >
        重新读取办理版本
      </Button>
    </Drawer>
  </Card>
</template>
