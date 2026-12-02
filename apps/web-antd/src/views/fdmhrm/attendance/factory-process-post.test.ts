import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import FactoryReconciliation from './FactoryReconciliation.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const config = ref(true);
const reader = ref(true);
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: ([code]: string[]) =>
      code === 'fdmhrm:attendance:factory-post' ? config.value : reader.value,
  }),
}));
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
                const raw = (e.target as HTMLSelectElement).value;
                emit(
                  'update:value',
                  p.options?.find(
                    (o: { value: unknown }) => String(o.value) === raw,
                  )?.value,
                );
              },
            },
            [
              h('option'),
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
const base = '/fdmhrm/attendance/pay/trials/18/factory-process-post/8';
const rule = {
  id: 37,
  processCode: 'SLICE',
  processName: '开片',
  revision: 2,
  effectiveDate: '2025-01-01',
  validUntil: null,
  postId: 7,
  postName: '生产岗',
  basisRef: '岗位批准单',
  createdBy: 3,
};
const options = {
  companyId: 2,
  departments: [{ id: 3, name: '生产部' }],
  posts: [
    { id: 7, name: '生产岗' },
    { id: 9, name: '班组长' },
  ],
  processes: [{ code: 'SLICE', name: '开片' }],
};
const result = {
  status: 'AVAILABLE',
  settlementId: 21,
  settledAt: '2025-02-02',
  lines: [
    {
      workRecordId: 10,
      workDate: '2025-01-10',
      processCode: 'SLICE',
      processName: '开片',
      assignmentId: 8,
      actualPostId: 9,
      actualPostName: '班组长',
      assignmentBasis: 'LOCKED_DAY',
      mapping: rule,
      result: 'MISMATCH',
    },
  ],
};
let app: ReturnType<typeof createApp>, el: HTMLElement;
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
async function click(s: string) {
  [...el.querySelectorAll('button')]
    .find((b) => b.textContent?.trim() === s)!
    .click();
  await tick();
}
async function input(label: string, value: string) {
  const field = el.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
  field.value = value;
  field.dispatchEvent(
    new Event(field.tagName === 'SELECT' ? 'change' : 'input'),
  );
  await tick();
}
beforeEach(async () => {
  reader.value = true;
  config.value = true;
  api.post.mockReset().mockResolvedValue(1);
  api.get.mockReset().mockImplementation(async (url: string) => {
    if (url.endsWith('/factories'))
      return { factories: [{ id: 8, name: '八厂' }], checks: [] };
    if (url.endsWith('/options')) return options;
    if (url.endsWith('/rules')) return [rule];
    if (url.endsWith('/preview')) return { result, fingerprint: 'known' };
    return [];
  });
  el = document.createElement('div');
  app = createApp(FactoryReconciliation, { id: 18 });
  app.mount(el);
  await tick();
});
afterEach(() => app.unmount());
it('从原工资试算的工厂核对页按员工冻结日查看工序岗位差别，并按预览指纹单独留档', async () => {
  expect(el.textContent).toContain('核对锁月报工');
  await click('读取工序与岗位核对资料');
  await click('核对已锁账工序与任职');
  expect(api.get).toHaveBeenCalledWith(`${base}/preview`, {
    params: { deptId: 3 },
  });
  expect(el.textContent).toContain('岗位不同，待核实');
  expect(el.textContent).toContain('试算冻结日');
  await click('保存本次核验快照');
  expect(api.post.mock.calls).toEqual([
    [`${base}/capture`, { deptId: 3, expectedFingerprint: 'known' }],
  ]);
});
it('配置按真实工序、岗位、日期和上一版办理，并将映射与原金额对账分开', async () => {
  await click('读取工序与岗位核对资料');
  await input('工厂工序', 'SLICE');
  await input('人事岗位', '9');
  await input('映射生效日', '2025-01-10');
  await input('映射截止日', '2025-03-01');
  await input('映射依据编号', '新岗位批准单');
  el.querySelector('[aria-label="映射依据编号"]')!
    .closest('form')!
    .dispatchEvent(new Event('submit', { cancelable: true }));
  await tick();
  expect(api.post).toHaveBeenCalledWith(`${base}/rule`, {
    deptId: 3,
    processCode: 'SLICE',
    action: 'MAP',
    expectedRevision: 2,
    effectiveDate: '2025-01-10',
    validUntil: '2025-03-01',
    postId: 9,
    basisRef: '新岗位批准单',
  });
  expect(el.textContent).toContain('已保存新的生效版本');
  config.value = false;
  await tick();
  await click('读取工序与岗位核对资料');
  expect(el.textContent).not.toContain('保存映射版本');
});
it('缺冻结证据不提供快照按钮，撤销工厂工资权限后迟到的预览不会恢复展示', async () => {
  await click('读取工序与岗位核对资料');
  api.get.mockResolvedValueOnce({
    result: {
      ...result,
      status: 'NO_FROZEN_ASSIGNMENT',
      settlementId: null,
      lines: [],
    },
    fingerprint: null,
  });
  await click('核对已锁账工序与任职');
  expect(el.textContent).toContain('无法归属工序');
  expect(el.textContent).not.toContain('保存本次核验快照');
  let resolve!: (v: unknown) => void;
  api.get.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
  await click('核对已锁账工序与任职');
  reader.value = false;
  await tick();
  resolve({ result, fingerprint: 'old' });
  await tick();
  expect(el.textContent).not.toContain('岗位不同，待核实');
  expect(el.textContent).not.toContain('保存本次核验快照');
});
