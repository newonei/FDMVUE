import { createApp, defineComponent, h, nextTick, reactive, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Picker from './InviteTemplatePicker.vue';
import Templates from './InviteTemplates.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/utils', () => ({ buildUUID: () => 'isolated-invite-0001' }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return testComponents();
});
let dispose: () => void;
beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
});
afterEach(() => dispose?.());
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function button(root: HTMLElement, label: string) {
  return [...root.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  )!;
}
const row = {
  id: 22,
  seriesId: 2,
  version: 3,
  revision: 2,
  companyId: 1,
  deptId: 2,
  postId: 5,
  name: '运营岗面试',
  status: 'PUBLISHED',
};
function setup() {
  const component = ref<InstanceType<typeof Picker>>();
  const root = document.createElement('div');
  const props = reactive({
    applicationId: 4,
    startAt: '2030-01-08T09:00',
    endAt: '2030-01-08T10:00',
    venue: '第一会议室',
  });
  const app = createApp(
    defineComponent({
      setup: () => () => h(Picker, { ...props, ref: component }),
    }),
  );
  app.mount(root);
  dispose = () => app.unmount();
  return { component, root, props };
}
it('场次变更会使旧预览失效；需要预览新地点的正文才可采用', async () => {
  api.get.mockResolvedValue([row]);
  let resolve!: (v: object) => void;
  api.post.mockImplementationOnce(
    () =>
      new Promise((ok) => {
        resolve = ok;
      }),
  );
  const { root, props, component } = setup();
  await flush();
  expect(() => component.value!.confirmedVersion()).toThrow('预览');
  button(root, '预览候选人将看到的文案').click();
  await flush();
  props.venue = '视频会议';
  await flush();
  resolve({ templateVersionId: 22, templateText: '旧地点' });
  await flush();
  expect(root.textContent).not.toContain('旧地点');
  api.post.mockResolvedValue({
    templateVersionId: 22,
    templateVersion: 3,
    templateName: '运营岗面试',
    templateText: '请参加视频会议',
  });
  button(root, '预览候选人将看到的文案').click();
  await flush();
  expect(api.post.mock.lastCall?.[1]).toMatchObject({
    venue: '视频会议',
    templateVersionId: 22,
    applicationId: 4,
  });
  expect(component.value!.confirmedVersion()).toBe(22);
  expect(root.textContent).toContain('请参加视频会议');
});
it('读取失败后允许重试；确认为无适用模板时才可继续标准场次', async () => {
  api.get.mockRejectedValueOnce(new Error('无响应')).mockResolvedValueOnce([]);
  const { root, component } = setup();
  await flush();
  expect(() => component.value!.confirmedVersion()).toThrow('读取');
  button(root, '重新读取适用模板').click();
  await flush();
  expect(component.value!.confirmedVersion()).toBeUndefined();
  expect(root.textContent).toContain('标准场次信息');
});
it('岗位模板的只读详情显示正文和批准依据，不能进入编辑或发布', async () => {
  const root = document.createElement('div');
  api.get
    .mockResolvedValueOnce({ list: [row], total: 1 })
    .mockResolvedValueOnce({
      ...row,
      body: '请带运营样例',
      sourceRef: '岗位说明A',
      decisionRef: '批准B',
    });
  const app = createApp(Templates, {
    directory: {
      companies: [{ id: 1, name: '甲' }],
      departments: [{ id: 2, parentId: 0, name: '运营' }],
      posts: [{ id: 5, name: '运营岗' }],
      scopes: [{ companyId: 1, deptId: 2 }],
    },
    manage: false,
    company: 1,
    department: 2,
  });
  app.mount(root);
  dispose = () => app.unmount();
  await flush();
  button(root, '运营岗面试 · 第 3 版').click();
  await flush();
  expect(root.textContent).toContain('请带运营样例');
  expect(root.textContent).toContain('批准B');
  expect(root.textContent).not.toContain('新建邀约模板');
});
