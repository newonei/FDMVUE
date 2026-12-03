import type { Decimal } from '#/api/fdmplatform';
import type { ContractBoardRow } from '#/api/fdmplatform/contract-board';

import { shallowReactive, watch } from 'vue';

import { getExchangeRates } from '#/api/fdmplatform/exchange-rates';

import {
  contractEquivalent,
  conversionDateNote,
} from '../../finance/exchange-rates/model';

type ContractTotal = Pick<
  ContractBoardRow,
  'amount' | 'currency' | 'id' | 'signedDate'
>;

interface ConversionView {
  amount?: string;
  message?: string;
  title?: string;
}

export function useContractBoardConversions(rows: () => ContractTotal[]) {
  const conversions = shallowReactive(new Map<string, ConversionView>());

  watch(
    rows,
    (page, _, onCleanup) => {
      conversions.clear();
      const byDate = new Map<
        string,
        { amount: Decimal; currency: string; id: string }[]
      >();
      for (const { amount, currency, id, signedDate } of page) {
        const code = currency?.trim().toUpperCase();
        if (!code || code === 'CNY' || amount === null || amount === undefined)
          continue;
        if (!signedDate) {
          conversions.set(id, { message: '缺少签单日期' });
          continue;
        }
        const entry = { amount, currency: code, id };
        const group = byDate.get(signedDate);
        if (group) group.push(entry);
        else byDate.set(signedDate, [entry]);
      }

      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const dates = byDate.entries();
      async function loadRates() {
        for (const [date, contracts] of dates) {
          if (controller.signal.aborted) return;
          const bundle = await getExchangeRates(date, {
            signal: controller.signal,
            silent: true,
          }).catch(() => undefined);
          if (controller.signal.aborted) return;

          const rates = new Map(
            bundle?.rows.map((rate) => [rate.currency, rate]),
          );
          for (const { amount, currency, id } of contracts) {
            const rate = rates.get(currency);
            const converted =
              rate && contractEquivalent(amount, rate.rateToCny, 1);
            conversions.set(
              id,
              rate && converted !== undefined
                ? { amount: converted, title: conversionDateNote(rate) }
                : { message: '签单日汇率暂不可用' },
            );
          }
        }
      }
      // Limit concurrent lookups when a page spans many distinct signing days.
      for (let i = 0; i < Math.min(4, byDate.size); i++) void loadRates();
    },
    { immediate: true },
  );

  return conversions;
}
