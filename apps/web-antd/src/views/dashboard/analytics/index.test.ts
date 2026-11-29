import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';

import DashboardHome from './index.vue';

const mocks = vi.hoisted(() => ({
  approvals: vi.fn(),
  bpm: vi.fn(),
  dingTalk: vi.fn(),
  permissions: new Set<string>(),
  portalRequest: vi.fn(),
}));

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes.some((code) => mocks.permissions.has(code)),
    hasAccessByRoles: () => false,
  }),
}));
vi.mock('@vben/hooks', () => ({ useBuildInfo: () => ({}) }));
vi.mock('@vben/icons', () => ({ IconifyIcon: 'span' }));
vi.mock('@vben/preferences', () => ({ preferences: { app: {} } }));
vi.mock('@vben/stores', () => ({ useUserStore: () => ({}) }));
vi.mock('ant-design-vue', () => ({
  Avatar: 'span',
  Button: 'button',
  Empty: 'div',
  Modal: 'div',
  Skeleton: Object.assign(() => h('span'), { Button: 'span' }),
  Tabs: Object.assign(() => h('div'), { TabPane: 'div' }),
  Tag: 'span',
}));
vi.mock('#/api/bpm/task', () => ({ getTaskTodoPage: mocks.bpm }));
vi.mock('#/api/fdmdingtalk/approval', () => ({
  getDingTalkApprovalTodoCount: mocks.dingTalk,
}));
vi.mock('#/api/fdmdata/dashboard', () => ({
  getFdmDashboardBuildInfo: () => Promise.resolve({}),
  getFdmDashboardPublishedNoticePage: () => Promise.resolve({ list: [] }),
}));
vi.mock('#/api/fdmplatform/approval-inbox', () => ({
  getApprovalTasks: mocks.approvals,
}));
vi.mock('#/api/request', () => ({ requestClient: { get: mocks.portalRequest } }));
vi.mock('#/api/system/notice', () => ({ getNoticePage: vi.fn() }));
vi.mock('#/api/system/notify/message', () => ({
  getUnreadNotifyMessageCount: () => Promise.resolve(2),
  getUnreadNotifyMessageList: () => Promise.resolve([]),
}));

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
}

let cleanup: (() => void) | undefined;

async function mount() {
  const container = document.createElement('div');
  const app = createApp(DashboardHome);
  app.directive('dompurify-html', () => {});
  app.mount(container);
  cleanup = () => app.unmount();
  await settle();
  return container;
}

function taskPage(name: string, total: number) {
  return {
    list: [{ id: 'task', name: '审批', processInstance: { name } }],
    total,
  };
}

describe('dashboard work loading', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.permissions.clear();
  });

  afterEach(() => cleanup?.());

  it('renders successful sources while a portal and approval request are pending', async () => {
    mocks.permissions.add('bpm:task:query');
    mocks.permissions.add('fdmdingtalk:approval:query');
    mocks.permissions.add('fdmplatform:portal:finance');
    mocks.permissions.add('fdmplatform:portal:trade');
    const bpm = Promise.withResolvers<ReturnType<typeof taskPage>>();
    const finance = Promise.withResolvers<unknown>();
    mocks.bpm.mockReturnValue(bpm.promise);
    mocks.dingTalk.mockResolvedValue({ count: 1 });
    mocks.portalRequest.mockImplementation((path: string) =>
      path === '/fdmplatform/v1/portal/finance/todos'
        ? finance.promise
        : Promise.resolve({ todos: [{ count: 2, key: 'receipt' }] }),
    );

    const home = await mount();
    const work = home.querySelector('.work-panel')!;
    expect(work.textContent).toContain('回款待确认');
    expect(work.textContent).toContain('钉钉里还有 1 项审批');
    expect(work.textContent).toContain('其余待办加载中');
    expect(home.querySelector('.home-lead')?.textContent).toContain('已读取 3 项');
    expect(home.querySelector('.stat:last-child .stat__value')?.textContent).toBe('2');
    expect(mocks.approvals).not.toHaveBeenCalled();
    expect(mocks.portalRequest.mock.calls).toEqual([
      ['/fdmplatform/v1/portal/finance/todos'],
      ['/fdmplatform/v1/portal/trade/todos'],
    ]);
    expect(mocks.bpm.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.portalRequest.mock.invocationCallOrder[0]!,
    );

    finance.reject(new Error('Unavailable'));
    await settle();
    expect(work.textContent).toContain('财务读取失败');
    expect(work.textContent).toContain('回款待确认');

    bpm.resolve(taskPage('流程报销', 12));
    await settle();
    expect(work.querySelector('.work-section__head strong')?.textContent).toBe('审批');
    expect(work.textContent).toContain('流程报销');
    expect(work.textContent).toContain('全部 12 条流程待办');
    expect(work.textContent).not.toContain('其余待办加载中');
  });

  it('distinguishes a zero count from loading and recovers on retry after a refresh fails', async () => {
    mocks.permissions.add('bpm:task:query');
    const first = Promise.withResolvers<{ list: []; total: number }>();
    mocks.bpm.mockReturnValueOnce(first.promise);
    mocks.bpm.mockRejectedValueOnce(new Error('Unavailable'));
    mocks.bpm.mockResolvedValueOnce(taskPage('请假审批', 1));

    const home = await mount();
    const work = home.querySelector('.work-panel')!;
    const refresh = home.querySelector<HTMLButtonElement>('.home-head__actions button')!;
    expect(work.querySelector('.work-loading')).toBeTruthy();
    expect(home.querySelector('.stat:first-child .stat__value')).toBeNull();

    first.resolve({ list: [], total: 0 });
    await settle();
    expect(home.querySelector('.stat:first-child .stat__value')?.textContent).toBe('0');
    expect(work.textContent).toContain('没有待办');

    refresh.click();
    await settle();
    expect(home.querySelector('.stat:first-child .stat__value')?.textContent).toBe('—');
    expect(work.textContent).toContain('流程待办读取失败');
    expect(work.textContent).not.toContain('没有待办');

    refresh.click();
    await settle();
    expect(home.querySelector('.stat:first-child .stat__value')?.textContent).toBe('1');
    expect(work.textContent).toContain('请假审批');
    expect(work.textContent).not.toContain('读取失败');
  });
});
