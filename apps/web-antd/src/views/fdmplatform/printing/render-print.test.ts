import type { PrintTemplate } from '#/api/fdmplatform/document-print';

import { describe, expect, it } from 'vitest';

import { renderPrintDocument } from './render-print';

const template: PrintTemplate = {
  id: 'builtin',
  name: '付款单',
  title: '付款单 <样式>',
  paper: 'A5',
  orientation: 'landscape',
  margins: { top: 0, right: 15, bottom: 20, left: 25 },
  fields: [
    { key: 'approvalStatus', width: 2 },
    { key: 'remark', width: 1 },
  ],
  columns: ['amount', 'code'],
};
const fields = [
  { key: 'remark', label: '备注' },
  { key: 'approvalStatus', label: '审核状态', required: true },
];
const columns = [
  { key: 'code', label: '单号' },
  { key: 'amount', label: '金额' },
];

describe('业务单据打印', () => {
  it('按模板顺序和宽度渲染审核字段与明细列', () => {
    const html = renderPrintDocument(
      template,
      { fields, columns },
      {
        values: { approvalStatus: '待财务审核', remark: '备注内容' },
        rows: [{ code: 'CG001', amount: 'CNY 200.00' }],
      },
    );

    expect(html).toContain(
      '@page { size: A5 landscape; margin: 0mm 15mm 20mm 25mm; }',
    );
    expect(html).toMatch(
      /class="field wide">\s*<dt>审核状态<\/dt><dd>待财务审核/,
    );
    expect(html.indexOf('<dt>审核状态</dt>')).toBeLessThan(
      html.indexOf('<dt>备注</dt>'),
    );
    expect(html).toContain(
      '<th scope="col">金额</th><th scope="col">单号</th>',
    );
    expect(html).toContain('<td>CNY 200.00</td><td>CG001</td>');
  });

  it('将标题和业务文本按纯文本输出，空值显示占位符', () => {
    const html = renderPrintDocument(
      template,
      { fields, columns },
      {
        values: { remark: '<img src="data:">&\n第二行' },
        rows: [],
      },
    );
    expect(html).toContain('付款单 &lt;样式&gt;');
    expect(html).toContain('&lt;img src=&quot;data:&quot;&gt;&amp;\n第二行');
    expect(html).toContain('<dt>审核状态</dt><dd>—</dd>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<table');
  });
});
