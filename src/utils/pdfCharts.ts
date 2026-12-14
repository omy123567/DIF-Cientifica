/**
 * High-DPI Canvas-to-PNG chart renderers for embedding crisp analytical charts into jsPDF reports.
 */

export interface PdfChartSegment {
  label: string;
  value: number;
  color: string;
}

export interface PdfBarItem {
  label: string;
  value: number;
  color?: string;
}

export interface PdfGroupedBarItem {
  label: string;
  v1: number;
  v2: number;
}

export const PDF_CHART_PALETTE = [
  '#1E3A8A', // Police blue
  '#2563EB', // Bright blue
  '#4F46E5', // Indigo
  '#0D9488', // Teal
  '#D97706', // Amber
  '#0284C7', // Sky
  '#64748B', // Slate
  '#BE123C'  // Crimson
];

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const clean = String(text || '');
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let trimmed = clean;
  while (trimmed.length > 3 && ctx.measureText(trimmed + '...').width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed + '...';
}

export function renderDonutChartPng(
  title: string,
  segments: PdfChartSegment[],
  centerLabel = 'TOTAL',
  width = 680,
  height = 290
): string | null {
  if (typeof document === 'undefined') return null;
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);

  // Card background
  drawRoundedRect(ctx, 1, 1, width - 2, height - 2, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Header
  ctx.fillStyle = '#1E3A8A';
  ctx.font = 'bold 14px Helvetica, Arial, sans-serif';
  ctx.fillText(title, 18, 28);

  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const cx = 128;
  const cy = 162;
  const outerR = 82;
  const innerR = 48;

  if (total === 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, (outerR + innerR) / 2, 0, Math.PI * 2);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = outerR - innerR;
    ctx.stroke();
  } else {
    let startAngle = -Math.PI / 2;
    segments.forEach((seg) => {
      const val = Math.max(0, seg.value);
      if (val <= 0) return;
      const sliceAngle = (val / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, (outerR + innerR) / 2, startAngle, startAngle + sliceAngle);
      ctx.strokeStyle = seg.color;
      ctx.lineWidth = outerR - innerR;
      ctx.stroke();
      startAngle += sliceAngle;
    });
  }

  // Center text
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 26px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(total), cx, cy + 5);
  ctx.fillStyle = '#64748B';
  ctx.font = 'bold 10px Helvetica, Arial, sans-serif';
  ctx.fillText(centerLabel, cx, cy + 21);
  ctx.textAlign = 'left';

  // Legend
  const legendX = 248;
  let legendY = 74;
  const legendMaxW = width - legendX - 24;

  segments.slice(0, 7).forEach((seg) => {
    const val = Math.max(0, seg.value);
    const pct = total > 0 ? Math.round((val / total) * 100) : 0;

    drawRoundedRect(ctx, legendX, legendY - 10, 12, 12, 3);
    ctx.fillStyle = seg.color;
    ctx.fill();

    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 12px Helvetica, Arial, sans-serif';
    const labelStr = truncateText(ctx, seg.label, legendMaxW - 85);
    ctx.fillText(labelStr, legendX + 20, legendY);

    ctx.fillStyle = '#475569';
    ctx.font = 'bold 12px Courier, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${val} (${pct}%)`, width - 20, legendY);
    ctx.textAlign = 'left';

    legendY += 30;
  });

  return canvas.toDataURL('image/png');
}

export function renderHorizontalBarsPng(
  title: string,
  items: PdfBarItem[],
  emptyText = 'Sin registros en el período',
  width = 820,
  height?: number
): string | null {
  if (typeof document === 'undefined') return null;
  const shown = items.slice(0, 8);
  const computedHeight = height || Math.max(190, 68 + shown.length * 34);
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = computedHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);

  // Card background
  drawRoundedRect(ctx, 1, 1, width - 2, computedHeight - 2, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Title
  ctx.fillStyle = '#1E3A8A';
  ctx.font = 'bold 14px Helvetica, Arial, sans-serif';
  ctx.fillText(title, 18, 28);

  if (shown.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = 'italic 12px Helvetica, Arial, sans-serif';
    ctx.fillText(emptyText, 18, 66);
    return canvas.toDataURL('image/png');
  }

  const maxVal = Math.max(1, ...shown.map((i) => Math.max(0, i.value)));
  const totalSum = shown.reduce((acc, i) => acc + Math.max(0, i.value), 0);
  const labelW = 240;
  const barStartX = 18 + labelW + 12;
  const valueAreaW = 90;
  const maxBarW = width - barStartX - valueAreaW - 18;
  let rowY = 56;

  shown.forEach((item, idx) => {
    const val = Math.max(0, item.value);
    const pct = totalSum > 0 ? Math.round((val / totalSum) * 100) : 0;
    const color = item.color || PDF_CHART_PALETTE[idx % PDF_CHART_PALETTE.length];

    // Label
    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 11.5px Helvetica, Arial, sans-serif';
    ctx.fillText(truncateText(ctx, item.label, labelW), 18, rowY + 13);

    // Track
    drawRoundedRect(ctx, barStartX, rowY, maxBarW, 18, 4);
    ctx.fillStyle = '#F1F5F9';
    ctx.fill();

    // Bar
    const barW = val > 0 ? Math.max(8, (val / maxVal) * maxBarW) : 0;
    if (barW > 0) {
      drawRoundedRect(ctx, barStartX, rowY, barW, 18, 4);
      ctx.fillStyle = color;
      ctx.fill();
    }

    // Value label
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 11.5px Courier, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${val} (${pct}%)`, width - 18, rowY + 13);
    ctx.textAlign = 'left';

    rowY += 34;
  });

  return canvas.toDataURL('image/png');
}

export function renderGroupedBarsPng(
  title: string,
  seriesLabels: [string, string],
  seriesColors: [string, string],
  items: PdfGroupedBarItem[],
  emptyText = 'Sin registros para comparar',
  width = 860,
  height?: number
): string | null {
  if (typeof document === 'undefined') return null;
  const shown = items.slice(0, 7);
  const computedHeight = height || Math.max(200, 76 + shown.length * 42);
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = computedHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);

  // Card background
  drawRoundedRect(ctx, 1, 1, width - 2, computedHeight - 2, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Header + Legend
  ctx.fillStyle = '#1E3A8A';
  ctx.font = 'bold 14px Helvetica, Arial, sans-serif';
  ctx.fillText(title, 18, 28);

  // Legend top right
  const leg1X = width - 320;
  const leg2X = width - 165;
  drawRoundedRect(ctx, leg1X, 18, 10, 10, 2);
  ctx.fillStyle = seriesColors[0];
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 11px Helvetica, Arial, sans-serif';
  ctx.fillText(seriesLabels[0], leg1X + 14, 27);

  drawRoundedRect(ctx, leg2X, 18, 10, 10, 2);
  ctx.fillStyle = seriesColors[1];
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.fillText(seriesLabels[1], leg2X + 14, 27);

  if (shown.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = 'italic 12px Helvetica, Arial, sans-serif';
    ctx.fillText(emptyText, 18, 66);
    return canvas.toDataURL('image/png');
  }

  const maxVal = Math.max(1, ...shown.flatMap((i) => [Math.max(0, i.v1), Math.max(0, i.v2)]));
  const labelW = 240;
  const barStartX = 18 + labelW + 12;
  const rightPad = 56;
  const maxBarW = width - barStartX - rightPad - 18;
  let rowY = 56;

  shown.forEach((item) => {
    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 11.5px Helvetica, Arial, sans-serif';
    ctx.fillText(truncateText(ctx, item.label, labelW), 18, rowY + 18);

    // Bar 1
    drawRoundedRect(ctx, barStartX, rowY, maxBarW, 12, 3);
    ctx.fillStyle = '#F1F5F9';
    ctx.fill();
    const w1 = item.v1 > 0 ? Math.max(6, (item.v1 / maxVal) * maxBarW) : 0;
    if (w1 > 0) {
      drawRoundedRect(ctx, barStartX, rowY, w1, 12, 3);
      ctx.fillStyle = seriesColors[0];
      ctx.fill();
    }
    ctx.fillStyle = seriesColors[0];
    ctx.font = 'bold 10.5px Courier, monospace';
    ctx.fillText(String(item.v1), barStartX + maxBarW + 8, rowY + 10);

    // Bar 2
    drawRoundedRect(ctx, barStartX, rowY + 15, maxBarW, 12, 3);
    ctx.fillStyle = '#F1F5F9';
    ctx.fill();
    const w2 = item.v2 > 0 ? Math.max(6, (item.v2 / maxVal) * maxBarW) : 0;
    if (w2 > 0) {
      drawRoundedRect(ctx, barStartX, rowY + 15, w2, 12, 3);
      ctx.fillStyle = seriesColors[1];
      ctx.fill();
    }
    ctx.fillStyle = seriesColors[1];
    ctx.font = 'bold 10.5px Courier, monospace';
    ctx.fillText(String(item.v2), barStartX + maxBarW + 8, rowY + 25);

    rowY += 42;
  });

  return canvas.toDataURL('image/png');
}

export interface PdfVerticalColumnItem {
  label: string;
  v1: number;
  v2?: number;
}

export function renderVerticalColumnsPng(
  title: string,
  seriesLabels: [string, string?],
  seriesColors: [string, string?],
  items: PdfVerticalColumnItem[],
  emptyText = 'Sin datos en el período',
  width = 860,
  height = 250
): string | null {
  if (typeof document === 'undefined') return null;
  const shown = items.slice(0, 14);
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);

  // Card background
  drawRoundedRect(ctx, 1, 1, width - 2, height - 2, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Header
  ctx.fillStyle = '#1E3A8A';
  ctx.font = 'bold 14px Helvetica, Arial, sans-serif';
  ctx.fillText(title, 18, 28);

  // Legend
  const hasSecond = Boolean(seriesLabels[1]);
  const leg1X = hasSecond ? width - 310 : width - 165;
  drawRoundedRect(ctx, leg1X, 18, 10, 10, 2);
  ctx.fillStyle = seriesColors[0];
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 11px Helvetica, Arial, sans-serif';
  ctx.fillText(seriesLabels[0], leg1X + 14, 27);

  if (hasSecond && seriesLabels[1]) {
    const leg2X = width - 160;
    drawRoundedRect(ctx, leg2X, 18, 10, 10, 2);
    ctx.fillStyle = seriesColors[1] || '#0D9488';
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 11px Helvetica, Arial, sans-serif';
    ctx.fillText(seriesLabels[1], leg2X + 14, 27);
  }

  if (shown.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = 'italic 12px Helvetica, Arial, sans-serif';
    ctx.fillText(emptyText, 18, 70);
    return canvas.toDataURL('image/png');
  }

  const maxVal = Math.max(
    1,
    ...shown.flatMap((i) => [Math.max(0, i.v1), Math.max(0, i.v2 ?? 0)])
  );

  const chartLeft = 44;
  const chartRight = width - 22;
  const chartTop = 52;
  const chartBottom = height - 38;
  const chartH = chartBottom - chartTop;
  const chartW = chartRight - chartLeft;

  // Grid lines
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  for (let step = 0; step <= 4; step++) {
    const gy = chartBottom - (step / 4) * chartH;
    ctx.beginPath();
    ctx.moveTo(chartLeft, gy);
    ctx.lineTo(chartRight, gy);
    ctx.stroke();

    const tickVal = Math.round((step / 4) * maxVal);
    ctx.fillStyle = '#64748B';
    ctx.font = '10px Courier, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(tickVal), chartLeft - 8, gy + 3);
  }
  ctx.textAlign = 'left';

  const groupW = chartW / shown.length;
  shown.forEach((item, idx) => {
    const gx = chartLeft + idx * groupW;
    const barW = hasSecond ? Math.min(18, (groupW - 10) / 2) : Math.min(28, groupW - 10);
    const totalBarsW = hasSecond ? barW * 2 + 3 : barW;
    const startX = gx + (groupW - totalBarsW) / 2;

    const h1 = item.v1 > 0 ? Math.max(4, (item.v1 / maxVal) * chartH) : 0;
    if (h1 > 0) {
      drawRoundedRect(ctx, startX, chartBottom - h1, barW, h1, 3);
      ctx.fillStyle = seriesColors[0];
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 9.5px Courier, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(String(item.v1), startX + barW / 2, chartBottom - h1 - 4);
    }

    if (hasSecond) {
      const v2 = item.v2 ?? 0;
      const h2 = v2 > 0 ? Math.max(4, (v2 / maxVal) * chartH) : 0;
      const x2 = startX + barW + 3;
      if (h2 > 0) {
        drawRoundedRect(ctx, x2, chartBottom - h2, barW, h2, 3);
        ctx.fillStyle = seriesColors[1] || '#0D9488';
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 9.5px Courier, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(String(v2), x2 + barW / 2, chartBottom - h2 - 4);
      }
    }

    ctx.fillStyle = '#475569';
    ctx.font = 'bold 10px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(truncateText(ctx, item.label, groupW - 4), gx + groupW / 2, chartBottom + 16);
    ctx.textAlign = 'left';
  });

  return canvas.toDataURL('image/png');
}

