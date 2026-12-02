import type { AppRouteRecordRaw } from '@vben/types';

import { createMemoryHistory, createRouter } from 'vue-router';

import { describe, expect, it } from 'vitest';

import { generateAccessible } from '../../../../packages/effects/access/src/accessible';
import { findRootMenuByPath } from '../../../../packages/utils/src/helpers/find-menu-by-path';
import { convertServerMenuToRouteRecordStringComponent } from '../../../../packages/utils/src/helpers/generate-menus';
import { buildHrNavigation } from './hr-performance-menu';
import staticPerformanceRoutes from './routes/modules/fdmperformance';

function page(
  path: string,
  componentName: string,
  sort: number,
  visible = true,
): AppRouteRecordRaw {
  return {
    component: 'test/page',
    componentName,
    meta: { title: componentName },
    name: componentName,
    path,
    sort,
    visible,
  };
}

function directory(
  path: string,
  name: string,
  children: AppRouteRecordRaw[],
  sort: number,
): AppRouteRecordRaw {
  return {
    children,
    id: sort,
    meta: { title: name },
    name,
    parentId: 0,
    path,
    sort,
    visible: true,
  };
}

function performance(withManagement = false) {
  return directory(
    '/fdmperformance',
    '智能绩效',
    [
      page('workbench', 'FdmPerformanceWorkbench', 1),
      page('my', 'FdmPerformanceMy', 10),
      ...(withManagement ? [page('batches', 'FdmPerformanceBatches', 20)] : []),
      page(
        'batches/:batchId/instances/:instanceId',
        'FdmPerformanceInstanceDetail',
        52,
        false,
      ),
    ],
    330,
  );
}

function department() {
  return directory(
    '/renshi',
    '人事部门',
    [
      {
        ...page('payroll', 'FdmPlatformPayroll', 10),
        name: '薪酬管理',
        component: 'fdmplatform/payroll/index',
      },
      page('employee', 'Employee', 15),
    ],
    22,
  );
}

function systemPosts(visible = true) {
  const post = {
    ...page('post', 'SystemPost', 5, visible),
    component: 'system/post/index',
    name: '岗位管理',
  };
  return directory(
    '/system',
    '系统管理',
    [post, page('user', 'SystemUser', 1)],
    10,
  );
}

async function buildNavigation(
  grants: AppRouteRecordRaw[],
  codes: string[] = [],
) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ children: [], component: {}, name: 'Root', path: '/' }],
  });
  const converted = buildHrNavigation(
    convertServerMenuToRouteRecordStringComponent(grants),
    codes,
  );
  expect(buildHrNavigation(converted, codes)).toEqual(converted);
  const { accessibleMenus: menus } = await generateAccessible('backend', {
    fetchMenuListAsync: async () => converted,
    layoutMap: { BasicLayout: async () => ({}) },
    pageMap: {
      '/system/post/index.vue': async () => ({}),
      '/fdmhrm/workbench/index.vue': async () => ({}),
      '/fdmplatform/payroll/index.vue': async () => ({}),
      '/fdmgongchang/wage/index.vue': async () => ({}),
      '/test/page.vue': async () => ({}),
    },
    router,
    routes: staticPerformanceRoutes,
  });
  return { menus, router };
}

describe('人事部门下的智能绩效', () => {
  it('derives HR pages from specific grants without exposing unrelated HR features', () => {
    const codes = [
      'fdmhrm:employee:query',
      'fdmhrm:lifecycle:query',
      'fdmhrm:scope:manage',
    ];
    const menu = buildHrNavigation([], codes, ['hr_manager']);
    expect(menu[0]?.children?.map((c) => c.path)).toEqual([
      '/renshi/employees',
      '/renshi/employee-lifecycle',
    ]);
    expect(buildHrNavigation(menu, codes, ['hr_manager'])).toEqual(menu);
    expect(
      buildHrNavigation([], ['fdmhrm:scope:manage'], ['super_admin'])[0]
        ?.children?.[0]?.path,
    ).toBe('/renshi/data-access');
    expect(buildHrNavigation([], ['fdmhrm:employee:manage'], [])).toEqual([]);
    expect(
      buildHrNavigation(
        [],
        ['fdmhrm:workbench:team-review'],
        [],
      )[0]?.children?.map((page) => page.path),
    ).toEqual(['/renshi/workbench']);
  });

  it('preserves sibling order, deep links, breadcrumbs and active menus across navigation layouts', async () => {
    const { menus, router } = await buildNavigation([
      department(),
      performance(true),
    ]);
    expect(menus.map((item) => item.path)).toEqual(['/renshi']);
    const hr = menus[0]!;
    expect(hr.children?.map((item) => item.path)).toEqual([
      '/renshi/workbench',
      '/renshi/payroll',
      '/renshi/employee',
      '/fdmperformance',
    ]);
    const detail = router.resolve(
      '/fdmperformance/batches/12/instances/34?taskId=56#score',
    );
    expect(detail.name).toBe('FdmPerformanceInstanceDetail');
    expect(detail.query.taskId).toBe('56');
    expect(detail.hash).toBe('#score');
    expect(detail.matched.map((item) => item.path)).toContain('/renshi');
    expect(detail.meta.activePath).toBe('/fdmperformance/batches');
    const active = detail.meta.activePath as string;
    expect(findRootMenuByPath(menus, active).rootMenu?.path).toBe('/renshi');
    expect(findRootMenuByPath(hr.children!, active, 1).rootMenu?.path).toBe(
      '/fdmperformance',
    );
    expect(findRootMenuByPath(menus, active).findMenu?.parent).toBe(
      '/fdmperformance',
    );
    expect(findRootMenuByPath(menus, detail.path).findMenu).toBeNull();
    await router.push('/renshi');
    expect(router.currentRoute.value.path).toBe('/renshi/workbench');
  });

  it('creates an HR group with only the authorized performance pages for an employee', async () => {
    const { menus, router } = await buildNavigation([performance()]);
    expect(menus.map((menu) => menu.name)).toEqual(['人事部门']);
    const groups = menus[0]!.children!;
    expect(groups.map((group) => group.name)).toEqual([
      '人事工作台',
      '智能绩效',
    ]);
    expect(groups[1]!.children?.map((child) => child.path)).toEqual([
      '/fdmperformance/workbench',
      '/fdmperformance/my',
    ]);
    expect(
      router.resolve('/fdmperformance/batches/1/instances/2').meta.activePath,
    ).toBe('/fdmperformance/my');
    expect(router.hasRoute('FdmPlatformPayroll')).toBe(false);
    await router.push('/renshi');
    expect(router.currentRoute.value.path).toBe('/renshi/workbench');
  });

  it('preserves payroll-only and unrelated users’ menus despite the static performance routes', async () => {
    const payrollOnly = await buildNavigation([department()]);
    expect(payrollOnly.menus[0]?.children?.map((item) => item.path)).toEqual([
      '/renshi/workbench',
      '/renshi/payroll',
      '/renshi/employee',
    ]);
    const emptyNavigation = await buildNavigation([]);
    expect(emptyNavigation.menus).toEqual([]);
  });
});

describe('人事入口兼容原业务授权', () => {
  it('工资查询权限缺目录时恢复原薪酬路径，同时不出现员工、绩效或工厂页', async () => {
    const { menus, router } = await buildNavigation(
      [],
      ['fdmplatform:payroll:query'],
    );
    expect(menus.map((menu) => menu.path)).toEqual(['/renshi']);
    expect(menus[0]?.children?.map((menu) => menu.path)).toEqual([
      '/renshi/workbench',
      '/renshi/payroll',
    ]);
    await router.push('/renshi');
    expect(router.currentRoute.value.name).toBe('FdmHrmWorkbench');
    const payroll = router.resolve('/renshi/payroll?period=2026-11#items');
    expect(payroll.name).toBe('FdmPlatformPayroll');
    expect(payroll.query.period).toBe('2026-11');
    expect(payroll.hash).toBe('#items');
    expect(router.hasRoute('FdmHrmEmployees')).toBe(false);
    expect(router.hasRoute('FdmGongchangWage')).toBe(false);
  });

  it('已授权的独立薪酬菜单归入人事并保留原始路径、名称和参数', async () => {
    const legacy = {
      ...page('/legacy-pay', 'FdmPlatformPayroll', 12),
      component: 'fdmplatform/payroll/index?tab=history',
      name: '原薪酬',
    };
    const { menus, router } = await buildNavigation(
      [legacy],
      ['fdmplatform:payroll:query'],
    );
    expect(menus.map((m) => m.path)).toEqual(['/renshi']);
    expect(menus[0]?.children?.map((m) => m.path)).toEqual([
      '/renshi/workbench',
      '/legacy-pay',
    ]);
    const old = router.resolve({ name: 'FdmPlatformPayroll' });
    expect(old.path).toBe('/legacy-pay');
    expect(old.meta.query).toEqual({ tab: 'history' });
    expect(findRootMenuByPath(menus, old.path).rootMenu?.path).toBe('/renshi');
  });

  it('异名财务目录中的原工资页回到人事，财务其他已授权业务留在原位', async () => {
    const finance = directory(
      '/finance',
      '财务部门',
      [
        {
          ...page('wages', 'FdmPlatformPayroll', 10),
          component: 'fdmplatform/payroll/index',
        },
        page('accounts', 'FinanceAccounts', 20),
      ],
      18,
    );
    const { menus, router } = await buildNavigation([finance]);
    expect(router.resolve({ name: 'FdmPlatformPayroll' }).path).toBe(
      '/finance/wages',
    );
    expect(findRootMenuByPath(menus, '/finance/wages').rootMenu?.path).toBe(
      '/renshi',
    );
    expect(findRootMenuByPath(menus, '/finance/accounts').rootMenu?.path).toBe(
      '/finance',
    );
    expect(menus.find((m) => m.path === '/finance')?.children?.length).toBe(1);
  });

  it('展示工作台时保留后台主动隐藏的薪酬页与工厂计件的原授权边界', async () => {
    const hr = department();
    hr.children![0]!.visible = false;
    const factory = directory(
      '/gongchang',
      '工厂部门',
      [
        {
          ...page('people/wage', 'FdmGongchangWage', 1),
          component: 'fdmgongchang/wage/index',
        },
      ],
      1,
    );
    const { menus } = await buildNavigation(
      [factory, hr],
      ['fdmplatform:payroll:query'],
    );
    expect(
      menus.find((m) => m.path === '/renshi')?.children?.map((m) => m.path),
    ).toEqual(['/renshi/workbench', '/renshi/employee']);
    expect(
      findRootMenuByPath(menus, '/gongchang/people/wage').rootMenu?.path,
    ).toBe('/gongchang');
    const unrelated = await buildNavigation(
      [],
      [
        'fdmgongchang:work-record:query',
        'fdmplatform:payroll:import',
        'fdmperformance:assessment:query',
      ],
    );
    expect(unrelated.menus).toEqual([]);
  });
});

describe('人事部门下的岗位管理', () => {
  it('opens the same authorized page within HR and retains the system route', async () => {
    const { menus, router } = await buildNavigation([systemPosts()]);
    expect(menus.map((item) => item.path)).toEqual(['/system', '/renshi']);
    expect(menus[1]?.children?.map(({ name, path }) => [name, path])).toEqual([
      ['岗位管理', '/renshi/post'],
    ]);

    const original = router.resolve('/system/post');
    const hrPost = router.resolve('/renshi/post');
    expect(original.name).toBe('SystemPost');
    expect(hrPost.name).toBe('FdmHrPost');
    expect(hrPost.matched.map((route) => route.path)).toEqual([
      '/',
      '/renshi',
      '/renshi/post',
    ]);
    expect(hrPost.matched.at(-1)?.components?.default).toBe(
      original.matched.at(-1)?.components?.default,
    );
    expect(findRootMenuByPath(menus, hrPost.path).rootMenu?.path).toBe(
      '/renshi',
    );
    await router.push('/renshi');
    expect(router.currentRoute.value.path).toBe('/renshi/post');
  });

  it('coexists with payroll, other HR pages and performance without exposing system user management', async () => {
    const { menus, router } = await buildNavigation([
      systemPosts(),
      department(),
      performance(),
    ]);
    expect(
      menus
        .find((menu) => menu.path === '/renshi')
        ?.children?.map((page) => page.path),
    ).toEqual([
      '/renshi/workbench',
      '/renshi/payroll',
      '/renshi/employee',
      '/renshi/post',
      '/fdmperformance',
    ]);
    expect(router.resolve('/fdmperformance/my').name).toBe('FdmPerformanceMy');
    expect(router.hasRoute('SystemUser')).toBe(true);
  });

  it('does not synthesize the entry for a hidden post page, hidden system group or absent post grant', async () => {
    for (const grants of [
      [systemPosts(false)],
      [{ ...systemPosts(), visible: false }],
      [
        directory('/system', '系统管理', [page('user', 'SystemUser', 1)], 10),
        department(),
      ],
    ]) {
      const { router } = await buildNavigation(grants);
      expect(router.hasRoute('FdmHrPost')).toBe(false);
    }
  });

  it('reuses a configured HR post page without a second entry or access override', async () => {
    const hr = department();
    hr.children!.push({
      ...page('position-catalog', 'ConfiguredPosts', 16),
      component: 'system/post/index',
    });
    const { menus, router } = await buildNavigation([
      hr,
      systemPosts(),
      performance(),
    ]);
    expect(router.hasRoute('FdmHrPost')).toBe(false);
    expect(
      findRootMenuByPath(menus, '/renshi/position-catalog').rootMenu?.path,
    ).toBe('/renshi');
    expect(router.resolve('/system/post').name).toBe('SystemPost');
  });
});
