import { createMemoryHistory, createRouter } from 'vue-router';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createRouterGuard } from './guard';

const mocks = vi.hoisted(() => ({
  access: {
    accessToken: null as null | string,
    isAccessChecked: false,
    setAccessMenus: vi.fn(),
    setAccessRoutes: vi.fn(),
    setIsAccessChecked(value: boolean) {
      this.isAccessChecked = value;
    },
  },
  fetchPermission: vi.fn(),
  generateAccess: vi.fn(),
  loadDictionary: vi.fn(),
  reportFailure: vi.fn(),
  setStage: vi.fn(),
}));

vi.mock('@vben/constants', () => ({ LOGIN_PATH: '/auth/login' }));
vi.mock('@vben/locales', () => ({ $t: (key: string) => key }));
vi.mock('@vben/preferences', () => ({
  preferences: {
    app: { defaultHomePath: '/app-home' },
    transition: { progress: false },
  },
}));
vi.mock('@vben/stores', () => ({
  useAccessStore: () => mocks.access,
  useDictStore: () => ({ setDictCacheByApi: mocks.loadDictionary }),
  useUserStore: () => ({ setUserRoles: vi.fn() }),
}));
vi.mock('@vben/utils', () => ({
  startProgress: vi.fn(),
  stopProgress: vi.fn(),
}));
vi.mock('ant-design-vue', () => ({ message: { loading: () => vi.fn() } }));
vi.mock('#/api/system/dict/data', () => ({ getSimpleDictDataList: vi.fn() }));
vi.mock('#/router/routes', () => ({
  accessRoutes: [],
  coreRouteNames: ['Login'],
}));
vi.mock('#/store', () => ({
  useAuthStore: () => ({ fetchUserInfo: mocks.fetchPermission }),
}));
vi.mock('#/utils/startup-state', () => ({
  reportStartupFailure: mocks.reportFailure,
  setStartupStage: mocks.setStage,
}));
vi.mock('#/views/fdmmcp/experience/DesktopCaptureTransfer', () => ({
  rememberCapture: vi.fn(),
}));
vi.mock('./access', () => ({ generateAccess: mocks.generateAccess }));

function makeRouter() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { component: {}, name: 'Home', path: '/app-home' },
      { component: {}, name: 'Login', path: '/auth/login' },
    ],
  });
  router.onError(vi.fn());
  createRouterGuard(router);
  return router;
}

describe('startup stages in the router', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.access.accessToken = 'test-token';
    mocks.access.isAccessChecked = false;
  });

  it('tracks permissions, then menu generation, then loading the target route', async () => {
    mocks.loadDictionary.mockReturnValue(new Promise(() => {}));
    mocks.fetchPermission.mockImplementation(async () => {
      expect(mocks.setStage).toHaveBeenLastCalledWith('permission');
      return { user: { homePath: '/app-home' } };
    });
    mocks.generateAccess.mockImplementation(async () => {
      expect(mocks.setStage).toHaveBeenLastCalledWith('menu');
      return { accessibleMenus: [], accessibleRoutes: [] };
    });

    const router = makeRouter();
    await router.push('/app-home');

    expect(router.currentRoute.value.path).toBe('/app-home');
    expect(mocks.setStage).toHaveBeenLastCalledWith('route');
    expect(mocks.reportFailure).not.toHaveBeenCalled();
  });

  it('reports a permission request failure with an active session and preserves the error', async () => {
    const error = new Error('Permissions unavailable');
    mocks.fetchPermission.mockRejectedValue(error);

    await expect(makeRouter().push('/app-home')).rejects.toBe(error);

    expect(mocks.reportFailure).toHaveBeenCalledWith('permission');
    expect(mocks.generateAccess).not.toHaveBeenCalled();
  });

  it('leaves the login redirect intact when the old permission request fails after session expiry', async () => {
    const error = { code: 401 };
    const router = makeRouter();
    mocks.fetchPermission.mockImplementation(async () => {
      mocks.access.accessToken = null;
      await router.replace('/auth/login');
      throw error;
    });

    await expect(router.push('/app-home')).rejects.toBe(error);
    await router.isReady();

    expect(router.currentRoute.value.path).toBe('/auth/login');
    expect(mocks.reportFailure).not.toHaveBeenCalled();
    expect(mocks.generateAccess).not.toHaveBeenCalled();
  });
});
