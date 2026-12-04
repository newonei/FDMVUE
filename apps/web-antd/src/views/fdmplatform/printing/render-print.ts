import type {
  PrintData,
  PrintOptions,
  PrintTemplate,
} from '#/api/fdmplatform/document-print';

function escapePrintText(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function margin(value: number) {
  return Number.isFinite(value) ? Math.min(40, Math.max(0, value)) : 20;
}

export function renderPrintDocument(
  template: PrintTemplate,
  options: Pick<PrintOptions, 'columns' | 'fields'>,
  data: PrintData,
) {
  const fields = new Map(
    options.fields.map((field) => [field.key, field.label]),
  );
  const columnLabels = new Map(
    options.columns.map((column) => [column.key, column.label]),
  );
  const label = (key: string) => escapePrintText(fields.get(key) ?? key);
  const value = (text?: string) => escapePrintText(text || '—');
  const title = escapePrintText(template.title);
  const fieldRows = template.fields
    .map(
      ({ key, width }) => `<div class="field${width === 2 ? ' wide' : ''}">
          <dt>${label(key)}</dt><dd>${value(data.values[key])}</dd>
        </div>`,
    )
    .join('');
  const columns = template.columns.filter((key) => columnLabels.has(key));
  const headings = columns
    .map(
      (key) =>
        `<th scope="col">${escapePrintText(columnLabels.get(key)!)}</th>`,
    )
    .join('');
  const rows = data.rows
    .map(
      (row) =>
        `<tr>${columns.map((key) => `<td>${value(row[key])}</td>`).join('')}</tr>`,
    )
    .join('');
  const detail =
    columns.length > 0 && rows
      ? `<table aria-label="明细"><thead><tr>${headings}</tr></thead><tbody>${rows}</tbody></table>`
      : '';
  const paper = template.paper === 'A5' ? 'A5' : 'A4';
  const orientation =
    template.orientation === 'landscape' ? 'landscape' : 'portrait';
  const [shortSide, longSide] = paper === 'A5' ? [148, 210] : [210, 297];
  const [width, height] =
    orientation === 'portrait' ? [shortSide, longSide] : [longSide, shortSide];
  const margins = ['top', 'right', 'bottom', 'left']
    .map(
      (side) =>
        `${margin(template.margins[side as keyof PrintTemplate['margins']])}mm`,
    )
    .join(' ');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title}</title>
<style>
@page { size: ${paper} ${orientation}; margin: ${margins}; }
* { box-sizing: border-box; }
body { margin: 0; color: #182230; background: #edf0f4; font: 10pt/1.55 "Microsoft YaHei", sans-serif; }
.paper { width: ${width}mm; min-height: ${height}mm; margin: 18px auto; padding: ${margins}; background: #fff; }
h1 { margin: 0 0 6mm; padding-bottom: 3mm; border-bottom: 1px solid #646d7a; text-align: center; font-size: 18pt; break-after: avoid; }
dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 5mm; margin: 0; }
.field { display: grid; grid-template-columns: minmax(21mm, 1fr) minmax(0, 2.8fr); gap: 2mm; padding: 2mm 0; border-bottom: 1px solid #cbd0d8; break-inside: avoid; }
.wide { grid-column: 1 / -1; grid-template-columns: 21mm minmax(0, 1fr); }
dt { font-weight: 600; overflow-wrap: anywhere; }
dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
table { width: 100%; margin-top: 5mm; table-layout: fixed; border-collapse: collapse; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { padding: 1.6mm; border: 1px solid #959da8; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; }
@media print { body { background: #fff; color: #111; } .paper { width: auto; min-height: 0; margin: 0; padding: 0; } }
</style>
</head>
<body><main class="paper"><h1>${title}</h1><dl>${fieldRows}</dl>${detail}</main></body>
</html>`;
}
