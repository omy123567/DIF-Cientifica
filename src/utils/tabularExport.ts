import JSZip from 'jszip';
import { saveAs } from 'file-saver';

export interface TabularColumnSpec {
  key: string;
  label: string;
}

export interface TabularSummaryItem {
  label: string;
  value: string | number;
}

function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSpreadsheetCell(value: unknown): string {
  const s = String(value ?? '');
  if (!s) return '';
  // Guard against spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function columnIndexToName(index: number): string {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function buildWorksheetXml(
  headers: string[],
  rows: (string | number)[][],
  title?: string,
  subtitle?: string
): string {
  const sheetRows: string[] = [];
  let rowNum = 1;

  if (title) {
    sheetRows.push(
      `<row r="${rowNum}"><c r="A${rowNum}" t="inlineStr" s="1"><is><t>${escapeXml(sanitizeSpreadsheetCell(title))}</t></is></c></row>`
    );
    rowNum++;
  }
  if (subtitle) {
    sheetRows.push(
      `<row r="${rowNum}"><c r="A${rowNum}" t="inlineStr"><is><t>${escapeXml(sanitizeSpreadsheetCell(subtitle))}</t></is></c></row>`
    );
    rowNum++;
  }
  if (title || subtitle) {
    rowNum++;
  }

  // Header row (style s="1" = bold white on police blue fill)
  const headerCells = headers
    .map((h, colIdx) => {
      const ref = `${columnIndexToName(colIdx)}${rowNum}`;
      return `<c r="${ref}" t="inlineStr" s="1"><is><t>${escapeXml(sanitizeSpreadsheetCell(h))}</t></is></c>`;
    })
    .join('');
  sheetRows.push(`<row r="${rowNum}">${headerCells}</row>`);
  rowNum++;

  for (const row of rows) {
    const cells = headers
      .map((_, colIdx) => {
        const ref = `${columnIndexToName(colIdx)}${rowNum}`;
        const rawVal = row[colIdx];
        if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
          return `<c r="${ref}"><v>${rawVal}</v></c>`;
        }
        return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(sanitizeSpreadsheetCell(rawVal))}</t></is></c>`;
      })
      .join('');
    sheetRows.push(`<row r="${rowNum}">${cells}</row>`);
    rowNum++;
  }

  // Compute column widths
  const colsXml = headers
    .map((h, colIdx) => {
      let maxLen = String(h || '').length;
      for (let i = 0; i < Math.min(rows.length, 250); i++) {
        const val = String(rows[i]?.[colIdx] ?? '');
        const longestLine = val.split('\n').reduce((m, line) => Math.max(m, line.length), 0);
        if (longestLine > maxLen) maxLen = longestLine;
      }
      const width = Math.min(55, Math.max(12, maxLen + 4));
      return `<col min="${colIdx + 1}" max="${colIdx + 1}" width="${width}" customWidth="1"/>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>${colsXml}</cols>
  <sheetData>${sheetRows.join('')}</sheetData>
</worksheet>`;
}

export async function buildXlsxBlob(params: {
  sheetName?: string;
  title?: string;
  subtitle?: string;
  columns: TabularColumnSpec[];
  rows: Record<string, unknown>[];
  summaryItems?: TabularSummaryItem[];
}): Promise<Blob> {
  const zip = new JSZip();
  const safeSheet = (params.sheetName || 'Datos').replace(/[\\/?*[\]:]/g, '').slice(0, 28) || 'Datos';
  const headers = params.columns.map((c) => c.label);
  const bodyRows = params.rows.map((r) =>
    params.columns.map((c) => {
      const v = r[c.key];
      if (typeof v === 'number' && Number.isFinite(v)) return v;
      return v === null || v === undefined ? '' : String(v);
    })
  );

  const hasSummary = Boolean(params.summaryItems && params.summaryItems.length > 0);

  const sheet1Xml = buildWorksheetXml(headers, bodyRows, params.title, params.subtitle);
  const sheet2Xml = hasSummary
    ? buildWorksheetXml(
        ['Indicador / Métrica', 'Valor'],
        params.summaryItems!.map((s) => [s.label, s.value]),
        `${params.title || 'Reporte'} — Resumen Estadístico`,
        params.subtitle
      )
    : null;

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  ${sheet2Xml ? '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' : ''}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${escapeXml(safeSheet)}" sheetId="1" r:id="rId1"/>
    ${sheet2Xml ? '<sheet name="Resumen Estadístico" sheetId="2" r:id="rId2"/>' : ''}
  </sheets>
</workbook>`
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  ${sheet2Xml ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' : ''}
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="10"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`
  );

  zip.file('xl/worksheets/sheet1.xml', sheet1Xml);
  if (sheet2Xml) {
    zip.file('xl/worksheets/sheet2.xml', sheet2Xml);
  }

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}

export async function exportRowsToXlsx(params: {
  filename: string;
  sheetName?: string;
  title?: string;
  subtitle?: string;
  columns: TabularColumnSpec[];
  rows: Record<string, unknown>[];
  summaryItems?: TabularSummaryItem[];
}): Promise<void> {
  const blob = await buildXlsxBlob(params);
  const finalName = params.filename.toLowerCase().endsWith('.xlsx')
    ? params.filename
    : `${params.filename}.xlsx`;
  saveAs(blob, finalName);
}

export function buildCsvString(columns: TabularColumnSpec[], rows: Record<string, unknown>[]): string {
  const escapeCsvCell = (val: unknown) => {
    const clean = sanitizeSpreadsheetCell(val).replace(/\r?\n/g, ' ');
    return `"${clean.replace(/"/g, '""')}"`;
  };
  const headerLine = columns.map((c) => escapeCsvCell(c.label)).join(';');
  const dataLines = rows.map((r) => columns.map((c) => escapeCsvCell(r[c.key])).join(';'));
  return '\uFEFF' + [headerLine, ...dataLines].join('\n');
}

export function exportRowsToCsv(
  filename: string,
  columns: TabularColumnSpec[],
  rows: Record<string, unknown>[]
): void {
  const csv = buildCsvString(columns, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const finalName = filename.toLowerCase().endsWith('.csv') ? filename : `${filename}.csv`;
  saveAs(blob, finalName);
}

export function exportRowsToJson(
  filename: string,
  columns: TabularColumnSpec[],
  rows: Record<string, unknown>[]
): void {
  const projected = rows.map((r) => {
    const out: Record<string, unknown> = {};
    for (const c of columns) {
      out[c.label] = r[c.key] ?? '';
    }
    return out;
  });
  const blob = new Blob([JSON.stringify(projected, null, 2)], { type: 'application/json;charset=utf-8' });
  const finalName = filename.toLowerCase().endsWith('.json') ? filename : `${filename}.json`;
  saveAs(blob, finalName);
}
