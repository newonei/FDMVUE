import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import ModelRetention from './ModelRetention.vue';
const io = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: io }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const base = loaded.testComponents();
  const { defineComponent, h } = await import('vue');
  return {
    ...base,
    InputNumber: defineComponent({
      props: ['value', 'disabled'],
      emits: ['update:value'],
      setup:
        (p, { emit }) =>
        () =>
          h('input', {
            type: 'number',
            value: p.value,
            disabled: p.disabled,
            onInput: (e: Event) =>
              emit(
                'update:value',
                Number((e.target as HTMLInputElement).value),
              ),
          }),
    }),
  };
});
const state = {
  revision: 0,
  enabled: false,
  automatic: false,
  keepDays: null,
  cleared: 0,
};
const proposal = {
  ticket: 't1',
  revision: 0,
  eligible: 4,
  unverifiable: 1,
  nextBatch: 4,
  cutoffUtc: '2026-11-01T04:05:00Z',
  validUntilUtc: '2026-12-02T04:20:00Z',
};
let stop = () => {};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
function button(el: Element, label: string) {
  return [...el.querySelectorAll('button')].find(
    (x) => x.textContent?.trim() === label,
  );
}
async function click(el: Element, label: string) {
  const b = button(el, label);
  expect(b).toBeTruthy();
  b!.click();
  await tick();
}
async function setInput(el: Element, selector: string, value: string) {
  const n = el.querySelector(selector) as HTMLInputElement;
  n.value = value;
  n.dispatchEvent(new Event('input'));
  await tick();
}
async function ack(el: Element) {
  const n = [...el.querySelectorAll('input[type=checkbox]')].at(
    -1,
  ) as HTMLInputElement;
  n.checked = true;
  n.dispatchEvent(new Event('change'));
  await tick();
}
async function mount() {
  const org = ref(2);
  const scene = ref('HRM_GROWTH_PLAN');
  const root = defineComponent({
    setup: () => () =>
      h(ModelRetention, { companyId: org.value, scene: scene.value }),
  });
  const app = createApp(root);
  const el = document.createElement('div');
  app.mount(el);
  stop = () => app.unmount();
  await tick();
  return { el, org, scene };
}
beforeEach(() => {
  io.get.mockReset().mockResolvedValue(state);
  io.post.mockReset().mockResolvedValue(proposal);
});
afterEach(() => stop());
it('默认无策略，先预览，需填写依据与人工确认才可批准', async () => {
  const { el } = await mount();
  expect(el.textContent).toContain('未启用正文清理');
  expect(io.post).not.toHaveBeenCalled();
  await setInput(el, 'input[type=number]', '30');
  await click(el, '预览到期范围');
  expect(io.post).toHaveBeenCalledWith(
    '/fdmhrm/model-config/retention/preview',
    {
      companyId: 2,
      scene: 'HRM_GROWTH_PLAN',
      keepDays: 30,
      automatic: false,
    },
  );
  expect(button(el, '批准保存策略')!.disabled).toBe(true);
  expect(button(el, '清理本批到期正文')).toBeUndefined();
  await setInput(el, '[data-field^=审批依据] input', '有\t控制字符');
  await ack(el);
  expect(button(el, '批准保存策略')!.disabled).toBe(true);
  await setInput(el, '[data-field^=审批依据] input', '  人字〔2026〕 12号  ');
  await ack(el);
  io.post.mockResolvedValueOnce(1);
  await click(el, '批准保存策略');
  expect(io.post).toHaveBeenLastCalledWith(
    '/fdmhrm/model-config/retention/policy',
    {
      ticket: 't1',
      approvalRef: '人字〔2026〕 12号',
      enable: true,
    },
  );
});
it('仅当前批准的期限可清理，提交以服务端刚预览的回执为据', async () => {
  io.get.mockResolvedValue({
    ...state,
    keepDays: 15,
    enabled: true,
    revision: 2,
  });
  const { el } = await mount();
  await click(el, '预览到期范围');
  expect(button(el, '清理本批到期正文')!.disabled).toBe(true);
  await ack(el);
  await setInput(el, 'input[type=number]', '30');
  expect(button(el, '清理本批到期正文')).toBeUndefined();
  await click(el, '预览到期范围');
  expect(button(el, '清理本批到期正文')).toBeUndefined();
  await setInput(el, 'input[type=number]', '15');
  await click(el, '预览到期范围');
  await ack(el);
  io.post.mockResolvedValueOnce(4);
  await click(el, '清理本批到期正文');
  expect(io.post).toHaveBeenLastCalledWith(
    '/fdmhrm/model-config/retention/execute',
    {
      ticket: 't1',
      confirmed: true,
    },
  );
  expect(el.textContent).toContain('本批已清理 4 份');
});
it('公司或场景切换后不会显示上一公司的预览或沿用凭据', async () => {
  let resolve!: (v: typeof proposal) => void;
  io.post.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const { el, org, scene } = await mount();
  await setInput(el, 'input[type=number]', '30');
  await click(el, '预览到期范围');
  org.value = 9;
  scene.value = 'HRM_POLICY_QA';
  await tick();
  resolve(proposal);
  await tick();
  expect(el.textContent).not.toContain('符合条件 4 份');
  expect(button(el, '批准保存策略')).toBeUndefined();
  expect(io.get).toHaveBeenLastCalledWith(
    '/fdmhrm/model-config/retention/state',
    {
      params: { companyId: 9, scene: 'HRM_POLICY_QA' },
    },
  );
});
