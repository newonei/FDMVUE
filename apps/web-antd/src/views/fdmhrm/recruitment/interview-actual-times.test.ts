import { createApp, defineComponent, h, nextTick, reactive } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import InterviewActualTimes from './InterviewActualTimes.vue';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return testComponents();
});
vi.mock('@vben/utils', () => ({ buildUUID: () => 'actual-key' }));
let dispose = () => {};
const base = {
  interviewId: 8,
  status: 'ATTENDED',
  canEdit: true,
  versions: [],
};
const v1 = {
  version: 1,
  checkedInAt: '2024-03-04T09:00:00',
  startedAt: null,
  endedAt: null,
  actorId: 7,
  recordedAt: '2024-03-05T10:05:00',
  evidenceRef: '',
  reason: '',
};
const root = '/fdmhrm/recruitment/interviews/';
async function tick() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
async function mount() {
  const props = reactive({ interviewId: 8, manage: false });
  const el = document.createElement('div');
  const app = createApp(
    defineComponent(() => () => h(InterviewActualTimes, props)),
  );
  app.mount(el);
  dispose = () => app.unmount();
  await tick();
  return { el, props };
}
function button(el: Element, label: string) {
  const b = [...el.querySelectorAll('button')].find(
    (x) => x.textContent?.trim() === label,
  );
  expect(b).toBeTruthy();
  return b!;
}
async function click(el: Element, label: string) {
  button(el, label).click();
  await tick();
}
async function input(el: Element, label: string, value: string) {
  const field = el.querySelector<HTMLInputElement>(
    `[data-field="${label}"] input`,
  )!;
  field.value = value;
  field.dispatchEvent(new Event('input'));
  await tick();
}
beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
});
afterEach(() => dispose());

it('仅展开后读取。旧场显示未知，未到场不出现编辑入口', async () => {
  http.get.mockResolvedValue({ ...base, status: 'CONFIRMED', canEdit: false });
  const { el } = await mount();
  expect(http.get).not.toHaveBeenCalled();
  await click(el, '查看签到与实际面试时间');
  expect(http.get).toHaveBeenCalledWith(`${root}8/actual-times`);
  expect(el.textContent).toContain('尚无现场时间记录');
  expect(el.querySelector('input')).toBeNull();
});
it('本场面试官可以只登记签到，断线重试同一请求号，无需填写凭据或书面理由', async () => {
  http.get
    .mockResolvedValueOnce(base)
    .mockResolvedValue({ ...base, versions: [v1] });
  http.post.mockRejectedValueOnce(new Error('断线')).mockResolvedValue(1);
  const { el } = await mount();
  await click(el, '查看签到与实际面试时间');
  await input(el, '实际签到', '2024-03-04T09:00');
  await click(el, '登记现场时间');
  await click(el, '登记现场时间');
  const req = http.post.mock.calls[0];
  expect(req?.[0]).toBe(`${root}8/actual-times`);
  expect(req?.[1]).toEqual({
    checkedInAt: expect.stringContaining('2024-03-04T09:00'),
    expectedVersion: 0,
    startedAt: null,
    endedAt: null,
    evidenceRef: '',
    reason: '',
    requestKey: 'actual-key',
  });
  expect(http.post.mock.calls[1]).toEqual(req);
  expect(el.textContent).toContain('登记于 2024-03-05 10:05:00');
  expect(el.textContent).toContain('结束 未登记');
});
it('普通补齐开始及结束可选参考；更正或撤回已知时间、原凭据需要说明', async () => {
  const known = { ...v1, evidenceRef: '门岗 A / 9' };
  http.get.mockResolvedValue({ ...base, versions: [known] });
  http.post.mockResolvedValue(2);
  const { el } = await mount();
  await click(el, '查看签到与实际面试时间');
  await input(el, '实际开始', '2024-03-04T09:08');
  await input(el, '实际结束', '2024-03-04T10:02');
  expect(button(el, '保存更正或补录').disabled).toBe(false);
  await input(el, '凭据参考（选填）', '纸质档案 #17 / A组');
  expect(button(el, '保存更正或补录').disabled).toBe(true);
  await input(el, '实际签到', '');
  expect(el.textContent).toContain('实际开始需要签到时间');
  await input(el, '实际签到', '2024-03-04T09:03');
  await input(el, '备注或更正说明', '经办核对了交班本');
  await click(el, '保存更正或补录');
  expect(http.post).toHaveBeenCalledWith(
    `${root}8/actual-times`,
    expect.objectContaining({
      expectedVersion: 1,
      evidenceRef: '纸质档案 #17 / A组',
      reason: '经办核对了交班本',
    }),
  );
});
it('未来、缺少前置时间、倒序和零时长均阻止提交', async () => {
  http.get.mockResolvedValue(base);
  const { el } = await mount();
  await click(el, '查看签到与实际面试时间');
  await input(el, '实际签到', '2099-01-01T09:00');
  expect(button(el, '登记现场时间').disabled).toBe(true);
  await input(el, '实际签到', '2024-03-04T09:00');
  await input(el, '实际结束', '2024-03-04T09:59');
  expect(button(el, '登记现场时间').disabled).toBe(true);
  await input(el, '实际开始', '2024-03-04T08:59');
  expect(el.textContent).toContain('实际开始需要签到时间');
  await input(el, '实际开始', '2024-03-04T09:59');
  expect(button(el, '登记现场时间').disabled).toBe(true);
  expect(http.post).not.toHaveBeenCalled();
});
it('换场或收回权限时立即清除之前记录，迟到响应不能显示旧案', async () => {
  let resolve!: (v: unknown) => void;
  http.get
    .mockImplementationOnce(
      () =>
        new Promise((resolvePromise) => {
          resolve = resolvePromise;
        }),
    )
    .mockRejectedValue(new Error('无权查看'));
  const { el, props } = await mount();
  await click(el, '查看签到与实际面试时间');
  props.interviewId = 19;
  await tick();
  resolve({ ...base, versions: [{ ...v1, evidenceRef: '旧案内部凭据' }] });
  await tick();
  expect(el.textContent).toContain('无权查看');
  expect(el.textContent).not.toContain('旧案内部凭据');
  expect(el.querySelector('input')).toBeNull();
});
