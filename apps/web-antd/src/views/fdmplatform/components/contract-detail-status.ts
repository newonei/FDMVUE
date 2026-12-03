import type { Contract } from '#/api/fdmplatform';

import BigNumber from 'bignumber.js';

import { label } from '../data';
import { nativeMoney } from '../documents/migration-display';
import { contractLedger } from './contract-mainline';
import { contractItemProgress } from './contract-progress';

interface CompletionFact {
  complete: boolean;
  detail?: string;
}

interface ContractDetailStatus {
  details: string[];
  label: string;
  tone: 'blue' | 'default' | 'error' | 'success' | 'warning';
}

function deliveryFact(contract: Contract): CompletionFact {
  const items = contractItemProgress(contract);
  const itemIds = new Set(items.map((item) => item.id));
  if (
    items.length === 0 ||
    items.some((item) => !item.quantityProgressKnown) ||
    contract.shipments?.some(
      (shipment) => !itemIds.has(String(shipment.contractItemId)),
    )
  ) {
    return { complete: false };
  }

  const comparisons = items.map((item) =>
    new BigNumber(item.shippedQuantity ?? Number.NaN).comparedTo(
      item.quantity ?? Number.NaN,
    ),
  );
  if (comparisons.some((comparison) => comparison === null || comparison > 0)) {
    return { complete: false, detail: '发货数量待核对' };
  }
  if (comparisons.some((comparison) => comparison !== 0)) {
    return { complete: false, detail: '发货未齐' };
  }

  const unit = items[0]?.unit?.trim();
  if (unit && items.every((item) => item.unit?.trim() === unit)) {
    const quantity = BigNumber.sum(...items.map((item) => item.quantity ?? 0));
    return {
      complete: true,
      detail: `已发齐 ${quantity.toFixed(quantity.decimalPlaces() ?? 0)} ${unit}`,
    };
  }
  return { complete: true, detail: '已发齐' };
}

function receiptFact(contract: Contract): CompletionFact {
  const ledger = contractLedger(contract);
  if (!ledger || !ledger.pending) return { complete: false };

  const money = (amount: BigNumber) =>
    nativeMoney(amount.toFixed(2), contract.currency);
  if (ledger.pending.isGreaterThan(0)) {
    return { complete: false, detail: `待确认回款 ${money(ledger.pending)}` };
  }
  if (ledger.unpaid.isGreaterThan(0)) {
    return { complete: false, detail: `未回款 ${money(ledger.unpaid)}` };
  }
  if (
    contract.amount === null ||
    contract.amount === undefined ||
    !ledger.confirmed.isEqualTo(contract.amount)
  ) {
    return { complete: false, detail: '回款金额待核对' };
  }
  if (ledger.confirmed.isZero()) return { complete: true, detail: '无需回款' };
  return { complete: true, detail: `回款已收齐 ${money(ledger.confirmed)}` };
}

export function contractDetailStatus(contract: Contract): ContractDetailStatus {
  if (contract.status === 'CANCELLED' || contract.status === 'CANCELED') {
    return { label: '已取消', tone: 'error', details: [] };
  }
  if (contract.status !== 'CLOSED') {
    return {
      label: label(contract.status),
      tone: contract.status === 'DRAFT' ? 'default' : 'blue',
      details: [],
    };
  }

  const termination = contract.termination;
  const closedByAction =
    typeof termination === 'object' &&
    termination !== null &&
    'action' in termination &&
    termination.action === 'CLOSE_CONTRACT';
  const delivery = deliveryFact(contract);
  const receipt = receiptFact(contract);
  if (
    closedByAction ||
    (!contract.blockReasons?.length && delivery.complete && receipt.complete)
  ) {
    const details = [delivery.detail, receipt.detail].filter(
      (value): value is string => Boolean(value),
    );
    return { label: '已完结', tone: 'success', details };
  }
  return {
    label: '已关闭',
    tone: 'warning',
    details: [delivery.detail ?? '发货待核对', receipt.detail ?? '回款待核对'],
  };
}
