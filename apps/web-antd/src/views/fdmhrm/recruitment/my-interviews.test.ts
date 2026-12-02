import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import CalendarReminders from '../workbench/CalendarReminders.vue';
import PersonalCalendar from '../workbench/PersonalCalendar.vue';
import MyInterviews from './MyInterviews.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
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
            ...(p.options ?? []).map((x: { label: string; value: string }) =>
              h('option', { value: x.value }, x.label),
            ),
          ],
        );
    },
  });
  const numeric = defineComponent({
    props: ['value'],
    emits: ['update:value'],
    setup(p, { emit }) {
      return () =>
        h('input', {
          type: 'number',
          value: p.value,
          onInput: (e: Event) =>
            emit('update:value', Number((e.target as HTMLInputElement).value)),
        });
    },
  });
  return { ...s, Select: select, Pagination: s.Space, InputNumber: numeric };
});
const root = '/fdmhrm/recruitment/my-interviews';
const meeting = {
  id: 8,
  roundNo: 2,
  startAt: '2025-09-11 09:00:00',
  endAt: '2025-09-11 10:00:00',
  venue: '西会议室',
  status: 'ATTENDED',
  role: 'PANEL',
  positionTitle: '运营',
  postId: 4,
  candidateName: '隔离候选',
  reminded: 1,
};
const ev = {
  competency: 'QUALITY',
  evidenceLevel: 4,
  observation: '能解释检查过程',
  sourceRef: '实操一',
};
const op = {
  recommendation: 'ADVANCE',
  rationale: '结合岗位观察',
  sourceRef: '实操一',
};
const entry = { meeting, evidence: [], opinion: null, canEdit: true };
let dispose = () => {};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
async function mount(component: any, props: Record<string, unknown> = {}) {
  const app = createApp(component, props);
  const el = document.createElement('div');
  app.mount(el);
  dispose = () => app.unmount();
  await tick();
  return el;
}
async function click(el: Element, label: string) {
  const b = [...el.querySelectorAll('button')].find(
    (x) => x.textContent?.trim() === label,
  );
  expect(b).toBeTruthy();
  b!.click();
  await tick();
}
async function input(el: Element, label: string, value: string) {
  const x = el.querySelector<HTMLInputElement | HTMLSelectElement>(
    `[data-field="${label}"] input,[data-field="${label}"] select`,
  )!;
  x.value = value;
  x.dispatchEvent(new Event(x.tagName === 'SELECT' ? 'change' : 'input'));
  await tick();
}
beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
});
afterEach(() => dispose());
it('面试官从本人清单登记岗位证据并封存本人最终意见，全部使用工作台专用接口', async () => {
  let hasEvidence = false;
  let sealed = false;
  http.get.mockImplementation((url: string) =>
    Promise.resolve(
      url.endsWith('/page')
        ? { list: [meeting], total: 1 }
        : {
            ...entry,
            evidence: hasEvidence ? [ev] : [],
            opinion: sealed ? op : null,
            canEdit: !sealed,
          },
    ),
  );
  http.post.mockImplementation(async (url: string) => {
    if (url.endsWith('/opinion')) sealed = true;
    else hasEvidence = true;
    return true;
  });
  const el = await mount(MyInterviews);
  expect(el.textContent).toContain('待补交本人面评');
  await click(el, '查看场次 #8');
  await input(el, '岗位能力', 'QUALITY');
  await input(el, '观察评分（0–5）', '4');
  await input(el, '观察记录', ev.observation);
  await input(el, '观察依据', ev.sourceRef);
  await click(el, '保存本人观察');
  expect(http.post).toHaveBeenCalledWith(`${root}/8/evidence`, {
    competency: 'QUALITY',
    level: 4,
    observation: ev.observation,
    sourceRef: ev.sourceRef,
  });
  await input(el, '本人建议', 'ADVANCE');
  await input(el, '判断理由', op.rationale);
  await input(el, '判断依据', op.sourceRef);
  await click(el, '封存本人意见');
  expect(http.post).toHaveBeenCalledWith(`${root}/8/opinion`, op);
  expect(el.textContent).toContain('本人意见已封存');
  expect(el.querySelector('input')).toBeNull();
  expect(
    http.get.mock.calls.every(([url]) => String(url).startsWith(`${root}/`)),
  ).toBe(true);
});
it('改期申请可读，已撤销的深链和迟到的旧详情不会留出原面评', async () => {
  const focus = ref(8);
  let resolve!: (v: unknown) => void;
  http.get.mockImplementation(async (url: string) => {
    if (url.endsWith('/page')) return { list: [], total: 0 };
    if (url.endsWith('/8')) {
      return new Promise((finish) => {
        resolve = finish;
      });
    }
    if (url.endsWith('/9')) {
      return {
        ...entry,
        meeting: { ...meeting, id: 9, status: 'CHANGE_REQUESTED' },
        canEdit: false,
      };
    }
    throw new Error('当前没有可由本人办理的场次');
  });
  const el = await mount(
    defineComponent(() => () => h(MyInterviews, { focusId: focus.value })),
  );
  focus.value = 9;
  await tick();
  resolve({ ...entry, meeting: { ...meeting, candidateName: '旧场次名称' } });
  await tick();
  expect(el.textContent).toContain('候选人申请改期');
  expect(el.textContent).not.toContain('旧场次名称');
  expect(el.querySelector('input')).toBeNull();
  focus.value = 88;
  await tick();
  expect(el.textContent).toContain('当前没有可由本人办理的场次');
  expect(el.textContent).not.toContain('西会议室');
});
it('打开的场次收回后，窗口重新获得焦点会撤掉个人草稿和历史', async () => {
  let revoked = false;
  http.get.mockImplementation(async (url: string) => {
    if (url.endsWith('/page')) return { list: [meeting], total: 1 };
    if (revoked) throw new Error('该场次已撤销指派');
    return { ...entry, evidence: [ev] };
  });
  const el = await mount(MyInterviews, { focusId: 8 });
  expect(el.textContent).toContain(ev.observation);
  revoked = true;
  window.dispatchEvent(new Event('focus'));
  await tick();
  expect(el.textContent).toContain('该场次已撤销指派');
  expect(el.textContent).not.toContain(ev.observation);
  expect(el.querySelector('input')).toBeNull();
});
it.each([
  ['月历', PersonalCalendar],
  ['提前提醒', CalendarReminders],
] as const)(
  '%s 打开本人面试时传递本场编号且不触发标为已读',
  async (_, component) => {
    const event = {
      kind: 'INTERVIEW',
      sourceId: 8,
      at: '2026-12-02T08:00',
      allDay: false,
      acknowledged: false,
    };
    const other = { ...event, kind: 'PROBATION', sourceId: 123 };
    http.get.mockImplementation(async (url: string) =>
      url.endsWith('/reminders')
        ? { leadDays: 7, items: [event, other] }
        : [event, other],
    );
    const listener = vi.fn();
    const el = await mount(component, { onInterview: listener });
    expect(
      [...el.querySelectorAll('button')].filter(
        (b) => b.textContent?.trim() === '打开我的面试',
      ),
    ).toHaveLength(1);
    await click(el, '打开我的面试');
    expect(listener).toHaveBeenCalledWith(8);
    expect(http.post).not.toHaveBeenCalled();
  },
);
