<script setup lang="ts">
import type { GroupProposal, GroupRule } from '#/api/fdmhrm/attendance-groups';
import type { HrmOption } from '#/api/fdmhrm/directory';

import { computed, onScopeDispose, reactive, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  FormItem,
  Input,
  Select,
  Space,
} from 'ant-design-vue';

import {
  attendanceGroupRules,
  proposeAttendanceGroup,
  reviewAttendanceGroup,
} from '#/api/fdmhrm/attendance-groups';

import GroupMatch from './GroupMatch.vue';
const props = defineProps<{
  companyId: number;
  deptId: number;
  manage: boolean;
  posts: HrmOption[];
}>();
const emit = defineEmits<{ close: [] }>();
const activeReview = ref<number>();
const asOf = ref('');
const busy = ref(false);
const editing = ref(false);
const errorMessage = ref('');
const post = ref<number>();
const ready = ref(false);
const reviewNote = ref('');
const rules = ref<GroupRule[]>([]);
const initial = () => ({
  useDefault: false,
  date: '',
  code: '',
  name: '',
  days: [] as number[],
  start: '',
  end: '',
  breakStart: '',
  breakEnd: '',
  basis: '',
});
const form = reactive(initial());
const status = { PENDING: '待核准', APPROVED: '已核准', REJECTED: '已退回' };
const week = ['一', '二', '三', '四', '五', '六', '日'];
const visible = computed(() =>
  rules.value.filter((r) => !post.value || r.postId === post.value),
);
const latest = computed(() =>
  Math.max(
    0,
    ...rules.value.filter((r) => r.postId === post.value).map((r) => r.version),
  ),
);
function postName(id: number) {
  return props.posts.find((p) => p.id === id)?.name || `#${id}`;
}
let anchor = '';
let refresh = 0;
let requestId = '';
function message(e: unknown) {
  return e instanceof Error ? e.message : '办理失败，请重新核对。';
}
async function load() {
  const seq = ++refresh;
  rules.value = [];
  ready.value = false;
  errorMessage.value = '';
  try {
    const rows = await attendanceGroupRules(props.companyId, props.deptId);
    if (seq === refresh) {
      rules.value = rows;
      ready.value = true;
    }
  } catch (error) {
    if (seq === refresh) errorMessage.value = message(error);
  }
}
watch(
  () => [props.companyId, props.deptId],
  () => {
    post.value = undefined;
    activeReview.value = undefined;
    editing.value = false;
    void load();
  },
  { immediate: true },
);
watch(post, () => {
  editing.value = false;
  activeReview.value = undefined;
  reviewNote.value = '';
});
onScopeDispose(() => {
  ++refresh;
});
function start() {
  Object.assign(form, initial());
  editing.value = true;
  errorMessage.value = '';
}
async function propose() {
  if (!props.manage || !post.value || busy.value || !ready.value) return;
  if (!form.date || !form.basis.trim()) {
    errorMessage.value = '请填写生效日期和批准依据。';
    return;
  }
  if (
    !form.useDefault &&
    (!form.code.trim() ||
      !form.name.trim() ||
      form.days.length === 0 ||
      !form.start ||
      !form.end ||
      !!form.breakStart !== !!form.breakEnd)
  ) {
    errorMessage.value =
      '请填写组编码、名称、出勤日和班次时间。设置休息时段时须填写完整起止时间。';
    return;
  }
  const data: Omit<GroupProposal, 'requestId'> = {
    companyId: props.companyId,
    deptId: props.deptId,
    postId: post.value,
    effectiveFrom: form.date,
    basis: form.basis.trim(),
    expectedVersion: latest.value,
    useDefault: form.useDefault,
    ...(form.useDefault
      ? {}
      : {
          groupCode: form.code.trim(),
          groupName: form.name.trim(),
          weekdays: form.days,
          shiftStart: form.start,
          shiftEnd: form.end,
          breakStart: form.breakStart || undefined,
          breakEnd: form.breakEnd || undefined,
        }),
  };
  const fingerprint = JSON.stringify(data);
  if (anchor !== fingerprint) {
    anchor = fingerprint;
    requestId = buildUUID();
  }
  busy.value = true;
  errorMessage.value = '';
  try {
    await proposeAttendanceGroup({ ...data, requestId });
    editing.value = false;
    await load();
  } catch (error) {
    errorMessage.value = message(error);
  } finally {
    busy.value = false;
  }
}
async function review(id: number, approve: boolean) {
  if (!props.manage || busy.value) return;
  if (!reviewNote.value.trim()) {
    errorMessage.value = '请填写核准或退回意见。';
    return;
  }
  busy.value = true;
  errorMessage.value = '';
  try {
    await reviewAttendanceGroup(id, approve, reviewNote.value.trim());
    activeReview.value = undefined;
    await load();
  } catch (error) {
    errorMessage.value = message(error);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Drawer
    open
    title="岗位考勤组"
    :width="640"
    :closable="!busy"
    :mask-closable="!busy"
    @close="emit('close')"
  >
    <Space wrap>
      <Select
        v-model:value="post"
        allow-clear
        show-search
        option-filter-prop="label"
        style="min-width: 180px"
        :disabled="busy"
        placeholder="选择岗位"
        :options="posts.map((p) => ({ value: p.id, label: p.name }))"
      />
      <Button :disabled="busy" @click="load">刷新规则</Button>
      <Button v-if="manage" :disabled="!post || !ready || busy" @click="start">
        提报岗位考勤组
      </Button>
    </Space>
    <Alert
      v-if="errorMessage"
      class="my-2"
      type="warning"
      :message="errorMessage"
    />
    <template v-if="post">
      <FormItem label="按生效日查询">
        <Input v-model:value="asOf" type="date" />
</FormItem><GroupMatch
        v-if="asOf"
        :company-id="companyId"
        :dept-id="deptId"
        :post-id="post"
        :date="asOf"
      />
    </template>
    <div v-if="editing && manage" class="my-4">
      <FormItem label="生效日">
        <Input v-model:value="form.date" type="date" />
      </FormItem>
      <Checkbox v-model:checked="form.useDefault">
        从生效日起恢复部门考勤月模板
      </Checkbox>
      <template v-if="!form.useDefault">
        <FormItem label="考勤组编码">
          <Input v-model:value="form.code" placeholder="例如 NIGHT" />
        </FormItem>
        <FormItem label="考勤组名称">
          <Input v-model:value="form.name" placeholder="例如 夜班组" />
        </FormItem>
        <FormItem label="每周出勤日">
          <Select
            v-model:value="form.days"
            mode="multiple"
            :options="week.map((w, i) => ({ value: i + 1, label: `周${w}` }))"
          />
        </FormItem>
        <Space>
          <FormItem label="上班">
            <Input v-model:value="form.start" type="time" />
</FormItem><FormItem label="下班">
            <Input v-model:value="form.end" type="time" />
          </FormItem>
        </Space>
        <Space>
          <FormItem label="休息开始（选填）">
            <Input v-model:value="form.breakStart" type="time" />
</FormItem><FormItem label="休息结束">
            <Input v-model:value="form.breakEnd" type="time" />
          </FormItem>
        </Space>
      </template>
      <FormItem label="制度或批准依据">
        <Input v-model:value="form.basis" />
      </FormItem>
      <Button type="primary" :loading="busy" @click="propose">提交复核</Button>
    </div>
    <p v-if="ready && !visible.length" class="my-3">
      当前范围尚无岗位考勤组规则。
    </p>
    <article v-for="r in visible" :key="r.id" class="my-4 border-b pb-3">
      <strong>{{ postName(r.postId) }} ·
        {{ r.useDefault ? '恢复部门月模板' : r.groupName }} · 第
        {{ r.version }} 版</strong>
      <p>{{ status[r.status] }} · {{ r.effectiveFrom }} 生效 · {{ r.basis }}</p>
      <p v-if="!r.useDefault">
        {{ r.groupCode }} ·
        {{ (r.weekdays || []).map((n) => `周${week[n - 1]}`).join('、') }} ·
        {{ r.shiftStart }}–{{ r.shiftEnd
        }}<span v-if="r.breakStart">
          · 休息 {{ r.breakStart }}–{{ r.breakEnd }}</span>
      </p>
      <p v-if="r.reviewNote">复核意见 {{ r.reviewNote }}</p>
      <Button
        v-if="manage && r.status === 'PENDING' && activeReview !== r.id"
        size="small"
        @click="
          activeReview = r.id;
          reviewNote = '';
        "
      >
        复核规则
      </Button>
      <template v-if="manage && activeReview === r.id">
        <FormItem label="复核意见">
          <Input v-model:value="reviewNote" />
</FormItem><Space>
          <Button :loading="busy" @click="review(r.id, true)">核准</Button><Button :disabled="busy" @click="review(r.id, false)"> 退回 </Button>
        </Space>
      </template>
    </article>
  </Drawer>
</template>
