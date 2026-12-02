import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import EmployeeAttendanceInbox from '../attendance/EmployeeAttendanceInbox.vue';
import MyAttendanceDays from './MyAttendanceDays.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('ant-design-vue', async () => {
  const { defineComponent, h } = await import('vue');
  const box = defineComponent({
    setup(_, { slots }) {
      return () => h('div', slots.default?.());
    },
  });
  const button = defineComponent({
    setup(_, { slots, attrs }) {
      return () => h('button', attrs, slots.default?.());
    },
  });
  return {
    Space: box,
    Button: button,
    Pagination: box,
    Alert: defineComponent({
      props: ['message'],
      setup(p) {
        return () => h('p', p.message);
      },
    }),
    Empty: defineComponent({
      props: ['description'],
      setup(p) {
        return () => h('p', p.description);
      },
    }),
    Textarea: defineComponent({
      props: ['value'],
      emits: ['update:value'],
      setup(p, { emit }) {
        return () =>
          h('textarea', {
            value: p.value,
            onInput: (ev: Event) =>
              emit('update:value', (ev.target as HTMLTextAreaElement).value),
          });
      },
    }),
    Select: defineComponent({
      props: ['value', 'options'],
      emits: ['update:value', 'change'],
      setup(p, { emit }) {
        return () =>
          h(
            'select',
            {
              value: p.value,
              onChange: (ev: Event) => {
                emit('update:value', (ev.target as HTMLSelectElement).value);
                emit('change');
              },
            },
            p.options.map((i: { label: string; value: string }) =>
              h('option', { value: i.value }, i.label),
            ),
          );
      },
    }),
    Modal: defineComponent({
      props: ['open', 'title', 'okText', 'okButtonProps'],
      emits: ['ok', 'cancel', 'update:open'],
      setup(p, { slots, emit }) {
        return () =>
          p.open
            ? h('section', [
                h('h3', p.title),
                slots.default?.(),
                p.okText
                  ? h(
                      'button',
                      {
                        disabled: p.okButtonProps?.disabled,
                        onClick: () => emit('ok'),
                      },
                      p.okText,
                    )
                  : null,
              ])
            : null;
      },
    }),
  };
});
const day = {
  id: 90,
  periodId: 8,
  revision: 3,
  lockVersion: 1,
  periodStatus: 'LOCKED',
  workDate: '2025-11-01',
  post: '维护工程师',
  department: '技术',
  company: '测试公司',
  clockIn: null,
  clockOut: null,
  shiftStart: '2025-11-01 22:00:00',
  shiftEnd: '2025-11-02 06:00:00',
  scheduledMinutes: 480,
  missingMinutes: 480,
  workedMinutes: 0,
  leaveMinutes: 0,
  overtimeMinutes: 0,
  disposition: 'PENDING',
};
const feedback = {
  id: 9,
  category: 'CLOCK_CORRECTION',
  status: 'PENDING',
  basis: day,
  currentRevision: 4,
  current: { ...day, workedMinutes: 60 },
  employeeName: '测试员工',
  note: '请核对门禁凭证',
  requestId: 22,
  requestStatus: 'APPROVED',
};
let stop: () => void;
async function mount(
  component: typeof EmployeeAttendanceInbox | typeof MyAttendanceDays,
  props: Record<string, unknown> = {},
) {
  const app = createApp(
    defineComponent({ setup: () => () => h(component as any, props) }),
  );
  const root = document.createElement('div');
  app.mount(root);
  stop = () => app.unmount();
  await tick();
  return root;
}
async function tick() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
async function click(root: HTMLElement, text: string) {
  const target = [...root.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === text,
  );
  expect(target).toBeTruthy();
  target!.click();
  await tick();
}
async function change(root: HTMLElement, label: string, value: string) {
  const sel = root.querySelector(
    `select[aria-label="${label}"]`,
  ) as HTMLSelectElement;
  sel.value = value;
  sel.dispatchEvent(new Event('change'));
  await tick();
}
async function note(root: HTMLElement, value: string) {
  const el = root.querySelector('textarea')!;
  el.value = value;
  el.dispatchEvent(new Event('input'));
  await tick();
}
beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
});
afterEach(() => stop());
it('仅查询本人的日记录，保留跨夜时点与原考勤版；补卡走带版本的个人申请入口', async () => {
  http.get.mockImplementation((url: string) =>
    Promise.resolve(url.endsWith('attendance-days') ? [day] : [feedback]),
  );
  http.post.mockResolvedValue(9);
  const root = await mount(MyAttendanceDays);
  expect(http.get).toHaveBeenCalledWith('/fdmhrm/workbench/attendance-days', {
    params: { period: expect.any(String), anomalies: true },
  });
  expect(root.textContent).toContain('2025-11-02 06:00:00');
  await click(root, '核对本日');
  await change(root, '核对操作', 'CLOCK_CORRECTION');
  expect(
    [...root.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === '提交核对',
    )!.disabled,
  ).toBe(true);
  await note(root, ' 请核对门禁凭证 ');
  await click(root, '提交核对');
  expect(http.post).toHaveBeenCalledWith(
    '/fdmhrm/workbench/attendance-feedback',
    {
      dayId: 90,
      revision: 3,
      lockVersion: 1,
      periodStatus: 'LOCKED',
      action: 'CLOCK_CORRECTION',
      note: '请核对门禁凭证',
      requestKey: expect.any(String),
    },
  );
  expect(root.textContent).toContain('补卡申请 #22');
  expect(root.textContent).toContain('当前日版 4');
  expect(root.textContent).toContain('实勤 60');
});
it('在已选账期核实员工原签认与当前版本，依据最新版本答复', async () => {
  http.get
    .mockResolvedValueOnce({ list: [feedback], total: 1 })
    .mockResolvedValue({ list: [], total: 0 });
  http.post.mockResolvedValue(true);
  const root = await mount(EmployeeAttendanceInbox, { periodId: 8 });
  expect(http.get).not.toHaveBeenCalled();
  await click(root, '员工日考勤核对');
  expect(http.get).toHaveBeenCalledWith(
    '/fdmhrm/attendance/periods/8/employee-feedback',
    { params: { pageNo: 1, pageSize: 15, status: 'PENDING' } },
  );
  expect(root.textContent).toContain('员工核对日版 3');
  await click(root, '核对并答复');
  await note(root, '已核过最新时段');
  await click(root, '保存答复');
  expect(http.post).toHaveBeenCalledWith(
    '/fdmhrm/attendance/periods/8/employee-feedback/answer',
    { id: 9, currentRevision: 4, answer: '已核过最新时段' },
  );
});
