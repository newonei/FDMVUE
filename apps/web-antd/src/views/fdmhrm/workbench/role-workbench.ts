import type { ComputedRef } from 'vue';

import type {
  WorkbenchRoleKey,
  WorkbenchRoleSummary,
  WorkbenchScope,
} from '#/api/fdmhrm/workbench';

import { computed, ref, watch } from 'vue';

import { getWorkbenchRoleSummary } from '#/api/fdmhrm/workbench';

export const roleLabels: Record<'PERFORMANCE' | WorkbenchRoleKey, string> = {
  HR: '人事经办',
  MANAGER: '经理工作台',
  EMPLOYEE: '员工自助',
  FINANCE: '薪酬财务',
  PERFORMANCE: '智能绩效',
};

export function useRoleWorkbench(
  roles: ComputedRef<WorkbenchRoleKey[]>,
  today: ComputedRef<string>,
) {
  const active = ref<'PERFORMANCE' | WorkbenchRoleKey>();
  const selectedDate = ref<string>();
  const companyId = ref<number>();
  const deptId = ref<number>();
  const scope = computed<WorkbenchScope>(() => ({
    asOf: selectedDate.value ?? today.value,
    companyId: companyId.value,
    deptId: deptId.value,
  }));

  const summary = ref<WorkbenchRoleSummary>();
  const organizations = ref<WorkbenchRoleSummary['organizations']>([]);
  const loading = ref(false);
  const error = ref(false);

  function switchRole(role: string) {
    const candidate = roles.value.find((item) => item === role);
    if (!candidate || active.value === candidate) return;
    organizations.value = [];
    companyId.value = undefined;
    deptId.value = undefined;
    active.value = candidate;
  }

  function setCompany(value?: number) {
    deptId.value = undefined;
    companyId.value = value;
  }

  function setDate(value?: string) {
    setCompany();
    selectedDate.value = value === today.value ? undefined : value;
  }

  let request = 0;
  async function load() {
    const revision = ++request;
    const role = active.value;
    summary.value = undefined;
    error.value = false;
    if (!role || role === 'PERFORMANCE' || !roles.value.includes(role)) {
      loading.value = false;
      return;
    }
    loading.value = true;
    try {
      const result = await getWorkbenchRoleSummary(role, scope.value);
      if (request === revision && result?.role === role) {
        summary.value = result;
        organizations.value = result.organizations ?? [];
      }
    } catch {
      if (request === revision) error.value = true;
    } finally {
      if (request === revision) loading.value = false;
    }
  }

  watch(
    roles,
    (available) => {
      if (
        active.value &&
        active.value !== 'PERFORMANCE' &&
        available.includes(active.value)
      )
        return;
      if (available[0]) switchRole(available[0]);
      else {
        active.value = 'PERFORMANCE';
        organizations.value = [];
        setCompany();
      }
    },
    { immediate: true },
  );
  watch([active, scope], load, { immediate: true });

  const companyOptions = computed(() => [
    ...new Map(
      organizations.value.map(({ companyId: id, companyName: name }) => [
        id,
        { label: name, value: id },
      ]),
    ).values(),
  ]);
  const departmentOptions = computed(() =>
    organizations.value.flatMap((org) =>
      org.companyId === companyId.value && org.deptId !== null && org.deptName
        ? [{ label: org.deptName, value: org.deptId }]
        : [],
    ),
  );

  return {
    active,
    companyOptions,
    departmentOptions,
    deptId,
    error,
    load,
    loading,
    scope,
    setCompany,
    setDate,
    summary,
    switchRole,
  };
}
