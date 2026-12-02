import { createApp, nextTick } from 'vue';

import { expect, it, vi } from 'vitest';

import PriceReview from './PriceReview.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  return loaded.testComponents();
});
const info = {
  source: {
    hash: 'h',
    routeKey: 'a',
    routeId: 2,
    modelId: 3,
    providerAccountId: 4,
    providerModel: '模型',
    currency: 'CNY',
    unitPrice: null as null | number,
  },
  latest: null,
  accepted: false,
};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
it('缺价提示先登记价格，零价须输入批准依据和有效期且不向后端提交单价', async () => {
  const el = document.createElement('div');
  const app = createApp(PriceReview, {
    companyId: 8,
    scene: 'HRM_GROWTH_PLAN',
  });
  app.mount(el);
  try {
    http.get
      .mockResolvedValueOnce(info)
      .mockResolvedValue({ ...info, source: { ...info.source, unitPrice: 0 } });
    const click = async (name: string) => {
      const b = [...el.querySelectorAll('button')].find(
        (v) => v.textContent?.trim() === name,
      )!;
      b.click();
      await tick();
    };
    await click('读取实际路由价格');
    expect(el.textContent).toContain('模型未定价');
    expect(el.textContent).not.toContain('确认零价依据');
    await click('读取实际路由价格');
    expect(el.textContent).toContain('零价尚未核验');
    const fields = el.querySelectorAll('input');
    fields[0]!.value = '采购协议-AB';
    fields[0]!.dispatchEvent(new Event('input'));
    fields[1]!.value = '2027-01-01';
    fields[1]!.dispatchEvent(new Event('input'));
    await tick();
    await click('确认零价依据');
    expect(http.post).toHaveBeenCalledWith('/fdmhrm/model-config/price', {
      companyId: 8,
      scene: 'HRM_GROWTH_PLAN',
      priceHash: 'h',
      expectedRevision: 0,
      confirm: true,
      basisRef: '采购协议-AB',
      validUntil: '2027-01-01',
    });
  } finally {
    app.unmount();
  }
});
