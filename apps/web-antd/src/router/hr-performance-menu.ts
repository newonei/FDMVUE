import type { RouteRecordStringComponent } from '@vben/types';

import { traverseTreeValues } from '@vben/utils';

const performancePath = '/fdmperformance';
const hrPath = '/renshi';
const postComponent = 'system/post/index';
const payrollComponent = 'fdmplatform/payroll/index';
const workbenchComponent = 'fdmhrm/workbench/index';

// HRM pages ship with the client. A database permission alone cannot advertise an unshipped page.
const hrPages = [
  {
    codes: [
      'fdmhrm:workbench:self',
      'fdmhrm:workbench:review',
      'fdmhrm:workbench:team-review',
      'fdmplatform:payroll:query',
    ],
    path: 'workbench',
    component: workbenchComponent,
    name: 'FdmHrmWorkbench',
    title: '人事工作台',
    icon: 'lucide:inbox',
    order: 0,
  },
  {
    codes: ['fdmplatform:payroll:query'],
    path: 'payroll',
    component: payrollComponent,
    name: 'FdmPlatformPayroll',
    title: '薪酬管理',
    icon: 'lucide:wallet',
    order: 10,
  },
  {
    codes: ['fdmhrm:employee:query'],
    path: 'employees',
    component: 'fdmhrm/employee/index',
    name: 'FdmHrmEmployees',
    title: '员工与任职',
    icon: 'lucide:contact-round',
    order: 30,
  },
  {
    codes: ['fdmhrm:recruitment:query'],
    path: 'recruitment',
    component: 'fdmhrm/recruitment/index',
    name: 'FdmHrmRecruitment',
    title: '招聘管理',
    icon: 'lucide:calendar-check',
    order: 40,
  },
  {
    codes: ['fdmhrm:assessment:query', 'fdmhrm:assessment:self'],
    path: 'assessment',
    component: 'fdmhrm/assessment/index',
    name: 'FdmHrmAssessment',
    title: '岗位与发展测评',
    icon: 'lucide:list-checks',
    order: 45,
  },
  {
    codes: ['fdmhrm:lifecycle:query'],
    path: 'employee-lifecycle',
    component: 'fdmhrm/lifecycle/index',
    name: 'FdmHrmLifecycle',
    title: '入转调离',
    icon: 'lucide:clipboard-list',
    order: 50,
  },
  {
    codes: ['fdmhrm:attendance:query'],
    path: 'attendance',
    component: 'fdmhrm/attendance/index',
    name: 'FdmHrmAttendance',
    title: '考勤与核薪',
    icon: 'lucide:calendar-clock',
    order: 55,
  },
  {
    codes: ['fdmhrm:growth:query', 'fdmhrm:growth:self'],
    path: 'growth',
    component: 'fdmhrm/growth/index',
    name: 'FdmHrmGrowth',
    title: '学习与人才发展',
    icon: 'lucide:graduation-cap',
    order: 60,
  },
  {
    codes: ['fdmhrm:talent:query', 'fdmhrm:talent:self'],
    path: 'internal-talent',
    component: 'fdmhrm/talent/index',
    name: 'FdmHrmTalent',
    title: '内部人才与继任',
    icon: 'lucide:network',
    order: 65,
  },
  {
    codes: ['fdmhrm:analytics:query'],
    path: 'workforce-analytics',
    component: 'fdmhrm/analytics/index',
    name: 'FdmHrmAnalytics',
    title: '人力分析与关怀',
    icon: 'lucide:chart-column',
    order: 70,
  },
  {
    codes: [
      'fdmhrm:adviser:query',
      'fdmhrm:adviser:policy',
      'fdmhrm:adviser:review',
    ],
    path: 'adviser',
    component: 'fdmhrm/adviser/index',
    name: 'FdmHrmAdviser',
    title: '制度问答与绩效面谈',
    icon: 'lucide:book-open',
    order: 75,
  },
  {
    codes: ['fdmhrm:care:self', 'fdmhrm:care:receive'],
    path: 'care',
    component: 'fdmhrm/care/index',
    name: 'FdmHrmCare',
    title: '职业沟通与复访',
    icon: 'lucide:messages-square',
    order: 76,
  },
  {
    codes: ['fdmhrm:ai:configure'],
    adminOnly: true,
    path: 'model-config',
    component: 'fdmhrm/model-config/index',
    name: 'FdmHrmModelConfig',
    title: '人事模型配置',
    icon: 'lucide:settings-2',
    order: 91,
  },
  {
    codes: ['fdmhrm:scope:manage'],
    adminOnly: true,
    path: 'data-access',
    component: 'fdmhrm/scope/index',
    name: 'FdmHrmScope',
    title: '人事数据授权',
    icon: 'lucide:shield-check',
    order: 90,
  },
];

// Hidden detail and configuration pages should highlight a menu the user can see.
const activePages: Record<string, string[]> = {
  'batches/:batchId/instances/:instanceId': ['batches', 'my'],
  'dashboard/person/:userId': ['dashboard', 'my'],
  indicators: ['configuration'],
  launch: ['batches'],
  results: ['batches'],
  settings: ['configuration'],
  templates: ['configuration'],
};

function performanceDirectory(performance?: RouteRecordStringComponent) {
  const visible = performance?.children?.filter(
    (page) => !page.meta?.hideInMenu,
  );
  const firstPage = visible?.[0];
  if (!performance || performance.meta?.hideInMenu || !visible || !firstPage) {
    return;
  }

  const visiblePaths = new Set(visible.map((page) => page.path));
  return {
    ...performance,
    // A nested directory uses the parent layout's router-view.
    component: '',
    redirect: firstPage.path,
    children: performance.children?.map((page) => {
      if (!page.meta?.hideInMenu || page.meta.activePath) return page;
      const suffix = page.path.slice(performancePath.length + 1);
      const activePath = activePages[suffix]
        ?.map((name) => `${performancePath}/${name}`)
        .find((path) => visiblePaths.has(path));
      return {
        ...page,
        meta: { ...page.meta, activePath: activePath ?? firstPage.path },
      };
    }),
  };
}

function hrPostPage(
  routes: RouteRecordStringComponent[],
  hr?: RouteRecordStringComponent,
): RouteRecordStringComponent | undefined {
  const system = routes.find(
    (route) => route.path === '/system' && !route.meta?.hideInMenu,
  );
  const post = system?.children?.find(
    (page) => !page.meta?.hideInMenu && page.component === postComponent,
  );
  if (!post) return;

  const path = `${hr?.path ?? hrPath}/post`;
  const configured = traverseTreeValues(
    hr?.children ?? [],
    (page) => page.path === path || page.component === postComponent,
  );
  if (configured.length > 0) return;
  return {
    component: post.component,
    meta: { ...post.meta, order: 20, title: '岗位管理' },
    name: 'FdmHrPost',
    path,
  };
}

function isPayrollPage(route: RouteRecordStringComponent) {
  return (
    route.component === payrollComponent || route.name === 'FdmPlatformPayroll'
  );
}

// Keep the registered leaf (including its absolute URL and route name) when a
// deployment supplies payroll outside HR. Other pages in that directory stay put.
function takePayroll(
  routes: RouteRecordStringComponent[],
  hr?: RouteRecordStringComponent,
): {
  payroll?: RouteRecordStringComponent;
  routes: RouteRecordStringComponent[];
} {
  for (const [index, route] of routes.entries()) {
    if (route === hr || route.meta?.hideInMenu) continue;
    if (isPayrollPage(route)) {
      return {
        payroll: route,
        routes: routes.filter((page) => page !== route),
      };
    }
    if (!route.children?.length) continue;
    const nested = takePayroll(route.children);
    if (!nested.payroll) continue;
    const directory = { ...route, children: nested.routes };
    if (!directory.children.some((page) => !page.meta?.hideInMenu)) {
      directory.meta = {
        ...directory.meta,
        title: directory.meta?.title ?? '',
        hideInMenu: true,
      };
      directory.redirect ??= nested.payroll.path;
    }
    const remaining = [...routes];
    remaining[index] = directory;
    return { payroll: nested.payroll, routes: remaining };
  }
  return { routes };
}

/** Build the HR menu from authorized absolute routes, preserving system and notification URLs. */
export function buildHrNavigation(
  routes: RouteRecordStringComponent[],
  codes: string[] = [],
  roles: string[] = [],
) {
  const hr =
    routes.find((route) => route.path === hrPath) ??
    routes.find((route) => route.meta?.title === '人事部门');
  if (hr?.meta?.hideInMenu) return routes;
  const hrChildren = hr?.children ?? [];
  const performance = routes.find((route) => route.path === performancePath);
  const performanceGroup = performanceDirectory(performance);
  const post = hrPostPage(routes, hr);
  const directoryPath = hr?.path ?? hrPath;
  const transferred = hrChildren.some((child) => isPayrollPage(child))
    ? { routes }
    : takePayroll(routes, hr);
  const hasPayrollRecord = traverseTreeValues(routes, isPayrollPage).length > 0;
  const hasLegacyMenu =
    Boolean(transferred.payroll || performanceGroup) ||
    hrChildren.some(
      (child) =>
        !child.meta?.hideInMenu &&
        (isPayrollPage(child) ||
          (child.path === performancePath &&
            child.children?.some((page) => !page.meta?.hideInMenu))),
    );
  const additions = hrPages
    .filter(
      (page) =>
        (page.codes.some((permission) => codes.includes(permission)) ||
          (page.component === workbenchComponent && hasLegacyMenu)) &&
        (page.component !== payrollComponent || !hasPayrollRecord) &&
        (!page.adminOnly || roles.includes('super_admin')) &&
        !hrChildren.some(
          (child) =>
            child.component === page.component ||
            child.path === `${directoryPath}/${page.path}`,
        ),
    )
    .map((page) => ({
      component: page.component,
      meta: { title: page.title, icon: page.icon, order: page.order },
      name: page.name,
      path: `${directoryPath}/${page.path}`,
    }));
  const children: RouteRecordStringComponent[] = [
    ...hrChildren,
    ...(transferred.payroll ? [transferred.payroll] : []),
    ...(post ? [post] : []),
    ...additions,
    ...(performanceGroup ? [performanceGroup] : []),
  ];
  const landing = children.find(
    (child) =>
      child.component === workbenchComponent && !child.meta?.hideInMenu,
  );
  if (
    !performanceGroup &&
    !transferred.payroll &&
    !post &&
    additions.length === 0 &&
    (!landing || hr?.redirect === landing.path)
  )
    return routes;

  const group: RouteRecordStringComponent = {
    ...(hr ?? {
      component: 'BasicLayout',
      meta: { icon: 'lucide:users', order: 22, title: '人事部门' },
      name: 'FdmHrNavigation',
      path: hrPath,
    }),
    children,
    redirect:
      landing?.path ??
      hr?.redirect ??
      hrChildren.find((page) => !page.meta?.hideInMenu)?.path ??
      post?.path ??
      additions[0]?.path ??
      performanceGroup?.redirect,
  };
  const retained = transferred.routes.filter(
    (route) => !performanceGroup || route !== performance,
  );
  return hr
    ? retained.map((route) => (route === hr ? group : route))
    : [...retained, group];
}
