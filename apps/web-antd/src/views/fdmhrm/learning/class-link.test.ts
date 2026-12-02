import { createApp, defineComponent, h, nextTick, reactive } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import ClassDetail from './ClassDetail.vue';
import ClassLink from './ClassLink.vue';
import ScheduleForm from './ScheduleForm.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const b = loaded.testComponents();
  return {
    ...b,
    Divider: b.Space,
    InputNumber: b.Input,
    Textarea: defineComponent({
      props: ['value'],
      emits: ['update:value'],
      setup(p, { emit }) {
        return () =>
          h('textarea', {
            value: p.value,
            onInput: (e: Event) =>
              emit('update:value', (e.target as HTMLTextAreaElement).value),
          });
      },
    }),
    message: { ...b.message, warning: vi.fn() },
    Select: defineComponent({
      props: ['value', 'options'],
      emits: ['change', 'update:value'],
      setup(p, { emit }) {
        return () =>
          h(
            'select',
            {
              value: p.value,
              onChange: (ev: Event) => {
                const raw = (ev.target as HTMLSelectElement).value;
                const opt = p.options.find(
                  (o: { value: number | string }) => String(o.value) === raw,
                );
                emit('update:value', opt?.value);
                emit('change', opt?.value);
              },
            },
            [
              h('option', { value: '' }, '未选'),
              ...(p.options ?? []).map(
                (o: { label: string; value: number | string }) =>
                  h('option', { value: o.value }, o.label),
              ),
            ],
          );
      },
    }),
  };
});
const base = '/fdmhrm/learning';
const url = 'https://academy.example.test/meeting/42';
let unmount = () => {};
beforeEach(() => vi.resetAllMocks());
afterEach(() => {
  unmount();
  vi.restoreAllMocks();
});
const tick = async () => {
  await Promise.resolve();
  await nextTick();
  await nextTick();
};
async function press(root: Element, label: string) {
  const btn = [...root.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
  expect(btn).toBeTruthy();
  btn!.click();
  await tick();
}
function field(root: Element, label: string, value: string) {
  const e = root.querySelector<HTMLInputElement | HTMLSelectElement>(
    `[data-field="${label}"] input,[data-field="${label}"] textarea,[data-field="${label}"] select`,
  )!;
  e.value = value;
  e.dispatchEvent(
    new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }),
  );
}
it('已报名学员在点击时重新授权，同页进入且不携带来源，失权不再跳转', async () => {
  const el = document.createElement('div');
  const app = createApp(ClassLink, { id: 5, view: 'self', kind: 'LIVE' });
  app.mount(el);
  unmount = () => app.unmount();
  const navigation = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => {});
  api.get
    .mockResolvedValueOnce({ url })
    .mockRejectedValueOnce(new Error('已撤销报名'));
  expect(api.get).not.toHaveBeenCalled();
  expect(el.innerHTML).not.toContain(url);
  await press(el, '进入本场直播');
  expect(api.get).toHaveBeenCalledWith(`${base}/self/link`, {
    params: { id: 5 },
  });
  const [nav] = navigation.mock.contexts as HTMLAnchorElement[];
  expect(nav?.href).toBe(url);
  expect(nav?.rel).toContain('noreferrer');
  expect(nav?.target).toBe('_self');
  await press(el, '进入本场直播');
  expect(navigation).toHaveBeenCalledTimes(1);
  expect(el.textContent).toContain('已撤销报名');
  expect(el.innerHTML).not.toContain(url);
});
it('切换场次丢弃旧地址，服务返回非HTTPS也不跳转', async () => {
  const el = document.createElement('div');
  const props = reactive({
    id: 5,
    view: 'teacher' as const,
    kind: 'COURSE' as const,
  });
  const app = createApp({ render: () => h(ClassLink, props) });
  app.mount(el);
  unmount = () => app.unmount();
  const nav = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => {});
  let resolve: (v: { url: string }) => void = () => {};
  api.get.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  await press(el, '打开外部课程');
  props.id = 6;
  await tick();
  resolve({ url });
  await tick();
  expect(nav).not.toHaveBeenCalled();
  api.get.mockResolvedValue({ url: 'javascript:noop' });
  await press(el, '打开外部课程');
  expect(nav).not.toHaveBeenCalled();
  expect(el.textContent).toContain('本场地址无效');
});
it('只读经办在详情无地址，发布经办按已选场次和依据停用', async () => {
  const el = document.createElement('div');
  const props = reactive({ id: 5, view: 'admin' as const, manage: false });
  api.get.mockResolvedValue({
    id: 5,
    title: '研修',
    quiz: [],
    enrollments: [],
    deliveryLinkKind: 'COURSE',
  });
  const app = createApp({ render: () => h(ClassDetail, props) });
  app.mount(el);
  unmount = () => app.unmount();
  await tick();
  expect(el.textContent).not.toContain('打开外部课程');
  props.manage = true;
  await tick();
  expect(el.textContent).toContain('打开外部课程');
  await press(el, '停用本场线上入口');
  await press(el, '确认停用入口');
  expect(api.post).not.toHaveBeenCalled();
  field(el, '停用依据', '课程改为线下');
  await press(el, '确认停用入口');
  expect(api.post).toHaveBeenCalledWith(`${base}/admin/revoke-link`, {
    classId: 5,
    basis: '课程改为线下',
  });
});
it('发布表单先补企业依据，失败重试复用场次办理号', async () => {
  const el = document.createElement('div');
  api.get.mockResolvedValue({
    courses: [{ id: 1, title: '基础课', postId: 5 }],
    staff: [{ id: 11, name: '讲师' }],
  });
  api.post
    .mockRejectedValueOnce(new Error('网络中断'))
    .mockResolvedValueOnce(4);
  const app = createApp(ScheduleForm);
  app.mount(el);
  unmount = () => app.unmount();
  await tick();
  field(el, '已发布课程', '1');
  await tick();
  field(el, '授课讲师', '11');
  field(el, '班级名称', '企业研修');
  field(el, '培训场地或会议号', '线上');
  field(el, '开课时间（北京时间）', '2027-01-01T09:00');
  field(el, '结课时间', '2027-01-01T12:00');
  field(el, '测验截止', '2027-01-02T12:00');
  field(el, '题目', '题一');
  field(el, '选项（每行一个）', 'A\nB');
  await tick();
  field(el, '标准答案', '0');
  field(el, '本场线上入口（可选）', 'COURSE');
  await tick();
  field(el, '本场 HTTPS 地址', url);
  await press(el, '确认保存');
  expect(api.post).not.toHaveBeenCalled();
  expect(el.textContent).toContain('企业批准的 HTTPS');
  field(el, '企业批准使用该地址的依据', '教育审批');
  await press(el, '确认保存');
  await press(el, '确认保存');
  expect(api.post.mock.calls[0]).toEqual(api.post.mock.calls[1]);
  expect(api.post).toHaveBeenCalledWith(
    `${base}/admin/schedule`,
    expect.objectContaining({
      venue: '线上',
      deliveryLink: { kind: 'COURSE', url, approvalRef: '教育审批' },
    }),
  );
});
