<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';

import { Alert, Button, InputNumber, Space } from 'ant-design-vue';

import {
  getCalendarReminders,
  saveCalendarPreference,
} from '#/api/fdmhrm/calendar';

import { calendarLabels } from './calendar-labels';
const emit = defineEmits<{ calendar: []; interview: [id: number] }>();
const data = ref<Awaited<ReturnType<typeof getCalendarReminders>>>();
const days = ref(7);
const editing = ref(false);
const saving = ref(false);
const error = ref('');
let seq = 0;
let timer: ReturnType<typeof setInterval> | undefined;
function reminderSummary(current: NonNullable<typeof data.value>) {
  const { items, leadDays } = current;
  return leadDays
    ? `未来 ${leadDays} 天未读提醒 · ${items.length} 项`
    : '个人日程提醒已关闭';
}
async function load() {
  const ticket = ++seq;
  try {
    const r = await getCalendarReminders();
    if (ticket === seq) {
      data.value = r;
      if (!editing.value) days.value = r.leadDays;
      error.value = '';
    }
  } catch {
    if (ticket === seq) {
      data.value = undefined;
      error.value = '提醒暂时无法读取';
    }
  }
}
async function save() {
  if (!Number.isInteger(days.value) || days.value < 0 || days.value > 30)
    return;
  saving.value = true;
  try {
    await saveCalendarPreference(days.value);
    editing.value = false;
    await load();
  } catch {
    error.value = '提醒设置未保存';
  } finally {
    saving.value = false;
  }
}
function refresh() {
  if (!document.hidden && !saving.value && !editing.value) void load();
}
onMounted(() => {
  void load();
  timer = setInterval(refresh, 300_000);
  window.addEventListener('focus', refresh);
});
onUnmounted(() => {
  ++seq;
  if (timer) clearInterval(timer);
  window.removeEventListener('focus', refresh);
});
</script>
<template>
  <div class="flex flex-col gap-2">
    <Alert v-if="error" type="warning" :message="error" /><template
      v-else-if="data"
    >
      <p>
        {{ reminderSummary(data) }}
      </p>
      <ul v-if="data.items.length" class="max-h-36 overflow-y-auto">
        <li v-for="i in data.items" :key="i.kind + i.sourceId + i.at">
          {{ i.at.slice(0, i.allDay ? 10 : 16).replace('T', ' ') }}&#12288;{{
            calendarLabels[i.kind] ?? '人事办理'
          }}
          <Button
            v-if="i.kind === 'INTERVIEW'"
            size="small"
            @click="emit('interview', i.sourceId)"
          >
            打开我的面试
          </Button>
        </li>
      </ul>
    </template>
    <Space wrap>
      <Button size="small" @click="emit('calendar')">打开月历</Button><Button size="small" @click="editing = !editing">提醒设置</Button>
    </Space>
    <Space v-if="editing" wrap>
      <label>提前天数（0 为关闭）
        <InputNumber
          v-model:value="days"
          :min="0"
          :max="30"
          :precision="0"
/></label><Button size="small" :loading="saving" @click="save">保存</Button>
    </Space>
  </div>
</template>
