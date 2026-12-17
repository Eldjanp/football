import type { Board, DrawObj, ItemObj, LineObj, MovableObj, PlayerObj, Project, Pt, Settings, ShapeObj, TextObj } from './types';
import { fieldDims, makeView, samplePath, toScreen, type View, polyLength, dist } from './geometry';
import { posAt, posBetween } from './store';

export interface RenderOpts {
  project: Project;
  board: Board;
  settings: Settings;
  step: number;
  anim?: { k: number; t: number } | null; // transition k -> k+1, eased fraction t
  mode: 'edit' | 'play' | 'export';
  selectedId?: string | null;
  preview?: DrawObj | null;
  hoverId?: string | null;
}

export const ACCENT = '#b8f53b';

/** Token radius in CSS px for a given view. */
export function tokenR(v: View, s: Settings) {
  return Math.max(8, 0.021 * Math.min(v.rect.w, v.rect.h) * v.s) * s.tokenScale;
}

export function render(ctx: CanvasRenderingContext2D, cw: number, ch: number, dpr: number, o: RenderOpts): View {
  const b = o.board;
  const v = makeView(b.field, cw, ch, o.mode === 'export' ? 0 : 6);
  const R = tokenR(v, o.settings);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);

  drawGrass(ctx, v, b, dpr, cw, ch);
  drawMarkings(ctx, v, b, dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (o.settings.watermark) drawWatermark(ctx, v, o.settings, R);

  // current positions
  const positions = new Map<string, Pt>();
  for (const ob of b.objects) {
    positions.set(ob.id, o.anim ? posBetween(b, ob, o.anim.k, o.anim.t) : posAt(b, ob, o.step));
  }

  const stepNow = o.anim ? o.anim.k : o.step;
  const visible = (d: DrawObj) => b.type !== 'animated' || d.step < 0 || d.step === stepNow;

  // zones first
  for (const d of b.drawings) if (d.kind === 'shape' && visible(d)) drawShape(ctx, v, d, R, d.id === o.selectedId);

  // trails during playback
  if (o.anim || (o.mode !== 'edit' && b.type === 'animated')) drawTrails(ctx, v, o, R);

  // ghosts in edit mode
  if (o.mode === 'edit' && b.type === 'animated' && o.step > 0) {
    for (const ob of b.objects) {
      const prev = posAt(b, ob, o.step - 1);
      const now = positions.get(ob.id)!;
      if (dist(prev, now) > 0.05) {
        const a = toScreen(v, prev), c = toScreen(v, now);
        ctx.save();
        ctx.globalAlpha = 0.35;
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
        ctx.setLineDash([]);
        drawMovable(ctx, v, o, ob, prev, R);
        ctx.restore();
      }
    }
  }

  // arrows / lines
  const lineAlpha = o.anim ? Math.max(0.15, 1 - o.anim.t * 1.4) : 1;
  for (const d of b.drawings) {
    if (d.kind !== 'line' || !visible(d)) continue;
    ctx.save(); ctx.globalAlpha = lineAlpha;
    drawLine(ctx, v, d, R);
    ctx.restore();
    if (d.id === o.selectedId && o.mode === 'edit') drawLineHandles(ctx, v, d);
  }

  // items below players, balls above
  const items = b.objects.filter(x => x.kind === 'item') as ItemObj[];
  const players = b.objects.filter(x => x.kind === 'player') as PlayerObj[];
  for (const it of items) if (it.type !== 'ball') drawMovable(ctx, v, o, it, positions.get(it.id)!, R);

  // possession rings
  const balls = items.filter(i => i.type === 'ball');
  const owner = new Set<string>();
  if (o.settings.possession) {
    for (const ball of balls) {
      const bp = positions.get(ball.id)!;
      let best: PlayerObj | null = null; let bd = (R * 1.6) / v.s;
      for (const p of players) { const d = dist(bp, positions.get(p.id)!); if (d < bd) { bd = d; best = p; } }
      if (best) owner.add(best.id);
    }
  }
  for (const p of players) drawMovable(ctx, v, o, p, positions.get(p.id)!, R, owner.has(p.id));
  for (const it of balls) drawMovable(ctx, v, o, it, positions.get(it.id)!, R);

  for (const d of b.drawings) if (d.kind === 'text' && visible(d)) drawText(ctx, v, d, R, d.id === o.selectedId);

  if (o.preview) {
    ctx.save(); ctx.globalAlpha = 0.85;
    if (o.preview.kind === 'line') drawLine(ctx, v, o.preview, R);
    else if (o.preview.kind === 'shape') drawShape(ctx, v, o.preview, R, false);
    ctx.restore();
  }

  // selection ring for movable
  if (o.selectedId && o.mode === 'edit') {
    const ob = b.objects.find(x => x.id === o.selectedId);
    if (ob) {
      const p = toScreen(v, positions.get(ob.id)!);
      const rr = (ob.kind === 'item' ? itemExtent(ob, R, v) : R) + 5;
      ctx.save();
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 2.5; ctx.shadowColor = ACCENT; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
  return v;
}

// ---------------- grass & markings ----------------
function drawGrass(ctx: CanvasRenderingContext2D, v: View, b: Board, dpr: number, cw: number, ch: number) {
  const f = b.field;
  ctx.fillStyle = f.color2;
  ctx.fillRect(0, 0, cw, ch);
  const d = fieldDims(f.size);
  ctx.setTransform(new DOMMatrix([dpr, 0, 0, dpr, 0, 0]).multiply(v.m));
  const big = 400;
  if (f.grass === 'plain') {
    ctx.fillStyle = f.color1; ctx.fillRect(-big, -big, big * 2 + d.L, big * 2 + d.W);
    return;
  }
  const sw = d.L / 18;
  ctx.fillStyle = f.color1; ctx.fillRect(-big, -big, big * 2 + d.L, big * 2 + d.W);
  ctx.fillStyle = f.color2;
  for (let i = -40; i < 60; i++) {
    if (i % 2 === 0) continue;
    if (f.grass === 'stripes') ctx.fillRect(i * sw, -big, sw, big * 2 + d.W);
    else for (let j = -30; j < 40; j++) if ((i + j) % 2 === 0) ctx.fillRect(i * sw, j * sw, sw, sw);
  }
  if (f.grass === 'checks') {
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    for (let i = -40; i < 60; i += 2) ctx.fillRect(i * sw, -big, sw, big * 2 + d.W);
  }
}

function drawMarkings(ctx: CanvasRenderingContext2D, v: View, b: Board, _dpr: number) {
  const f = b.field;
  const d = fieldDims(f.size);
  const { L, W } = d;
  const lw = Math.max(1.6 / v.s, 0.12);
  ctx.strokeStyle = f.lineColor; ctx.fillStyle = f.lineColor; ctx.lineWidth = lw;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  const ln = (x1: number, y1: number, x2: number, y2: number) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
  const dot = (x: number, y: number, r = 0.3) => { ctx.beginPath(); ctx.arc(x, y, Math.max(r, lw * 1.2), 0, Math.PI * 2); ctx.fill(); };
  const dashed = (fn: () => void, alpha = 0.55) => {
    ctx.save(); ctx.globalAlpha = alpha; ctx.setLineDash([1.2, 1.2]); ctx.lineWidth = lw * 0.9; fn(); ctx.restore();
  };

  if (f.lines === 'none') { drawGoals(ctx, f.goals, d, lw); return; }
  ctx.strokeRect(0, 0, L, W);
  const full = ['full', 'thirds', 'channels', 'zones18', 'positional'].includes(f.lines);

  if (full) {
    ln(L / 2, 0, L / 2, W);
    ctx.beginPath(); ctx.arc(L / 2, W / 2, d.circle, 0, Math.PI * 2); ctx.stroke();
    dot(L / 2, W / 2);
    for (const side of [0, 1]) {
      const x0 = side ? L : 0, dir = side ? -1 : 1;
      ctx.strokeRect(side ? L - d.boxD : 0, (W - d.boxW) / 2, d.boxD, d.boxW);
      if (d.smallD) ctx.strokeRect(side ? L - d.smallD : 0, (W - d.smallW) / 2, d.smallD, d.smallW);
      const sx = x0 + dir * d.spot;
      dot(sx, W / 2);
      // penalty arc outside the box
      const dx = d.boxD - d.spot;
      if (d.circle > dx) {
        const a = Math.acos(dx / d.circle);
        ctx.beginPath();
        if (side) ctx.arc(sx, W / 2, d.circle, Math.PI - a, Math.PI + a);
        else ctx.arc(sx, W / 2, d.circle, -a, a);
        ctx.stroke();
      }
    }
    for (const [cx, cy, s, e] of [[0, 0, 0, 0.5], [L, 0, 0.5, 1], [L, W, 1, 1.5], [0, W, 1.5, 2]] as const) {
      ctx.beginPath(); ctx.arc(cx, cy, Math.min(1, L / 100), s * Math.PI, e * Math.PI); ctx.stroke();
    }
  }
  if (f.lines === 'training') {
    dashed(() => ln(L / 2, 0, L / 2, W), 0.5);
    dashed(() => { ctx.beginPath(); ctx.arc(L / 2, W / 2, d.circle, 0, Math.PI * 2); ctx.stroke(); }, 0.5);
  }
  if (f.lines === 'thirds' || f.lines === 'positional') {
    dashed(() => { ln(L / 3, 0, L / 3, W); ln(L * 2 / 3, 0, L * 2 / 3, W); });
  }
  if (f.lines === 'channels' || f.lines === 'positional') {
    const ys = [(W - d.boxW) / 2, (W - d.smallW || W * 0.6) / 2, (W + (d.smallW || W * 0.4)) / 2, (W + d.boxW) / 2];
    dashed(() => ys.forEach(y => ln(0, y, L, y)));
  }
  if (f.lines === 'zones18') {
    ctx.save(); ctx.globalAlpha = 0.45;
    for (let i = 1; i < 6; i++) ln(L * i / 6, 0, L * i / 6, W);
    for (let j = 1; j < 3; j++) ln(0, W * j / 3, L, W * j / 3);
    ctx.globalAlpha = 0.5; ctx.font = `${Math.max(2, W / 14)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // zone numbers are drawn in screen space later would rotate; keep simple subtle dots
    ctx.restore();
  }
  if (f.lines === 'grid') {
    const c = L / 10.5;
    ctx.save(); ctx.globalAlpha = 0.35; ctx.lineWidth = lw * 0.8;
    for (let x = c; x < L - 0.1; x += c) ln(x, 0, x, W);
    for (let y = c; y < W - 0.1; y += c) ln(0, y, L, y);
    ctx.restore();
  }
  drawGoals(ctx, f.goals, d, lw);
}

function drawGoals(ctx: CanvasRenderingContext2D, show: boolean, d: ReturnType<typeof fieldDims>, lw: number) {
  if (!show) return;
  const depth = Math.max(1.2, d.goal * 0.27);
  for (const side of [0, 1]) {
    const x = side ? d.L : -depth;
    const y = (d.W - d.goal) / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x, y, depth, d.goal);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = lw * 0.5;
    const n = 0.5;
    for (let gx = x + n; gx < x + depth; gx += n) { ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx, y + d.goal); ctx.stroke(); }
    for (let gy = y + n; gy < y + d.goal; gy += n) { ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + depth, gy); ctx.stroke(); }
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = lw * 1.4;
    ctx.strokeRect(x, y, depth, d.goal);
    ctx.restore();
  }
}

function drawWatermark(ctx: CanvasRenderingContext2D, v: View, s: Settings, R: number) {
  const tl = toScreen(v, { x: v.rect.x, y: v.rect.y });
  const br = toScreen(v, { x: v.rect.x + v.rect.w, y: v.rect.y + v.rect.h });
  const right = Math.max(tl.x, br.x), bottom = Math.max(tl.y, br.y);
  ctx.save();
  ctx.globalAlpha = 0.35; ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.max(9, R * 0.65)}px "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
  ctx.fillText((s.clubName ? s.clubName + ' · ' : '') + 'FOOTBALL TACTICS', right - R * 0.6, bottom - R * 0.35);
  ctx.restore();
}

// ---------------- trails ----------------
function drawTrails(ctx: CanvasRenderingContext2D, v: View, o: RenderOpts, R: number) {
  const b = o.board;
  const upto = o.anim ? o.anim.k : o.step - 1;
  for (const ob of b.objects) {
    const isBall = ob.kind === 'item' && ob.type === 'ball';
    if (ob.kind === 'item' && !isBall) continue;
    if (ob.kind === 'player' && !(ob.team === 'home' ? o.settings.showHomePath : o.settings.showAwayPath)) continue;
    if (isBall && !o.settings.showBallPath) continue;
    const pts: Pt[] = [];
    for (let k = 0; k <= upto && k < b.frames.length - 1; k++) {
      const last = o.anim && k === o.anim.k ? o.anim.t : 1;
      for (let i = 0; i <= 16; i++) {
        const tt = (i / 16) * last;
        pts.push(posBetween(b, ob, k, tt));
      }
    }
    if (pts.length < 2 || polyLength(pts) < 0.3) continue;
    const col = isBall ? '#ffffff' : ob.kind === 'player' ? o.project.teams[ob.team].primary : '#fff';
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, R * 0.16);
    ctx.lineCap = 'round';
    if (isBall && o.settings.ballPathDashed) ctx.setLineDash([R * 0.35, R * 0.3]);
    ctx.beginPath();
    pts.forEach((p, i) => { const s = toScreen(v, p); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
    ctx.stroke();
    ctx.restore();
  }
}

// ---------------- objects ----------------
export function itemExtent(it: ItemObj, R: number, v: View) {
  switch (it.type) {
    case 'goal': return 7.32 * it.scale * v.s / 2;
    case 'minigoal': return 3 * it.scale * v.s / 2;
    case 'ladder': return 4 * it.scale * v.s / 2;
    case 'ball': return R * 0.5 * it.scale;
    default: return R * 0.75 * it.scale;
  }
}

function drawMovable(ctx: CanvasRenderingContext2D, v: View, o: RenderOpts, ob: MovableObj, wp: Pt, R: number, hasBall = false) {
  const p = toScreen(v, wp);
  if (ob.kind === 'player') drawPlayer(ctx, o, ob, p, R, hasBall);
  else drawItem(ctx, v, ob, p, R);
}

function drawPlayer(ctx: CanvasRenderingContext2D, o: RenderOpts, pl: PlayerObj, p: Pt, R: number, hasBall: boolean) {
  const team = o.project.teams[pl.team];
  const fill = pl.gk ? team.gkColor : team.primary;
  ctx.save();
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(p.x + R * 0.12, p.y + R * 0.22, R * 1.02, R * 0.9, 0, 0, Math.PI * 2); ctx.fill();
  // body
  ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (!pl.gk && team.pattern !== 'solid') {
    ctx.save(); ctx.clip(); ctx.fillStyle = team.secondary;
    if (team.pattern === 'stripes') for (let i = -2; i <= 2; i += 2) ctx.fillRect(p.x + (i - 0.5) * R * 0.4, p.y - R, R * 0.4, R * 2);
    else if (team.pattern === 'hoops') for (let i = -2; i <= 2; i += 2) ctx.fillRect(p.x - R, p.y + (i - 0.5) * R * 0.4, R * 2, R * 0.4);
    else ctx.fillRect(p.x, p.y - R, R, R * 2);
    ctx.restore();
  }
  // glossy rim
  const g = ctx.createLinearGradient(p.x, p.y - R, p.x, p.y + R);
  g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = Math.max(1.5, R * 0.13); ctx.strokeStyle = team.pattern === 'solid' || pl.gk ? team.secondary : 'rgba(0,0,0,0.55)';
  ctx.stroke();
  // number
  const label = String(pl.num);
  ctx.font = `800 ${R * (label.length > 2 ? 0.8 : 1.05)}px "Segoe UI", Roboto, Arial, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(2, R * 0.18); ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.strokeText(label, p.x, p.y + R * 0.06);
  ctx.fillStyle = team.numberColor; ctx.fillText(label, p.x, p.y + R * 0.06);
  if (hasBall) {
    ctx.strokeStyle = ACCENT; ctx.lineWidth = Math.max(1.5, R * 0.12); ctx.setLineDash([R * 0.3, R * 0.2]);
    ctx.beginPath(); ctx.arc(p.x, p.y, R * 1.32, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  }
  // name tag
  const name = pl.name || team.roster.find(r => r.num === pl.num)?.name;
  if (name && o.settings.showNames) {
    ctx.font = `600 ${Math.max(9, R * 0.62)}px "Segoe UI", Roboto, sans-serif`;
    const tw = ctx.measureText(name).width + R * 0.6;
    const ty = o.settings.nameOnTop ? p.y - R * 1.95 : p.y + R * 1.95;
    ctx.fillStyle = 'rgba(8,14,26,0.78)';
    roundRect(ctx, p.x - tw / 2, ty - R * 0.48, tw, R * 0.96, R * 0.3); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(name, p.x, ty + R * 0.03);
  }
  ctx.restore();
}

function drawItem(ctx: CanvasRenderingContext2D, v: View, it: ItemObj, p: Pt, R: number) {
  const k = it.scale;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(((it.rot || 0) - (v.vertical ? 90 : 0)) * Math.PI / 180);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const shadow = (fn: () => void) => { ctx.save(); ctx.translate(R * 0.1, R * 0.15); ctx.fillStyle = 'rgba(0,0,0,0.25)'; fn(); ctx.fill(); ctx.restore(); };
  switch (it.type) {
    case 'ball': {
      const r = R * 0.48 * k;
      shadow(() => { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); });
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; const x = Math.cos(a) * r * 0.38, y = Math.sin(a) * r * 0.38; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.closePath(); ctx.fill();
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, r * 0.26, 0, Math.PI * 2); ctx.fill(); }
      ctx.strokeStyle = '#222'; ctx.lineWidth = Math.max(1, r * 0.12); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case 'cone': {
      const h = R * 0.95 * k;
      shadow(() => { ctx.beginPath(); ctx.moveTo(0, -h * 0.7); ctx.lineTo(h * 0.6, h * 0.5); ctx.lineTo(-h * 0.6, h * 0.5); ctx.closePath(); });
      ctx.fillStyle = it.color; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(0, -h * 0.7); ctx.lineTo(h * 0.6, h * 0.5); ctx.lineTo(-h * 0.6, h * 0.5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(-h * 0.28, -h * 0.05, h * 0.56, h * 0.16);
      break;
    }
    case 'disc': {
      const r = R * 0.6 * k;
      shadow(() => { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); });
      ctx.fillStyle = it.color; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case 'pole': {
      const r = R * 0.3 * k;
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 0, R * 1.6 * k, r * 0.7);
      ctx.fillStyle = it.color; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#111'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'flag': {
      const r = R * 0.18 * k;
      ctx.fillStyle = '#ddd'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = it.color; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R * 1.1 * k, -R * 0.35 * k); ctx.lineTo(R * 0.1, -R * 0.75 * k); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1; ctx.stroke();
      break;
    }
    case 'goal': case 'minigoal': {
      const w = (it.type === 'goal' ? 7.32 : 3) * k * v.s;
      const dpt = (it.type === 'goal' ? 2 : 1.1) * k * v.s;
      ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(0, -w / 2, dpt, w);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.8;
      const n = Math.max(3, dpt / 5);
      for (let x = n; x < dpt; x += n) { ctx.beginPath(); ctx.moveTo(x, -w / 2); ctx.lineTo(x, w / 2); ctx.stroke(); }
      for (let y = -w / 2 + n; y < w / 2; y += n) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(dpt, y); ctx.stroke(); }
      ctx.strokeStyle = it.color; ctx.lineWidth = Math.max(2, v.s * 0.18);
      ctx.beginPath(); ctx.moveTo(0, -w / 2); ctx.lineTo(dpt, -w / 2); ctx.lineTo(dpt, w / 2); ctx.lineTo(0, w / 2); ctx.stroke();
      ctx.lineWidth = Math.max(3, v.s * 0.28); ctx.beginPath(); ctx.moveTo(0, -w / 2); ctx.lineTo(0, w / 2); ctx.stroke();
      break;
    }
    case 'ladder': {
      const w = 4 * k * v.s, h = Math.max(R * 1.2, 0.8 * v.s);
      ctx.strokeStyle = it.color; ctx.lineWidth = Math.max(1.5, R * 0.12);
      ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, -h / 2); ctx.moveTo(-w / 2, h / 2); ctx.lineTo(w / 2, h / 2); ctx.stroke();
      const n = 8;
      for (let i = 0; i <= n; i++) { const x = -w / 2 + (w * i) / n; ctx.beginPath(); ctx.moveTo(x, -h / 2); ctx.lineTo(x, h / 2); ctx.stroke(); }
      break;
    }
    case 'hurdle': {
      const w = R * 1.6 * k;
      ctx.strokeStyle = it.color; ctx.lineWidth = Math.max(2.5, R * 0.25);
      ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.stroke();
      ctx.lineWidth = Math.max(1.5, R * 0.12); ctx.strokeStyle = '#eee';
      ctx.beginPath(); ctx.moveTo(-w / 2, -R * 0.3); ctx.lineTo(-w / 2, R * 0.3); ctx.moveTo(w / 2, -R * 0.3); ctx.lineTo(w / 2, R * 0.3); ctx.stroke();
      break;
    }
    case 'mannequin': {
      const s = R * k;
      shadow(() => { ctx.beginPath(); ctx.ellipse(0, 0, s * 0.95, s * 0.55, 0, 0, Math.PI * 2); });
      ctx.fillStyle = it.color; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.ellipse(0, 0, s * 0.95, s * 0.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f2d2b0'; ctx.beginPath(); ctx.arc(0, 0, s * 0.38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      break;
    }
    case 'ring': {
      const r = R * 0.8 * k;
      ctx.strokeStyle = it.color; ctx.lineWidth = Math.max(2.5, R * 0.2);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case 'ballbag': {
      const r = R * 0.8 * k;
      ctx.fillStyle = '#334155'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      for (const [x, y] of [[-0.35, -0.3], [0.35, -0.3], [0, 0.35], [-0.4, 0.3], [0.4, 0.3], [0, -0.05]]) { ctx.beginPath(); ctx.arc(x * r, y * r, r * 0.25, 0, Math.PI * 2); ctx.fill(); }
      break;
    }
    case 'coach': case 'neutral': {
      ctx.rotate(-((it.rot || 0) - (v.vertical ? 90 : 0)) * Math.PI / 180);
      const r = R * k;
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.arc(r * 0.12, r * 0.2, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = it.color; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#111'; ctx.lineWidth = Math.max(1.5, r * 0.12); ctx.stroke();
      ctx.fillStyle = '#111'; ctx.font = `800 ${r * 1.0}px "Segoe UI", Roboto, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(it.type === 'coach' ? 'T' : 'N', 0, r * 0.06);
      break;
    }
  }
  ctx.restore();
}

/** Draw an item centred in a small canvas (for the equipment palette). */
export function drawItemIcon(c: HTMLCanvasElement, it: ItemObj, size: number) {
  const dpr = window.devicePixelRatio || 1;
  c.width = size * dpr; c.height = size * dpr;
  c.style.width = c.style.height = size + 'px';
  const ctx = c.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const fake = { s: it.type === 'goal' ? size / 9 : it.type === 'ladder' ? size / 5 : size / 4, vertical: false } as View;
  drawItem(ctx, fake, { ...it, rot: it.type === 'goal' || it.type === 'minigoal' ? 0 : it.rot }, { x: it.type === 'goal' || it.type === 'minigoal' ? size * 0.32 : size / 2, y: size / 2 }, it.type === 'ball' ? size * 0.62 : it.type === 'pole' || it.type === 'flag' || it.type === 'hurdle' ? size * 0.5 : size * 0.42);
}

export function drawPlayerIcon(c: HTMLCanvasElement, project: Project, settings: Settings, pl: PlayerObj, size: number) {
  const dpr = window.devicePixelRatio || 1;
  c.width = size * dpr; c.height = size * dpr;
  c.style.width = c.style.height = size + 'px';
  const ctx = c.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawPlayer(ctx, { project, settings: { ...settings, showNames: false }, board: null as any, step: 0, mode: 'export' }, pl, { x: size / 2 - 1, y: size / 2 - 1.5 }, size * 0.4, false);
}

// ---------------- lines ----------------
export function lineWidthPx(l: LineObj, R: number) { return Math.max(1.5, l.width * R * 0.075); }

export function drawLine(ctx: CanvasRenderingContext2D, v: View, l: LineObj, R: number) {
  const poly = samplePath(l).map(p => toScreen(v, p));
  if (poly.length < 2) return;
  const lw = lineWidthPx(l, R);
  ctx.save();
  ctx.strokeStyle = l.color; ctx.fillStyle = l.color; ctx.lineWidth = lw;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const head = Math.max(8, lw * 3.4);
  const hasHead = ['run', 'pass', 'dribble', 'double'].includes(l.style);
  // shorten the path so the line ends under the arrow head
  const body = hasHead || l.style === 'block' ? trimEnd(poly, hasHead ? head * 0.7 : 0) : poly;

  if (l.style === 'pass' || l.style === 'dashed') ctx.setLineDash([lw * 2.6, lw * 2]);
  if (l.style === 'dribble') {
    strokePoly(ctx, wavy(body, lw * 1.6, lw * 5.5));
  } else if (l.style === 'double') {
    const off = lw * 1.1;
    ctx.lineWidth = lw * 0.75;
    strokePoly(ctx, offsetPoly(body, off));
    strokePoly(ctx, offsetPoly(body, -off));
  } else {
    strokePoly(ctx, body);
  }
  ctx.setLineDash([]);
  const a = poly[poly.length - 2], b = poly[poly.length - 1];
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  if (hasHead) {
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - head * Math.cos(ang - 0.42), b.y - head * Math.sin(ang - 0.42));
    ctx.lineTo(b.x - head * 0.72 * Math.cos(ang), b.y - head * 0.72 * Math.sin(ang));
    ctx.lineTo(b.x - head * Math.cos(ang + 0.42), b.y - head * Math.sin(ang + 0.42));
    ctx.closePath(); ctx.fill();
  } else if (l.style === 'block') {
    const t = head * 0.8;
    ctx.lineWidth = lw * 1.3;
    ctx.beginPath();
    ctx.moveTo(b.x + t * Math.cos(ang + Math.PI / 2), b.y + t * Math.sin(ang + Math.PI / 2));
    ctx.lineTo(b.x - t * Math.cos(ang + Math.PI / 2), b.y - t * Math.sin(ang + Math.PI / 2));
    ctx.stroke();
  }
  ctx.restore();
}

function strokePoly(ctx: CanvasRenderingContext2D, p: Pt[]) {
  ctx.beginPath(); p.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.stroke();
}

function trimEnd(p: Pt[], d: number): Pt[] {
  if (d <= 0) return p;
  const out = p.slice();
  let rem = d;
  while (out.length > 1) {
    const b = out[out.length - 1], a = out[out.length - 2];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg > rem) {
      const k = (seg - rem) / seg;
      out[out.length - 1] = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      return out;
    }
    rem -= seg; out.pop();
  }
  return out.length > 1 ? out : p.slice(0, 2);
}

function resample(p: Pt[], step: number): { pts: Pt[]; normals: Pt[] } {
  const pts: Pt[] = []; const normals: Pt[] = [];
  let carry = 0;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg === 0) continue;
    const nx = -(b.y - a.y) / seg, ny = (b.x - a.x) / seg;
    let t = carry;
    while (t <= seg) { pts.push({ x: a.x + (b.x - a.x) * t / seg, y: a.y + (b.y - a.y) * t / seg }); normals.push({ x: nx, y: ny }); t += step; }
    carry = t - seg;
  }
  pts.push(p[p.length - 1]); normals.push(normals[normals.length - 1] || { x: 0, y: 0 });
  return { pts, normals };
}

function wavy(p: Pt[], amp: number, wl: number): Pt[] {
  const { pts, normals } = resample(p, 2);
  const total = pts.length;
  return pts.map((q, i) => {
    const fade = Math.min(1, i / 6, (total - 1 - i) / 6);
    const o = Math.sin((i * 2 * Math.PI * 2) / wl) * amp * fade;
    return { x: q.x + normals[i].x * o, y: q.y + normals[i].y * o };
  });
}

function offsetPoly(p: Pt[], off: number): Pt[] {
  const { pts, normals } = resample(p, 4);
  return pts.map((q, i) => ({ x: q.x + normals[i].x * off, y: q.y + normals[i].y * off }));
}

function drawLineHandles(ctx: CanvasRenderingContext2D, v: View, l: LineObj) {
  const idx = l.path === 'free' ? [0, l.pts.length - 1] : l.pts.map((_, i) => i);
  ctx.save();
  for (const i of idx) {
    const s = toScreen(v, l.pts[i]);
    ctx.fillStyle = i === 1 && l.path === 'curve' ? '#ffffff' : ACCENT;
    ctx.strokeStyle = '#0b1220'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(s.x, s.y, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

// ---------------- shapes & text ----------------
function drawShape(ctx: CanvasRenderingContext2D, v: View, s: ShapeObj, _R: number, sel: boolean) {
  const a = toScreen(v, { x: s.x1, y: s.y1 }), b = toScreen(v, { x: s.x2, y: s.y2 });
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y);
  ctx.save();
  ctx.beginPath();
  if (s.shape === 'rect') ctx.rect(x, y, w, h);
  else ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  if (s.fill) { ctx.fillStyle = hexA(s.color, 0.28); ctx.fill(); }
  ctx.strokeStyle = s.color; ctx.lineWidth = 2;
  if (s.dashed) ctx.setLineDash([8, 6]);
  ctx.stroke();
  ctx.setLineDash([]);
  if (sel) {
    ctx.fillStyle = ACCENT; ctx.strokeStyle = '#0b1220';
    for (const [px, py] of [[a.x, a.y], [b.x, b.y], [a.x, b.y], [b.x, a.y]]) { ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  }
  ctx.restore();
}

export function textFont(t: TextObj, R: number) { return `700 ${Math.max(10, t.size * R / 11)}px "Segoe UI", Roboto, sans-serif`; }

function drawText(ctx: CanvasRenderingContext2D, v: View, t: TextObj, R: number, sel: boolean) {
  const p = toScreen(v, t);
  ctx.save();
  ctx.font = textFont(t, R);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const lines = t.text.split('\n');
  const fs = Math.max(10, t.size * R / 11);
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + fs * 0.8;
  const h = lines.length * fs * 1.2 + fs * 0.4;
  if (t.bg) { ctx.fillStyle = 'rgba(8,14,26,0.75)'; roundRect(ctx, p.x - w / 2, p.y - h / 2, w, h, fs * 0.3); ctx.fill(); }
  ctx.fillStyle = t.color;
  if (!t.bg) { ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 4; }
  lines.forEach((l, i) => ctx.fillText(l, p.x, p.y - h / 2 + fs * 0.2 + fs * 1.2 * (i + 0.5)));
  if (sel) { ctx.shadowBlur = 0; ctx.strokeStyle = ACCENT; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.strokeRect(p.x - w / 2 - 3, p.y - h / 2 - 3, w + 6, h + 6); }
  ctx.restore();
}

export function textBox(ctx: CanvasRenderingContext2D, v: View, t: TextObj, R: number) {
  ctx.save(); ctx.font = textFont(t, R);
  const lines = t.text.split('\n');
  const fs = Math.max(10, t.size * R / 11);
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + fs * 0.8;
  const h = lines.length * fs * 1.2 + fs * 0.4;
  ctx.restore();
  const p = toScreen(v, t);
  return { x: p.x - w / 2, y: p.y - h / 2, w, h };
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export function hexA(hex: string, a: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
