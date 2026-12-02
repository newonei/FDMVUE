<script setup lang="ts">
import type { Item, Kind, Profile, Review, Self } from '#/api/fdmhrm/portfolio';

import { computed, onMounted, reactive, ref } from 'vue';

import { useAccess } from '@vben/access';

import {
  Alert,
  Button,
  Card,
  Divider,
  FormItem,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';

import {
  labels,
  myReviews,
  reviewQueue,
  saveItem,
  saveProfile,
  selfPortfolio,
  shareEvidence,
  statuses,
  submitItem,
  verifyItem,
  withdrawItem,
} from '#/api/fdmhrm/portfolio';

import ReviewEvidence from './ReviewEvidence.vue';
const props = defineProps<{ self: boolean }>();
const canReview = computed(
  () =>
    hasAccessByCodes(['fdmperformance:assessment:query']) ||
    hasAccessByCodes(['fdmperformance:hr']),
);
const { hasAccessByCodes } = useAccess();
const busy = ref(false);
const editing = ref(false);
const err = ref('');
const info = ref<Self>();
const queue = ref<Item[]>([]);
const reviewId = ref<number>();
const reviews = ref<Review[]>([]);
const details = reactive<Profile>({ revision: 0 });
const notes = reactive<Record<number, string>>({});
const profileAccess = computed(() => {
  const data = info.value;
  if (data?.profileAccess !== undefined) return data.profileAccess;
  return data?.currentJob.postId ? 'ASSIGNED' : 'UNAVAILABLE';
});
const canEditProfile = computed(
  () =>
    profileAccess.value === 'ASSIGNED' ||
    profileAccess.value === 'AWAITING_FIRST_POST',
);
const hasCurrentJob = computed(
  () => profileAccess.value === 'ASSIGNED' && !!info.value?.currentJob.postId,
);
const unavailableTarget = computed(
  () =>
    details.targetPostId !== null &&
    details.targetPostId !== undefined &&
    !info.value?.posts.some(
      (post) => String(post.id) === String(details.targetPostId),
    ),
);
const fresh = () =>
  globalThis.crypto?.randomUUID?.() ??
  `item-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const draft = reactive({
  id: undefined as number | undefined,
  revision: 0,
  requestKey: fresh(),
  kind: 'PROJECT' as Kind,
  title: '',
  description: '',
  archiveRef: '',
  validUntil: '',
});
async function load() {
  if (props.self) {
    const r = await selfPortfolio();
    info.value = r;
    Object.assign(
      details,
      {
        targetPostId: undefined,
        interest: undefined,
        minutesPerWeek: undefined,
      },
      r.profile,
    );
    if (canReview.value) reviews.value = await myReviews();
  } else queue.value = await reviewQueue();
}
async function run(fn: () => Promise<unknown>, reload = true) {
  if (busy.value) return;
  busy.value = true;
  err.value = '';
  try {
    await fn();
    if (reload) await load();
  } catch (error) {
    err.value = error instanceof Error ? error.message : '操作未完成，请重试';
  } finally {
    busy.value = false;
  }
}
onMounted(() => run(load, false));
function saveIntent() {
  if (!canEditProfile.value || unavailableTarget.value) return;
  void run(() => saveProfile({ ...details }));
}
function edit(item?: Item) {
  Object.assign(draft, {
    id: item?.id,
    revision: item?.revision ?? 0,
    requestKey: item?.requestKey ?? fresh(),
    kind: item?.kind ?? 'PROJECT',
    title: item?.title ?? '',
    description: item?.description ?? '',
    archiveRef: item?.archiveRef ?? '',
    validUntil: item?.validUntil ?? '',
  });
  editing.value = true;
}
function save() {
  if (
    !draft.title.trim() ||
    !draft.description.trim() ||
    !draft.archiveRef.trim()
  ) {
    message.warning('请填写名称、受控归档编号及本人说明');
    return;
  }
  void run(async () => {
    await saveItem({ ...draft, validUntil: draft.validUntil || undefined });
    editing.value = false;
  });
}
function submit(row: Item) {
  Modal.confirm({
    title: '将这版资料交给人才发展经办人核验？',
    content: '获授权的经办人可核对这条资料及受控档案编号。',
    onOk: () => run(() => submitItem(row.id, row.revision)),
  });
}
function erase(row: Item) {
  Modal.confirm({
    title: '撤回并清除此条自愿资料？',
    content: '与这条资料关联的面谈授权也将撤回。',
    onOk: () => run(() => withdrawItem(row.id, row.revision)),
  });
}
function check(row: Item, pass: boolean) {
  const note = notes[row.id]?.trim();
  if (!note) {
    message.warning('请记录查验依据或补证原因');
    return;
  }
  void run(() => verifyItem(row.id, row.revision, pass, note));
}
</script>
<template>
  <Alert v-if="err" :message="err" type="error" /><Button
    v-if="err"
    @click="run(load, false)"
  >
    重新读取
  </Button>
  <template v-if="self && info">
    <p>当前主岗 {{ info.currentJob.postName || '暂无有效任职' }}</p>
    <p v-if="profileAccess === 'AWAITING_FIRST_POST'">
      你可以在首次分岗前填写职业兴趣、每周可投入时间，以及希望发展的岗位。意向不写入正式任职。
    </p>
    <p v-else-if="!canEditProfile">
      当前任职状态需要人事核实，你可以查看已保存的发展意向。
    </p>
    <Space wrap>
      <FormItem label="意向岗位">
        <Select
          v-model:value="details.targetPostId"
          style="width: 200px"
          allow-clear
          :disabled="!canEditProfile || busy || !info.posts.length"
          placeholder="选择意向岗位（选填）"
          :options="info.posts.map((p) => ({ value: p.id, label: p.name }))"
        />
      </FormItem>
      <FormItem label="每周可投入分钟数">
        <InputNumber
          v-model:value="details.minutesPerWeek"
          :min="0"
          :max="10080"
          :disabled="!canEditProfile || busy"
          :precision="0"
        />
      </FormItem>
    </Space>
    <p v-if="canEditProfile && !info.posts.length">
      当前没有可选的意向岗位，仍可保存兴趣方向和每周可投入时间。
    </p>
    <p v-if="canEditProfile && unavailableTarget">
      已保存的意向岗位已不在当前可选范围内，请重新选择或清除后保存。
      <Button
        size="small"
        :disabled="busy"
        @click="details.targetPostId = undefined"
      >
        清除原意向岗位
      </Button>
    </p>
    <FormItem label="自愿填写的兴趣方向">
      <Textarea
        v-model:value="details.interest"
        :maxlength="240"
        :disabled="!canEditProfile || busy"
      />
    </FormItem>
    <Button
      :disabled="!canEditProfile || unavailableTarget"
      :loading="busy"
      @click="saveIntent"
    >
      保存本人发展画像
    </Button>
    <Divider orientation="left">项目、证书与作品</Divider><Button :disabled="!hasCurrentJob" @click="edit()">登记私人资料</Button>
    <p v-if="!info.items.length" class="my-3">尚未登记资料。</p>
    <Card
      v-for="r in info.items"
      :key="r.id"
      :title="`${r.title} · ${statuses[r.status]}`"
      size="small"
      class="my-2"
    >
      <p>
        {{ labels[r.kind] }} · V{{ r.revision }} · 内部归档 {{ r.archiveRef
        }}<span v-if="r.validUntil"> · 有效至 {{ r.validUntil }}</span>
      </p>
      <p>{{ r.description }}</p>
      <p v-if="r.verificationNote">核验意见&#12288;{{ r.verificationNote }}</p>
      <Space>
        <Button v-if="hasCurrentJob" @click="edit(r)">更正</Button><Button
          v-if="hasCurrentJob && ['PRIVATE', 'RETURNED'].includes(r.status)"
          @click="submit(r)"
        >
          授权独立核验
</Button><Button danger @click="erase(r)">撤回资料</Button>
      </Space>
    </Card>
    <Divider orientation="left">绩效面谈授权</Divider>
    <template v-if="canReview">
      <FormItem label="选择已创建的本人绩效面谈">
        <Select
          v-model:value="reviewId"
          allow-clear
          placeholder="选择周期与指定主管"
          :options="
            reviews.map((r) => ({
              value: r.id,
              label: `${r.batchName} · ${r.periodKey} · 主管 #${
                r.supervisorUserId
              }`,
            }))
          "
        />
</FormItem><ReviewEvidence
        v-if="reviewId"
        :review-id="reviewId"
        @changed="run(load, false)"
      />
    </template>
    <p v-if="!info.shares.length">暂无已登记的面谈授权。</p>
    <p
      v-for="g in info.shares"
      :key="`${g.reviewId}-${g.sourceKind}${g.sourceId}`"
    >
      面谈 #{{ g.reviewId }} ·
      {{ g.sourceKind === 'PORTFOLIO' ? '资料' : '成长复评' }} #{{
        g.sourceId
      }}
      · V{{ g.sourceRevision }}
      <Button
        size="small"
        :loading="busy"
        @click="
          run(async () => {
            await shareEvidence(
              g.reviewId,
              g.sourceKind,
              g.sourceId,
              g.sourceRevision,
              false,
            );
            reviewId = undefined;
          })
        "
      >
        撤回授权
      </Button>
    </p>
  </template>
  <template v-if="!self">
    <Button @click="run(load, false)">刷新待核验</Button>
    <p v-if="!queue.length" class="my-3">当前范围暂无本人主动送核的资料。</p>
    <Card
      v-for="r in queue"
      :key="r.id"
      :title="`${r.employeeName} · ${r.title}`"
      size="small"
      class="my-2"
    >
      <p>
        {{ labels[r.kind] }} · V{{ r.revision }} · {{ r.archiveRef
        }}<span v-if="r.validUntil"> · 有效至 {{ r.validUntil }}</span>
      </p>
      <p>{{ r.description }}</p>
      <FormItem label="核验依据或补证原因">
        <Textarea v-model:value="notes[r.id]" :maxlength="500" />
</FormItem><Space>
        <Button type="primary" :loading="busy" @click="check(r, true)">
          核验通过
</Button><Button :loading="busy" @click="check(r, false)"> 退回补证 </Button>
      </Space>
    </Card>
  </template>
  <Modal
    :open="editing"
    title="自愿登记或更正资料"
    @cancel="editing = false"
    @ok="save"
    :confirm-loading="busy"
  >
    <p v-if="draft.id">保存更正会撤回旧版的面谈授权，新版可由本人重新送核。</p>
    <FormItem label="类型">
      <Select
        v-model:value="draft.kind"
        :options="
          Object.entries(labels).map(([value, label]) => ({ value, label }))
        "
      />
    </FormItem>
    <FormItem label="名称">
      <Input v-model:value="draft.title" :maxlength="160" />
</FormItem><FormItem label="内部归档编号">
      <Input v-model:value="draft.archiveRef" :maxlength="80" />
    </FormItem>
    <FormItem label="本人说明">
      <Textarea v-model:value="draft.description" :maxlength="500" />
</FormItem><FormItem label="有效期（可选）">
      <Input type="date" v-model:value="draft.validUntil" />
    </FormItem>
  </Modal>
</template>
