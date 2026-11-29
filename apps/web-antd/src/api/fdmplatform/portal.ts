import type { FinanceDepartment } from './finance-stats';
import type { Contract } from './index';
import type { ProcurementWorkItem } from './procurement-workbench';
import type { SupplierDepartment } from './supplier-stats';

import { requestClient } from '#/api/request';

export type PortalDepartment = 'domestic' | 'finance' | 'purchase' | 'trade';
/** Amounts per currency; currencies are never added together. */
export type CurrencyAmounts = Record<string, number | string>;
export interface PortalTodo {
  key: string;
  count: number;
  preview: string;
  contractId?: string;
  recordId?: string;
  /** Purchase order todos (待签回 / 在途 / 待付款) point at the first order. */
  orderId?: string;
}
export interface PortalTrend {
  months: string[];
  series: Record<string, (number | string)[]>;
}
export interface PortalPayment {
  type: 'RECEIPT' | 'REQUEST';
  id: string;
  contractId?: string;
  contractCode?: string;
  contractName?: string;
  party?: string;
  name?: string;
  time?: string;
  amount?: number | string;
  currency?: string;
  rmbAmount?: number | string;
}
export interface PortalMovement {
  kind: 'OUTBOUND' | 'RETURN';
  contractId: string;
  contractCode: string;
  contractName?: string;
  product: string;
  unit: string;
  quantity: number | string;
  time: string;
}
export interface PortalSummary {
  department: PortalDepartment;
  generatedAt: string;
  month: string;
  todos: PortalTodo[];
  metrics: Record<string, CurrencyAmounts | number | string>;
  trend: PortalTrend;
  contracts?: Contract[];
  openContracts?: number;
  tasks?: ProcurementWorkItem[];
  taskTotal?: number;
  payments?: PortalPayment[];
  movements?: PortalMovement[];
  /** 采购门户：全部门近 12 个月采购额（含金智历史，按人民币）与前 5 家供应商。 */
  purchasing?: null | SupplierDepartment;
  /** 财务门户：全部门近 24 个月人民币收付（含金智历史）、账户与前 5 名。 */
  cashflow?: FinanceDepartment | null;
}

export type PortalTodos = Pick<PortalSummary, 'todos'>;

export function getPortalSummary(department: PortalDepartment) {
  return requestClient.get<PortalSummary>(
    `/fdmplatform/v1/portal/${department}`,
  );
}

export function getPortalTodos(department: 'stock' | PortalDepartment) {
  return requestClient.get<PortalTodos>(
    `/fdmplatform/v1/portal/${department}/todos`,
  );
}
