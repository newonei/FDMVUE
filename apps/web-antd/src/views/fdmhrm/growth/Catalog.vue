<script setup lang="ts">
import type { HrmDirectory } from '#/api/fdmhrm/directory';
import type { Course, Standard } from '#/api/fdmhrm/growth';

import { computed, onMounted, reactive, ref } from 'vue';

import {
  Button,
  Card,
  Col,
  Empty,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Modal,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Textarea,
} from 'ant-design-vue';

import { getHrmDirectoryOptions } from '#/api/fdmhrm/directory';
import {
  addCourse,
  addStandard,
  getGrowthCatalog,
  setPublication,
} from '#/api/fdmhrm/growth';

import CourseTeaching from './CourseTeaching.vue';
import CourseTransfer from './CourseTransfer.vue';

defineProps<{ manage: boolean }>();
const org = ref<HrmDirectory>();
const company = ref<number>();
const dept = ref<number>();
const standards = ref<Standard[]>([]);
const courses = ref<Course[]>([]);
const loading = ref(false);
const saving = ref(false);
const transferOpen = ref(false);
const editor = ref<'course' | 'standard'>();
const standard = reactive({
  postId: undefined as number | undefined,
  skill: '',
  criterion: '',
  targetLevel: 1,
});
const course = reactive({
  standardId: undefined as number | undefined,
  title: '',
  practice: '',
  resource: '',
  minutes: 60,
});
const names = { label: 'name', value: 'id' };
const departments = computed(
  () =>
    org.value?.departments.filter((d) =>
      org.value?.scopes.some(
        (s) =>
          s.companyId === company.value &&
          (s.deptId === null || s.deptId === d.id),
      ),
    ) ?? [],
);
const standardChoices = computed(() =>
  standards.value.map((s) => ({ label: label(s), value: s.id })),
);
const courseStates = { DRAFT: '草稿', PUBLISHED: '已发布', RETIRED: '已停用' };
function label(s: Standard) {
  return `${org.value?.posts.find((p) => p.id === s.postId)?.name ?? s.postId} · ${s.skill} L${s.targetLevel}`;
}
let serial = 0;
async function load() {
  const token = ++serial;
  standards.value = [];
  courses.value = [];
  if (!company.value || !dept.value) {
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    const data = await getGrowthCatalog(company.value, dept.value);
    if (token === serial) {
      standards.value = data.standards;
      courses.value = data.courses;
    }
  } finally {
    if (token === serial) loading.value = false;
  }
}
function companyChanged() {
  dept.value = departments.value[0]?.id;
  void load();
}
onMounted(async () => {
  org.value = await getHrmDirectoryOptions();
  company.value = org.value.companies[0]?.id;
  companyChanged();
});
function openEditor(type: 'course' | 'standard') {
  Object.assign(standard, {
    postId: undefined,
    skill: '',
    criterion: '',
    targetLevel: 1,
  });
  Object.assign(course, {
    standardId: standards.value[0]?.id,
    title: '',
    practice: '',
    resource: '',
    minutes: 60,
  });
  editor.value = type;
}
async function save() {
  if (!company.value || !dept.value || saving.value) return;
  if (
    editor.value === 'standard' &&
    (!standard.postId || !standard.skill.trim() || !standard.criterion.trim())
  ) {
    message.warning('请填写岗位、技能和达标依据');
    return;
  }
  if (
    editor.value === 'course' &&
    (!course.standardId || !course.title.trim() || !course.practice.trim())
  ) {
    message.warning('请填写能力标准、课程名称和实践要求');
    return;
  }
  saving.value = true;
  try {
    await (editor.value === 'standard'
      ? addStandard({
          ...standard,
          companyId: company.value,
          deptId: dept.value,
          postId: standard.postId!,
        })
      : addCourse({ ...course, standardId: course.standardId! }));
    editor.value = undefined;
    await load();
    message.success('已保存');
  } finally {
    saving.value = false;
  }
}
async function publish(row: Course) {
  if (saving.value) return;
  saving.value = true;
  try {
    await setPublication(row.id, row.status !== 'PUBLISHED');
    await load();
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Space wrap class="mb-4">
    <Select
      v-model:value="company"
      placeholder="选择公司"
      style="min-width: 180px"
      :options="org?.companies"
      :field-names="names"
      @change="companyChanged"
    />
    <Select
      v-model:value="dept"
      placeholder="选择部门"
      style="min-width: 150px"
      :options="departments"
      :field-names="names"
      @change="load"
    />
    <Button :disabled="!company || !dept" @click="transferOpen = true">
      课程导入与导出
    </Button>
    <Button v-if="manage" :disabled="!dept" @click="openEditor('standard')">
      新增岗位能力标准
    </Button>
    <Button
      v-if="manage"
      type="primary"
      :disabled="!standards.length"
      @click="openEditor('course')"
    >
      新增课程
    </Button>
  </Space>
  <CourseTransfer
    v-if="transferOpen && company && dept"
    :company-id="company"
    :dept-id="dept"
    :manage="manage"
    :scope-label="
      [
        org?.companies.find((c) => c.id === company)?.name,
        org?.departments.find((d) => d.id === dept)?.name,
      ].join(' · ')
    "
    @close="transferOpen = false"
    @saved="load"
  />
  <Row :gutter="[16, 16]">
    <Col :xs="24" :xl="8">
      <Card title="岗位能力标准" size="small">
        <Empty v-if="!standards.length" description="暂无岗位能力标准" />
        <div v-for="s in standards" :key="s.id" class="mb-3">
          <strong>{{ label(s) }}</strong>
          <div>{{ s.criterion }}</div>
        </div>
      </Card>
    </Col>
    <Col :xs="24" :xl="16">
      <Table
        :data-source="courses"
        :loading="loading"
        row-key="id"
        :pagination="{ pageSize: 10 }"
        :columns="[
          { title: '课程与岗位实践', key: 'course' },
          { title: '适用标准', key: 'skill' },
          { title: '状态', key: 'status' },
          { title: '操作', key: 'action' },
        ]"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'course'">
            <strong>{{ record.title }}</strong>
            <div>{{ record.practice }}</div>
            <small>{{ record.minutes }} 分钟</small>
          </template>
          <template v-else-if="column.key === 'skill'">
            {{ label(record as Standard) }}
          </template>
          <Tag v-else-if="column.key === 'status'">
            {{ courseStates[(record as Course).status] }}
          </Tag>
          <template v-else-if="column.key === 'action' && manage">
            <CourseTeaching :course-id="record.id" /><Button
              type="link"
              :disabled="saving"
              @click="publish(record as Course)"
            >
              {{ record.status === 'PUBLISHED' ? '停用' : '发布' }}
            </Button>
          </template>
        </template>
      </Table>
    </Col>
  </Row>
  <Modal
    :open="!!editor"
    :title="editor === 'course' ? '新增课程' : '新增岗位能力标准'"
    :confirm-loading="saving"
    @ok="save"
    @cancel="editor = undefined"
  >
    <Form layout="vertical" class="mt-3">
      <template v-if="editor === 'standard'">
        <FormItem label="适用岗位" required>
          <Select
            v-model:value="standard.postId"
            :options="org?.posts"
            :field-names="names"
          />
        </FormItem>
        <FormItem label="技能" required>
          <Input v-model:value="standard.skill" :maxlength="120" />
        </FormItem>
        <FormItem label="目标等级（1–5）" required>
          <InputNumber v-model:value="standard.targetLevel" :min="1" :max="5" />
        </FormItem>
        <FormItem label="可验证的达标依据" required>
          <Textarea v-model:value="standard.criterion" :maxlength="500" />
        </FormItem>
      </template>
      <template v-else>
        <FormItem label="对应能力标准" required>
          <Select
            v-model:value="course.standardId"
            :options="standardChoices"
          />
        </FormItem>
        <FormItem label="课程名称" required>
          <Input v-model:value="course.title" :maxlength="180" />
        </FormItem>
        <FormItem label="实践要求" required>
          <Textarea v-model:value="course.practice" :maxlength="500" />
        </FormItem>
        <FormItem label="学习材料或课程入口">
          <Input v-model:value="course.resource" :maxlength="500" />
        </FormItem>
        <FormItem label="预计用时（分钟）" required>
          <InputNumber v-model:value="course.minutes" :min="1" :max="24000" />
        </FormItem>
      </template>
    </Form>
  </Modal>
</template>
