import type {
  WorkbenchRoleKey,
  WorkbenchRoleSummary,
} from '#/api/fdmhrm/workbench';

import { computed, effectScope, nextTick, ref } from 'vue';

import { afterEach, expect, it, vi } from 'vitest';

import { getWorkbenchRoleSummary } from '#/api/fdmhrm/workbench';

import { useRoleWorkbench } from './role-workbench';

vi.mock('#/api/fdmhrm/workbench', () => ({
  getWorkbenchRoleSummary: vi.fn(),
}));

const get = vi.mocked(getWorkbenchRoleSummary);
const effects = effectScope();
const office = {
  companyId: 1,
  companyName: '制造一部',
  deptId: 7,
  deptName: '生产组',
};
function summary(
  role: WorkbenchRoleKey,
  asOf = '2026-12-02',
): WorkbenchRoleSummary {
  return {
    role,
    asOf,
    availableRoles: [role],
    organizations: [office],
    metrics: [],
    recent: [],
  };
}
const tick = async () => {
  await nextTick();
  await Promise.resolve();
  await nextTick();
};

afterEach(() => {
  effects.stop();
  get.mockReset();
});

it('变更公司和角色时清除旧部门和旧响应，避免把一个角色的数据带入另一个角色', async () => {
  const granted = ref<WorkbenchRoleKey[]>(['HR', 'FINANCE']);
  let resolveOld: (value: WorkbenchRoleSummary) => void = () => {};
  get.mockResolvedValueOnce(summary('HR'));
  get.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
  );
  get.mockResolvedValueOnce(summary('FINANCE'));
  const desk = effects.run(() =>
    useRoleWorkbench(
      computed(() => granted.value),
      computed(() => '2026-12-02'),
    ),
  )!;

  await tick();
  desk.setCompany(1);
  desk.deptId.value = 7;
  await tick();
  expect(get).toHaveBeenLastCalledWith('HR', {
    asOf: '2026-12-02',
    companyId: 1,
    deptId: 7,
  });

  desk.switchRole('FINANCE');
  await tick();
  expect(get).toHaveBeenLastCalledWith('FINANCE', {
    asOf: '2026-12-02',
    companyId: undefined,
    deptId: undefined,
  });
  resolveOld(summary('HR'));
  await tick();
  expect(desk.summary.value?.role).toBe('FINANCE');

  granted.value = [];
  await tick();
  expect(desk.summary.value).toBeUndefined();
  expect(desk.companyOptions.value).toEqual([]);
  expect(get).toHaveBeenCalledTimes(3);
});
