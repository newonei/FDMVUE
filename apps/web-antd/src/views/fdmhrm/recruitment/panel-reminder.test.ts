import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import PanelReminderActions from './PanelReminderActions.vue';
import PanelReminderInbox from './PanelReminderInbox.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 11 } }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const s = testComponents();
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
            ...(p.options ?? []).map((item: { label: string; value: string }) =>
              h('option', { value: item.value }, item.label),
            ),
          ],
        );
    },
  });
  return {
    ...s,
    Select: select,
    Pagination: s.Space,
    InputNumber: s.Input,
    Divider: s.Space,
  };
});
const base = '/fdmhrm/recruitment/panel-reminders';
const original = {
  id: 2,
  interviewId: 8,
  companyId: 2,
  deptId: 3,
  roundNo: 3,
  startAt: '2026-10-08 10:00',
  requestedAt: '2026-10-08 12:00',
  interviewStatus: 'ATTENDED',
};
const panel = {
  lead: 10,
  reviewers: [11],
  evidence: [
    {
      author_id: 11,
      competency: 'QUALITY',
      evidence_level: 3,
      observation: '已核对样本',
      source_ref: '编号3',
    },
  ],
  panelReview: {
    status: 'BLIND',
    allVisible: false,
    canSubmit: true,
    canRaise: false,
    canResolve: false,
    evidenceLocked: false,
    missing: [11],
    opinions: [],
    dispute: {},
  },
};
let app: ReturnType<typeof createApp>, el: HTMLElement;
async function tick() {
  await Promise.resolve();
  await nextTick();
  await new Promise((r) => setTimeout(r, 0));
  await nextTick();
}
async function click(label: string) {
  [...el.querySelectorAll('button')]
    .find((b) => b.textContent?.trim() === label)!
    .click();
  await tick();
}
beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
  el = document.createElement('div');
});
afterEach(() => {
  app.unmount();
});
it('招聘经办只能点选服务端缺评名单，重复送达显示原待办', async () => {
  let delivered = false;
  api.get.mockImplementation(async () => [
    { id: 11, name: '受邀面试官', alreadyReminded: delivered },
  ]);
  api.post.mockImplementation(async () => {
    delivered = true;
    return true;
  });
  app = createApp(PanelReminderActions, { interviewId: 8 });
  app.mount(el);
  await tick();
  expect(api.get).not.toHaveBeenCalled();
  await click('会后缺评催办');
  expect(api.get).toHaveBeenCalledWith(`${base}/8/recipients`);
  expect(el.textContent).toContain('受邀面试官');
  expect(el.querySelector('input')).toBeNull();
  await click('登记站内催办');
  expect(api.post).toHaveBeenCalledWith(`${base}/8/recipients/11`);
  expect(el.textContent).toContain('已列入本人待办');
  expect(el.textContent).not.toContain('登记站内催办');
  await click('刷新缺评名单');
  expect(api.post).toHaveBeenCalledTimes(1);
});
it('从本人待办按场次重新校验后打开原面评，封存成功后自动归档', async () => {
  let done = false;
  const meeting = '/fdmhrm/recruitment/interviews/8/panel';
  api.get.mockImplementation(
    async (path: string, config?: { params: { completed: boolean } }) => {
      if (path === `${base}/mine`)
        return {
          list:
            config?.params.completed === done
              ? [
                  {
                    ...original,
                    completedAt: done ? '2026-10-08 13:00' : undefined,
                  },
                ]
              : [],
          total: config?.params.completed === done ? 1 : 0,
        };
      if (path === `${base}/mine/8`) return original;
      if (path === meeting)
        return {
          ...panel,
          panelReview: {
            ...panel.panelReview,
            canSubmit: !done,
            evidenceLocked: done,
          },
        };
      throw new Error(`unexpected ${path}`);
    },
  );
  api.post.mockImplementation(async () => {
    done = true;
    return true;
  });
  app = createApp(PanelReminderInbox);
  app.mount(el);
  await tick();
  expect(el.textContent).toContain('第 3 轮');
  await click('办理本场独立面评');
  expect(api.get).toHaveBeenCalledWith(`${base}/mine/8`);
  expect(api.get).toHaveBeenCalledWith(meeting);
  expect(el.textContent).toContain('已核对样本');
  const select = el.querySelector<HTMLSelectElement>(
    '[aria-label="本人建议"]',
  )!;
  select.value = 'ADVANCE';
  select.dispatchEvent(new Event('change'));
  await tick();
  for (const [label, value] of [
    ['判断依据', '核对后建议进入下一阶段'],
    ['对应凭据编号', 'J-8'],
  ] as const) {
    const input = el.querySelector<HTMLInputElement>(
      `[aria-label="${label}"]`,
    )!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }
  await tick();
  select
    .closest('form')!
    .dispatchEvent(new Event('submit', { cancelable: true }));
  await tick();
  expect(api.post).toHaveBeenCalledWith(`${meeting}/opinion`, {
    recommendation: 'ADVANCE',
    rationale: '核对后建议进入下一阶段',
    sourceRef: 'J-8',
  });
  expect(el.textContent).not.toContain('办理本场独立面评');
  expect(el.textContent).not.toContain('已核对样本');
  await click('已提交');
  expect(el.textContent).toContain('本人面评已于 2026-10-08 13:00 封存');
});
it('名单或权限变化后打开失败会刷新收件箱，面评资料不展示', async () => {
  let valid = true;
  api.get.mockImplementation(async (path: string) => {
    if (path === `${base}/mine`)
      return { list: valid ? [original] : [], total: valid ? 1 : 0 };
    valid = false;
    throw new Error('已无此场待办');
  });
  app = createApp(PanelReminderInbox);
  app.mount(el);
  await tick();
  await click('办理本场独立面评');
  expect(el.textContent).toContain('已无此场待办');
  expect(el.textContent).not.toContain('办理本场独立面评');
  expect(api.get).not.toHaveBeenCalledWith(
    '/fdmhrm/recruitment/interviews/8/panel',
  );
});
