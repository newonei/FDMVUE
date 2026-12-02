import type { Answer } from '#/api/fdmhrm/adviser';

import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PolicyAsk from './PolicyAsk.vue';

const request = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: request }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const stubs = testComponents();
  return {
    ...stubs,
    Form: Object.assign(stubs.Form, { Item: stubs.FormItem }),
  };
});
const source = {
  id: 21,
  ref: 'K1',
  title: '员工公开年假条款',
  version: 'v2',
  sourceRef: '员工手册 §2',
  excerpt: '申请后由部门复核。',
  validity: '2025 至 长期',
};
const answer: Answer = {
  status: 'SUCCEEDED',
  sources: [source],
  cited: ['K1'],
  evidenceVersion: 'a'.repeat(64),
  observations: ['可参考年假办理步骤'],
  actions: [],
};
let dispose: () => void;
async function settle() {
  await new Promise((r) => setTimeout(r, 0));
  await nextTick();
}
async function mount() {
  const root = document.createElement('div');
  document.body.append(root);
  const app = createApp(PolicyAsk);
  app.mount(root);
  dispose = () => {
    app.unmount();
    root.remove();
  };
  await settle();
  const click = async (text: string) => {
    const button = [...root.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === text,
    );
    expect(button).toBeDefined();
    button!.click();
    await settle();
  };
  return { root, click };
}
beforeEach(() => {
  request.get.mockReset().mockResolvedValue([
    {
      id: 1,
      companyName: '甲',
      deptName: '客服',
      postName: '坐席',
      kind: 'PRIMARY',
    },
    {
      id: 2,
      companyName: '乙',
      deptName: '运营',
      postName: '培训',
      kind: 'SECONDARY',
    },
  ]);
  request.post.mockReset().mockResolvedValue(answer);
});
afterEach(() => dispose?.());
describe('制度问答授权任职和引证', () => {
  it('经办人先查生效制度，再选择生成并以同页链接核对版本、原文和出处', async () => {
    const { root, click } = await mount();
    await click('查阅生效条款');
    expect(request.post).toHaveBeenLastCalledWith(
      '/fdmhrm/adviser/ask',
      expect.objectContaining({ assignmentId: 1, generate: false }),
    );
    await click('生成制度解读');
    expect(request.post).toHaveBeenLastCalledWith(
      '/fdmhrm/adviser/ask',
      expect.objectContaining({ generate: true }),
    );
    const link = root.querySelector('a[href="#adviser-evidence-K1"]');
    expect(link).not.toBeNull();
    expect(root.querySelector('#adviser-evidence-K1')?.textContent).toContain(
      '员工手册 §2',
    );
    expect(root.querySelector('#adviser-evidence-K1')?.textContent).toContain(
      '申请后由部门复核。',
    );
  });
  it('切换主兼岗后丢弃上一个岗位的在途模型结果', async () => {
    let resolve!: (a: Answer) => void;
    request.post.mockReturnValueOnce(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const { root, click } = await mount();
    await click('生成制度解读');
    const select = root.querySelector('select')!;
    select.value = '2';
    select.dispatchEvent(new Event('change'));
    await settle();
    resolve(answer);
    await settle();
    expect(root.textContent).not.toContain('员工公开年假条款');
    request.post.mockResolvedValueOnce({
      ...answer,
      status: 'MANUAL',
      cited: [],
      observations: [],
    });
    await click('生成制度解读');
    expect(request.post).toHaveBeenLastCalledWith(
      '/fdmhrm/adviser/ask',
      expect.objectContaining({ assignmentId: 2 }),
    );
    expect(root.textContent).toContain('模型暂不可用');
    expect(root.textContent).toContain('员工公开年假条款');
  });
});
