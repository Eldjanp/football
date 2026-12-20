import type { FieldCfg, LineObj, Pt } from './types';

export interface Dims {
  L: number; W: number; goal: number; boxD: number; boxW: number; smallD: number; smallW: number;
  spot: number; circle: number;
}

export function fieldDims(size: FieldCfg['size']): Dims {
  switch (size) {
    case '9': return { L: 72, W: 50, goal: 6, boxD: 13, boxW: 30, smallD: 4, smallW: 12, spot: 9, circle: 7 };
    case '7': return { L: 55, W: 36, goal: 5, boxD: 9, boxW: 22, smallD: 3, smallW: 10, spot: 7, circle: 5.5 };
    case '5': return { L: 40, W: 25, goal: 3, boxD: 6, boxW: 12, smallD: 0, smallW: 0, spot: 6, circle: 3 };
    case '4': return { L: 30, W: 20, goal: 2.5, boxD: 0, boxW: 0, smallD: 0, smallW: 0, spot: 0, circle: 2.5 };
    case '3': return { L: 22, W: 16, goal: 2, boxD: 0, boxW: 0, smallD: 0, smallW: 0, spot: 0, circle: 2 };
    default: return { L: 105, W: 68, goal: 7.32, boxD: 16.5, boxW: 40.32, smallD: 5.5, smallW: 18.32, spot: 11, circle: 9.15 };
  }
}

export interface Rect { x: number; y: number; w: number; h: number; }

/** Visible world rectangle (meters) for the chosen camera view. */
export function viewRect(f: FieldCfg): Rect {
  const d = fieldDims(f.size);
  const m = Math.max(2.5, d.L * 0.035);
  switch (f.view) {
    case 'half': return { x: d.L / 2 - m, y: -m, w: d.L / 2 + m * 2, h: d.W + m * 2 };
    case 'third': return { x: d.L * 2 / 3 - m, y: -m, w: d.L / 3 + m * 2, h: d.W + m * 2 };
    case 'box': {
      const bw = Math.max(d.boxW + 12, d.W * 0.6);
      return { x: d.L - d.boxD - 10 - m, y: d.W / 2 - bw / 2, w: d.boxD + 10 + m * 2, h: bw };
    }
    default: return { x: -m, y: -m, w: d.L + m * 2, h: d.W + m * 2 };
  }
}

export interface View {
  m: DOMMatrix;      // world -> screen (css px)
  inv: DOMMatrix;    // screen -> world
  s: number;         // px per meter
  vertical: boolean;
  rect: Rect;
  cw: number; ch: number;
}

export function makeView(f: FieldCfg, cw: number, ch: number, pad = 8, verticalOverride?: boolean): View {
  if (verticalOverride !== undefined) f = { ...f, vertical: verticalOverride };
  const r = viewRect(f);
  const dispW = f.vertical ? r.h : r.w;
  const dispH = f.vertical ? r.w : r.h;
  const s = Math.min((cw - pad * 2) / dispW, (ch - pad * 2) / dispH);
  const ox = (cw - dispW * s) / 2;
  const oy = (ch - dispH * s) / 2;
  let m = new DOMMatrix().translate(ox, oy).scale(s);
  if (f.vertical) m = m.translate(0, r.w).rotate(-90);
  m = m.translate(-r.x, -r.y);
  return { m, inv: m.inverse(), s, vertical: f.vertical, rect: r, cw, ch };
}

export function toScreen(v: View, p: Pt): Pt {
  const q = v.m.transformPoint(new DOMPoint(p.x, p.y));
  return { x: q.x, y: q.y };
}
export function toWorld(v: View, p: Pt): Pt {
  const q = v.inv.transformPoint(new DOMPoint(p.x, p.y));
  return { x: q.x, y: q.y };
}

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Sample a line object's geometry to a world-space polyline. */
export function samplePath(l: Pick<LineObj, 'path' | 'pts'>): Pt[] {
  const p = l.pts;
  if (p.length < 2) return p.slice();
  if (l.path === 'curve' && p.length >= 3) {
    const [a, c, b] = p;
    const out: Pt[] = [];
    for (let i = 0; i <= 32; i++) {
      const t = i / 32, u = 1 - t;
      out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y });
    }
    return out;
  }
  if (l.path === 'straight') return [p[0], p[p.length - 1]];
  return p.slice();
}

export function polyLength(p: Pt[]): number {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]);
  return s;
}

export function pointAt(p: Pt[], t: number): Pt {
  if (p.length === 0) return { x: 0, y: 0 };
  if (p.length === 1) return p[0];
  const total = polyLength(p);
  let target = Math.max(0, Math.min(1, t)) * total;
  for (let i = 1; i < p.length; i++) {
    const seg = dist(p[i - 1], p[i]);
    if (target <= seg || i === p.length - 1) {
      const k = seg === 0 ? 0 : Math.min(1, target / seg);
      return { x: lerp(p[i - 1].x, p[i].x, k), y: lerp(p[i - 1].y, p[i].y, k) };
    }
    target -= seg;
  }
  return p[p.length - 1];
}

export function distToSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return dist(p, a);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function distToPoly(p: Pt, poly: Pt[]): number {
  let d = Infinity;
  for (let i = 1; i < poly.length; i++) d = Math.min(d, distToSeg(p, poly[i - 1], poly[i]));
  return d;
}

/** Simplify a freehand polyline (drop points closer than tol). */
export function simplify(p: Pt[], tol: number): Pt[] {
  if (p.length < 3) return p;
  const out = [p[0]];
  for (let i = 1; i < p.length - 1; i++) if (dist(out[out.length - 1], p[i]) >= tol) out.push(p[i]);
  out.push(p[p.length - 1]);
  return out;
}
