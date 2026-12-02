<script setup lang="ts">
import type {
  ProbationAssessment,
  ProbationClass,
  ProbationPostHandoff,
} from '#/api/fdmhrm/probation-post';

import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { useAccess } from '@vben/access';

import { Alert, Button, Pagination, Spin } from 'ant-design-vue';

import { getProbationPostHandoff } from '#/api/fdmhrm/probation-post';

const props = defineProps<{ caseId: number; postName?: string }>();
const router = useRouter();
const { hasAccessByCodes } = useAccess();
const busy = ref(false);
const loadError = ref('');
const info = ref<ProbationPostHandoff>();
const classPage = ref(1);
const coursePage = ref(1);
const instancePage = ref(1);
const pageSize = 8;
const instanceRoute = 'FdmPerformanceInstanceDetail';
const learningRoute = 'FdmHrmGrowth';
const canReadCase = computed(() =>
  hasAccessByCodes(['fdmhrm:lifecycle:query']),
);
const canReadLearning = computed(() =>
  hasAccessByCodes(['fdmhrm:growth:query']),
);
const canReadPerformance = computed(() =>
  hasAccessByCodes(['fdmperformance:assessment:query']),
);
const canStudy = computed(() => hasAccessByCodes(['fdmhrm:growth:self']));
const mine = computed(
  () =>
    info.value?.canOpenMyLearning === true &&
    canStudy.value &&
    router?.hasRoute?.(learningRoute),
);
const canNavigateInstance = computed(() => !!router?.hasRoute?.(instanceRoute));
let version = 0;
const classRequirements: Record<ProbationClass['requirement'], string> = {
  REQUIRED: '岗位必修',
  ELECTIVE: '岗位选修',
  UNKNOWN: '要求待核验',
};
const enrollmentStates: Record<ProbationClass['enrollmentStatus'], string> = {
  NO_RECORD: '暂无该员工的报名记录',
  BOOKED: '已报名',
  WITHDRAWN: '已撤销报名',
  ATTENDED: '已签到',
  PASSED: '已通过',
  FAILED: '未通过',
  UNVERIFIED: '学习记录待核验',
};
const assessmentStates: Record<ProbationAssessment['status'], string> = {
  RUNNING: '进行中',
  COMPLETED: '已完成',
};
function visible<T>(rows: T[], page: number) {
  return rows.slice((page - 1) * pageSize, page * pageSize);
}
async function load() {
  const token = ++version;
  const id = props.caseId;
  info.value = undefined;
  busy.value = true;
  loadError.value = '';
  coursePage.value = 1;
  classPage.value = 1;
  instancePage.value = 1;
  if (!canReadCase.value) {
    busy.value = false;
    loadError.value = '当前账号没有查阅试用单的权限';
    return;
  }
  try {
    const row = await getProbationPostHandoff(id);
    if (token !== version) return;
    if (row.caseId !== id) throw new Error('返回的试用单已变化，请刷新后核对');
    const learningStatus = canReadLearning.value
      ? row.learningStatus
      : 'NO_PERMISSION';
    const performanceStatus = canReadPerformance.value
      ? row.performanceStatus
      : 'NO_PERMISSION';
    info.value = {
      ...row,
      learningStatus,
      performanceStatus,
      canOpenMyLearning: canStudy.value && row.canOpenMyLearning,
      courses: learningStatus === 'AVAILABLE' ? row.courses : [],
      classes: learningStatus === 'AVAILABLE' ? row.classes : [],
      assessments: performanceStatus === 'AVAILABLE' ? row.assessments : [],
    };
  } catch (error) {
    if (token === version)
      loadError.value =
        error instanceof Error ? error.message : '试用岗位交接资料读取失败';
  } finally {
    if (token === version) busy.value = false;
  }
}
watch(
  [
    () => props.caseId,
    canReadCase,
    canReadLearning,
    canReadPerformance,
    canStudy,
  ],
  load,
  { immediate: true, flush: 'sync' },
);
onBeforeUnmount(() => {
  version++;
});
function goLearning() {
  if (mine.value)
    void router.push({ name: learningRoute, query: { tab: 'learning-self' } });
}
function canOpenInstance(a: ProbationAssessment) {
  return (
    canNavigateInstance.value &&
    Number.isSafeInteger(a.batchId) &&
    a.batchId > 0 &&
    Number.isSafeInteger(a.instanceId) &&
    a.instanceId > 0
  );
}
function goInstance(a: ProbationAssessment) {
  if (info.value?.performanceStatus === 'AVAILABLE' && canOpenInstance(a))
    void router.push({
      name: instanceRoute,
      params: { batchId: String(a.batchId), instanceId: String(a.instanceId) },
    });
}
</script>
<template>
  <section class="my-4 border-y py-3">
    <div class="mb-2 flex items-center justify-between gap-2">
      <h3 class="m-0 font-semibold">试用岗位课程与绩效</h3>
      <Button size="small" :loading="busy" @click="load">刷新交接资料</Button>
    </div>
    <Spin v-if="busy" /><Alert
      v-else-if="loadError"
      type="warning"
      :message="loadError"
      show-icon
    >
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>
    <template v-else-if="info">
      <p>
        {{ postName || '岗位' }} #{{ info.postId }} · 试用期
        {{ info.startDate }} 至 {{ info.dueDate }}
      </p>
      <div class="flex items-center justify-between">
        <h4 class="m-0">岗位课程与学习记录</h4>
        <Button v-if="mine" size="small" @click="goLearning">
          进入我的学习班
        </Button>
      </div>
      <p v-if="info.learningStatus === 'NO_PERMISSION'">
        当前账号没有查阅该员工岗位课程与学习记录的权限。
      </p>
      <p v-else-if="info.learningStatus === 'NO_SOURCE'">
        该岗位暂无可核对的课程或试用期班次资料。
      </p>
      <template v-else-if="info.learningStatus === 'AVAILABLE'">
        <p class="mt-2 mb-1 font-medium">当前已发布的岗位课程</p>
        <ul v-if="info.courses.length" class="pl-5">
          <li v-for="c in visible(info.courses, coursePage)" :key="c.courseId">
            {{ c.title }}
          </li>
        </ul>
        <p v-else>暂无已发布的岗位课程</p>
        <Pagination
          v-if="info.courses.length > pageSize"
          v-model:current="coursePage"
          :page-size="pageSize"
          :total="info.courses.length"
          :show-size-changer="false"
          size="small"
        />
        <p class="mt-2 mb-1 font-medium">试用期内的岗位班次</p>
        <p v-if="!info.classes.length">试用期间暂无匹配的班次</p>
        <ul v-else class="list-none pl-0">
          <li
            v-for="c in visible(info.classes, classPage)"
            :key="c.classId"
            class="mb-2 rounded border p-2"
          >
            <strong>{{ c.title }}</strong> ·
            {{ classRequirements[c.requirement] || '要求待核验' }}
            <p class="m-0">
              {{ c.courseTitle }} · {{ c.startsAt }} 至 {{ c.endsAt }}
            </p>
            <p class="m-0">
              员工记录 {{ enrollmentStates[c.enrollmentStatus] || '待核验'
              }}<span v-if="c.enrollmentRequirement">
                · 报名时为{{ classRequirements[c.enrollmentRequirement] }}</span>
            </p>
          </li>
        </ul>
        <Pagination
          v-if="info.classes.length > pageSize"
          v-model:current="classPage"
          :page-size="pageSize"
          :total="info.classes.length"
          :show-size-changer="false"
          size="small"
        />
      </template>
      <h4 class="mt-3">已发起的试用期绩效</h4>
      <p v-if="info.performanceStatus === 'NO_PERMISSION'">
        当前账号没有查阅该员工试用期绩效的权限。
      </p>
      <p v-else-if="info.performanceStatus === 'NO_VERIFIED_ACCOUNT'">
        员工账号尚未核验绑定，无法确认对应的考核。
      </p>
      <p
        v-else-if="
          info.performanceStatus === 'NO_VERIFIED_MATCH' ||
          !info.assessments.length
        "
      >
        暂无可核验且当前账号可查看的试用期考核实例。
      </p>
      <template v-else-if="info.performanceStatus === 'AVAILABLE'">
        <ul class="list-none pl-0">
          <li
            v-for="a in visible(info.assessments, instancePage)"
            :key="a.instanceId"
            class="mb-2"
          >
            <strong>{{ a.batchName }}</strong> · {{ a.periodKey }} ·
            {{ assessmentStates[a.status] || '状态待核验' }}
            <Button
              v-if="canOpenInstance(a)"
              size="small"
              type="link"
              @click="goInstance(a)"
            >
              查看原考核
</Button><span v-else>实例 #{{ a.instanceId }}</span>
          </li>
        </ul>
        <Pagination
          v-if="info.assessments.length > pageSize"
          v-model:current="instancePage"
          :page-size="pageSize"
          :total="info.assessments.length"
          :show-size-changer="false"
          size="small"
        />
      </template>
    </template>
  </section>
</template>
