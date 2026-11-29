import type { RouteRecordStringComponent } from '@vben/types';

import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { expect, it, vi } from 'vitest';

import { installFormCreateRouteGuard, markFormCreateRoutes } from './routes';

const { loadRenderer, setupFormCreate } = vi.hoisted(() => ({
  loadRenderer: vi.fn(),
  setupFormCreate: vi.fn(),
}));

vi.mock('./index', () => {
  loadRenderer();
  return { setupFormCreate };
});

it('loads the renderer before entering a form route while keeping it off the homepage', async () => {
  const rendererRoute: RouteRecordStringComponent = {
    component: '../views/bpm/form/index.vue',
    meta: { title: 'Forms' },
    path: '/forms',
  };
  const homeRoute: RouteRecordStringComponent = {
    component: 'dashboard/analytics/index',
    meta: { title: 'Home' },
    path: '/',
  };
  markFormCreateRoutes([homeRoute, rendererRoute]);

  const view = { template: '<div />' };
  const app = createApp(view);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [homeRoute, rendererRoute].map(({ meta, path }) => ({
      component: view,
      meta,
      path,
    })),
  });
  installFormCreateRouteGuard(app, router);

  await router.push('/');
  expect(loadRenderer).not.toHaveBeenCalled();

  const setupCountsAtFormNavigation: number[] = [];
  router.afterEach(({ path }) => {
    if (path === '/forms')
      setupCountsAtFormNavigation.push(setupFormCreate.mock.calls.length);
  });
  await router.push('/forms');
  await router.push('/');
  await router.push('/forms');

  expect(loadRenderer).toHaveBeenCalledTimes(1);
  expect(setupCountsAtFormNavigation).toEqual([1, 1]);
  expect(setupFormCreate).toHaveBeenCalledExactlyOnceWith(app);
});
