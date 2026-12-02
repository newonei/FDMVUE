<script setup lang="ts">
import type {
  CourseInbox,
  PersonalCourseRecommendation,
  RecommendationStatus,
} from '#/api/fdmhrm/learning-recommendation';

import { onMounted, onScopeDispose, ref, watch } from 'vue';

import { Alert, Button, Card, Space } from 'ant-design-vue';

import {
  dismissCourse,
  getCourseInbox,
  setCourseSubscription,
} from '#/api/fdmhrm/learning-recommendation';
const props = defineProps<{ canReadPerformance?: boolean; revision: number }>();
const emit = defineEmits<{
  choose: [r: PersonalCourseRecommendation];
  plan: [id: number];
}>();
const busy = ref(false);
const data = ref<CourseInbox>();
const loadError = ref('');
const filter = ref<RecommendationStatus>('NEW');
const loading = ref(false);
const page = ref(1);
const names: Record<RecommendationStatus, string> = {
  NEW: '待查看',
  DISMISSED: '暂不考虑',
  ADOPTED: '已采纳',
};
let alive = true;
let request = 0;
async function load() {
  const seq = ++request;
  loadError.value = '';
  loading.value = true;
  data.value = undefined;
  try {
    const r = await getCourseInbox(filter.value, page.value);
    if (seq === request) data.value = r;
  } catch (error) {
    if (seq === request)
      loadError.value =
        error instanceof Error ? error.message : '课程建议读取失败';
  } finally {
    if (seq === request) loading.value = false;
  }
}
async function change(act: () => Promise<unknown>) {
  if (busy.value) return;
  busy.value = true;
  loadError.value = '';
  try {
    await act();
    if (alive) {
      if (page.value === 1) {
        await load();
      } else {
        page.value = 1;
      }
    }
  } catch (error) {
    if (alive) {
      await load();
      if (alive)
        loadError.value =
          error instanceof Error
            ? error.message
            : '课程或订阅已变化，请核对更新后的清单';
    }
  } finally {
    if (alive) busy.value = false;
  }
}
function subscription(on: boolean) {
  const revision = data.value?.subscriptionRevision;
  if (revision !== undefined)
    void change(() => setCourseSubscription(on, revision));
}
function select(s: RecommendationStatus) {
  if (filter.value !== s) {
    filter.value = s;
    page.value = 1;
  }
}
function refresh() {
  if (!busy.value && document.visibilityState === 'visible') void load();
}
watch(
  [page, filter, () => props.revision, () => props.canReadPerformance],
  () => void load(),
);
onMounted(() => {
  void load();
  document.addEventListener('visibilitychange', refresh);
});
onScopeDispose(() => {
  alive = false;
  request++;
  document.removeEventListener('visibilitychange', refresh);
});
</script>
<template>
  <Card size="small" title="我的岗位课程推荐" class="mb-3">
    <Alert v-if="loadError" type="warning" :message="loadError" /><Button
      v-if="loadError"
      @click="load"
    >
      重新读取
    </Button>
    <template v-if="data">
      <p v-if="data.identityStatus !== 'READY'">
        账号绑定本人档案并有唯一生效主岗后，可查看符合岗位的课程。
      </p>
      <template v-if="data.enabled">
        <Space wrap>
          <strong>待查看 {{ data.pendingCount }} 门</strong><Button size="small" :disabled="busy" @click="subscription(false)">
            取消订阅
          </Button>
        </Space>
        <p>
          按当前主岗或本人保存的意向岗位匹配已发布课程。自述兴趣及本人已确认复盘可补充匹配理由。需要模型建议时可在计划编辑页主动请求。
        </p>
        <Space wrap>
          <Button
            v-for="(label, s) in names"
            :key="s"
            :type="filter === s ? 'primary' : 'default'"
            :disabled="busy"
            @click="select(s)"
          >
            {{ label }}
</Button><Button :disabled="busy" @click="load">刷新课程建议</Button>
        </Space>
        <p v-if="!data.items.length">
          当前范围暂无{{ names[filter] }}的课程建议。
        </p>
        <article
          v-for="r in data.items"
          :key="`${r.courseId}-${r.publicationVersion}`"
        >
          <strong>{{ r.title }}</strong> · {{ r.minutes }} 分钟。岗位
          {{ r.postName }}，能力标准 #{{ r.standardId }} {{ r.skill }} L{{
            r.targetLevel
          }}。
          <p>
            匹配依据：{{
              [
                r.currentPost ? '当前有效主岗' : null,
                r.targetPost ? '本人保存的意向岗位' : null,
                r.interestMatch ? '本人学习兴趣提及该能力' : null,
                canReadPerformance && r.reviewId
                  ? `本人已确认复盘 #${r.reviewId} 提及该能力`
                  : null,
              ]
                .filter(Boolean)
                .join('、')
            }}。
          </p>
          <Space v-if="r.outcome === 'NEW'">
            <Button :disabled="busy" @click="emit('choose', r)">
              带入成长计划
</Button><Button :disabled="busy" @click="change(() => dismissCourse(r))">
              本版暂不考虑
            </Button>
</Space><Button v-if="r.planId" type="link" @click="emit('plan', r.planId)">
            查看已采纳计划
          </Button>
        </article>
        <Space v-if="page > 1 || data.total > 10">
          <Button :disabled="busy || page === 1" @click="page--">上一页</Button><span>第 {{ page }} 页 · 共 {{ data.total }} 门</span><Button :disabled="busy || page * 10 >= data.total" @click="page++">
            下一页
          </Button>
        </Space>
</template><template v-else-if="data.identityStatus === 'READY'">
        <p>
          订阅后可在这里和人事工作台查看符合岗位的已发布课程。本人确认后才会创建计划。
        </p>
        <Button :disabled="busy" @click="subscription(true)">
          订阅岗位课程建议
        </Button>
      </template>
    </template>
    <p v-else-if="loading">正在读取岗位课程建议…</p>
  </Card>
</template>
<style scoped>
article {
  padding: 8px 0;
  margin: 10px 0;
  border-top: 1px solid var(--ant-color-border-secondary, #ddd);
}

p {
  margin: 6px 0;
}
</style>
