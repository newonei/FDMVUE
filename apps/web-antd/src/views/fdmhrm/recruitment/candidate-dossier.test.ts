import { createApp, nextTick } from 'vue';

import { beforeEach, expect, it, vi } from 'vitest';

import CandidateDossier from './CandidateDossier.vue';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  delete: vi.fn(),
}));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const shared = testComponents();
  return {
    ...shared,
    Divider: shared.Space,
    message: { ...shared.message, warning: vi.fn() },
  };
});
const tick = async () => {
  await new Promise((r) => setTimeout(r, 0));
  await nextTick();
};
const result = {
  versions: [
    {
      id: 7,
      versionNo: 1,
      sourceKind: 'CANDIDATE',
      archiveRef: 'CV-07',
      verification: 'PENDING',
      retainUntil: '2030-01-01',
      experiences: [
        {
          kind: 'PROJECT',
          organization: '样例',
          role: '整理',
          startDate: '2025-01-01',
        },
      ],
    },
  ],
  links: [],
  journeys: [
    { candidateId: 1, applicationId: 15, interviewId: 18, roundNo: 2 },
  ],
  consentUntil: '2030-01-01',
};
beforeEach(() => {
  vi.resetAllMocks();
  api.get.mockResolvedValue(result);
  api.post.mockResolvedValue(true);
});
function button(root: Element, label: string) {
  return [...root.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
}
function input(root: Element, label: string, value: string) {
  const field = root.querySelector<HTMLInputElement>(
    `[data-field="${label}"] input`,
  )!;
  field.value = value;
  field.dispatchEvent(new Event('input'));
}
it('查询人才储备可见的简历与原始应聘编号，管理操作按授权展示', async () => {
  const props = { candidate: 1, manage: false, name: '样例' };
  const app = createApp(CandidateDossier, props);
  const root = document.createElement('div');
  try {
    app.mount(root);
    await tick();
    expect(api.get).toHaveBeenCalledWith(
      '/fdmhrm/recruitment/candidates/1/dossier',
    );
    expect(root.textContent).toContain('CV-07');
    expect(root.textContent).toContain('应聘 #15');
    expect(root.textContent).toContain('面试 #18');
    expect(button(root, '登记简历版本')).toBeUndefined();
    expect(button(root, '人工核验')).toBeUndefined();
    expect(root.textContent).not.toContain('对照候选记录');
  } finally {
    app.unmount();
  }
});
it('登记版本保留同一办理号重试，人工核验要求受控凭证', async () => {
  const app = createApp(CandidateDossier, { candidate: 1, manage: true });
  const root = document.createElement('div');
  try {
    app.mount(root);
    await tick();
    button(root, '登记简历版本')!.click();
    await tick();
    input(root, '内部档案编号', 'CV-NEW');
    await nextTick();
    api.post.mockRejectedValueOnce(new Error('模拟网络中断'));
    button(root, '保存新版本')!.click();
    await tick();
    expect(root.textContent).toContain('模拟网络中断');
    button(root, '保存新版本')!.click();
    await tick();
    const first = api.post.mock.calls[0]![1];
    const retry = api.post.mock.calls[1]![1];
    expect(first).toMatchObject({
      source: 'CANDIDATE',
      archiveRef: 'CV-NEW',
      retainUntil: '2030-01-01',
      experiences: [],
    });
    expect(first.requestKey).toBeTruthy();
    expect(retry.requestKey).toEqual(first.requestKey);
    button(root, '人工核验')!.click();
    await nextTick();
    button(root, '保存核验')!.click();
    await tick();
    expect(api.post).toHaveBeenCalledTimes(2);
    input(root, '核验凭证编号', 'CHECK-2026');
    await nextTick();
    button(root, '保存核验')!.click();
    await tick();
    expect(api.post).toHaveBeenCalledWith(
      '/fdmhrm/recruitment/candidates/1/dossier/versions/7/verify',
      { decision: 'VERIFIED', evidenceRef: 'CHECK-2026' },
    );
  } finally {
    app.unmount();
  }
});
