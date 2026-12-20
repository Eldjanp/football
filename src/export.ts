import type { Board, Project, Settings } from './types';
import { render } from './render';
import { viewRect } from './geometry';
import { ease, stepCount } from './store';
import { saveBlob } from './platform';
import { T } from './i18n';
import { reportPDF, reportDOCX, type Report, type Block } from './report';

export type Aspect = 'board' | '16:9' | '4:3' | '1:1' | '4:5' | '9:16';
export type ImageFormat = Settings['imageFormat'];
export type VideoFormat = Settings['videoFormat'];
export type DocFormat = Settings['docFormat'];

/** Exports use the board's saved orientation (auto → horizontal). */
const isVert = (b: Board) => !b.field.autoOrient && b.field.vertical;

export function aspectRatio(b: Board, a: Aspect): number {
  if (a === 'board') { const r = viewRect(b.field); return isVert(b) ? r.h / r.w : r.w / r.h; }
  const [x, y] = a.split(':').map(Number);
  return x / y;
}

export function sizeFor(b: Board, a: Aspect, height: number) {
  const r = aspectRatio(b, a);
  let h = height, w = Math.round(h * r);
  if (w > 3840) { w = 3840; h = Math.round(w / r); }
  return { w: w - (w % 2), h: h - (h % 2) };
}

export function renderBoard(p: Project, b: Board, s: Settings, w: number, h: number, step: number, anim: { k: number; t: number } | null = null, canvas?: HTMLCanvasElement, mode: 'export' | 'play' = 'export') {
  const c = canvas || document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  render(ctx, w, h, 1, { project: p, board: b, settings: s, step, anim, mode, vertical: isVert(b) });
  return c;
}

export const fileBase = (name: string) => name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '_') || 'skema';
const boardBase = (b: Board) => fileBase(b.notes.title || b.name || 'skema');

const IMG_MIME: Record<ImageFormat, [string, string]> = { png: ['image/png', 'png'], jpeg: ['image/jpeg', 'jpg'], webp: ['image/webp', 'webp'] };

export async function exportImage(p: Project, b: Board, s: Settings, aspect: Aspect, step: number, fmt: ImageFormat) {
  const { w, h } = sizeFor(b, aspect, s.imageHeight);
  const c = renderBoard(p, b, s, w, h, step);
  const [mime, ext] = IMG_MIME[fmt];
  const blob: Blob = await new Promise((r, j) => c.toBlob(x => (x ? r(x) : j(new Error('encode'))), mime, 0.93));
  return saveBlob(blob, `${boardBase(b)}.${ext}`, ext.toUpperCase());
}

export function videoMime(pref: 'mp4' | 'webm'): { mime: string; ext: string } {
  const mp4 = [['video/mp4;codecs=avc1.42E01E', 'mp4'], ['video/mp4', 'mp4']];
  const webm = [['video/webm;codecs=vp9', 'webm'], ['video/webm;codecs=vp8', 'webm'], ['video/webm', 'webm']];
  const cands = pref === 'mp4' ? [...mp4, ...webm] : [...webm, ...mp4];
  for (const [m, e] of cands) if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) return { mime: m, ext: e };
  return { mime: '', ext: pref };
}

function timeline(b: Board, s: Settings) {
  const steps = stepCount(b);
  const hold0 = 0.8, hold1 = 1.4, dur = s.stepDuration;
  const total = hold0 + Math.max(0, steps - 1) * dur + hold1;
  const at = (time: number) => {
    let step = 0; let anim: { k: number; t: number } | null = null;
    const tt = time - hold0;
    if (tt > 0) {
      const k = Math.floor(tt / dur);
      if (k >= steps - 1) step = steps - 1;
      else { anim = { k, t: ease(s.easing, (tt - k * dur) / dur) }; step = k; }
    }
    return { step, anim };
  };
  return { total, at };
}

export async function exportVideo(p: Project, b: Board, s: Settings, aspect: Aspect, fmt: VideoFormat, onProgress: (f: number) => void, signal: { cancel: boolean }) {
  if (fmt === 'gif') return exportGIF(p, b, s, aspect, onProgress, signal);
  const { w, h } = sizeFor(b, aspect, s.videoHeight);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  const tl = timeline(b, s);
  const draw = (time: number) => { const f = tl.at(time); render(ctx, w, h, 1, { project: p, board: b, settings: s, step: f.step, anim: f.anim, mode: 'play', vertical: isVert(b) }); };
  draw(0);
  const { mime, ext } = videoMime(fmt);
  if (!mime || typeof (c as any).captureStream !== 'function') throw new Error(T('Ky pajisje nuk mbështet regjistrimin e videos. Provo GIF.', 'This device cannot record video. Try GIF.'));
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
      if (signal.cancel || el >= tl.total) { draw(Math.min(el, tl.total)); resolve(); return; }
      draw(el); onProgress(el / tl.total);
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
  return saveBlob(blob, `${boardBase(b)}.${ext}`, 'Video');
}

async function exportGIF(p: Project, b: Board, s: Settings, aspect: Aspect, onProgress: (f: number) => void, signal: { cancel: boolean }) {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc');
  const height = Math.min(s.videoHeight, 540);
  const { w, h } = sizeFor(b, aspect, height);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const tl = timeline(b, s);
  const fps = 15;
  const frames = Math.ceil(tl.total * fps);
  const gif = GIFEncoder();
  let palette: number[][] | null = null;
  for (let i = 0; i <= frames; i++) {
    if (signal.cancel) return null;
    const f = tl.at(i / fps);
    render(ctx, w, h, 1, { project: p, board: b, settings: s, step: f.step, anim: f.anim, mode: 'play', vertical: isVert(b) });
    const data = ctx.getImageData(0, 0, w, h).data;
    if (!palette || i % 8 === 0) palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), w, h, { palette, delay: Math.round(1000 / fps) });
    onProgress(i / frames);
    if (i % 3 === 0) await new Promise(r => setTimeout(r, 0));
  }
  gif.finish();
  const blob = new Blob([gif.bytes() as any], { type: 'image/gif' });
  return saveBlob(blob, `${boardBase(b)}.gif`, 'GIF');
}

// ---------------- documents ----------------
export type DocTemplate = 'exercise' | 'landscape' | 'all' | 'steps' | 'session';

/** Board picture for documents (JPEG data URL + size in mm). */
export function boardShot(p: Project, b: Board, s: Settings, step: number, wmm: number, hmmMax = 999) {
  const r = aspectRatio(b, 'board');
  let wm = wmm, hm = wm / r;
  if (hm > hmmMax) { hm = hmmMax; wm = hm * r; }
  const px = 9;
  const c = renderBoard(p, b, s, Math.round(wm * px), Math.round(hm * px), step);
  return { data: c.toDataURL('image/jpeg', 0.9), w: wm, h: hm };
}

export function notesBlocks(b: Board): Block[] {
  const n = b.notes;
  return [
    { t: 'field', label: T('Përshkrimi', 'Description'), text: n.description },
    { t: 'field', label: T('Objektivat', 'Objectives'), text: n.objectives },
    { t: 'field', label: T('Pikat e trajnerit', 'Coaching points'), text: n.coaching },
    { t: 'facts', items: [[T('Kohëzgjatja', 'Duration'), n.duration], [T('Lojtarët', 'Players'), n.players], [T('Pajisjet', 'Equipment'), n.equipment]] },
  ];
}

export function boardReport(p: Project, cur: Board, s: Settings, tpl: DocTemplate): Report {
  const title = cur.notes.title || cur.name;
  switch (tpl) {
    case 'landscape':
      return { title, landscape: true, blocks: [{ t: 'img', ...boardShot(p, cur, s, 0, 273, 160) }] };
    case 'steps': {
      const n = stepCount(cur);
      return { title: title + ' – ' + T('hap pas hapi', 'step by step'), blocks: [
        { t: 'imgs', cols: 2, items: Array.from({ length: n }, (_, k) => ({ ...boardShot(p, cur, s, k, 90), caption: `${T('HAPI', 'STEP')} ${k + 1}` })) },
        ...notesBlocks(cur),
      ] };
    }
    case 'all':
      return { title: p.name, blocks: p.boards.flatMap((b, i) => [
        { t: 'side', img: boardShot(p, b, s, b.type === 'animated' ? stepCount(b) - 1 : 0, 100), title: `${i + 1}. ${b.notes.title || b.name}`, lines: [
          [T('Përshkrimi', 'Description'), b.notes.description], [T('Objektivat', 'Objectives'), b.notes.objectives],
          [T('Kohëzgjatja', 'Duration'), b.notes.duration], [T('Lojtarët', 'Players'), b.notes.players], [T('Pajisjet', 'Equipment'), b.notes.equipment],
        ] } as Block,
      ]) };
    case 'session':
      return { title: p.name, subtitle: T('Plani i seancës', 'Session plan'), blocks: [
        { t: 'table', head: ['#', T('Ushtrimi', 'Drill'), T('Kohëzgjatja', 'Duration'), T('Lojtarët', 'Players'), T('Pajisjet', 'Equipment')], widths: [1, 6, 2, 2, 4],
          rows: p.boards.map((b, i) => [String(i + 1), b.notes.title || b.name, b.notes.duration, b.notes.players, b.notes.equipment]) },
        ...p.boards.map((b, i) => ({ t: 'side', img: boardShot(p, b, s, 0, 74), title: `${i + 1}. ${b.notes.title || b.name}`, lines: [[T('Përshkrimi', 'Description'), b.notes.description], [T('Pikat e trajnerit', 'Coaching points'), b.notes.coaching]] }) as Block),
      ] };
    default:
      return { title, blocks: [{ t: 'img', ...boardShot(p, cur, s, 0, 186, 125) }, ...notesBlocks(cur)] };
  }
}

export async function saveReport(r: Report, p: Project, s: Settings, fmt: DocFormat, name: string) {
  const blob = fmt === 'docx' ? await reportDOCX(r, p, s) : reportPDF(r, p, s);
  return saveBlob(blob, `${fileBase(name)}.${fmt}`, fmt === 'docx' ? 'Word' : 'PDF');
}

export async function exportDoc(p: Project, cur: Board, s: Settings, tpl: DocTemplate, fmt: DocFormat) {
  const r = boardReport(p, cur, s, tpl);
  return saveReport(r, p, s, fmt, tpl === 'all' || tpl === 'session' ? p.name : (cur.notes.title || cur.name));
}
