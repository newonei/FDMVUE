import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import RecruitmentEditor from './RecruitmentEditor.vue';
const net = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: net }));
vi.mock('@vben/hooks', () => ({
  useAppConfig: () => ({ apiURL: '/admin-api' }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return testComponents();
});

let dispose: (() => void) | undefined;
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount(mode: string, status = 'CONFIRMED') {
  const host = document.createElement('div');
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(RecruitmentEditor, {
          open: true,
          mode,
          section: 'INTERVIEWS',
          row: { id: 4, company_id: 2, dept_id: 8, status },
          directory: { companies: [], departments: [], posts: [], scopes: [] },
        }),
    }),
  );
  app.mount(host);
  dispose = () => app.unmount();
  await flush();
  return host;
}
const save = (host: HTMLElement) =>
  [...host.querySelectorAll('button')]
    .find((e) => e.textContent?.trim() === '确认保存')!
    .click();
beforeEach(() => {
  net.post.mockReset();
  net.get.mockReset();
});
afterEach(() => dispose?.());

it('submits an elapsed unconfirmed slot through its original interview action', async () => {
  const host = await mount('TIMEOUT', 'INVITED');
  expect(host.textContent).toContain('北京时间');
  expect(net.post).not.toHaveBeenCalled();
  save(host);
  await flush();
  expect(net.post).toHaveBeenCalledWith(
    '/fdmhrm/recruitment/interviews/4/action',
    {
      action: 'TIMEOUT',
      reason: '',
    },
  );
});

it('generates a fresh confirmed-meeting link on explicit HR action and shows the resulting candidate URL', async () => {
  net.post.mockResolvedValue({ tenantId: 1, token: 'Q'.repeat(43) });
  const host = await mount('LINK');
  expect(host.textContent).toContain('申请改期或拒绝');
  expect(net.post).not.toHaveBeenCalled();
  save(host);
  await flush();
  expect(net.post).toHaveBeenCalledWith(
    '/fdmhrm/recruitment/interviews/4/link',
  );
  const link = host.querySelector<HTMLInputElement>('input[readonly]')!.value;
  expect(new URL(link).hash).toBe(`#tenant=1&token=${'Q'.repeat(43)}`);
});
it('requires the HR operator to record a reason before lodging an actual change request', async () => {
  const host = await mount('CHANGE');
  save(host);
  await flush();
  expect(net.post).not.toHaveBeenCalled();
  const note = host.querySelector('input')!;
  note.value = '候选人来电反馈时间冲突';
  note.dispatchEvent(new Event('input'));
  await flush();
  save(host);
  await flush();
  expect(net.post).toHaveBeenCalledWith(
    '/fdmhrm/recruitment/interviews/4/action',
    { action: 'CHANGE', reason: '候选人来电反馈时间冲突' },
  );
});
