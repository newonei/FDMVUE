<script setup lang="ts">
import type { Session, View } from '#/api/fdmhrm/learning';

import { onMounted, ref } from 'vue';

import { Alert, Button, Empty, Pagination, Space, Table } from 'ant-design-vue';

import { classes, stateLabel } from '#/api/fdmhrm/learning';

import ClassDetail from './ClassDetail.vue';
import MentorShares from './MentorShares.vue';
import ScheduleForm from './ScheduleForm.vue';
const props = defineProps<{ manage?: boolean; view: View }>();
const busy = ref(false);
const loadError = ref('');
const page = ref(1);
const rows = ref<Session[]>([]);
const scheduling = ref(false);
const selected = ref<number>();
const total = ref(0);
const columns = [
  { title: '学习班 / 课程', key: 'course' },
  { title: '岗位要求', key: 'rule' },
  { title: '开课时间', dataIndex: 'startsAt' },
  { title: '讲师 / 导师', key: 'staff' },
  { title: '名额', key: 'seats' },
  ...(props.view === 'self' ? [{ title: '我的报名', key: 'status' }] : []),
  { title: '操作', key: 'action' },
];
let seq = 0;
async function load() {
  const n = ++seq;
  busy.value = true;
  loadError.value = '';
  try {
    const r = await classes(props.view, page.value);
    if (n === seq) {
      rows.value = r.list;
      total.value = r.total;
    }
  } catch (error) {
    if (n === seq) {
      rows.value = [];
      loadError.value =
        error instanceof Error ? error.message : '无法读取学习班';
    }
  } finally {
    if (n === seq) busy.value = false;
  }
}
onMounted(load);
</script>
<template>
  <MentorShares v-if="view === 'teacher'" />
  <Space class="mb-3">
    <Button
      v-if="manage && view === 'admin'"
      type="primary"
      @click="scheduling = true"
    >
      开设学习班
</Button><Button :loading="busy" @click="load">刷新</Button>
  </Space>
  <Alert v-if="loadError" type="error" :message="loadError" />
  <Table
    v-if="rows.length || busy"
    :columns="columns"
    :data-source="rows"
    row-key="id"
    :pagination="false"
    :loading="busy"
    :scroll="{ x: 'max-content' }"
    size="middle"
  >
    <template #bodyCell="{ column, record }">
      <template v-if="column.key === 'course'">
        {{ record.title }}<br />{{ record.courseTitle }}
      </template>
      <template v-else-if="column.key === 'rule'">
        {{
          (record.myRequirement ?? record.requirement) === 'REQUIRED'
            ? '岗位必修'
            : '选修'
        }}
        · 岗位 #{{ record.postId }}
      </template>
      <template v-else-if="column.key === 'staff'">
        {{ record.instructorName
        }}<span v-if="record.mentorName"> / {{ record.mentorName }}</span>
      </template>
      <template v-else-if="column.key === 'seats'">
        {{ record.booked }} / {{ record.capacity }}
      </template>
      <template v-else-if="column.key === 'status'">
        {{ stateLabel[record.myStatus] ?? '尚未报名' }}
      </template>
      <Button
        v-else-if="column.key === 'action'"
        type="link"
        @click="selected = Number(record.id)"
      >
        查看班级
      </Button>
    </template>
  </Table>
  <Empty
    v-else-if="!loadError"
    :description="
      view === 'teacher' ? '暂无指派给本人的授课或辅导班级' : '暂无适用的学习班'
    "
  />
  <Pagination
    v-if="total > 15"
    class="mt-3"
    v-model:current="page"
    :total="total"
    :page-size="15"
    :show-size-changer="false"
    @change="load"
  />
  <ScheduleForm
    v-if="scheduling"
    @close="scheduling = false"
    @saved="
      scheduling = false;
      load();
    "
  />
  <ClassDetail
    v-if="selected"
    :id="selected"
    :key="view + selected"
    :manage="manage"
    :view="view"
    @close="selected = undefined"
    @changed="load"
  />
</template>
