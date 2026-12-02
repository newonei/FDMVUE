<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';

import { useAccess } from '@vben/access';
import { ArrowRightLeft, Inbox, LayoutGrid, UserRoundPen } from '@vben/icons';

const router = useRouter();
const { hasAccessByCodes } = useAccess();
const entries = [
  {
    route: 'FdmHrPost',
    path: '/renshi/post',
    permission: 'system:post:query',
    label: '岗位管理',
    icon: LayoutGrid,
    hint: '岗位目录与分岗',
  },
  {
    route: 'FdmHrmEmployees',
    path: '/renshi/employees',
    permission: 'fdmhrm:employee:query',
    label: '员工与任职',
    icon: UserRoundPen,
    hint: '花名册与任职历史',
  },
  {
    route: 'FdmHrmRecruitment',
    path: '/renshi/recruitment',
    permission: 'fdmhrm:recruitment:query',
    label: '招聘管理',
    icon: Inbox,
    hint: '候选人、面试与录用',
  },
  {
    route: 'FdmHrmLifecycle',
    path: '/renshi/employee-lifecycle',
    permission: 'fdmhrm:lifecycle:query',
    label: '入转调离',
    icon: ArrowRightLeft,
    hint: '报到、异动与交接',
  },
];
const available = computed(() =>
  entries.filter(
    (item) =>
      hasAccessByCodes([item.permission]) &&
      (router?.hasRoute?.(item.route) ||
        router?.getRoutes?.().some((r) => r.path === item.path)),
  ),
);
function navigate(event: MouseEvent, path: string) {
  event.preventDefault();
  void router.push(path);
}
</script>

<template>
  <nav v-if="available.length" class="hrm-shortcuts" aria-label="人事经办入口">
    <a
      v-for="item in available"
      :key="item.path"
      :href="router.resolve(item.path).href"
      @click.exact.left="navigate($event, item.path)"
    >
      <span class="hrm-short-icon"><component :is="item.icon" :size="19" aria-hidden="true" /></span>
      <span><strong>{{ item.label }}</strong><small>{{ item.hint }}</small></span>
      <span class="hrm-short-arrow" aria-hidden="true">↗</span>
    </a>
  </nav>
</template>

<style scoped>
.hrm-shortcuts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 10px;
  margin-bottom: 18px;
}

.hrm-shortcuts a {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 15px;
  color: var(--hr-ink);
  text-decoration: none;
  background: var(--hr-surface);
  border: 1px solid var(--hr-line);
  border-radius: 11px;
}

.hrm-shortcuts a:hover {
  background: var(--hr-wash);
  border-color: #72957b;
}

.hrm-short-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 38px;
  height: 38px;
  font-size: 21px;
  color: var(--hr-link);
  background: var(--hr-wash);
  border-radius: 10px;
}

.hrm-shortcuts strong,
.hrm-shortcuts small {
  display: block;
}

.hrm-shortcuts strong {
  font-size: 15px;
  font-weight: 650;
}

.hrm-shortcuts small {
  margin-top: 3px;
  font-size: 12px;
  color: var(--hr-muted);
}

.hrm-short-arrow {
  margin-left: auto;
  font-size: 17px;
  color: var(--hr-muted);
}

@media (max-width: 600px) {
  .hrm-shortcuts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 7px;
  }

  .hrm-shortcuts a {
    gap: 7px;
    padding: 9px;
  }

  .hrm-short-icon {
    width: 28px;
    height: 30px;
    font-size: 17px;
  }

  .hrm-shortcuts small {
    font-size: 11px;
  }

  .hrm-short-arrow {
    display: none;
  }
}
</style>
