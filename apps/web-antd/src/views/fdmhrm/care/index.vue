<script setup lang="ts">
import type { CareCase, Recipient } from '#/api/fdmhrm/care';

import { computed, onMounted, ref } from 'vue';

import { useAccess } from '@vben/access';

import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  Empty,
  FormItem,
  Input,
  message,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  TabPane,
  Tabs,
  Tag,
  Textarea,
} from 'ant-design-vue';

import {
  careDetail,
  carePage,
  closeCare,
  followCare,
  openCare,
  recipients,
  reviseCare,
  withdrawCare,
} from '#/api/fdmhrm/care';

import HrmWorkspace from '../shared/HrmWorkspace.vue';
defineOptions({ name: 'FdmHrmCare' });
const { hasAccessByCodes } = useAccess();
const mine = computed(() => hasAccessByCodes(['fdmhrm:care:self']));
const receive = computed(() => hasAccessByCodes(['fdmhrm:care:receive']));
const tab = ref(mine.value ? 'self' : 'inbox');
const self = computed(() => tab.value === 'self');
const rows = ref<CareCase[]>([]);
const detail = ref<CareCase>();
const busy = ref(false);
const failed = ref(false);
const loading = ref(false);
const page = ref(1);
const total = ref(0);
const consent = ref(false);
const creating = ref(false);
const receiver = ref<number>();
const selected = ref<Recipient[]>([]);
const action = ref('');
const day = ref('');
const intent = ref('');
const keyword = ref('');
const note = ref('');
const names = {
  OPEN: '待沟通',
  FOLLOW_UP: '待复访',
  CLOSED: '已结案',
  WITHDRAWN: '已撤回',
};
const editable = computed(
  () => detail.value?.status === 'OPEN' || detail.value?.status === 'FOLLOW_UP',
);
let fetchId = 0;
let searchId = 0;
let key = '';
async function load() {
  const serial = ++fetchId;
  const own = self.value;
  loading.value = true;
  failed.value = false;
  rows.value = [];
  try {
    const r = await carePage(own, page.value);
    if (serial === fetchId) {
      rows.value = r.list;
      total.value = r.total;
    }
  } catch {
    if (serial === fetchId) failed.value = true;
  } finally {
    if (serial === fetchId) loading.value = false;
  }
}
onMounted(() => {
  if (mine.value || receive.value) void load();
});
function changeTab() {
  detail.value = undefined;
  creating.value = false;
  page.value = 1;
  void load();
}
async function show(id: number) {
  const own = self.value;
  const c = await careDetail(own, id);
  if (own !== self.value) return;
  detail.value = c;
  intent.value = c.intent ?? '';
  note.value = c.closedNote ?? '';
  action.value = c.agreedAction ?? '';
  day.value = c.followUp ?? '';
}
function start() {
  intent.value = '';
  keyword.value = '';
  receiver.value = undefined;
  selected.value = [];
  consent.value = false;
  key = Array.from(crypto.getRandomValues(new Uint32Array(4)), (v) =>
    v.toString(16).padStart(8, '0'),
  ).join('');
  creating.value = true;
}
async function search() {
  const serial = ++searchId;
  receiver.value = undefined;
  selected.value = [];
  if (!keyword.value.trim()) return;
  const found = await recipients(keyword.value.trim());
  if (serial === searchId) selected.value = found;
}
async function saveNew() {
  if (!consent.value || !receiver.value || !intent.value.trim()) {
    message.warning('请选择经办人、填写意向并确认自愿分享');
    return;
  }
  busy.value = true;
  try {
    const id = await openCare(key, receiver.value, intent.value.trim(), true);
    creating.value = false;
    await load();
    await show(id);
  } finally {
    busy.value = false;
  }
}
async function change(op: 'close' | 'follow' | 'revise' | 'withdraw') {
  const c = detail.value;
  if (!c) return;
  if (
    (op === 'revise' && !intent.value.trim()) ||
    (op === 'follow' && (!action.value.trim() || !day.value))
  ) {
    message.warning('请补全沟通记录');
    return;
  }
  busy.value = true;
  try {
    if (op === 'revise')
      await reviseCare(c.id, c.revision, intent.value.trim());
    if (op === 'follow')
      await followCare(c.id, c.revision, action.value.trim(), day.value);
    if (op === 'close')
      await closeCare(self.value, c.id, c.revision, note.value.trim());
    if (op === 'withdraw') await withdrawCare(c.id);
    await load();
    await show(c.id);
    message.success('已保存');
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <HrmWorkspace section="员工关系" title="职业沟通">
    <div class="rounded-lg bg-card px-5 py-2">
      <Tabs v-model:active-key="tab" @change="changeTab">
        <TabPane v-if="mine" tab="我发起的沟通" key="self" /><TabPane
          v-if="receive"
          tab="指定我接收"
          key="inbox"
        />
      </Tabs>
      <template v-if="mine || receive">
        <Space class="mb-3">
          <Button v-if="self" type="primary" @click="start">
            自愿发起沟通
</Button><Button @click="load">刷新</Button>
        </Space>
        <Alert
          v-if="failed"
          type="warning"
          message="未能读取沟通记录，请刷新重试。"
        />
        <Table
          :loading="loading"
          :data-source="rows"
          row-key="id"
          :pagination="{
            current: page,
            total,
            pageSize: 15,
            showSizeChanger: false,
          }"
          :columns="[
            { title: '发起人', dataIndex: 'employeeName' },
            { title: '指定经办人', dataIndex: 'recipientName' },
            { title: '提交时间', dataIndex: 'createTime' },
            { title: '复访日', dataIndex: 'followUp' },
            { title: '状态', key: 'status' },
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
            <Tag v-if="column.key === 'status'">
              {{ names[(record as CareCase).status] }}
</Tag><Button
              v-if="column.key === 'action'"
              type="link"
              @click="show(record.id)"
            >
              查看沟通
            </Button>
          </template>
        </Table>
</template><Empty v-else description="当前账号没有职业沟通权限" />
      <Modal
        :open="creating"
        title="自愿发起职业沟通"
        :confirm-loading="busy"
        @ok="saveNew"
        @cancel="creating = false"
      >
        <FormItem label="经办人姓名或账号编号">
          <Space>
            <Input
              v-model:value="keyword"
              placeholder="输入完整姓名或账号编号"
              @press-enter="search"
            /><Button @click="search">查找</Button>
          </Space>
        </FormItem>
        <FormItem label="指定接收人" required>
          <Select
            v-model:value="receiver"
            :options="
              selected.map((r) => ({
                label: `${r.name}（${r.id}）`,
                value: r.id,
              }))
            "
          />
        </FormItem>
        <FormItem label="我希望沟通的事项" required>
          <Textarea v-model:value="intent" :maxlength="1000" />
        </FormItem>
        <Checkbox v-model:checked="consent">
          我自愿将本次意向分享给所选经办人，可随时更正或撤回。
        </Checkbox>
      </Modal>
      <Drawer
        :open="!!detail"
        :width="540"
        title="沟通记录"
        @close="detail = undefined"
      >
        <template v-if="detail">
          <p>
            {{ detail.employeeName }} → {{ detail.recipientName }}&#12288;{{
              names[detail.status]
            }}
          </p>
          <Alert
            v-if="detail.status === 'WITHDRAWN'"
            type="info"
            message="沟通已撤回，意向、行动及结案文字已清除。"
          />
          <template v-else>
            <FormItem v-if="self && editable" label="我的沟通意向">
              <Textarea v-model:value="intent" :maxlength="1000" /><Button
                class="mt-2"
                :loading="busy"
                @click="change('revise')"
              >
                保存更正
              </Button>
            </FormItem>
            <p v-else>沟通意向&#12288;{{ detail.intent }}</p>
            <template v-if="!self && editable">
              <FormItem label="双方约定的行动">
                <Textarea v-model:value="action" :maxlength="1000" />
              </FormItem>
              <FormItem label="复访日期">
                <DatePicker v-model:value="day" value-format="YYYY-MM-DD" />
              </FormItem>
              <Button :loading="busy" @click="change('follow')">
                登记行动与复访
              </Button>
            </template>
            <template v-else>
              <p v-if="detail.agreedAction">
                约定行动&#12288;{{ detail.agreedAction }}
              </p>
              <p v-if="detail.followUp">
                复访日期&#12288;{{ detail.followUp }}
              </p>
            </template>
            <FormItem v-if="editable" label="结案说明">
              <Textarea v-model:value="note" :maxlength="500" /><Popconfirm
                title="确认结束本次沟通？"
                @confirm="change('close')"
              >
                <Button :loading="busy" class="mt-2">结案</Button>
              </Popconfirm>
            </FormItem>
            <p v-if="detail.closedNote">
              结案说明&#12288;{{ detail.closedNote }}
            </p>
            <Popconfirm
              v-if="self"
              title="撤回后将清除意向和沟通文字，经办人将无法再读取。确定撤回？"
              @confirm="change('withdraw')"
            >
              <Button danger :loading="busy"> 撤回并清除文本 </Button>
            </Popconfirm>
          </template>
        </template>
      </Drawer>
    </div>
  </HrmWorkspace>
</template>
