<script setup lang="ts">
import type { CalendarItem } from '#/api/fdmhrm/calendar';

import { computed, ref, watch } from 'vue';

import { Alert, Button, DatePicker, Empty, Space } from 'ant-design-vue';
import dayjs from 'dayjs';

import { getCalendar, markCalendar } from '#/api/fdmhrm/calendar';

import { calendarLabels as labels } from './calendar-labels';
const props = defineProps<{ selectedDay?: string }>();
const emit = defineEmits<{ focus: [day?: string]; interview: [id: number] }>();
const current = ref(dayjs().format('YYYY-MM'));
const focus = ref<string>();
const events = ref<CalendarItem[]>([]);
const error = ref('');
const loading = ref(false);
const saving = ref(false);
let seq = 0;
const days = computed(() => {
  const first = dayjs(`${current.value}-01`);
  const empty = Array.from(
    { length: (first.day() + 6) % 7 },
    () => null as null | string,
  );
  return [
    ...empty,
    ...Array.from({ length: first.daysInMonth() }, (_, i) =>
      first.date(i + 1).format('YYYY-MM-DD'),
    ),
  ];
});
const counts = computed(() => {
  const values = new Map<string, number>();
  for (const item of events.value) {
    const key = item.at.slice(0, 10);
    values.set(key, (values.get(key) ?? 0) + 1);
  }
  return values;
});
const visible = computed(() =>
  events.value.filter((e) => !focus.value || e.at.startsWith(focus.value)),
);
async function load() {
  const request = ++seq;
  loading.value = true;
  error.value = '';
  events.value = [];
  try {
    const result = await getCalendar(current.value);
    if (request === seq) events.value = result;
  } catch {
    if (request === seq) error.value = '日程暂时无法读取，请重试';
  } finally {
    if (request === seq) loading.value = false;
  }
}
watch(
  current,
  () => {
    focus.value = undefined;
    void load();
  },
  { immediate: true, flush: 'sync' },
);
watch(
  () => props.selectedDay,
  (day) => {
    if (day) current.value = day.slice(0, 7);
    focus.value = day;
  },
  { immediate: true },
);
watch(focus, (day) => emit('focus', day));
async function mark(e: CalendarItem) {
  if (saving.value) return;
  saving.value = true;
  error.value = '';
  try {
    await markCalendar({
      kind: e.kind,
      sourceId: e.sourceId,
      at: e.at,
      acknowledged: !e.acknowledged,
    });
    await load();
  } catch {
    error.value = '日程已变动或确认失败，请刷新后重试';
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <div class="grid gap-4 lg:grid-cols-2">
    <section>
      <Space class="mb-3" wrap>
        <DatePicker
          v-model:value="current"
          picker="month"
          value-format="YYYY-MM"
          :allow-clear="false"
          :disabled="saving"
        /><Button @click="focus = undefined">全月日程</Button><Button :disabled="loading || saving" @click="load"> 刷新 </Button>
      </Space>
      <div class="grid grid-cols-7 gap-1 text-center">
        <span
          v-for="w in ['一', '二', '三', '四', '五', '六', '日']"
          :key="w"
          class="py-1 text-xs"
          >{{ w }}</span>
        <template v-for="(d, i) in days" :key="d ?? i">
          <button
            v-if="d"
            type="button"
            :aria-label="`${d}，日程 ${counts.get(d) ?? 0} 项`"
            :aria-pressed="focus === d"
            class="min-h-12 rounded border py-1"
            :class="focus === d ? 'border-primary bg-accent' : ''"
            @click="focus = focus === d ? undefined : d"
          >
            {{ Number(d.slice(-2))
            }}<small v-if="counts.get(d)" class="block text-primary">{{ counts.get(d) }} 项</small>
</button><span v-else></span>
        </template>
      </div>
    </section>
    <section :aria-busy="loading">
      <h3>{{ focus ?? current }} 日程</h3>
      <Alert v-if="error" :message="error" type="warning" />
      <p v-else-if="loading">正在读取日程…</p>
      <Empty v-else-if="!visible.length" description="此期间没有可见日程" />
      <ul v-else class="divide-y">
        <li
          v-for="e in visible"
          :key="e.kind + e.sourceId + e.at"
          class="flex items-center justify-between gap-2 py-2"
        >
          <div>
            <strong>{{ labels[e.kind] ?? '人事办理' }}</strong>
            <div>
              {{ e.at.slice(0, e.allDay ? 10 : 16).replace('T', ' ')
              }}{{ e.allDay ? ' · 全天' : ' · 上海时间' }} ·
              {{ e.acknowledged ? '已读' : '未读' }}
            </div>
          </div>
          <Button
            v-if="e.kind === 'INTERVIEW'"
            size="small"
            @click="emit('interview', e.sourceId)"
          >
            打开我的面试
          </Button>
          <Button size="small" :disabled="saving" @click="mark(e)">
            {{ e.acknowledged ? '设为未读' : '标记已读' }}
          </Button>
        </li>
      </ul>
    </section>
  </div>
</template>
