import {
  initPreferences,
  preferences,
  updatePreferences,
} from '@vben/preferences';
import { unmountGlobalLoading } from '@vben/utils';

import { overridesPreferences, preferencesExtension } from './preferences';
import { resolveLegacyRoutePath } from './router/legacy-route-redirects';
import {
  finishStartup,
  reportStartupFailure,
  setStartupStage,
} from './utils/startup-state';
import { captureWorkbenchLogin } from './utils/workbench-login';

/**
 * 应用初始化完成之后再进行页面加载渲染
 */
async function initApplication() {
  setStartupStage('preferences');
  captureWorkbenchLogin(window);

  // name用于指定项目唯一标识
  // 用于区分不同项目的偏好设置以及存储数据的key前缀以及其他一些需要隔离的数据
  const env = import.meta.env.PROD ? 'prod' : 'dev';
  const appVersion = import.meta.env.VITE_APP_VERSION;
  const namespace = `${import.meta.env.VITE_APP_NAMESPACE}-${appVersion}-${env}`;

  // app偏好设置初始化
  await initPreferences({
    extension: preferencesExtension,
    namespace,
    overrides: overridesPreferences,
  });

  // web-antd 不启用 Ant Design 全局紧凑算法；迁移旧缓存，避免表单再次整体变矮。
  if (preferences.app.compact) {
    updatePreferences({ app: { compact: false } });
  }

  // 备案号以本项目配置为准；浏览器里缓存的旧备案号会优先生效，这里覆盖掉。
  const { icp, icpLink } = overridesPreferences.copyright ?? {};
  if (
    preferences.copyright.icp !== icp ||
    preferences.copyright.icpLink !== icpLink
  ) {
    updatePreferences({ copyright: { icp, icpLink } });
  }

  // Dashboard children changed from top-level paths (/analytics, /workspace)
  // to nested paths in v2026.07. Migrate persisted preferences before the
  // router is imported so an old default home path cannot land on the 404 page.
  const migratedHomePath = resolveLegacyRoutePath(
    preferences.app.defaultHomePath,
  );
  if (migratedHomePath !== preferences.app.defaultHomePath) {
    updatePreferences({ app: { defaultHomePath: migratedHomePath } });
  }

  // 启动应用并挂载
  // vue应用主要逻辑及视图
  setStartupStage('bootstrap');
  const { bootstrap } = await import('./bootstrap');
  await bootstrap(namespace);

  // 移除并销毁loading
  finishStartup();
  unmountGlobalLoading();
}

void initApplication().catch((error: unknown) => {
  reportStartupFailure('initialization');
  if (import.meta.env.DEV) {
    console.error('[FDM startup] Application initialization failed', error);
  }
});
