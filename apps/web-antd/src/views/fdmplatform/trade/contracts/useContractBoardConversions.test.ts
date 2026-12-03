import type { ExchangeRate } from '#/api/fdmplatform/exchange-rates';

import { effectScope, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { getExchangeRates } from '#/api/fdmplatform/exchange-rates';

import { useContractBoardConversions } from './useContractBoardConversions';

vi.mock('#/api/fdmplatform/exchange-rates', () => ({
  getExchangeRates: vi.fn(),
}));

const fetchRates = vi.mocked(getExchangeRates);
let scope: ReturnType<typeof effectScope>;

beforeEach(() => {
  fetchRates.mockReset();
  scope = effectScope();
});

afterEach(() => scope.stop());

function bundle(date: string, ...rates: Partial<ExchangeRate>[]) {
  const defaults = {
    requestedDate: date,
    rateDate: date,
    source: 'SAFE',
    fetchedAt: `${date}T02:00:00Z`,
    fallback: false,
  };
  return {
    ...defaults,
    rows: rates.map((rate) => ({
      currency: 'USD',
      rateToCny: '6.7052',
      ...defaults,
      ...rate,
    })),
    sourceUrl: '',
  };
}

it('loads each signing day once and uses the actual rate date for each currency', async () => {
  const day = '2026-12-03';
  fetchRates.mockResolvedValueOnce(
    bundle(
      day,
      {},
      {
        currency: 'EUR',
        rateToCny: '7.105',
        rateDate: '2026-12-02',
        fallback: true,
      },
    ),
  );
  fetchRates.mockRejectedValueOnce(new Error('汇率不可用'));
  const rows = [
    { id: 'usd', amount: 800, currency: 'USD', signedDate: day },
    { id: 'eur', amount: '1.00', currency: 'EUR', signedDate: day },
    { id: 'zero', amount: 0, currency: 'USD', signedDate: day },
    { id: 'no-rate', amount: 50, currency: 'USD', signedDate: '2026-12-01' },
    { id: 'domestic', amount: 50, currency: 'CNY', signedDate: '2026-11-01' },
    { id: 'no-date', amount: 50, currency: 'JPY', signedDate: null },
    { id: 'no-currency', amount: 50, currency: null, signedDate: '2026-11-02' },
    {
      id: 'hidden-amount',
      amount: null,
      currency: 'USD',
      signedDate: '2026-11-03',
    },
  ];
  const result = scope.run(() => useContractBoardConversions(() => rows))!;

  await vi.waitFor(() => expect(result.get('eur')?.amount).toBe('7.11'));
  expect(fetchRates.mock.calls.map(([date]) => date)).toEqual([
    day,
    '2026-12-01',
  ]);
  expect(result.get('usd')?.amount).toBe('5364.16');
  expect(result.get('eur')?.title).toContain('采用此前 2026-12-02');
  expect(result.get('zero')?.amount).toBe('0.00');
  expect(result.get('no-date')?.message).toBe('缺少签单日期');
  expect(result.get('no-rate')?.message).toBe('签单日汇率暂不可用');
  expect(result.has('domestic')).toBe(false);
  expect(result.has('no-currency')).toBe(false);
  expect(result.has('hidden-amount')).toBe(false);
});

it('ignores late rates after switching pages', async () => {
  const rows = ref([
    { id: 'previous', amount: 1, currency: 'USD', signedDate: '2026-11-30' },
  ]);
  let finishPrevious!: (value: ReturnType<typeof bundle>) => void;
  fetchRates
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishPrevious = resolve;
        }),
    )
    .mockResolvedValueOnce(bundle('2026-12-01', { rateToCny: '7' }));
  const result = scope.run(() =>
    useContractBoardConversions(() => rows.value),
  )!;
  rows.value = [{ ...rows.value[0]!, id: 'current', signedDate: '2026-12-01' }];

  await vi.waitFor(() => expect(result.get('current')?.amount).toBe('7.00'));
  expect(fetchRates.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  finishPrevious(bundle('2026-11-30', {}));
  await Promise.resolve();
  await nextTick();
  expect([...result.keys()]).toEqual(['current']);
});
