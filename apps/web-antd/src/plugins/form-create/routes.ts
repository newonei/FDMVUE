import type { App } from 'vue';
import type { Router } from 'vue-router';

import type { RouteRecordStringComponent } from '@vben/types';

import { traverseTreeValues } from '@vben/utils';

const formCreateViews = new Set([
  'bpm/form/designer/index',
  'bpm/form/index',
  'bpm/model/definition/index',
  'bpm/model/form/index',
  'bpm/model/index',
  'bpm/processInstance/create/index',
  'bpm/processInstance/detail/index',
  'infra/build/index',
]);

export function markFormCreateRoutes(routes: RouteRecordStringComponent[]) {
  traverseTreeValues(routes, (route) => {
    const component = route.component
      ?.replace(/^(\.\.?\/)+/, '')
      .replace(/^\/?(?:views\/)?/, '')
      .replace(/\.vue$/, '');
    if (route.meta && component && formCreateViews.has(component)) {
      route.meta.requiresFormCreate = true;
    }
  });
}

export function installFormCreateRouteGuard(app: App, router: Router) {
  let installed = false;

  router.beforeResolve(async (to) => {
    if (installed || to.meta.requiresFormCreate !== true) return;

    const { setupFormCreate } = await import('./index');
    if (!installed) {
      setupFormCreate(app);
      installed = true;
    }
  });
}
