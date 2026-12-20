import type { ItemObj, ItemType } from './types';
import { T } from './i18n';
import { uid } from './util';

export interface VariantDef { id: string; name: () => string; color: string; }
export interface ItemDef { type: ItemType; cat: string; name: () => string; variants: VariantDef[]; colors: boolean; }

export const ITEM_COLORS = ['#ff7a1a', '#facc15', '#ef4444', '#2563eb', '#22c55e', '#f8fafc', '#111827', '#ec4899', '#8b5cf6', '#b8f53b', '#22d3ee'];

export const ITEM_CATS: { id: string; name: () => string }[] = [
  { id: 'balls', name: () => T('Topa', 'Balls') },
  { id: 'cones', name: () => T('Kone & markera', 'Cones & markers') },
  { id: 'poles', name: () => T('Shtylla & flamuj', 'Poles & flags') },
  { id: 'hurdles', name: () => T('Pengesa', 'Hurdles') },
  { id: 'goals', name: () => T('Porta', 'Goals') },
  { id: 'training', name: () => T('Stërvitje', 'Training') },
  { id: 'people', name: () => T('Persona', 'People') },
];

const v = (id: string, sq: string, en: string, color: string): VariantDef => ({ id, name: () => T(sq, en), color });

export const ITEM_DEFS: ItemDef[] = [
  { type: 'ball', cat: 'balls', name: () => T('Top futbolli', 'Football'), colors: true, variants: [
    v('classic', 'Klasik', 'Classic', '#ffffff'), v('modern', 'Modern', 'Modern', '#ef4444'),
    v('star', 'Me yje', 'Stars', '#1d4ed8'), v('retro', 'Retro (lëkurë)', 'Retro (leather)', '#8b5a2b'),
    v('training', 'Stërvitje (fosforeshent)', 'Training (hi-vis)', '#e3ff2e'), v('color', 'Me ngjyrë', 'Coloured', '#facc15'),
    v('small', 'Nr. 4 (fëmijë)', 'Size 4 (kids)', '#ffffff'),
  ] },
  { type: 'cone', cat: 'cones', name: () => T('Kon', 'Cone'), colors: true, variants: [
    v('tall', 'Kon i lartë', 'Tall cone', '#ff7a1a'), v('small', 'Kon i vogël', 'Small cone', '#ff7a1a'),
    v('hat', 'Kon kapelë', 'Hat cone', '#facc15'),
  ] },
  { type: 'marker', cat: 'cones', name: () => T('Marker', 'Marker'), colors: true, variants: [
    v('disc', 'Disk', 'Disc', '#facc15'), v('pyramid', 'Piramidë', 'Pyramid', '#ef4444'),
    v('dome', 'Kupolë', 'Dome', '#22c55e'), v('flat', 'Pikë e sheshtë', 'Flat spot', '#2563eb'),
  ] },
  { type: 'pole', cat: 'poles', name: () => T('Shtyllë', 'Pole'), colors: true, variants: [
    v('flag', 'Shtyllë me flamur', 'Flag pole', '#ef4444'), v('slalom', 'Shtyllë slalomi', 'Slalom pole', '#facc15'),
    v('corner', 'Flamur këndi', 'Corner flag', '#ef4444'),
  ] },
  { type: 'hurdle', cat: 'hurdles', name: () => T('Pengesë', 'Hurdle'), colors: true, variants: [
    v('low', 'E ulët', 'Low', '#ef4444'), v('mid', 'Mesatare', 'Medium', '#facc15'),
    v('high', 'E lartë', 'High', '#2563eb'), v('arc', 'Hark shpejtësie', 'Speed arc', '#ff7a1a'),
  ] },
  { type: 'goal', cat: 'goals', name: () => T('Portë', 'Goal'), colors: true, variants: [
    v('full', 'Portë e madhe', 'Full-size goal', '#ffffff'), v('mini', 'Portë e vogël', 'Mini goal', '#ffffff'),
    v('popup', 'Portë pop-up', 'Pop-up goal', '#ff7a1a'), v('target', 'Portë me shenja', 'Target goal', '#ffffff'),
  ] },
  { type: 'ladder', cat: 'training', name: () => T('Shkallë', 'Ladder'), colors: true, variants: [
    v('long', 'Shkallë 4 m', 'Ladder 4 m', '#facc15'), v('short', 'Shkallë 2 m', 'Ladder 2 m', '#ff7a1a'),
  ] },
  { type: 'ring', cat: 'training', name: () => T('Rreth', 'Ring'), colors: true, variants: [
    v('hoop', 'Rreth', 'Hoop', '#22d3ee'), v('flat', 'Rreth i sheshtë', 'Flat ring', '#ef4444'),
  ] },
  { type: 'mannequin', cat: 'training', name: () => T('Manekin', 'Mannequin'), colors: true, variants: [
    v('single', 'Manekin', 'Mannequin', '#2563eb'), v('wall3', 'Mur me 3', 'Wall of 3', '#facc15'),
    v('wall5', 'Mur me 5', 'Wall of 5', '#ef4444'),
  ] },
  { type: 'stick', cat: 'training', name: () => T('Shkop', 'Stick'), colors: true, variants: [
    v('stick', 'Shkop agiliteti', 'Agility stick', '#facc15'),
  ] },
  { type: 'rebounder', cat: 'training', name: () => T('Rebounder', 'Rebounder'), colors: true, variants: [
    v('rebounder', 'Rebounder', 'Rebounder', '#2563eb'),
  ] },
  { type: 'ballbag', cat: 'balls', name: () => T('Thes topash', 'Ball bag'), colors: false, variants: [
    v('bag', 'Thes topash', 'Ball bag', '#334155'),
  ] },
  { type: 'coach', cat: 'people', name: () => T('Trajner', 'Coach'), colors: true, variants: [v('coach', 'Trajner', 'Coach', '#e5e7eb')] },
  { type: 'neutral', cat: 'people', name: () => T('Joker', 'Joker'), colors: true, variants: [v('neutral', 'Joker', 'Joker', '#facc15')] },
  { type: 'referee', cat: 'people', name: () => T('Gjyqtar', 'Referee'), colors: true, variants: [v('referee', 'Gjyqtar', 'Referee', '#111827')] },
];

export const itemDef = (t: ItemType) => ITEM_DEFS.find(d => d.type === t)!;
export function itemName(it: Pick<ItemObj, 'type' | 'variant'>) {
  const d = itemDef(it.type);
  return d?.variants.find(x => x.id === it.variant)?.name() || d?.name() || it.type;
}

export function makeItem(type: ItemType, x: number, y: number, variant?: string, color?: string): ItemObj {
  const d = itemDef(type);
  const vr = d.variants.find(q => q.id === variant) || d.variants[0];
  return { id: uid(), kind: 'item', type, variant: vr.id, x, y, rot: 0, color: color || vr.color, scale: 1 };
}

/** Migrate items saved by v0.1. */
export function migrateItem(o: any): ItemObj {
  const map: Record<string, [ItemType, string]> = {
    disc: ['marker', 'disc'], minigoal: ['goal', 'mini'], flag: ['pole', 'corner'], ballbag: ['ballbag', 'bag'],
  };
  if (map[o.type]) { const [t, vr] = map[o.type]; o.type = t; o.variant = vr; }
  if (o.type === 'ball' && ['tennis', 'medicine', 'futsal'].includes(o.variant)) o.variant = o.variant === 'futsal' ? 'color' : 'classic';
  if (!o.variant) o.variant = itemDef(o.type)?.variants[0].id || '';
  if (o.type === 'pole' && o.variant === 'slalom' && !o.color) o.color = '#facc15';
  return o as ItemObj;
}

/** Item uses real-world meters for its size (goals, ladders). */
export const metricItem = (it: Pick<ItemObj, 'type'>) => it.type === 'goal' || it.type === 'ladder';

/** Unrotated bounding box of an item in px. */
export function itemBox(it: ItemObj, R: number, s: number): { w: number; h: number } {
  const k = (it.scale || 1) * (metricItem(it) ? 1 : 1.3);
  switch (it.type) {
    case 'ball': { const r = R * 0.48 * ballK(it.variant) * k; return { w: r * 2, h: r * 2 }; }
    case 'cone': { const hh = R * (it.variant === 'small' ? 0.85 : it.variant === 'hat' ? 0.75 : 1.25) * k; return { w: hh * 0.9, h: hh }; }
    case 'marker': { const r = R * 0.6 * k; return it.variant === 'pyramid' || it.variant === 'dome' ? { w: r * 1.8, h: r * 1.3 } : { w: r * 2, h: r * 2 }; }
    case 'pole': return { w: R * (it.variant === 'slalom' ? 0.5 : 1.1) * k, h: R * (it.variant === 'corner' ? 1.8 : 2.3) * k };
    case 'hurdle': { const hh = R * ({ low: 0.6, mid: 1.0, high: 1.5, arc: 0.9 } as any)[it.variant] * k; return { w: R * 1.8 * k, h: hh }; }
    case 'goal': {
      const [w, d] = ({ full: [7.32, 2], mini: [3, 1.1], popup: [1.8, 1.1], target: [7.32, 2] } as any)[it.variant] || [3, 1.1];
      return { w: d * k * s, h: w * k * s };
    }
    case 'ladder': return { w: (it.variant === 'short' ? 2 : 4) * k * s, h: Math.max(R * 1.2, 0.7 * s) * k };
    case 'ring': { const r = R * 0.8 * k; return { w: r * 2, h: r * 2 }; }
    case 'mannequin': { const n = it.variant === 'wall5' ? 5 : it.variant === 'wall3' ? 3 : 1; return { w: R * 1.0 * n * k, h: R * 2.1 * k }; }
    case 'stick': return { w: R * 2.4 * k, h: R * 0.35 * k };
    case 'rebounder': return { w: R * 2.2 * k, h: R * 1.6 * k };
    case 'ballbag': { const r = R * 0.8 * k; return { w: r * 2, h: r * 2 }; }
    default: return { w: R * 2 * k, h: R * 2 * k };
  }
}

const ballK = (vr: string) => (vr === 'small' ? 0.82 : 1);

function shade(hex: string, amt: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + (amt > 0 ? (255 - c) * amt : c * amt))));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Draws an item centred at the origin (caller translates/rotates). */
export function drawItemShape(ctx: CanvasRenderingContext2D, it: ItemObj, R: number, s: number) {
  const { w, h } = itemBox(it, R, s);
  const c = it.color;
  const dark = shade(c, -0.45), light = shade(c, 0.35);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const outline = 'rgba(0,0,0,0.55)';
  const shadowEllipse = (x: number, y: number, rx: number, ry: number) => {
    ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  };
  switch (it.type) {
    case 'ball': {
      drawFootball(ctx, w / 2, it.variant, c);
      break;
    }
    case 'cone': {
      const hh = h, bw = w;
      const top = -hh / 2, bot = hh / 2;
      shadowEllipse(bw * 0.15, bot, bw * 0.6, bw * 0.16);
      if (it.variant === 'hat') {
        ctx.fillStyle = c; ctx.strokeStyle = outline; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.ellipse(0, bot - bw * 0.08, bw * 0.62, bw * 0.15, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-bw * 0.42, bot - bw * 0.1); ctx.bezierCurveTo(-bw * 0.42, top, bw * 0.42, top, bw * 0.42, bot - bw * 0.1); ctx.closePath();
        const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0); g.addColorStop(0, light); g.addColorStop(0.5, c); g.addColorStop(1, dark);
        ctx.fillStyle = g; ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        for (const x of [-0.18, 0, 0.18]) { ctx.beginPath(); ctx.arc(x * bw, bot - hh * 0.32, bw * 0.05, 0, Math.PI * 2); ctx.fill(); }
        break;
      }
      ctx.fillStyle = dark; ctx.strokeStyle = outline; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(0, bot - bw * 0.06, bw * 0.55, bw * 0.13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0); g.addColorStop(0, light); g.addColorStop(0.45, c); g.addColorStop(1, dark);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-bw * 0.04, top); ctx.lineTo(bw * 0.04, top); ctx.lineTo(bw * 0.4, bot - bw * 0.08); ctx.quadraticCurveTo(0, bot + bw * 0.04, -bw * 0.4, bot - bw * 0.08); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.moveTo(-bw * 0.17, top + hh * 0.38); ctx.lineTo(bw * 0.17, top + hh * 0.38); ctx.lineTo(bw * 0.23, top + hh * 0.52); ctx.lineTo(-bw * 0.23, top + hh * 0.52); ctx.closePath(); ctx.fill();
      break;
    }
    case 'marker': {
      if (it.variant === 'pyramid') {
        shadowEllipse(w * 0.1, h * 0.42, w * 0.55, h * 0.14);
        ctx.strokeStyle = outline; ctx.lineWidth = 1.2;
        ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(0, -h / 2); ctx.lineTo(-w / 2, h * 0.38); ctx.lineTo(w * 0.05, h / 2); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(0, -h / 2); ctx.lineTo(w * 0.05, h / 2); ctx.lineTo(w / 2, h * 0.3); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (it.variant === 'dome') {
        shadowEllipse(w * 0.1, h * 0.38, w * 0.55, h * 0.14);
        const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0); g.addColorStop(0, light); g.addColorStop(0.5, c); g.addColorStop(1, dark);
        ctx.fillStyle = g; ctx.strokeStyle = outline; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(-w / 2, h * 0.35); ctx.bezierCurveTo(-w / 2, -h * 0.65, w / 2, -h * 0.65, w / 2, h * 0.35); ctx.quadraticCurveTo(0, h * 0.5, -w / 2, h * 0.35); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else {
        const r = w / 2;
        shadowEllipse(r * 0.15, r * 0.2, r, r);
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
        if (it.variant === 'disc') { ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.arc(-r * 0.25, -r * 0.25, r * 0.4, 0, Math.PI * 2); ctx.fill(); }
        ctx.strokeStyle = outline; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      }
      break;
    }
    case 'pole': {
      const top = -h / 2, bot = h / 2;
      const pk = (it.scale || 1) * 1.3;
      const pw = Math.max(2, R * 0.12 * pk);
      shadowEllipse(R * 0.1, bot - 1, R * 0.42, R * 0.12);
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.ellipse(0, bot - R * 0.08, R * 0.32 * pk, R * 0.1 * pk, 0, 0, Math.PI * 2); ctx.fill();
      if (it.variant === 'slalom') {
        const seg = (bot - top) / 6;
        for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#ffffff' : c; ctx.fillRect(-pw / 2 - 1, top + i * seg, pw + 2, seg + 0.5); }
        ctx.strokeStyle = outline; ctx.lineWidth = 1; ctx.strokeRect(-pw / 2 - 1, top, pw + 2, bot - top - R * 0.08);
      } else {
        const px = -w / 2 + pw;
        ctx.fillStyle = '#1f2937'; ctx.fillRect(px - pw / 2, top, pw, bot - top - R * 0.06);
        ctx.fillStyle = c; ctx.strokeStyle = outline; ctx.lineWidth = 1;
        ctx.beginPath();
        if (it.variant === 'corner') { ctx.rect(px + pw / 2, top, w * 0.75, h * 0.32); }
        else { ctx.moveTo(px + pw / 2, top); ctx.lineTo(w / 2, top + h * 0.2); ctx.lineTo(px + pw / 2, top + h * 0.38); ctx.closePath(); }
        ctx.fill(); ctx.stroke();
        if (it.variant === 'corner') { ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(px + pw / 2, top, w * 0.375, h * 0.16); ctx.fillRect(px + pw / 2 + w * 0.375, top + h * 0.16, w * 0.375, h * 0.16); }
      }
      break;
    }
    case 'hurdle': {
      const lw = Math.max(2, R * 0.16);
      shadowEllipse(0, h / 2, w * 0.55, R * 0.12);
      if (it.variant === 'arc') {
        ctx.strokeStyle = c; ctx.lineWidth = lw * 1.3;
        ctx.beginPath(); ctx.moveTo(-w / 2, h / 2); ctx.bezierCurveTo(-w / 2, -h * 0.9, w / 2, -h * 0.9, w / 2, h / 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1; ctx.stroke();
        break;
      }
      ctx.strokeStyle = dark; ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(-w * 0.42, h / 2); ctx.lineTo(-w * 0.42, -h / 2 + lw);
      ctx.moveTo(w * 0.42, h / 2); ctx.lineTo(w * 0.42, -h / 2 + lw);
      ctx.moveTo(-w * 0.5, h / 2); ctx.lineTo(-w * 0.3, h / 2); ctx.moveTo(w * 0.3, h / 2); ctx.lineTo(w * 0.5, h / 2);
      ctx.stroke();
      ctx.fillStyle = c; ctx.strokeStyle = outline; ctx.lineWidth = 1;
      const bh = Math.max(3, lw * 1.2);
      ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w, bh); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 1; i < 6; i += 2) ctx.fillRect(-w / 2 + (w * i) / 6, -h / 2, w / 6, bh);
      break;
    }
    case 'goal': {
      const dpt = w, gw = h;
      ctx.translate(-dpt / 2, 0);
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(0, -gw / 2, dpt, gw);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.8;
      const n = Math.max(3, dpt / 5);
      for (let x = n; x < dpt; x += n) { ctx.beginPath(); ctx.moveTo(x, -gw / 2); ctx.lineTo(x, gw / 2); ctx.stroke(); }
      for (let y = -gw / 2 + n; y < gw / 2; y += n) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(dpt, y); ctx.stroke(); }
      ctx.strokeStyle = c; ctx.lineWidth = Math.max(2, s * 0.18 * (it.scale || 1));
      if (it.variant === 'popup') {
        ctx.beginPath(); ctx.moveTo(0, -gw / 2); ctx.quadraticCurveTo(dpt * 1.2, -gw / 2, dpt, 0); ctx.quadraticCurveTo(dpt * 1.2, gw / 2, 0, gw / 2); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(0, -gw / 2); ctx.lineTo(dpt, -gw / 2); ctx.lineTo(dpt, gw / 2); ctx.lineTo(0, gw / 2); ctx.stroke();
      }
      ctx.lineWidth = Math.max(3, s * 0.28 * (it.scale || 1)); ctx.beginPath(); ctx.moveTo(0, -gw / 2); ctx.lineTo(0, gw / 2); ctx.stroke();
      if (it.variant === 'target') {
        ctx.fillStyle = '#facc15';
        for (const y of [-0.4, 0.4]) { ctx.beginPath(); ctx.arc(dpt * 0.08, y * gw, gw * 0.07, 0, Math.PI * 2); ctx.fill(); }
      }
      break;
    }
    case 'ladder': {
      ctx.strokeStyle = c; ctx.lineWidth = Math.max(1.5, R * 0.12);
      ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, -h / 2); ctx.moveTo(-w / 2, h / 2); ctx.lineTo(w / 2, h / 2); ctx.stroke();
      const n = it.variant === 'short' ? 4 : 8;
      for (let i = 0; i <= n; i++) { const x = -w / 2 + (w * i) / n; ctx.beginPath(); ctx.moveTo(x, -h / 2); ctx.lineTo(x, h / 2); ctx.stroke(); }
      break;
    }
    case 'ring': {
      const r = w / 2;
      ctx.strokeStyle = c; ctx.lineWidth = it.variant === 'flat' ? Math.max(4, R * 0.38) : Math.max(2.5, R * 0.18);
      ctx.beginPath(); ctx.arc(0, 0, r - ctx.lineWidth / 2, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1; ctx.stroke();
      break;
    }
    case 'mannequin': {
      const n = it.variant === 'wall5' ? 5 : it.variant === 'wall3' ? 3 : 1;
      const uw = w / n;
      shadowEllipse(0, h / 2, w * 0.55, R * 0.12);
      for (let i = 0; i < n; i++) {
        const cx = -w / 2 + uw * (i + 0.5);
        ctx.fillStyle = '#1f2937'; ctx.fillRect(cx - R * 0.05, h * 0.15, R * 0.1, h * 0.33);
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.ellipse(cx, h / 2 - R * 0.05, uw * 0.32, R * 0.08, 0, 0, Math.PI * 2); ctx.fill();
        const g = ctx.createLinearGradient(cx - uw / 2, 0, cx + uw / 2, 0); g.addColorStop(0, light); g.addColorStop(0.5, c); g.addColorStop(1, dark);
        ctx.fillStyle = g; ctx.strokeStyle = outline; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(cx - uw * 0.38, h * 0.2); ctx.lineTo(cx - uw * 0.42, -h * 0.22); ctx.quadraticCurveTo(cx, -h * 0.32, cx + uw * 0.42, -h * 0.22); ctx.lineTo(cx + uw * 0.38, h * 0.2); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = light; ctx.beginPath(); ctx.arc(cx, -h * 0.36, uw * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      break;
    }
    case 'stick': {
      ctx.fillStyle = c; ctx.strokeStyle = outline; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w, h); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 1; i < 8; i += 2) ctx.fillRect(-w / 2 + (w * i) / 8, -h / 2, w / 8, h);
      break;
    }
    case 'rebounder': {
      shadowEllipse(0, h / 2, w * 0.5, R * 0.12);
      ctx.strokeStyle = '#1f2937'; ctx.lineWidth = Math.max(2, R * 0.1);
      ctx.beginPath(); ctx.moveTo(-w * 0.4, h / 2); ctx.lineTo(-w * 0.3, h * 0.1); ctx.moveTo(w * 0.4, h / 2); ctx.lineTo(w * 0.3, h * 0.1); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.strokeStyle = c; ctx.lineWidth = Math.max(2.5, R * 0.16);
      ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w, h * 0.75); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 0.8;
      for (let x = -w / 2 + w / 8; x < w / 2; x += w / 8) { ctx.beginPath(); ctx.moveTo(x, -h / 2); ctx.lineTo(x, h * 0.25); ctx.stroke(); }
      for (let y = -h / 2 + h / 8; y < h * 0.25; y += h / 8) { ctx.beginPath(); ctx.moveTo(-w / 2, y); ctx.lineTo(w / 2, y); ctx.stroke(); }
      break;
    }
    case 'ballbag': {
      const r = w / 2;
      shadowEllipse(r * 0.15, r * 0.2, r, r);
      ctx.fillStyle = '#334155'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      for (const [x, y] of [[-0.35, -0.3], [0.35, -0.3], [0, 0.35], [-0.4, 0.3], [0.4, 0.3], [0, -0.05]]) { ctx.beginPath(); ctx.arc(x * r, y * r, r * 0.25, 0, Math.PI * 2); ctx.fill(); }
      break;
    }
  }
}

/** People tokens (coach, joker, referee) are drawn upright like players. */
export const isPersonItem = (t: ItemType) => t === 'coach' || t === 'neutral' || t === 'referee';
export const personLetter = (t: ItemType) => (t === 'coach' ? T('T', 'C') : t === 'referee' ? T('GJ', 'R') : 'J');

/** Top-view football in different designs (all of them footballs). */
export function drawFootball(ctx: CanvasRenderingContext2D, r: number, variant: string, color: string) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(r * 0.2, r * 0.28, r, r * 0.95, 0, 0, Math.PI * 2); ctx.fill();
  const base = variant === 'retro' ? color : variant === 'training' ? color : variant === 'color' ? color : '#ffffff';
  ctx.fillStyle = base; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
  const pentagons = (fill: string, size = 0.27) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; const x = Math.cos(a) * r * 0.38, y = Math.sin(a) * r * 0.38; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.closePath(); ctx.fill();
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5 + Math.PI / 5; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 1.0, Math.sin(a) * r * 1.0, r * size, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = Math.max(0.6, r * 0.05);
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.38, Math.sin(a) * r * 0.38); ctx.lineTo(Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75); ctx.stroke(); }
  };
  if (variant === 'classic' || variant === 'small') pentagons('#111111');
  else if (variant === 'training') pentagons('#111111', 0.24);
  else if (variant === 'color') pentagons('#ffffff');
  else if (variant === 'modern') {
    ctx.fillStyle = color;
    for (let i = 0; i < 3; i++) {
      ctx.save(); ctx.rotate(i * Math.PI * 2 / 3);
      ctx.beginPath(); ctx.moveTo(-r * 0.1, -r * 0.2); ctx.bezierCurveTo(r * 0.5, -r * 0.7, r * 1.1, -r * 0.2, r * 1.1, r * 0.1); ctx.bezierCurveTo(r * 0.7, -r * 0.15, r * 0.3, -r * 0.2, -r * 0.1, -r * 0.2); ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = '#111'; ctx.lineWidth = Math.max(0.7, r * 0.06);
    for (let i = 0; i < 3; i++) { ctx.save(); ctx.rotate(i * Math.PI * 2 / 3 + 0.5); ctx.beginPath(); ctx.arc(r * 0.55, 0, r * 0.5, Math.PI * 0.6, Math.PI * 1.4); ctx.stroke(); ctx.restore(); }
  } else if (variant === 'star') {
    const star = (cx: number, cy: number, s: number) => {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rr = i % 2 ? s * 0.42 : s; const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.closePath(); ctx.fill();
    };
    ctx.fillStyle = color; star(0, 0, r * 0.5);
    ctx.fillStyle = '#111827';
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + Math.PI / 5 + i * Math.PI * 2 / 5; star(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, r * 0.36); }
  } else if (variant === 'retro') {
    ctx.strokeStyle = 'rgba(40,20,5,0.75)'; ctx.lineWidth = Math.max(0.7, r * 0.06);
    for (const k of [-0.33, 0, 0.33]) { ctx.beginPath(); ctx.moveTo(-r, k * r); ctx.lineTo(r, k * r); ctx.stroke(); }
    for (const k of [-0.5, 0.5]) { ctx.beginPath(); ctx.moveTo(k * r, -r); ctx.lineTo(k * r, r); ctx.stroke(); }
    ctx.fillStyle = 'rgba(60,30,10,0.9)'; ctx.fillRect(-r * 0.25, -r * 0.05, r * 0.5, r * 0.1);
  }
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.38, r * 0.05, 0, 0, r * 1.05);
  g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.35, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.32)');
  ctx.fillStyle = g; ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(20,20,20,0.85)'; ctx.lineWidth = Math.max(0.8, r * 0.08); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
