import { jsPDF } from 'jspdf';
import type { Board, Project, Settings } from './types';
import { render } from './render';
import { viewRect } from './geometry';
import { ease, stepCount } from './store';
import { saveBlob } from './platform';
import { T } from './i18n';

export type Aspect = 'board' | '16:9' | '4:3' | '1:1' | '4:5' | '9:16';

export function aspectRatio(b: Board, a: Aspect): number {
  if (a === 'board') { const r = viewRect(b.field); return b.field.vertical ? r.h / r.w : r.w / r.h; }
  const [x, y] = a.split(':').map(Number);
  return x / y;
}

export function sizeFor(b: Board, a: Aspect, height: number) {
  const r = aspectRatio(b, a);
  let h = height, w = Math.round(h * r);
  if (w > 3840) { w = 3840; h = Math.round(w / r); }
  return { w: w - (w % 2), h: h - (h % 2) };
}

export function renderBoard(p: Project, b: Board, s: Settings, w: number, h: number, step: number, anim: { k: number; t: number } | null = null, canvas?: HTMLCanvasElement) {
  const c = canvas || document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  render(ctx, w, h, 1, { project: p, board: b, settings: s, step, anim, mode: 'export' });
  return c;
}

const fileBase = (b: Board) => (b.notes.title || b.name || 'skema').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '_') || 'skema';

export async function exportPNG(p: Project, b: Board, s: Settings, aspect: Aspect, step: number) {
  const { w, h } = sizeFor(b, aspect, s.imageHeight);
  const c = renderBoard(p, b, s, w, h, step);
  const blob: Blob = await new Promise(r => c.toBlob(x => r(x!), 'image/png'));
  return saveBlob(blob, `${fileBase(b)}.png`, 'PNG');
}

export function videoMime(): { mime: string; ext: string } {
  const cands = [
    ['video/mp4;codecs=avc1.42E01E', 'mp4'], ['video/mp4', 'mp4'],
    ['video/webm;codecs=vp9', 'webm'], ['video/webm;codecs=vp8', 'webm'], ['video/webm', 'webm'],
  ];
  for (const [m, e] of cands) if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) return { mime: m, ext: e };
  return { mime: '', ext: 'webm' };
}

export async function exportVideo(p: Project, b: Board, s: Settings, aspect: Aspect, onProgress: (f: number) => void, signal: { cancel: boolean }) {
  const { w, h } = sizeFor(b, aspect, s.videoHeight);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  const steps = stepCount(b);
  const hold0 = 0.8, hold1 = 1.4, dur = s.stepDuration;
  const total = hold0 + Math.max(0, steps - 1) * dur + hold1;
  const draw = (time: number) => {
    let step = 0; let anim: { k: number; t: number } | null = null;
    const tt = time - hold0;
    if (tt > 0) {
      const k = Math.floor(tt / dur);
      if (k >= steps - 1) step = steps - 1;
      else { anim = { k, t: ease(s.easing, (tt - k * dur) / dur) }; step = k; }
    }
    render(ctx, w, h, 1, { project: p, board: b, settings: s, step, anim, mode: 'play' });
  };
  draw(0);
  const { mime, ext } = videoMime();
  if (!mime || typeof (c as any).captureStream !== 'function') throw new Error(T('Ky pajisje nuk mbështet regjistrimin e videos.', 'This device cannot record video.'));
  const stream = (c as any).captureStream(s.videoFps) as MediaStream;
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: Math.round(w * h * s.videoFps * 0.12) });
  const chunks: Blob[] = [];
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise<void>(r => { rec.onstop = () => r(); });
  rec.start(250);
  const t0 = performance.now();
  await new Promise<void>(resolve => {
    const tick = () => {
      const el = (performance.now() - t0) / 1000;
      if (signal.cancel || el >= total) { draw(Math.min(el, total)); resolve(); return; }
      draw(el); onProgress(el / total);
      setTimeout(tick, 1000 / s.videoFps);
    };
    tick();
  });
  rec.stop();
  await done;
  stream.getTracks().forEach(t => t.stop());
  if (signal.cancel) return null;
  onProgress(1);
  const blob = new Blob(chunks, { type: mime.split(';')[0] });
  return saveBlob(blob, `${fileBase(b)}.${ext}`, 'Video');
}

// ---------------- PDF ----------------
export type DocTemplate = 'exercise' | 'landscape' | 'all' | 'steps' | 'session';

const NAVY: [number, number, number] = [11, 18, 32];
const LIME: [number, number, number] = [184, 245, 59];

function header(doc: jsPDF, s: Settings, p: Project, title: string, pageW: number) {
  doc.setFillColor(...NAVY); doc.rect(0, 0, pageW, 24, 'F');
  doc.setFillColor(...LIME); doc.rect(0, 24, pageW, 1.2, 'F');
  const crest = s.clubCrest || p.teams.home.crest;
  let x = 10;
  if (crest) { try { doc.addImage(crest, 'PNG', 10, 4, 16, 16); x = 30; } catch { /* bad image */ } }
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
  doc.text(title || T('Ushtrim', 'Drill'), x, 12);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  doc.setTextColor(200, 210, 225);
  doc.text(s.clubName || p.teams.home.name, x, 18.5);
  doc.text(new Date().toLocaleDateString(), pageW - 10, 12, { align: 'right' });
  doc.setTextColor(...LIME); doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
  doc.text('FOOTBALL TACTICS', pageW - 10, 18.5, { align: 'right' });
}

function footer(doc: jsPDF, pageW: number, pageH: number) {
  doc.setFontSize(7.5); doc.setTextColor(140, 150, 165); doc.setFont('helvetica', 'normal');
  doc.text(T('Krijuar me Football Tactics', 'Made with Football Tactics'), 10, pageH - 6);
  doc.text(String(doc.getNumberOfPages()), pageW - 10, pageH - 6, { align: 'right' });
}

function boardImage(p: Project, b: Board, s: Settings, step: number, wmm: number, hmmMax: number) {
  const r = aspectRatio(b, 'board');
  let wm = wmm, hm = wm / r;
  if (hm > hmmMax) { hm = hmmMax; wm = hm * r; }
  const px = 9; // px per mm
  const c = renderBoard(p, b, s, Math.round(wm * px), Math.round(hm * px), step);
  return { data: c.toDataURL('image/jpeg', 0.9), wm, hm };
}

function section(doc: jsPDF, label: string, text: string, x: number, y: number, w: number): number {
  if (!text.trim()) return y;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...NAVY);
  doc.text(label.toUpperCase(), x, y);
  doc.setDrawColor(...LIME); doc.setLineWidth(0.8); doc.line(x, y + 1.4, x + 12, y + 1.4);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(40, 48, 60);
  const lines = doc.splitTextToSize(text, w);
  doc.text(lines, x, y + 6.5);
  return y + 6.5 + lines.length * 4.6 + 4;
}

function notesBlock(doc: jsPDF, b: Board, x: number, y: number, w: number) {
  const n = b.notes;
  y = section(doc, T('Përshkrimi', 'Description'), n.description, x, y, w);
  y = section(doc, T('Objektivat', 'Objectives'), n.objectives, x, y, w);
  y = section(doc, T('Pikat e trajnerit', 'Coaching points'), n.coaching, x, y, w);
  const facts = [
    [T('Kohëzgjatja', 'Duration'), n.duration], [T('Lojtarët', 'Players'), n.players], [T('Pajisjet', 'Equipment'), n.equipment],
  ].filter(f => f[1].trim());
  if (facts.length) {
    const cw = w / facts.length;
    doc.setFillColor(241, 245, 249); doc.roundedRect(x, y - 2, w, 16, 2, 2, 'F');
    facts.forEach(([k, v], i) => {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
      doc.text(k.toUpperCase(), x + 4 + i * cw, y + 3.5);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(15, 23, 42);
      doc.text(doc.splitTextToSize(v, cw - 6)[0], x + 4 + i * cw, y + 9.5);
    });
    y += 20;
  }
  return y;
}

export async function exportPDF(p: Project, cur: Board, s: Settings, tpl: DocTemplate) {
  const landscape = tpl === 'landscape';
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const M = 10;
  const lastStep = stepCount(cur) - 1;

  if (tpl === 'exercise' || tpl === 'landscape') {
    header(doc, s, p, cur.notes.title || cur.name, W);
    const img = boardImage(p, cur, s, 0, W - M * 2, landscape ? H - 50 : 125);
    doc.addImage(img.data, 'JPEG', (W - img.wm) / 2, 30, img.wm, img.hm);
    if (!landscape) notesBlock(doc, cur, M, 30 + img.hm + 9, W - M * 2);
    footer(doc, W, H);
  } else if (tpl === 'all') {
    p.boards.forEach((b, i) => {
      if (i % 2 === 0) { if (i) doc.addPage(); header(doc, s, p, p.name, W); }
      const top = i % 2 === 0 ? 32 : 32 + (H - 42) / 2;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...NAVY);
      doc.text(`${i + 1}. ${b.notes.title || b.name}`, M, top);
      const img = boardImage(p, b, s, b.type === 'animated' ? stepCount(b) - 1 : 0, 110, 72);
      doc.addImage(img.data, 'JPEG', M, top + 3, img.wm, img.hm);
      const tx = M + img.wm + 6;
      notesBlockCompact(doc, b, tx, top + 7, W - tx - M);
      if (i % 2 === 1 || i === p.boards.length - 1) footer(doc, W, H);
    });
  } else if (tpl === 'steps') {
    header(doc, s, p, (cur.notes.title || cur.name) + ' – ' + T('hap pas hapi', 'step by step'), W);
    const cols = 2, gw = (W - M * 2 - 6) / cols;
    let y = 31;
    for (let k = 0; k <= lastStep; k++) {
      const col = k % cols;
      const img = boardImage(p, cur, s, k, gw, 80);
      if (col === 0 && k > 0) y += img.hm + 12;
      if (y + img.hm > H - 14) { footer(doc, W, H); doc.addPage(); header(doc, s, p, cur.notes.title || cur.name, W); y = 31; }
      const x = M + col * (gw + 6);
      doc.setFillColor(...NAVY); doc.roundedRect(x, y, 16, 6, 1.5, 1.5, 'F');
      doc.setTextColor(...LIME); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
      doc.text(`${T('HAPI', 'STEP')} ${k + 1}`, x + 8, y + 4.2, { align: 'center' });
      doc.addImage(img.data, 'JPEG', x, y + 7.5, img.wm, img.hm);
    }
    footer(doc, W, H);
  } else if (tpl === 'session') {
    header(doc, s, p, p.name, W);
    let y = 33;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...NAVY);
    doc.text(T('Plani i seancës', 'Session plan'), M, y); y += 5;
    p.boards.forEach((b, i) => {
      const img = boardImage(p, b, s, 0, 62, 42);
      if (y + Math.max(img.hm, 30) > H - 14) { footer(doc, W, H); doc.addPage(); header(doc, s, p, p.name, W); y = 33; }
      doc.addImage(img.data, 'JPEG', M, y, img.wm, img.hm);
      const tx = M + img.wm + 5;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...NAVY);
      doc.text(`${i + 1}. ${b.notes.title || b.name}`, tx, y + 4);
      const meta = [b.notes.duration, b.notes.players && `${b.notes.players} ${T('lojtarë', 'players')}`].filter(Boolean).join(' · ');
      if (meta) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(100, 116, 139); doc.text(meta, tx, y + 9); }
      doc.setFontSize(9.5); doc.setTextColor(40, 48, 60);
      const lines = doc.splitTextToSize(b.notes.description || '', W - tx - M).slice(0, 5);
      doc.text(lines, tx, y + 14);
      y += Math.max(img.hm, 30) + 6;
    });
    footer(doc, W, H);
  }
  const blob = doc.output('blob');
  return saveBlob(blob, `${fileBase(tpl === 'all' || tpl === 'session' ? { ...cur, notes: { ...cur.notes, title: p.name } } : cur)}.pdf`, 'PDF');
}

function notesBlockCompact(doc: jsPDF, b: Board, x: number, y: number, w: number) {
  const n = b.notes;
  const rows: [string, string][] = [
    [T('Përshkrimi', 'Description'), n.description], [T('Objektivat', 'Objectives'), n.objectives],
    [T('Kohëzgjatja', 'Duration'), n.duration], [T('Lojtarët', 'Players'), n.players], [T('Pajisjet', 'Equipment'), n.equipment],
  ];
  for (const [k, v] of rows) {
    if (!v.trim()) continue;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(100, 116, 139); doc.text(k.toUpperCase(), x, y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(30, 41, 59);
    const lines = doc.splitTextToSize(v, w).slice(0, 4);
    doc.text(lines, x, y + 4.5);
    y += 4.5 + lines.length * 4.2 + 3;
  }
}
