<script setup lang="ts">
import type {
  Course,
  Detail,
  GrowthContext,
  GrowthDraft,
  Plan,
  Step,
} from '#/api/fdmhrm/growth';
import type { PersonalCourseRecommendation } from '#/api/fdmhrm/learning-recommendation';

import { computed, onMounted, onScopeDispose, reactive, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  DatePicker,
  Drawer,
  Empty,
  Form,
  FormItem,
  Input,
  message,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Textarea,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  getGrowthContext,
  getPlan,
  getPlans,
  getSuggestion,
  signReview,
  startPlan,
  submitWork,
  suggestCourses,
  swapCourse,
} from '#/api/fdmhrm/growth';
import {
  adoptCourse,
  openCourseRecommendation,
} from '#/api/fdmhrm/learning-recommendation';

import CourseRecommendations from './CourseRecommendations.vue';
import DevelopmentIntent from './DevelopmentIntent.vue';
import PracticeStart from './PracticeStart.vue';
import PreferenceCourses from './PreferenceCourses.vue';
import ResourceMatches from './ResourceMatches.vue';

const props = defineProps<{
  canReadPerformance?: boolean;
  manage?: boolean;
  self: boolean;
}>();
const stateNames = {
  ACTIVE: '学习中',
  SUBMITTED: '待复评',
  COMPLETED: '已通过',
};
const evidenceNames: Record<string, string> = {
  COURSE_SWAP: '员工换课',
  SUBMIT: '实践提交',
  REVIEW_PASS: '复评通过',
  REVIEW_RETRY: '需补充实践',
};
const applicationNames: Record<string, string> = {
  APPLIED: '待甄选',
  SELECTED: '已入选',
  PLACED: '已开始',
  DECLINED: '未入选',
  WITHDRAWN: '已撤回',
};
const statuses = Object.entries(stateNames).map(([value, label]) => ({
  value,
  label,
}));
const context = ref<GrowthContext>();
const list = ref<Plan[]>([]);
const total = ref(0);
const page = ref(1);
const keyword = ref('');
const status = ref<string>();
const detail = ref<Detail>();
const edit = ref(false);
const chosenRecommendation = ref<PersonalCourseRecommendation>();
const inboxRevision = ref(0);
const recommendationError = ref('');
const busy = ref(false);
const loading = ref(false);
const failed = ref(false);
const loadError = ref(false);
const picker = ref<number>();
const newCourse = ref<number>();
const text = ref('');
const feedbackOutcome = ref<'PASS' | 'RETRY'>('PASS');
const suggestion = ref<GrowthDraft>();
const suggestionId = ref<number>();
const suggesting = ref(false);
const draft = reactive({
  targetPostId: undefined as number | undefined,
  goal: '',
  interest: '',
  dueDate: '',
  reviewId: undefined as number | undefined,
  courseIds: [] as number[],
});
function requestKey() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
    n.toString(16).padStart(8, '0'),
  ).join('');
}
let openSequence = 0;
let startKey = requestKey();
let aiKey = requestKey();
let serial = 0;
let contextRequest = 0;
const targets = computed(() => {
  const posts = new Map<number, string>();
  for (const c of context.value?.courses ?? [])
    posts.set(c.postId, c.postName || `岗位 ${c.postId}`);
  return Array.from(posts, ([value, label]) => ({ value, label }));
});
function courseLabel(c: Course) {
  return `${c.title} · ${c.skill} L${c.targetLevel} · ${c.minutes}分钟`;
}
const courseOptions = computed(() =>
  (context.value?.courses ?? []).map((c) => ({
    value: c.id,
    label: `${c.postName || `岗位 ${c.postId}`} · ${courseLabel(c)}`,
  })),
);
const missingTargetCourse = computed(
  () =>
    draft.courseIds.length > 0 &&
    !!draft.targetPostId &&
    !context.value?.courses.some(
      (course) =>
        course.postId === draft.targetPostId &&
        draft.courseIds.includes(course.id),
    ),
);
const reviewOptions = computed(() =>
  (context.value?.reviews ?? []).map((r) => ({
    value: r.id,
    label: `${r.employeeConfirmedTime.slice(0, 10)} · ${r.improvementPlan}`,
  })),
);
const swapOptions = computed(() => {
  const step = detail.value?.steps.find((s) => s.id === picker.value);
  return (context.value?.courses ?? [])
    .filter(
      (c) =>
        c.standardId === step?.standardId &&
        !detail.value?.steps.some((s) => s.courseId === c.id),
    )
    .map((c) => ({ value: c.id, label: courseLabel(c) }));
});
watch(
  () => [edit.value, draft.targetPostId, draft.reviewId, draft.interest],
  () => {
    aiKey = requestKey();
    suggestion.value = undefined;
    suggestionId.value = undefined;
    suggesting.value = false;
  },
  { flush: 'sync' },
);
watch(
  () => props.canReadPerformance,
  (allowed) => {
    if (!allowed && chosenRecommendation.value) draft.reviewId = undefined;
  },
);
watch(draft, () => {
  startKey = requestKey();
});
async function reload() {
  const ticket = ++serial;
  loading.value = true;
  failed.value = false;
  try {
    const r = await getPlans(
      props.self,
      page.value,
      keyword.value,
      status.value,
    );
    if (ticket === serial) {
      list.value = r.list;
      total.value = r.total;
    }
  } catch {
    if (ticket === serial) {
      failed.value = true;
      list.value = [];
      total.value = 0;
    }
  } finally {
    if (ticket === serial) loading.value = false;
  }
}
async function refreshContext() {
  if (!props.self) return;
  const request = ++contextRequest;
  try {
    const data = await getGrowthContext();
    if (request !== contextRequest) return;
    context.value = data;
    loadError.value = false;
    return data;
  } catch {
    if (request !== contextRequest) return;
    loadError.value = true;
    context.value = undefined;
  }
}
onScopeDispose(() => {
  ++contextRequest;
  ++serial;
  aiKey = '';
  openSequence++;
});
onMounted(() => {
  void reload();
  void refreshContext();
});
function search() {
  page.value = 1;
  void reload();
}
async function openPlan(id: number) {
  detail.value = await getPlan(id, props.self);
  text.value = '';
  picker.value = undefined;
}
async function begin(recommendation?: PersonalCourseRecommendation) {
  const sequence = ++openSequence;
  recommendationError.value = '';
  let confirmed: PersonalCourseRecommendation | undefined;
  try {
    if (recommendation)
      confirmed = await openCourseRecommendation(recommendation);
  } catch (error) {
    if (sequence === openSequence) {
      recommendationError.value =
        error instanceof Error ? error.message : '课程建议已变化，请刷新';
      inboxRevision.value++;
    }
    return;
  }
  if (sequence !== openSequence) return;
  const current = await refreshContext();
  if (!current || sequence !== openSequence) return;
  if (
    confirmed &&
    !current.courses.some(
      (course) =>
        course.id === confirmed.courseId && course.postId === confirmed.postId,
    )
  ) {
    recommendationError.value = '课程已不在本人范围，请刷新';
    inboxRevision.value++;
    return;
  }
  chosenRecommendation.value = confirmed;
  Object.assign(draft, {
    targetPostId: (() => {
      if (confirmed) {
        return confirmed.postId;
      }
      if (targets.value.some((t) => t.value === current.postId)) {
        return current.postId;
      }
      return targets.value[0]?.value;
    })(),
    goal: '',
    interest: '',
    dueDate: dayjs().add(30, 'day').format('YYYY-MM-DD'),
    reviewId: undefined,
    courseIds: confirmed ? [confirmed.courseId] : [],
  });
  startKey = requestKey();
  aiKey = requestKey();
  suggestion.value = undefined;
  suggestionId.value = undefined;
  edit.value = true;
}
function addConfirmedCourse(id: number) {
  if (
    !context.value?.courses.some((c) => c.id === id) ||
    draft.courseIds.includes(id)
  )
    return;
  if (draft.courseIds.length >= 8) {
    message.warning('每份计划最多包含 8 门课程');
    return;
  }
  draft.courseIds = [...draft.courseIds, id];
}
function useSuggestedCourses() {
  if (!suggestion.value) return;
  const recommended = chosenRecommendation.value;
  draft.courseIds = recommended
    ? [...new Set([recommended.courseId, ...suggestion.value.courseIds])].slice(
        0,
        8,
      )
    : [...suggestion.value.courseIds];
}
async function recommend() {
  if (
    !edit.value ||
    !draft.targetPostId ||
    draft.interest.length > 200 ||
    busy.value ||
    suggesting.value
  )
    return;
  const key = aiKey;
  suggesting.value = true;
  try {
    const id =
      suggestionId.value ??
      (await suggestCourses(
        draft.targetPostId,
        draft.interest,
        draft.reviewId,
        key,
      ));
    if (key !== aiKey) return;
    suggestionId.value = id;
    const next = await getSuggestion(id);
    if (key === aiKey) suggestion.value = next;
  } catch {
    if (key === aiKey)
      suggestion.value = {
        status: 'MANUAL',
        observations: [],
        actions: [],
        courseIds: [],
      };
  } finally {
    if (key === aiKey) suggesting.value = false;
  }
}
async function save() {
  if (busy.value || draft.interest.length > 200 || missingTargetCourse.value)
    return;
  if (
    chosenRecommendation.value &&
    !draft.courseIds.includes(chosenRecommendation.value.courseId)
  ) {
    message.warning('请保留带入的推荐课程');
    return;
  }
  if (
    !draft.targetPostId ||
    !draft.goal.trim() ||
    !draft.dueDate ||
    draft.courseIds.length === 0
  ) {
    message.warning('请填写目标岗位、成长目标、课程和复评日');
    return;
  }
  if (draft.courseIds.length > 8) {
    message.warning('每份计划最多包含 8 门课程');
    return;
  }
  busy.value = true;
  try {
    const input = {
      ...draft,
      targetPostId: draft.targetPostId,
      requestId: startKey,
    };
    if (chosenRecommendation.value) {
      try {
        await adoptCourse(chosenRecommendation.value, input);
      } catch (error) {
        recommendationError.value =
          error instanceof Error ? error.message : '采纳未完成，请核实当前建议';
        return;
      } finally {
        inboxRevision.value++;
      }
    } else {
      await startPlan(input);
    }
    edit.value = false;
    await reload();
    message.success('计划已建立');
  } finally {
    busy.value = false;
  }
}
function chooseSwap(step: Step) {
  picker.value = step.id;
  newCourse.value = undefined;
}
async function changeCourse() {
  if (!detail.value || !picker.value || !newCourse.value) return;
  busy.value = true;
  try {
    await swapCourse(detail.value.id, picker.value, newCourse.value);
    await openPlan(detail.value.id);
    message.success('已更新课程');
  } finally {
    busy.value = false;
  }
}
async function finish() {
  if (!detail.value || !text.value.trim()) {
    message.warning(props.self ? '请填写实践结果和证据' : '请填写复评依据');
    return;
  }
  busy.value = true;
  try {
    await (props.self
      ? submitWork(detail.value.id, text.value)
      : signReview(
          detail.value.id,
          feedbackOutcome.value === 'PASS',
          text.value,
        ));
    await openPlan(detail.value.id);
    await reload();
    message.success('已保存');
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <CourseRecommendations
    v-if="self"
    :revision="inboxRevision"
    :can-read-performance="canReadPerformance"
    @choose="begin"
    @plan="openPlan"
  />
  <Alert
    v-if="self && recommendationError"
    :message="recommendationError"
    type="warning"
  />
  <Space wrap class="mb-4">
    <template v-if="!self">
      <Input
        v-model:value="keyword"
        placeholder="员工姓名或发展目标"
        allow-clear
        @press-enter="search"
      />
      <Select
        v-model:value="status"
        placeholder="计划状态"
        style="width: 150px"
        :options="statuses"
        allow-clear
        @change="search"
      />
      <Button @click="search">查询</Button>
    </template>
    <template v-else>
      <Button type="primary" @click="begin()">制定成长计划</Button>
      <PracticeStart
        :reviews="context?.reviews"
        @saved="
          (id) => {
            reload();
            openPlan(id);
          }
        "
      />
    </template>
    <Button @click="reload">刷新</Button>
  </Space>
  <Alert
    v-if="self && context && !context.courses.length"
    class="mb-3"
    type="info"
    message="当前公司和部门尚无已发布课程。可制定岗位观察计划，或选择已有名额的导师和实践机会。"
  />
  <Alert
    v-if="loadError"
    class="mb-3"
    type="warning"
    message="无法读取本人发展资料，请核对账号绑定及生效主岗。"
    show-icon
  />
  <Alert
    v-if="failed"
    class="mb-3"
    type="error"
    message="成长计划暂时无法读取，请刷新重试。"
    show-icon
  />
  <Table
    :data-source="list"
    :loading="loading"
    row-key="id"
    :pagination="{ current: page, total, pageSize: 15, showSizeChanger: false }"
    :columns="[
      { title: '员工', dataIndex: 'employeeName' },
      { title: '发展目标', dataIndex: 'goal' },
      { title: '复评日', dataIndex: 'dueDate' },
      { title: '状态', key: 'state' },
      { title: '操作', key: 'action' },
    ]"
    @change="
      (p) => {
        page = p.current || 1;
        reload();
      }
    "
  >
    <template #bodyCell="{ column, record }">
      <Tag v-if="column.key === 'state'">
        {{ stateNames[(record as Plan).status] }}
      </Tag>
      <Button
        v-else-if="column.key === 'action'"
        type="link"
        @click="openPlan(record.id)"
      >
        查看计划
      </Button>
    </template>
  </Table>
  <Modal
    :open="edit"
    title="制定成长计划"
    :width="640"
    :confirm-loading="busy"
    :ok-button-props="{
      disabled: draft.interest.length > 200 || missingTargetCourse,
    }"
    @cancel="edit = false"
    @ok="save"
    ok-text="确认计划"
  >
    <Form layout="vertical" class="mt-3">
      <Alert
        v-if="chosenRecommendation"
        class="mb-2"
        type="info"
        :message="`已带入本人确认的站内匹配课程「${chosenRecommendation.title}」。可继续选课，或主动获取模型建议。`"
      />
      <Alert
        v-if="recommendationError"
        :message="recommendationError"
        type="warning"
      />
      <DevelopmentIntent
        v-if="edit"
        :fixed-post="!!chosenRecommendation"
        :intent="context?.developmentIntent"
        :posts="targets"
        resource="课程"
        @post="draft.targetPostId = $event"
        @interest="draft.interest = $event"
      />
      <FormItem label="目标岗位" required>
        <Select
          v-model:value="draft.targetPostId"
          :options="targets"
          :disabled="!!chosenRecommendation"
          placeholder="从已发布岗位课程中选择"
        />
      </FormItem>
      <FormItem
        v-if="!chosenRecommendation || canReadPerformance"
        label="关联本人已确认的绩效复盘"
      >
        <Select
          v-model:value="draft.reviewId"
          :options="reviewOptions"
          allow-clear
          placeholder="选填，选择后复盘改进内容授权本计划复评人查看"
        />
      </FormItem>
      <FormItem label="希望达成的能力或实践目标" required>
        <Textarea v-model:value="draft.goal" :maxlength="500" />
      </FormItem>
      <FormItem label="本人学习兴趣">
        <Input
          v-model:value="draft.interest"
          :maxlength="200"
          placeholder="例如：活动利润归因、库存分析"
        />
        <p v-if="draft.interest.length > 200" role="status">
          本次计划可使用 200 字，请先精简带入的兴趣。个人档案保留全文。
        </p>
      </FormItem>
      <FormItem label="复评日期" required>
        <DatePicker v-model:value="draft.dueDate" value-format="YYYY-MM-DD" />
      </FormItem>
      <Space wrap class="mb-2">
        <Button
          :disabled="!draft.targetPostId || draft.interest.length > 200 || busy"
          :loading="suggesting"
          @click="recommend"
        >
          {{
            suggestion?.status === 'PENDING' ? '刷新模型结果' : '获取课程建议'
          }}
        </Button>
        <Button
          v-if="
            suggestion?.status === 'SUCCEEDED' && suggestion.courseIds.length
          "
          @click="useSuggestedCourses"
        >
          采用建议课程
        </Button>
      </Space>
      <Alert
        v-if="suggestion"
        class="mb-2"
        :type="suggestion.status === 'SUCCEEDED' ? 'success' : 'info'"
        :message="
          suggestion.status === 'SUCCEEDED'
            ? '课程建议已生成，可自主调整。'
            : suggestion.status === 'PENDING'
              ? '模型分析中，可刷新结果或手动选课。'
              : '当前建议不可用，可手动选择课程。'
        "
      />
      <ul v-if="suggestion?.status === 'SUCCEEDED'" class="mb-3 pl-4">
        <li v-for="id in suggestion.courseIds" :key="id">
          {{ courseOptions.find((c) => c.value === id)?.label }}
        </li>
        <li
          v-for="line in [...suggestion.observations, ...suggestion.actions]"
          :key="line"
        >
          {{ line }}
        </li>
      </ul>
      <PreferenceCourses
        v-if="edit && draft.targetPostId"
        :post-id="draft.targetPostId"
        @choose="addConfirmedCourse"
      />
      <FormItem label="按学习顺序选择课程（最多 8 项）" required>
        <Select
          v-model:value="draft.courseIds"
          mode="multiple"
          :options="
            courseOptions.map((o) => ({
              ...o,
              disabled: chosenRecommendation?.courseId === o.value,
            }))
          "
          option-filter-prop="label"
        />
        <p v-if="missingTargetCourse" role="status">
          请至少选择一门目标岗位的课程，其他岗位的课程可以保留。
        </p>
      </FormItem>
    </Form>
  </Modal>
  <Drawer
    :open="!!detail"
    :title="detail?.goal"
    :width="610"
    @close="detail = undefined"
  >
    <template v-if="detail">
      <div class="mb-3">
        {{ detail.employeeName }} · {{ stateNames[detail.status] }} · 复评日
        {{ detail.dueDate }}
      </div>
      <Alert
        v-if="detail.reviewId"
        class="mb-3"
        type="info"
        :message="`来源复盘 #${detail.reviewId}`"
        :description="detail.reviewSnapshot"
      />
      <Card
        v-if="detail.practiceStart"
        class="mb-3"
        size="small"
        :title="detail.practiceStart.title"
      >
        <p>{{ detail.practiceStart.practice }}</p>
        <p>验收标准&#12288;{{ detail.practiceStart.criterion }}</p>
        <p v-if="detail.practiceStart.reviewerId">
          观察负责人&#12288;{{ detail.practiceStart.reviewerName }} #{{
            detail.practiceStart.reviewerId
          }}
        </p>
        <template v-if="detail.practiceStart.applicationId">
          <p>
            岗位机会 #{{ detail.practiceStart.opportunityId }} · 名额版本
            {{ detail.practiceStart.capacityRevision }} · 每周
            {{ detail.practiceStart.weeklyMinutes }} 分钟
          </p>
          <p>
            原报名 #{{ detail.practiceStart.applicationId }} ·
            {{
              applicationNames[detail.practiceStart.applicationStatus ?? ''] ||
              '待核对'
            }}
          </p>
        </template>
      </Card>
      <ResourceMatches
        v-if="self"
        :plan-id="detail.id"
        :active="detail.status === 'ACTIVE'"
      />
      <div v-if="detail.interest" class="mb-3">
        学习兴趣&#12288;{{ detail.interest }}
      </div>
      <Card
        v-for="step in detail.steps"
        :key="step.id"
        :title="`${step.seqNo}. ${step.title}`"
        size="small"
        class="mb-3"
      >
        <div>
          {{ step.skill }} L{{ step.targetLevel
          }}<span v-if="step.courseId"> · {{ step.minutes }} 分钟</span>
        </div>
        <div>实践要求&#12288;{{ step.practice }}</div>
        <div>复评依据&#12288;{{ step.criterion }}</div>
        <div v-if="step.resource">学习材料&#12288;{{ step.resource }}</div>
        <Button
          v-if="self && detail.status === 'ACTIVE' && step.courseId"
          type="link"
          @click="chooseSwap(step)"
        >
          更换同一能力标准的课程
        </Button>
        <Space v-if="picker === step.id" wrap>
          <Select
            v-model:value="newCourse"
            :options="swapOptions"
            style="min-width: 230px"
            placeholder="选择替代课程"
          />
          <Button :disabled="!newCourse" :loading="busy" @click="changeCourse">
            确认换课
          </Button>
        </Space>
      </Card>
      <h3 class="mb-2 font-semibold">实践与复评记录</h3>
      <Empty v-if="!detail.evidence.length" description="尚无实践与复评记录" />
      <div v-for="e in detail.evidence" :key="e.id" class="mb-3">
        <strong>{{ evidenceNames[e.kind] || e.kind }}</strong> ·
        {{ e.createTime }}
        <div>{{ e.remark }}</div>
      </div>
      <template
        v-if="
          (self &&
            detail.status === 'ACTIVE' &&
            (!detail.practiceStart?.applicationId ||
              ['SELECTED', 'PLACED'].includes(
                detail.practiceStart.applicationStatus ?? '',
              ))) ||
          (!self &&
            manage &&
            detail.status === 'SUBMITTED' &&
            (!detail.practiceStart?.reviewerId || detail.designatedReviewer))
        "
      >
        <Textarea
          v-model:value="text"
          :maxlength="1000"
          :placeholder="
            self
              ? '填写实践结果及可核对的工作样例'
              : '记录本次复评的结论与可核对依据'
          "
        />
        <Space class="mt-2" wrap>
          <Select
            v-if="!self"
            v-model:value="feedbackOutcome"
            :options="[
              { label: '达标通过', value: 'PASS' },
              { label: '补充实践后重评', value: 'RETRY' },
            ]"
            style="width: 180px"
          />
          <Button type="primary" :loading="busy" @click="finish">
            {{ self ? '提交复评' : '保存复评意见' }}
          </Button>
        </Space>
      </template>
    </template>
  </Drawer>
</template>
