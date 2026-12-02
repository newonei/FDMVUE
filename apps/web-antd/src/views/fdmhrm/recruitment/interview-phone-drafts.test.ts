import { createApp, h, nextTick, reactive } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import InterviewPhoneDrafts from './InterviewPhoneDrafts.vue';

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/utils', () => ({ buildUUID: () => 'phone-new' }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return testComponents();
});

const base = '/fdmhrm/recruitment/applications/4/interview-drafts';
const row = {
  draftKey: 'phone',
  revision: 3,
  status: 'DRAFT',
  contactNote: '本人来电',
  possibleTimes: '两天后',
  retainUntil: '2030-03-20',
  interviewId: null,
};
let dispose = () => {};
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount(active = true) {
  const props = reactive({ application: 4, active });
  const el = document.createElement('div');
  const vue = createApp({ render: () => h(InterviewPhoneDrafts, props) });
  vue.mount(el);
  dispose = () => vue.unmount();
  await flush();
  return { el, props };
}
async function click(el: Element, label: string) {
  const button = [...el.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
  expect(button).toBeTruthy();
  button!.click();
  await flush();
}
function field(el: Element, label: string, value: string) {
  const input = el.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}
beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(() => dispose());

it('尚无时间和面试官时能保存电话纪要，网络重试沿用相同键，再次读取已保存草稿', async () => {
  http.get.mockResolvedValueOnce([]).mockResolvedValueOnce([row]);
  http.put
    .mockRejectedValueOnce(new Error('连接中断'))
    .mockResolvedValueOnce(1);
  const { el } = await mount();
  await click(el, '新建电话拟稿');
  field(el, '电话沟通', '来电询问');
  field(el, '沟通资料留存截止日', '2030-03-20');
  await click(el, '保存拟稿');
  expect(el.textContent).toContain('连接中断');
  await click(el, '保存拟稿');
  expect(http.put.mock.calls[0]).toEqual(http.put.mock.calls[1]);
  expect(http.put).toHaveBeenCalledWith(`${base}/phone-new`, {
    revision: 0,
    contactNote: '来电询问',
    possibleTimes: '',
    retainUntil: '2030-03-20',
  });
  expect(http.post).not.toHaveBeenCalled();
  expect(el.textContent).toContain('本人来电');
});

it('已保存草稿按版本续改、作废，关闭的应聘仅可清理', async () => {
  http.get.mockResolvedValue([row]);
  const { el, props } = await mount();
  await click(el, '继续拟定');
  field(el, '备选时段', '周三下午');
  await click(el, '保存拟稿');
  expect(http.put).toHaveBeenCalledWith(
    `${base}/phone`,
    expect.objectContaining({ revision: 3, possibleTimes: '周三下午' }),
  );
  props.active = false;
  await flush();
  expect(el.textContent).not.toContain('确认安排场次');
  expect(el.textContent).not.toContain('新建电话拟稿');
  http.get.mockResolvedValue([
    { ...row, status: 'DISCARDED', contactNote: null, possibleTimes: null },
  ]);
  await click(el, '作废并清理拟稿');
  expect(http.post).toHaveBeenCalledWith(`${base}/phone/discard`, {
    revision: 3,
  });
  expect(el.textContent).not.toContain('本人来电');
});

it('切换应聘不会显示迟到的上一份电话沟通资料', async () => {
  let resolve!: (v: unknown) => void;
  http.get
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    )
    .mockResolvedValueOnce([]);
  const { el, props } = await mount();
  props.application = 5;
  await flush();
  resolve([row]);
  await flush();
  expect(el.textContent).toContain('本次应聘还没有电话拟稿');
  expect(el.textContent).not.toContain('本人来电');
});
