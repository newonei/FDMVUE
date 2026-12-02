import { createApp, nextTick } from 'vue';

import { beforeEach, expect, it, vi } from 'vitest';

import ReviewEvidence from './ReviewEvidence.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({ hasAccessByCodes: () => true }),
}));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const shared = loaded.testComponents();
  return {
    ...shared,
    Modal: Object.assign(shared.Modal, {
      confirm: (c: { onOk: () => Promise<unknown> }) => c.onOk(),
    }),
  };
});
const e = {
  sourceKind: 'PORTFOLIO',
  sourceId: 8,
  revision: 2,
  title: '受控作品',
  description: '本人选择的这条描述',
  archiveRef: 'WORK-8',
  verificationNote: '已核原件',
};
const tick = async () => {
  await new Promise((r) => setTimeout(r, 0));
  await nextTick();
};
beforeEach(() => vi.resetAllMocks());
it('本人逐条确认本次主管并可立即撤回，授权绑定来源版本和受众账号', async () => {
  let selected = false;
  api.get.mockImplementation(async () => ({
    owner: true,
    open: true,
    recipientId: '20',
    recipientName: '主管乙',
    shared: selected ? [e] : [],
    available: [e],
  }));
  api.post.mockImplementation(async (_, data) => {
    selected = data.enable;
    return true;
  });
  const app = createApp(ReviewEvidence, { reviewId: 33 });
  const root = document.createElement('div');
  try {
    app.mount(root);
    await tick();
    expect(root.textContent).toContain('主管乙');
    expect(api.post).not.toHaveBeenCalled();
    [...root.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === '授权本次主管查看')!
      .click();
    await tick();
    expect(api.post).toHaveBeenCalledWith('/fdmhrm/growth/portfolio/share', {
      reviewId: 33,
      source: 'PORTFOLIO',
      sourceId: 8,
      revision: 2,
      enable: true,
      recipientUserId: 20,
    });
    [...root.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === '撤回本条授权')!
      .click();
    await tick();
    expect(api.post).toHaveBeenLastCalledWith(
      '/fdmhrm/growth/portfolio/self/revoke',
      {
        reviewId: 33,
        source: 'PORTFOLIO',
        sourceId: 8,
        revision: 2,
        enable: false,
        recipientUserId: undefined,
      },
    );
  } finally {
    app.unmount();
  }
});
it('面谈主管只阅读已分享的条目，不出现本人资料选择和授权操作', async () => {
  api.get.mockResolvedValue({ owner: false, shared: [e], available: [] });
  const app = createApp(ReviewEvidence, { reviewId: 34 });
  const root = document.createElement('div');
  try {
    app.mount(root);
    await tick();
    expect(root.textContent).toContain('WORK-8');
    expect(root.querySelector('button')).toBeNull();
    expect(api.get).toHaveBeenCalledWith('/fdmhrm/growth/portfolio/review', {
      params: { id: 34 },
    });
  } finally {
    app.unmount();
  }
});
