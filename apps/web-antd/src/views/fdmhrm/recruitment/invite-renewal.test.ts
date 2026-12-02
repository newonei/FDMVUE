import type { RenewalRow, RenewalState } from '#/api/fdmhrm/invite-renewal';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import InviteRenewalInbox from './InviteRenewalInbox.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/hooks', () => ({
  useAppConfig: () => ({ apiURL: '/admin-api' }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const stubs = testComponents();
  return { ...stubs, Pagination: stubs.Space };
});
const base = '/fdmhrm/recruitment/invite-renewals';
const dept = ref(8);
const row: RenewalRow = {
  id: 1,
  interviewId: 4,
  candidateId: 2,
  applicationId: 3,
  roundNo: 2,
  startAt: '2030-11-02 14:00',
  companyId: 6,
  deptId: 8,
  candidateName: '申请人',
  upcoming: 1,
  state: 'PENDING',
  requestedAt: '2025-11-02',
};
let app: ReturnType<typeof createApp>, current: RenewalRow, el: HTMLElement;
const reschedule = vi.fn();
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount() {
  app = createApp(
    defineComponent(
      () => () =>
        h(InviteRenewalInbox, {
          companyId: 6,
          deptId: dept.value,
          revision: 0,
          onReschedule: reschedule,
        }),
    ),
  );
  el = document.createElement('div');
  app.mount(el);
  await tick();
}
async function click(label: string) {
  [...el.querySelectorAll('button')]
    .find((b) => b.textContent?.trim() === label)!
    .click();
  await tick();
}
async function change(label: string, value: string) {
  const n = el.querySelector<HTMLInputElement | HTMLSelectElement>(
    `[aria-label="${label}"]`,
  )!;
  n.value = value;
  n.dispatchEvent(new Event(n.tagName === 'SELECT' ? 'change' : 'input'));
  await tick();
}
function field() {
  return el.querySelector<HTMLInputElement>(
    '[aria-label="本次生成的候选人回执链接"]',
  );
}
beforeEach(() => {
  dept.value = 8;
  current = { ...row };
  reschedule.mockReset();
  api.post.mockReset();
  api.get
    .mockReset()
    .mockImplementation(
      async (
        _path: string,
        { params }: { params: { deptId: number; status: RenewalState } },
      ) => ({
        list:
          params.status === current.state && params.deptId === 8
            ? [current]
            : [],
        total: params.status === current.state ? 1 : 0,
      }),
    );
});
afterEach(() => app.unmount());
it('经办先核对原渠道，登记结论后另行签发，只在当次显示候选人片段链接', async () => {
  await mount();
  expect(api.get).toHaveBeenCalledWith(`${base}/page`, {
    params: {
      companyId: 6,
      deptId: 8,
      status: 'PENDING',
      pageNo: 1,
      pageSize: 20,
    },
  });
  await click('核对原登记资料');
  expect(el.textContent).toContain('原登记的联系渠道');
  expect(api.post).not.toHaveBeenCalled();
  await change('核验凭据编号', '登记-8');
  await change('核验结论', '已核对');
  api.post.mockImplementationOnce(async () => {
    current = {
      ...current,
      state: 'VERIFIED',
      reviewedBy: 13,
      basisRef: '登记-8',
      reviewNote: '已核对',
    };
    return true;
  });
  el.querySelector('form')!.dispatchEvent(
    new Event('submit', { cancelable: true }),
  );
  await tick();
  expect(api.post).toHaveBeenCalledWith(`${base}/1/review`, {
    decision: 'VERIFY',
    basisRef: '登记-8',
    note: '已核对',
  });
  expect(field()).toBeNull();
  await change('申请状态', 'VERIFIED');
  expect(el.textContent).toContain('登记-8');
  api.post.mockImplementationOnce(async () => {
    current = { ...current, state: 'ISSUED' };
    return { state: 'ISSUED', link: { tenantId: 1, token: 'x'.repeat(43) } };
  });
  await click('为原场生成新回执');
  expect(api.post).toHaveBeenCalledWith(`${base}/1/issue`);
  const href = new URL(field()!.value);
  expect(href.pathname).toBe('/admin-api/fdmhrm/recruitment/invitation');
  expect(href.search).toBe('');
  expect(href.hash).toContain('#tenant=1&token=');
  await change('申请状态', 'ISSUED');
  expect(field()).toBeNull();
  expect(el.textContent).not.toContain('为原场生成新回执');
});
it('已过开始时间只能交给原场改期；重试遇已签发结果不会再显示凭证', async () => {
  current = { ...current, state: 'VERIFIED', upcoming: 0 };
  await mount();
  await change('申请状态', 'VERIFIED');
  expect(el.textContent).not.toContain('为原场生成新回执');
  await click('改约到新场次');
  expect(reschedule).toHaveBeenCalledWith(current);
  expect(api.post).not.toHaveBeenCalled();
  current = { ...current, upcoming: 1 };
  await click('刷新申请');
  api.post.mockResolvedValueOnce({ state: 'ALREADY_ISSUED', link: null });
  await click('为原场生成新回执');
  expect(field()).toBeNull();
  expect(el.textContent).toContain('这份申请已生成回执');
});
it('申请视图切换部门或卸载后丢弃迟到的已签发链接', async () => {
  current = { ...current, state: 'VERIFIED' };
  await mount();
  await change('申请状态', 'VERIFIED');
  let resolve!: (value: unknown) => void;
  api.post.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  await click('为原场生成新回执');
  dept.value = 9;
  await tick();
  expect(el.textContent).not.toContain(current.candidateName);
  resolve({ state: 'ISSUED', link: { tenantId: 1, token: 'private' } });
  await tick();
  expect(field()).toBeNull();
  expect(el.textContent).not.toContain('新回执已生成');
});
