import type { PanelReviewState } from '#/api/fdmhrm/panel-review';

import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import TalentPanel from './TalentPanel.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 11 } }),
}));
vi.mock('@vben/access', () => ({
  useAccess: () => ({ hasAccessByCodes: () => true }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const stubs = testComponents();
  const box = defineComponent(
    (_, { slots }) =>
      () =>
        h('div', slots.default?.()),
  );
  const select = defineComponent({
    props: ['value', 'options'],
    emits: ['update:value'],
    setup(p, { emit }) {
      return () =>
        h(
          'select',
          {
            value: p.value,
            onChange: (e: Event) =>
              emit('update:value', (e.target as HTMLSelectElement).value),
          },
          [
            h('option'),
            ...(p.options ?? []).map((o: { label: string; value: string }) =>
              h('option', { value: o.value }, o.label),
            ),
          ],
        );
    },
  });
  return { ...stubs, Select: select, Divider: box, InputNumber: stubs.Input };
});
const base = '/fdmhrm/recruitment/interviews/8/panel';
const blind: PanelReviewState = {
  status: 'BLIND',
  missing: [11],
  allVisible: false,
  canSubmit: true,
  canRaise: false,
  canResolve: false,
  evidenceLocked: false,
  opinions: [],
  dispute: {},
};
const localProof = {
  author_id: 11,
  competency: 'QUALITY',
  evidence_level: 3,
  observation: '本人岗位证据',
  source_ref: '质检-W8',
};
const sealed = {
  authorId: 10,
  createTime: '2025-05-05',
  recommendation: 'ADVANCE' as const,
  rationale: '主管封存的结论',
  sourceRef: '现场单A',
};
let app: ReturnType<typeof createApp>,
  current: PanelReviewState,
  el: HTMLElement,
  rows: (typeof localProof)[];
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount() {
  el = document.createElement('div');
  app = createApp(TalentPanel, {
    mode: 'panel',
    row: { id: 8, company_id: 2, dept_id: 8, name: '测试', status: 'ATTENDED' },
    directory: { companies: [], departments: [], posts: [], scopes: [] },
    manage: false,
  });
  app.mount(el);
  await tick();
}
async function click(text: string) {
  [...el.querySelectorAll('button')]
    .find((b) => b.textContent?.trim() === text)!
    .click();
  await tick();
}
async function input(label: string, value: string) {
  const n = el.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
  n.value = value;
  n.dispatchEvent(new Event(n.tagName === 'SELECT' ? 'change' : 'input'));
  await tick();
}
async function submit(label: string) {
  el.querySelector(`[aria-label="${label}"]`)!
    .closest('form')!
    .dispatchEvent(new Event('submit', { cancelable: true }));
  await tick();
}
beforeEach(() => {
  current = { ...blind };
  rows = [localProof];
  api.post.mockReset().mockResolvedValue(true);
  api.get.mockReset().mockImplementation(async () => ({
    lead: 10,
    reviewers: [11],
    evidence: rows,
    panelReview: current,
  }));
});
afterEach(() => app.unmount());
it('经办从具体联合面试读本人证据，独立提交后刷新面板并锁定本人的修改', async () => {
  await mount();
  expect(api.get).toHaveBeenCalledWith(base);
  expect(el.textContent).toContain('本人岗位证据');
  expect(el.textContent).not.toContain('主管封存的结论');
  await input('本人建议', 'DO_NOT_ADVANCE');
  await input('判断依据', '独立核对质量');
  await input('对应凭据编号', 'W-8');
  api.post.mockRejectedValueOnce(new Error('网络中断'));
  await submit('本人建议');
  expect(el.textContent).toContain('网络中断');
  current = {
    ...blind,
    status: 'CONFLICT',
    missing: [],
    allVisible: true,
    opinions: [sealed],
    canSubmit: false,
    evidenceLocked: true,
  };
  await submit('本人建议');
  expect(api.post.mock.calls[0]).toEqual(api.post.mock.calls[1]);
  expect(api.post).toHaveBeenCalledWith(`${base}/opinion`, {
    recommendation: 'DO_NOT_ADVANCE',
    rationale: '独立核对质量',
    sourceRef: 'W-8',
  });
  expect(el.textContent).toContain('主管封存的结论');
  expect(el.textContent).toContain('待独立复核');
  expect(el.textContent).not.toContain('保存本人岗位证据');
  expect(el.textContent).not.toContain('签署独立复核');
});
it('一致意见可以明确提出异议，获准的独立复核人填写依据并保留原意见', async () => {
  current = {
    ...blind,
    status: 'AGREED',
    allVisible: true,
    evidenceLocked: true,
    canSubmit: false,
    canRaise: true,
    opinions: [sealed],
  };
  await mount();
  await input('需要复核的分歧', '请复核不同材料的日期');
  current = {
    ...current,
    status: 'CONFLICT',
    canRaise: false,
    canResolve: true,
    dispute: { raisedBy: 11, raiseNote: '请复核不同材料的日期' },
  };
  await submit('需要复核的分歧');
  expect(api.post).toHaveBeenCalledWith(`${base}/dispute`, {
    reason: '请复核不同材料的日期',
  });
  await input('独立复核处置', '已核对原件');
  await input('复核凭据编号', '档-1');
  current = {
    ...current,
    status: 'REVIEWED',
    canResolve: false,
    dispute: {
      ...current.dispute,
      resolvedBy: 13,
      resolution: '已核对原件',
      sourceRef: '档-1',
    },
  };
  await submit('独立复核处置');
  expect(api.post).toHaveBeenCalledWith(`${base}/resolve`, {
    resolution: '已核对原件',
    sourceRef: '档-1',
  });
  expect(el.textContent).toContain('独立复核人 #13');
  expect(el.textContent).toContain('主管封存的结论');
});
it('刷新被拒后清除已经显示的场次资料，历史场次不显示补签按钮', async () => {
  current = { ...blind, status: 'HISTORICAL', canSubmit: false };
  await mount();
  expect(el.textContent).toContain('历史已结案');
  expect(el.textContent).not.toContain('封存本人最终意见');
  api.get.mockRejectedValueOnce(new Error('已撤销该部门权限'));
  await click('刷新面评');
  expect(el.textContent).toContain('已撤销该部门权限');
  expect(el.textContent).not.toContain('本人岗位证据');
});
