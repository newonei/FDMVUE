import { requestClient } from '#/api/request';

export const printDocumentTypes = [
  { value: 'PAYMENT', label: '付款记录' },
  { value: 'PURCHASE_ORDER', label: '采购单' },
  { value: 'CUSTOMER_RECEIPT', label: '回款记录' },
] as const;

export type PrintDocumentType = (typeof printDocumentTypes)[number]['value'];
export interface PrintDocumentTarget {
  type: PrintDocumentType;
  id: string;
  contractId?: string;
}

export interface PrintField {
  key: string;
  label: string;
  required?: boolean;
}

export interface PrintTemplate {
  id: string;
  name: string;
  title: string;
  paper: 'A4' | 'A5';
  orientation: 'landscape' | 'portrait';
  margins: Record<'bottom' | 'left' | 'right' | 'top', number>;
  fields: Array<{ key: string; width: 1 | 2 }>;
  columns: string[];
}

export interface PrintOptions {
  type: PrintDocumentType;
  label: string;
  fields: PrintField[];
  columns: PrintField[];
  builtIn: PrintTemplate;
  templates: PrintTemplate[];
  defaultId: string;
  version: number;
  canManage: boolean;
}

export interface PrintData {
  values: Record<string, string>;
  rows: Array<Record<string, string>>;
}

const base = '/fdmplatform/v1/document-print';

export function getPrintOptions(type: PrintDocumentType) {
  return requestClient.get<PrintOptions>(`${base}/options`, {
    params: { type },
  });
}

export function savePrintOptions(
  type: PrintDocumentType,
  options: Pick<PrintOptions, 'defaultId' | 'templates' | 'version'>,
) {
  return requestClient.put<PrintOptions>(`${base}/options`, options, {
    params: { type },
  });
}

export function getPrintData(target: PrintDocumentTarget) {
  return requestClient.get<PrintData>(`${base}/data`, { params: target });
}
