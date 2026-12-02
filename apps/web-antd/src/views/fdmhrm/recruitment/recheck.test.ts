import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import RecheckInbox from './RecheckInbox.vue';
import RecheckTrend from './RecheckTrend.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const allowed = ref(true);
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: ([code]: string[]) =>
      code !== 'fdmhrm:recruitment:recheck' || allowed.value,
  }),
}));
vi.mock('@vben/utils', () => ({ buildUUID: () => 'request_123' }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return {
    ...testComponents(),
    Select: defineComponent({
      props: ['value', 'options'],
      emits: ['update:value'],
      setup(p, { emit }) {
        return () =>
          h(
            'select',
            {
              value: p.value,
              onChange: (e: Event) => {
                const v = (e.target as HTMLSelectElement).value;
                emit(
                  'update:value',
                  p.options.find(
                    (r: { value: unknown }) => String(r.value) === v,
                  )?.value,
                );
              },
            },
            [
              h('option'),
              ...p.options.map((o: { label: string; value: number | string }) =>
                h('option', { value: o.value }, o.label),
              ),
            ],
          );
      },
    }),
  };
});
const ctx = {
  companyId: 2,
  deptId: 8,
  postId: 7,
  roundNo: 1,
  period: '2025-04',
};
const source = {
  sourceId: 63,
  interviewId: 20,
  originalInterviewId: 20,
  originalReason: '原始签到说明',
  recordedAt: '2025-04-12',
  revision: 0,
};
const trend = {
  direction: 'DECLINING',
  months: [
    {
      period: '2025-02',
      attendance: { value: 90, status: 'OK' },
      rescheduleSources: false,
      noShowSources: false,
    },
    {
      period: '2025-03',
      attendance: { value: 80, status: 'OK' },
      rescheduleSources: false,
      noShowSources: false,
    },
    {
      period: '2025-04',
      attendance: { value: 70, status: 'OK' },
      rescheduleSources: false,
      noShowSources: true,
    },
  ],
};
const task = {
  ...ctx,
  id: 4,
  kind: 'NO_SHOW',
  status: 'RETURNED',
  revision: 1,
  interviewId: 20,
  note: '请核查签到单',
};
const history = {
  source,
  task,
  events: [{ revision: 1, action: 'RETURN', note: task.note }],
  canVerify: true,
};
let dispose: () => void, el: HTMLElement;
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount(inbox = false) {
  el = document.createElement('div');
  const trendProps = { scope: ctx, name: '采购' };
  const app = inbox
    ? createApp(RecheckInbox)
    : createApp(RecheckTrend, trendProps);
  app.mount(el);
  dispose = () => app.unmount();
  await tick();
}
async function click(s: string) {
  [...el.querySelectorAll('button')]
    .find((b) => b.textContent?.trim() === s)!
    .click();
  await tick();
}
async function input(s: string, value: string) {
  const field = el.querySelector<HTMLInputElement>(`[aria-label="${s}"]`)!;
  field.value = value;
  field.dispatchEvent(
    new Event(field.tagName === 'SELECT' ? 'change' : 'input'),
  );
  await tick();
}
async function submit() {
  el.querySelector('form')!.dispatchEvent(
    new Event('submit', { cancelable: true }),
  );
  await tick();
}
beforeEach(() => {
  allowed.value = true;
  api.post.mockReset().mockResolvedValue(4);
  api.get.mockReset().mockImplementation(async (url: string) => {
    const key = url.split('/').pop();
    return {
      trend,
      sources: { list: [source], total: 1 },
      targets: [{ id: 91, name: '经办甲', duty: 'RECORDER' }],
      inbox: { list: [task], total: 1 },
      history,
    }[key as 'trend'];
  });
});
afterEach(() => dispose());
it('主管按三月走势查看当月来源，只选获准经办人，退回失败后使用原请求号', async () => {
  await mount();
  expect(el.textContent).toContain('连续两次下降');
  expect(el.textContent).not.toContain('原始签到说明');
  expect(el.textContent).not.toContain('查看改期原因');
  await click('查看未到原因');
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/recruitment/rechecks/sources', {
    params: { ...ctx, kind: 'NO_SHOW', pageNo: 1, pageSize: 20 },
  });
  await click('退回补核');
  await input('接收人', '91');
  await input('需补核事项', '核实签到单');
  api.post.mockRejectedValueOnce(new Error('网络中断'));
  await submit();
  expect(el.textContent).toContain('网络中断');
  await submit();
  expect(api.post.mock.calls[0]).toEqual(api.post.mock.calls[1]);
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/recruitment/rechecks/return', {
    ...ctx,
    kind: 'NO_SHOW',
    sourceId: 63,
    ownerId: 91,
    instruction: '核实签到单',
    expectedRevision: 0,
    requestKey: 'request_123',
  });
  expect(el.textContent).toContain('已退回');
});
it('撤销主管权限后清空场次原因，迟到的请求无法恢复明细', async () => {
  await mount();
  let resolve!: (v: unknown) => void;
  api.get.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
  await click('查看未到原因');
  allowed.value = false;
  await tick();
  resolve({ list: [source], total: 1 });
  await tick();
  expect(el.textContent).not.toContain('原始签到说明');
  expect(el.textContent).not.toContain('查看未到原因');
});
it('经办人从招聘待办读取原记录与主管要求，追加核验并重新读取待办', async () => {
  await mount(true);
  await click('办理补核');
  expect(el.textContent).toContain('原始签到说明');
  expect(el.textContent).toContain('请核查签到单');
  await input('核验结论', 'SUPPLEMENTED');
  await input('内部凭据索引', '签到单4');
  await input('核验说明', '已复核');
  await submit();
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/recruitment/rechecks/verify', {
    id: 4,
    expectedRevision: 1,
    finding: 'SUPPLEMENTED',
    sourceRef: '签到单4',
    note: '已复核',
    requestKey: 'request_123',
  });
  expect(
    api.get.mock.calls.filter((c) => c[0].endsWith('/inbox')),
  ).toHaveLength(2);
});
