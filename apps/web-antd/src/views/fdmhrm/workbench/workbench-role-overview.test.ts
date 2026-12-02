import type { WorkbenchRole } from './WorkbenchRoleOverview.vue';

import { createApp, defineComponent, h, nextTick, reactive } from 'vue';

import { afterEach, expect, it, vi } from 'vitest';

import WorkbenchRoleOverview from './WorkbenchRoleOverview.vue';

const employee: WorkbenchRole = {
  key: 'self',
  label: '员工',
  actions: [
    {
      key: 'mine',
      label: '我的申请',
      description: '等待复核',
      count: 0,
      unit: '条',
    },
    { key: 'profile', label: '我的档案' },
  ],
};
const manager: WorkbenchRole = {
  key: 'team',
  label: '主管',
  actions: [{ key: 'inbox', label: '直属团队待办', count: 8, unit: '条' }],
};

const clean: Array<() => void> = [];
afterEach(() => clean.splice(0).forEach((fn) => fn()));

function mount(roles: WorkbenchRole[] = [employee, manager], initial?: string) {
  const state = reactive({
    roles,
    selected: initial,
    loading: false,
    error: false,
  });
  const open = vi.fn();
  const retry = vi.fn();
  const root = document.createElement('div');
  document.body.append(root);
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(WorkbenchRoleOverview, {
          roles: state.roles,
          modelValue: state.selected,
          loading: state.loading,
          error: state.error,
          'onUpdate:modelValue': (value: string) => {
            state.selected = value;
          },
          onOpen: open,
          onRetry: retry,
        }),
    }),
  );
  app.mount(root);
  clean.push(() => {
    app.unmount();
    root.remove();
  });
  return { root, state, open, retry };
}
function action(root: HTMLElement, label: string) {
  return [...root.querySelectorAll<HTMLButtonElement>('.role-action')].find(
    (button) => button.querySelector('strong')?.textContent?.trim() === label,
  );
}

it('只显示已授权角色的事项，真实零数与纯入口有不同表达', async () => {
  const { root, state, open } = mount();
  expect(state.selected).toBe('self');
  expect(action(root, '我的申请')?.textContent).toContain('0条');
  expect(action(root, '我的档案')?.querySelector('.action-metric')).toBeNull();
  expect(action(root, '直属团队待办')).toBeUndefined();
  action(root, '我的档案')?.click();
  expect(open).toHaveBeenCalledWith('profile', 'self');

  root.querySelectorAll<HTMLButtonElement>('[role=tab]')[1]?.click();
  await nextTick();
  expect(root.textContent).not.toContain('我的档案');
  expect(action(root, '直属团队待办')?.textContent).toContain('8条');
  action(root, '直属团队待办')?.click();
  expect(open).toHaveBeenLastCalledWith('inbox', 'team');
  state.roles = [employee];
  await nextTick();
  expect(state.selected).toBe('self');
  expect(root.textContent).not.toContain('直属团队待办');
  expect(root.querySelector('[role=tablist]')).toBeNull();
});

it('读取中、失败、暂缺和零条分别展示；失败时仍可进入获权业务或重试', async () => {
  const { root, state, open, retry } = mount([
    {
      key: 'hr',
      label: '人事',
      actions: [
        { key: 'requests', label: '待核申请', count: 11, loading: true },
        { key: 'roster', label: '员工任职', count: null },
        { key: 'issues', label: '待办异常', count: 7, error: true },
      ],
    },
  ]);
  expect(action(root, '待核申请')?.textContent).toContain('读取中');
  expect(action(root, '待核申请')?.textContent).not.toContain('11');
  expect(action(root, '员工任职')?.textContent).toContain('暂无统计');
  expect(action(root, '待办异常')?.textContent).toContain('读取失败');
  expect(action(root, '待办异常')?.textContent).not.toContain('7');
  root.querySelector<HTMLButtonElement>('.role-retry button')?.click();
  expect(retry).toHaveBeenCalledOnce();
  action(root, '待办异常')?.click();
  expect(open).toHaveBeenCalledWith('issues', 'hr');

  state.roles = [employee];
  state.error = true;
  await nextTick();
  expect(action(root, '我的申请')?.textContent).not.toContain('0');
  expect(action(root, '我的档案')?.querySelector('.action-metric')).toBeNull();
});

it('空角色授权和空操作都有准确空态；加载失败不会显示为零', async () => {
  const { state, root } = mount([]);
  expect(root.textContent).toContain('当前账号暂无已授权的工作入口');
  expect(root.querySelector('button')).toBeNull();
  state.loading = true;
  await nextTick();
  expect(root.textContent).toContain('正在读取工作入口');
  state.loading = false;
  state.error = true;
  await nextTick();
  expect(root.textContent).toContain('工作入口读取失败');
  expect(root.textContent).not.toContain('暂无已授权');
  state.error = false;
  state.roles = [{ key: 'employee', label: '员工', actions: [] }];
  await nextTick();
  expect(root.textContent).toContain('此角色暂无可办理事项');
});

it('方向键和 Home/End 切换角色，获得焦点的标签对应可见面板', async () => {
  const { root, state } = mount();
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role=tab]')];
  tabs[0]!.focus();
  for (const [key, index] of [
    ['End', 1],
    ['ArrowRight', 0],
    ['ArrowLeft', 1],
    ['Home', 0],
  ] as const) {
    (document.activeElement as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true }),
    );
    await nextTick();
    expect(document.activeElement).toBe(tabs[index]);
    expect(tabs[index]?.getAttribute('aria-selected')).toBe('true');
    expect(
      root.querySelector('[role=tabpanel]')?.getAttribute('aria-labelledby'),
    ).toBe(tabs[index]?.id);
    expect(state.selected).toBe(index ? 'team' : 'self');
  }
});
