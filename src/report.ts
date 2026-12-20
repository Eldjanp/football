import { jsPDF } from 'jspdf';
import type { Project, Settings } from './types';
import { T } from './i18n';

export type Block =
  | { t: 'h'; text: string }
  | { t: 'p'; text: string }
  | { t: 'field'; label: string; text: string }
  | { t: 'facts'; items: [string, string][] }
  | { t: 'img'; data: string; w: number; h: number; caption?: string }
  | { t: 'imgs'; items: { data: string; w: number; h: number; caption?: string }[]; cols: number }
  | { t: 'table'; head: string[]; rows: string[][]; widths?: number[] }
  | { t: 'side'; img: { data: string; w: number; h: number }; title: string; lines: [string, string][] }
  | { t: 'break' };

export interface Report { title: string; subtitle?: string; landscape?: boolean; blocks: Block[]; }

const NAVY: [number, number, number] = [11, 18, 32];
const LIME: [number, number, number] = [184, 245, 59];

function crestOf(p: Project, s: Settings) { return s.clubCrest || p.teams.home.crest || ''; }

// ======================= PDF =======================
export function reportPDF(r: Report, p: Project, s: Settings): Blob {
  const doc = new jsPDF({ orientation: r.landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const M = 12, CW = W - M * 2;
  let y = 0;
  const header = () => {
    doc.setFillColor(...NAVY); doc.rect(0, 0, W, 24, 'F');
    doc.setFillColor(...LIME); doc.rect(0, 24, W, 1.2, 'F');
    const crest = crestOf(p, s);
    let x = M;
    if (crest) { try { doc.addImage(crest, 'PNG', M, 4, 16, 16); x = M + 20; } catch { /* ignore */ } }
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
    doc.text(doc.splitTextToSize(r.title || '', W - x - 60)[0] || '', x, 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(200, 210, 225);
    doc.text(r.subtitle || s.clubName || p.teams.home.name, x, 18.5);
    doc.text(new Date().toLocaleDateString(), W - M, 12, { align: 'right' });
    doc.setTextColor(...LIME); doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
    doc.text('FOOTBALL TACTICS', W - M, 18.5, { align: 'right' });
    y = 32;
  };
  const footer = () => {
    doc.setFontSize(7.5); doc.setTextColor(140, 150, 165); doc.setFont('helvetica', 'normal');
    doc.text(T('Krijuar me Football Tactics', 'Made with Football Tactics'), M, H - 6);
    doc.text(String(doc.getNumberOfPages()), W - M, H - 6, { align: 'right' });
  };
  const ensure = (need: number) => { if (y + need > H - 14) { footer(); doc.addPage(); header(); } };
  const textLines = (txt: string, w: number, size: number) => { doc.setFontSize(size); return doc.splitTextToSize(txt || '', w) as string[]; };

  header();
  for (const b of r.blocks) {
    switch (b.t) {
      case 'break': footer(); doc.addPage(); header(); break;
      case 'h': {
        ensure(12);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...NAVY);
        doc.text(b.text, M, y + 4);
        doc.setDrawColor(...LIME); doc.setLineWidth(0.9); doc.line(M, y + 6, M + 16, y + 6);
        y += 11;
        break;
      }
      case 'p': {
        doc.setFont('helvetica', 'normal'); doc.setTextColor(40, 48, 60);
        const ls = textLines(b.text, CW, 10);
        ensure(ls.length * 4.6 + 2);
        doc.text(ls, M, y + 3.5); y += ls.length * 4.6 + 3;
        break;
      }
      case 'field': {
        if (!b.text.trim()) break;
        const ls = textLines(b.text, CW, 10);
        ensure(8 + ls.length * 4.6);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(100, 116, 139);
        doc.text(b.label.toUpperCase(), M, y + 3);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(30, 41, 59);
        doc.text(ls, M, y + 8); y += 8 + ls.length * 4.6 + 2;
        break;
      }
      case 'facts': {
        const items = b.items.filter(i => (i[1] || '').trim());
        if (!items.length) break;
        ensure(18);
        const cw = CW / items.length;
        doc.setFillColor(241, 245, 249); doc.roundedRect(M, y, CW, 15, 2, 2, 'F');
        items.forEach(([k, v], i) => {
          doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139);
          doc.text(k.toUpperCase(), M + 4 + i * cw, y + 5);
          doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(15, 23, 42);
          doc.text(doc.splitTextToSize(v, cw - 6)[0], M + 4 + i * cw, y + 11);
        });
        y += 19;
        break;
      }
      case 'img': {
        let w = Math.min(b.w, CW), hh = b.h * (w / b.w);
        const maxH = H - 50;
        if (hh > maxH) { w = w * maxH / hh; hh = maxH; }
        ensure(hh + (b.caption ? 6 : 2));
        doc.addImage(b.data, 'JPEG', M + (CW - w) / 2, y, w, hh);
        y += hh + 2;
        if (b.caption) { doc.setFontSize(8.5); doc.setTextColor(100, 116, 139); doc.text(b.caption, M + (CW - w) / 2, y + 3); y += 5; }
        y += 2;
        break;
      }
      case 'imgs': {
        const gap = 5, cw = (CW - gap * (b.cols - 1)) / b.cols;
        for (let i = 0; i < b.items.length; i += b.cols) {
          const row = b.items.slice(i, i + b.cols);
          const hh = Math.max(...row.map(it => it.h * (cw / it.w)));
          ensure(hh + 9);
          row.forEach((it, j) => {
            const x = M + j * (cw + gap);
            if (it.caption) {
              doc.setFillColor(...NAVY); doc.roundedRect(x, y, Math.min(cw, 4 + it.caption.length * 1.9), 6, 1.5, 1.5, 'F');
              doc.setTextColor(...LIME); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.text(it.caption, x + 2, y + 4.2);
            }
            doc.addImage(it.data, 'JPEG', x, y + 7, cw, it.h * (cw / it.w));
          });
          y += hh + 11;
        }
        break;
      }
      case 'side': {
        const iw = 74, ih = b.img.h * (iw / b.img.w);
        ensure(Math.max(ih, 30) + 6);
        doc.addImage(b.img.data, 'JPEG', M, y, iw, ih);
        const tx = M + iw + 5, tw = CW - iw - 5;
        let ty = y + 4;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...NAVY);
        doc.text(doc.splitTextToSize(b.title, tw)[0], tx, ty); ty += 6;
        for (const [k, v] of b.lines) {
          if (!v.trim()) continue;
          doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139); doc.text(k.toUpperCase(), tx, ty);
          doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(30, 41, 59);
          const ls = doc.splitTextToSize(v, tw).slice(0, 16); doc.text(ls, tx, ty + 4.2);
          ty += 4.2 + ls.length * 4.1 + 2;
        }
        y += Math.max(ih, ty - y) + 6;
        break;
      }
      case 'table': {
        const n = b.head.length;
        const ws = b.widths ? b.widths.map(x => x * CW / b.widths!.reduce((a, c) => a + c, 0)) : Array(n).fill(CW / n);
        const rowH = (cells: string[]) => Math.max(7, ...cells.map((c, i) => textLines(c, ws[i] - 3, 9).length * 4 + 3));
        const drawRow = (cells: string[], head: boolean, zebra: boolean) => {
          const rh = rowH(cells);
          ensure(rh);
          if (head) { doc.setFillColor(...NAVY); doc.rect(M, y, CW, rh, 'F'); }
          else if (zebra) { doc.setFillColor(246, 248, 252); doc.rect(M, y, CW, rh, 'F'); }
          let x = M;
          cells.forEach((c, i) => {
            doc.setFont('helvetica', head ? 'bold' : 'normal'); doc.setFontSize(9);
            if (head) doc.setTextColor(255, 255, 255); else doc.setTextColor(30, 41, 59);
            doc.text(textLines(c, ws[i] - 3, 9), x + 1.5, y + 4.8);
            x += ws[i];
          });
          doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.2); doc.line(M, y + rh, M + CW, y + rh);
          y += rh;
        };
        drawRow(b.head, true, false);
        b.rows.forEach((row, i) => drawRow(row, false, i % 2 === 1));
        y += 5;
        break;
      }
    }
  }
  footer();
  return doc.output('blob');
}

// ======================= DOCX =======================
function dataURLBytes(d: string): Uint8Array {
  const b64 = d.split(',')[1] || '';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function reportDOCX(r: Report, p: Project, s: Settings): Promise<Blob> {
  const dx = await import('docx');
  const { Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, WidthType, AlignmentType, ShadingType, BorderStyle, PageOrientation, HeadingLevel } = dx;
  const MM = 3.78; // px per mm at 96 dpi
  const contentW = (r.landscape ? 297 : 210) - 30; // mm with 15 mm margins
  const navy = '0B1220', lime = 'B8F53B', grey = '64748B';
  const children: any[] = [];
  const img = (data: string, wmm: number, hmm: number) => new ImageRun({ data: dataURLBytes(data), type: data.startsWith('data:image/png') ? 'png' : 'jpg', transformation: { width: Math.round(wmm * MM), height: Math.round(hmm * MM) } } as any);
  const noBorders = { top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } };

  // header block
  const crest = crestOf(p, s);
  const headCells: any[] = [];
  if (crest) headCells.push(new TableCell({ width: { size: 14, type: WidthType.PERCENTAGE }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: navy }, children: [new Paragraph({ children: [img(crest, 16, 16)] })] }));
  headCells.push(new TableCell({
    shading: { type: ShadingType.CLEAR, color: 'auto', fill: navy },
    children: [
      new Paragraph({ children: [new TextRun({ text: r.title, bold: true, size: 32, color: 'FFFFFF' })] }),
      new Paragraph({ children: [new TextRun({ text: r.subtitle || s.clubName || p.teams.home.name, size: 19, color: 'C8D2E1' })] }),
    ],
  }));
  headCells.push(new TableCell({
    width: { size: 26, type: WidthType.PERCENTAGE }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: navy },
    children: [
      new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: new Date().toLocaleDateString(), size: 19, color: 'C8D2E1' })] }),
      new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: 'FOOTBALL TACTICS', bold: true, size: 16, color: lime })] }),
    ],
  }));
  children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: noBorders as any, rows: [new TableRow({ children: headCells })] }));
  children.push(new Paragraph({ spacing: { after: 200 }, border: { bottom: { style: BorderStyle.SINGLE, size: 18, color: lime, space: 1 } }, children: [] }));

  for (const b of r.blocks) {
    switch (b.t) {
      case 'break': children.push(new Paragraph({ pageBreakBefore: true, children: [] })); break;
      case 'h': children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 100 }, children: [new TextRun({ text: b.text, bold: true, size: 26, color: navy })] })); break;
      case 'p': children.push(new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: b.text, size: 21 })] })); break;
      case 'field':
        if (!b.text.trim()) break;
        children.push(new Paragraph({ spacing: { before: 120 }, children: [new TextRun({ text: b.label.toUpperCase(), bold: true, size: 16, color: grey })] }));
        b.text.split('\n').forEach(line => children.push(new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: line, size: 21 })] })));
        break;
      case 'facts': {
        const items = b.items.filter(i => (i[1] || '').trim());
        if (!items.length) break;
        children.push(new Table({
          width: { size: 100, type: WidthType.PERCENTAGE }, borders: noBorders as any,
          rows: [new TableRow({ children: items.map(([k, v]) => new TableCell({ shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F5F9' }, children: [new Paragraph({ children: [new TextRun({ text: k.toUpperCase(), bold: true, size: 15, color: grey })] }), new Paragraph({ children: [new TextRun({ text: v, size: 21 })] })] })) })],
        }));
        break;
      }
      case 'img': {
        let w = Math.min(b.w, contentW), hh = b.h * (w / b.w);
        const maxH = r.landscape ? 150 : 230;
        if (hh > maxH) { w = w * maxH / hh; hh = maxH; }
        children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 100 }, children: [img(b.data, w, hh)] }));
        if (b.caption) children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: b.caption, size: 17, color: grey })] }));
        break;
      }
      case 'imgs': {
        const cw = (contentW - 6) / b.cols;
        const rows: any[] = [];
        for (let i = 0; i < b.items.length; i += b.cols) {
          const row = b.items.slice(i, i + b.cols);
          while (row.length < b.cols) row.push(null as any);
          rows.push(new TableRow({ children: row.map(it => new TableCell({ children: it ? [
            ...(it.caption ? [new Paragraph({ children: [new TextRun({ text: it.caption, bold: true, size: 18, color: navy })] })] : []),
            new Paragraph({ children: [img(it.data, cw, it.h * (cw / it.w))] }),
          ] : [new Paragraph({ children: [] })] })) }));
        }
        children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: noBorders as any, rows }));
        break;
      }
      case 'side': {
        const iw = 70, ih = b.img.h * (iw / b.img.w);
        const right: any[] = [new Paragraph({ children: [new TextRun({ text: b.title, bold: true, size: 24, color: navy })] })];
        b.lines.filter(l => l[1].trim()).forEach(([k, v]) => {
          right.push(new Paragraph({ spacing: { before: 80 }, children: [new TextRun({ text: k.toUpperCase(), bold: true, size: 15, color: grey })] }));
          v.split('\n').forEach(line => right.push(new Paragraph({ children: [new TextRun({ text: line, size: 19 })] })));
        });
        children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: noBorders as any, rows: [new TableRow({ children: [
          new TableCell({ width: { size: 45, type: WidthType.PERCENTAGE }, children: [new Paragraph({ children: [img(b.img.data, iw, ih)] })] }),
          new TableCell({ children: right }),
        ] })] }));
        children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
        break;
      }
      case 'table': {
        const n = b.head.length;
        const tot = b.widths ? b.widths.reduce((a, c) => a + c, 0) : n;
        const pct = (i: number) => Math.round(((b.widths ? b.widths[i] : 1) / tot) * 100);
        const mkRow = (cells: string[], head: boolean, zebra: boolean) => new TableRow({ tableHeader: head, children: cells.map((c, i) => new TableCell({
          width: { size: pct(i), type: WidthType.PERCENTAGE },
          shading: head ? { type: ShadingType.CLEAR, color: 'auto', fill: navy } : zebra ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F6F8FC' } : undefined,
          children: [new Paragraph({ children: [new TextRun({ text: c, bold: head, size: 18, color: head ? 'FFFFFF' : '1E293B' })] })],
        })) });
        children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [mkRow(b.head, true, false), ...b.rows.map((r2, i) => mkRow(r2, false, i % 2 === 1))] }));
        children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
        break;
      }
    }
  }
  children.push(new Paragraph({ spacing: { before: 300 }, children: [new TextRun({ text: T('Krijuar me Football Tactics', 'Made with Football Tactics'), size: 15, color: '8C96A5' })] }));

  const doc = new Document({
    creator: 'Football Tactics', title: r.title,
    styles: { default: { document: { run: { font: 'Calibri' } } } },
    sections: [{
      properties: { page: { size: r.landscape ? { orientation: PageOrientation.LANDSCAPE, width: 16838, height: 11906 } : { width: 11906, height: 16838 }, margin: { top: 850, bottom: 850, left: 850, right: 850 } } },
      children,
    }],
  });
  return Packer.toBlob(doc);
}
