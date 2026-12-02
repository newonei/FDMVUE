<script setup lang="ts">
import { computed } from 'vue';

import dayjs from 'dayjs';

const props = defineProps<{ focus?: string; today: string }>();
const emit = defineEmits<{ select: [date: string] }>();
const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
const week = computed(() => {
  const today = dayjs(props.today);
  const monday = today.subtract((today.day() + 6) % 7, 'day');
  return weekdays.map((weekday, i) => {
    const day = monday.add(i, 'day');
    return { weekday, date: day.format('YYYY-MM-DD'), number: day.date() };
  });
});
</script>

<template>
  <nav class="hrm-week" aria-label="本周日程">
    <div class="hrm-week-title">
      <strong>本周日程</strong><span>{{ week[0]?.date.slice(5).replace('-', '.') }} –
        {{ week[6]?.date.slice(5).replace('-', '.') }}</span>
    </div>
    <div class="hrm-week-days">
      <button
        v-for="day in week"
        :key="day.date"
        type="button"
        :class="{ today: day.date === today, focused: day.date === focus }"
        :aria-current="day.date === today ? 'date' : undefined"
        :aria-pressed="day.date === focus"
        :aria-label="`${day.date} 星期${day.weekday}的日程`"
        @click="emit('select', day.date)"
      >
        <small>{{ day.weekday }}</small><b>{{ day.number }}</b>
      </button>
    </div>
  </nav>
</template>

<style scoped>
.hrm-week {
  width: min(350px, 100%);
}

.hrm-week-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.hrm-week-title strong {
  font-size: 13px;
  font-weight: 600;
  color: #f3f6ef;
}

.hrm-week-title span {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: #ccdbd0;
}

.hrm-week-days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
}

.hrm-week-days button {
  display: grid;
  gap: 3px;
  justify-items: center;
  min-width: 36px;
  padding: 6px 3px;
  color: white;
  cursor: pointer;
  background: #224b41;
  border: 1px solid #426457;
  border-radius: 7px;
}

.hrm-week-days button:hover,
.hrm-week-days .focused {
  outline: 2px solid #d6e99a;
  outline-offset: 0;
}

.hrm-week-days button.today {
  color: #1e392f;
  background: #d6e99a;
  border-color: #d6e99a;
}

.hrm-week-days small {
  font-size: 11px;
  opacity: 0.85;
}

.hrm-week-days b {
  font-size: 19px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}

@media (max-width: 580px) {
  .hrm-week-days button {
    min-width: 0;
  }

  .hrm-week {
    width: 100%;
  }
}
</style>
