<script lang="ts">
export interface WorkbenchRoleAction {
  key: string;
  label: string;
  description?: string;
  count?: null | number;
  unit?: string;
  loading?: boolean;
  error?: boolean;
}

export interface WorkbenchRole {
  key: string;
  label: string;
  actions: readonly WorkbenchRoleAction[];
}
</script>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';

const props = defineProps<{
  error?: boolean;
  loading?: boolean;
  modelValue?: string;
  roles: readonly WorkbenchRole[];
}>();
const emit = defineEmits<{
  open: [actionKey: string, roleKey: string];
  retry: [];
  'update:modelValue': [roleKey: string];
}>();

const id = useId();
const localSelection = ref<string>();
const active = computed(() => {
  const selected = props.modelValue ?? localSelection.value;
  return props.roles.find((role) => role.key === selected) ?? props.roles[0];
});
const tabBar = ref<HTMLElement>();
const unreadable = computed(
  () => props.error || active.value?.actions.some((action) => action.error),
);

watch(
  () => active.value?.key,
  (value) => {
    if (value && value !== (props.modelValue ?? localSelection.value)) {
      localSelection.value = value;
      emit('update:modelValue', value);
    }
  },
  { immediate: true },
);

function select(role: WorkbenchRole) {
  if (role.key !== active.value?.key) {
    localSelection.value = role.key;
    emit('update:modelValue', role.key);
  }
}

function move(event: KeyboardEvent, index: number) {
  const last = props.roles.length - 1;
  const positions: Partial<Record<string, number>> = {
    ArrowLeft: index ? index - 1 : last,
    ArrowRight: index < last ? index + 1 : 0,
    End: last,
    Home: 0,
  };
  const position = positions[event.key];
  if (position === undefined) return;
  const next = props.roles[position];
  if (!next) return;
  event.preventDefault();
  select(next);
  const tabs =
    tabBar.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  tabs?.[position]?.focus();
}

function hasCount(action: WorkbenchRoleAction) {
  return action.count !== undefined || !!action.loading || !!action.error;
}
function knownCount(count: WorkbenchRoleAction['count']): count is number {
  return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0;
}

function open(action: WorkbenchRoleAction) {
  const role = active.value;
  if (role?.actions.some((entry) => entry === action))
    emit('open', action.key, role.key);
}
</script>

<template>
  <section class="role-overview" :aria-labelledby="`${id}-title`">
    <header class="role-heading">
      <h2 :id="`${id}-title`">角色工作区</h2>
      <div
        v-if="roles.length > 1"
        ref="tabBar"
        class="role-switch"
        role="tablist"
        aria-label="工作角色"
      >
        <button
          v-for="(role, index) in roles"
          :id="`${id}-tab-${index}`"
          :key="role.key"
          type="button"
          role="tab"
          :aria-selected="active?.key === role.key"
          :aria-controls="`${id}-panel`"
          :tabindex="active?.key === role.key ? 0 : -1"
          @click="select(role)"
          @keydown="move($event, index)"
        >
          {{ role.label }}
        </button>
      </div>
      <span v-else-if="active" class="single-role">{{ active.label }}</span>
    </header>

    <div
      :id="`${id}-panel`"
      :role="roles.length > 1 ? 'tabpanel' : undefined"
      :aria-labelledby="
        roles.length > 1 && active
          ? `${id}-tab-${roles.indexOf(active)}`
          : undefined
      "
    >
      <div v-if="active?.actions.length" class="role-grid">
        <button
          v-for="action in active.actions"
          :key="action.key"
          type="button"
          class="role-action"
          @click="open(action)"
        >
          <span class="action-body">
            <strong>{{ action.label }}</strong>
            <span v-if="action.description" class="action-description">{{
              action.description
            }}</span>
          </span>
          <span
            v-if="hasCount(action)"
            class="action-metric"
            aria-live="polite"
          >
            <span v-if="action.loading || loading" class="metric-state">读取中</span>
            <span v-else-if="action.error || error" class="metric-state">读取失败</span>
            <template v-else-if="knownCount(action.count)">
              <b :class="{ 'has-count': action.count > 0 }">{{
                action.count.toLocaleString('zh-CN')
              }}</b>
              <small v-if="action.unit">{{ action.unit }}</small>
            </template>
            <span v-else class="metric-state">暂无统计</span>
          </span>
          <span class="action-arrow" aria-hidden="true">→</span>
        </button>
      </div>
      <div v-else-if="loading" class="role-status" role="status">
        正在读取工作入口…
      </div>
      <div v-else-if="!error" class="role-status" role="status">
        {{
          active ? '此角色暂无可办理事项。' : '当前账号暂无已授权的工作入口。'
        }}
      </div>
      <div
        v-if="unreadable && !loading"
        class="role-status role-retry"
        role="status"
      >
        <span>{{
          active?.actions.length
            ? '部分工作区统计未能读取。'
            : '工作入口读取失败。'
        }}</span>
        <button type="button" @click="emit('retry')">重新读取</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.role-overview {
  padding: clamp(14px, 1.6vw, 22px);
  margin-bottom: 18px;
  color: var(--hr-ink, #192e29);
  background: var(--hr-surface, #fff);
  border: 1px solid var(--hr-line, #d9e1d8);
  border-radius: 12px;
}

.role-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.role-heading h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 650;
  line-height: 1.4;
}

.single-role {
  font-size: 13px;
  color: var(--hr-muted, #52675f);
}

.role-switch {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  padding: 3px;
  background: var(--hr-paper, #f5f5f0);
  border-radius: 9px;
}

.role-switch button {
  padding: 5px 12px;
  font: inherit;
  font-size: 13px;
  color: var(--hr-muted, #52675f);
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 6px;
}

.role-switch button[aria-selected='true'] {
  font-weight: 600;
  color: #fff;
  background: var(--hr-green, #143c34);
}

.role-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
  gap: 8px;
}

.role-action {
  display: flex;
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 66px;
  padding: 12px 14px;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: 1px solid var(--hr-line, #d9e1d8);
  border-radius: 8px;
}

.role-action:hover {
  background: var(--hr-wash, #edf2eb);
  border-color: var(--hr-link, #256550);
}

.action-body {
  flex: 1;
  min-width: 0;
}

.action-body strong,
.action-description {
  display: block;
  overflow-wrap: anywhere;
}

.action-body strong {
  font-size: 15px;
  font-weight: 620;
  line-height: 1.35;
}

.action-description,
.metric-state,
.action-metric small,
.role-status {
  font-size: 12px;
  color: var(--hr-muted, #52675f);
}

.action-description {
  margin-top: 4px;
  line-height: 1.45;
}

.action-metric {
  display: inline-flex;
  gap: 3px;
  align-items: baseline;
  white-space: nowrap;
}

.action-metric b {
  font-size: 21px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.action-metric b.has-count {
  color: var(--hr-link, #256550);
}

.action-arrow {
  font-size: 17px;
  line-height: 1;
  color: var(--hr-link, #256550);
}

.role-status {
  padding: 10px 0;
  font-size: 13px;
}

.role-retry {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  padding-bottom: 0;
}

.role-retry button {
  color: var(--hr-link, #256550);
  text-decoration: underline;
  cursor: pointer;
  background: none;
  border: 0;
}

.role-overview button:focus-visible {
  outline: 2px solid var(--hr-link, #256550);
  outline-offset: 2px;
}

@media (max-width: 600px) {
  .role-heading {
    align-items: flex-start;
  }

  .role-switch {
    max-width: 100%;
  }

  .role-switch button {
    min-height: 36px;
  }

  .role-action {
    min-height: 58px;
  }
}
</style>
