import type { Board, FieldCfg, ItemObj, ItemType, LineObj, PlayerObj, Project, ShapeObj, TeamId, TextObj, LineStyle, PathMode, FieldSize, Notes } from './types';
import { defaultField, newBoard } from './store';
import { uid } from './util';
import { fieldDims } from './geometry';
import { makeItem } from './items';
import { T } from './i18n';

type F = [number, number, number][]; // x fraction (own half 0..0.5), y fraction, shirt number

export const FORMATIONS: Record<string, Record<string, F>> = {
  '11': {
    '4-4-2': [[.04, .5, 1], [.2, .12, 3], [.18, .38, 4], [.18, .62, 5], [.2, .88, 2], [.33, .14, 11], [.31, .4, 8], [.31, .6, 6], [.33, .86, 7], [.45, .4, 10], [.45, .6, 9]],
    '4-3-3': [[.04, .5, 1], [.2, .12, 3], [.18, .38, 4], [.18, .62, 5], [.2, .88, 2], [.29, .5, 6], [.34, .3, 8], [.34, .7, 10], [.44, .16, 11], [.46, .5, 9], [.44, .84, 7]],
    '4-2-3-1': [[.04, .5, 1], [.2, .12, 3], [.18, .38, 4], [.18, .62, 5], [.2, .88, 2], [.28, .38, 6], [.28, .62, 8], [.37, .18, 11], [.37, .5, 10], [.37, .82, 7], [.46, .5, 9]],
    '4-1-4-1': [[.04, .5, 1], [.2, .12, 3], [.18, .38, 4], [.18, .62, 5], [.2, .88, 2], [.27, .5, 6], [.35, .14, 11], [.34, .38, 8], [.34, .62, 10], [.35, .86, 7], [.46, .5, 9]],
    '3-5-2': [[.04, .5, 1], [.18, .27, 4], [.17, .5, 5], [.18, .73, 6], [.33, .08, 3], [.29, .5, 8], [.34, .32, 10], [.34, .68, 7], [.33, .92, 2], [.45, .4, 11], [.45, .6, 9]],
    '3-4-3': [[.04, .5, 1], [.18, .27, 4], [.17, .5, 5], [.18, .73, 6], [.32, .1, 3], [.3, .38, 8], [.3, .62, 10], [.32, .9, 2], [.44, .18, 11], [.46, .5, 9], [.44, .82, 7]],
    '4-4-2 ◊': [[.04, .5, 1], [.2, .12, 3], [.18, .38, 4], [.18, .62, 5], [.2, .88, 2], [.27, .5, 6], [.33, .28, 8], [.33, .72, 7], [.39, .5, 10], [.46, .4, 11], [.46, .6, 9]],
    '3-4-2-1': [[.04, .5, 1], [.18, .27, 4], [.17, .5, 5], [.18, .73, 6], [.32, .1, 3], [.29, .38, 8], [.29, .62, 10], [.32, .9, 2], [.39, .34, 11], [.39, .66, 7], [.46, .5, 9]],
    '4-5-1': [[.04, .5, 1], [.2, .12, 3], [.18, .38, 4], [.18, .62, 5], [.2, .88, 2], [.34, .12, 11], [.3, .34, 8], [.28, .5, 6], [.3, .66, 10], [.34, .88, 7], [.45, .5, 9]],
    '4-3-1-2': [[.04, .5, 1], [.2, .12, 3], [.18, .38, 4], [.18, .62, 5], [.2, .88, 2], [.28, .5, 6], [.32, .28, 8], [.32, .72, 7], [.39, .5, 10], [.46, .4, 11], [.46, .6, 9]],
    '5-3-2': [[.04, .5, 1], [.22, .08, 3], [.17, .3, 4], [.16, .5, 5], [.17, .7, 6], [.22, .92, 2], [.32, .28, 8], [.3, .5, 10], [.32, .72, 7], [.45, .4, 11], [.45, .6, 9]],
  },
  '9': {
    '3-3-2': [[.04, .5, 1], [.18, .22, 3], [.17, .5, 4], [.18, .78, 2], [.32, .18, 11], [.3, .5, 6], [.32, .82, 7], [.44, .38, 10], [.44, .62, 9]],
    '3-2-3': [[.04, .5, 1], [.18, .22, 3], [.17, .5, 4], [.18, .78, 2], [.3, .38, 6], [.3, .62, 8], [.43, .18, 11], [.45, .5, 9], [.43, .82, 7]],
    '4-3-1': [[.04, .5, 1], [.19, .12, 3], [.17, .38, 4], [.17, .62, 5], [.19, .88, 2], [.32, .28, 8], [.3, .5, 6], [.32, .72, 7], [.45, .5, 9]],
    '2-3-2-1': [[.04, .5, 1], [.17, .33, 4], [.17, .67, 5], [.27, .14, 3], [.26, .5, 6], [.27, .86, 2], [.37, .33, 8], [.37, .67, 10], [.46, .5, 9]],
  },
  '7': {
    '2-3-1': [[.04, .5, 1], [.18, .3, 4], [.18, .7, 5], [.31, .16, 11], [.3, .5, 6], [.31, .84, 7], [.44, .5, 9]],
    '3-2-1': [[.04, .5, 1], [.18, .2, 3], [.17, .5, 4], [.18, .8, 2], [.32, .35, 8], [.32, .65, 6], [.44, .5, 9]],
    '2-1-2-1': [[.04, .5, 1], [.17, .32, 4], [.17, .68, 5], [.26, .5, 6], [.35, .2, 11], [.35, .8, 7], [.45, .5, 9]],
  },
  '5': {
    '2-2': [[.04, .5, 1], [.2, .3, 4], [.2, .7, 5], [.4, .3, 10], [.4, .7, 9]],
    '1-2-1': [[.04, .5, 1], [.17, .5, 4], [.3, .2, 8], [.3, .8, 7], [.43, .5, 9]],
  },
  '4': {
    '1-2': [[.05, .5, 1], [.2, .5, 4], [.38, .25, 7], [.38, .75, 9]],
    '2-1': [[.05, .5, 1], [.2, .25, 4], [.2, .75, 5], [.4, .5, 9]],
  },
  '3': {
    '1-2': [[.15, .5, 4], [.38, .25, 7], [.38, .75, 9]],
    '2-1': [[.18, .28, 4], [.18, .72, 5], [.4, .5, 9]],
  },
};

export function formationPositions(size: FieldCfg['size'], name: string, team: TeamId) {
  const d = fieldDims(size);
  const f = FORMATIONS[size]?.[name] || Object.values(FORMATIONS[size] || FORMATIONS['11'])[0];
  return f.map(([fx, fy, num]) => {
    const x = team === 'home' ? fx : 1 - fx;
    const y = team === 'home' ? fy : 1 - fy;
    return { x: x * d.L, y: y * d.W, num };
  });
}

// ---------- template helpers ----------
const P = (team: TeamId, num: number, x: number, y: number, gk = false): PlayerObj => ({ id: uid(), kind: 'player', team, num, x, y, gk: gk || undefined });
const I = (type: ItemType, x: number, y: number, variant?: string, color?: string, rot = 0, scale = 1): ItemObj => { const it = makeItem(type, x, y, variant, color); it.rot = rot; it.scale = scale; return it; };
const Ln = (style: LineStyle, pts: { x: number; y: number }[], step = 0, color = '#ffffff', path: PathMode = 'straight'): LineObj => ({ id: uid(), kind: 'line', style, path, pts, color, width: 3, step });
const Z = (x1: number, y1: number, x2: number, y2: number, color = '#facc15', shape: 'rect' | 'ellipse' = 'rect'): ShapeObj => ({ id: uid(), kind: 'shape', shape, x1, y1, x2, y2, color, fill: true, dashed: true, step: -1 });
const Tx = (text: string, x: number, y: number, size = 12): TextObj => ({ id: uid(), kind: 'text', text, x, y, color: '#ffffff', size, bg: true, step: -1 });
const curve = (a: { x: number; y: number }, c: { x: number; y: number }, z: { x: number; y: number }, style: LineStyle = 'run', step = 0, color = '#ffffff'): LineObj => ({ ...Ln(style, [a, c, z], step, color), path: 'curve' });

function withFormation(b: Board, team: TeamId, name: string) {
  formationPositions(b.field.size, name, team).forEach(p => b.objects.push(P(team, p.num, p.x, p.y, p.num === 1 && b.field.size !== '3')));
}

export interface TemplateDef { id: string; name: () => string; category: string; age?: string; build: () => Board; }

const fieldOf = (patch: Partial<FieldCfg>): FieldCfg => ({ ...defaultField(), ...patch });
const notes = (n: Partial<Notes>): Notes => ({ title: '', description: '', objectives: '', duration: '', players: '', equipment: '', coaching: '', ...n });

/** Cone square with 4 corner cones. */
function square(b: Board, cx: number, cy: number, w: number, hgt: number, color = '#ff7a1a', zone = '#38bdf8') {
  b.drawings.push(Z(cx - w / 2, cy - hgt / 2, cx + w / 2, cy + hgt / 2, zone));
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => b.objects.push(I('cone', cx + sx * w / 2, cy + sy * hgt / 2, 'small', color)));
}

// ===================================================================
// General templates
// ===================================================================
const GENERAL: TemplateDef[] = [
  {
    id: 'f-433-442', category: 'formations', name: () => '4-3-3 vs 4-4-2',
    build: () => { const b = newBoard('static', '4-3-3 vs 4-4-2'); withFormation(b, 'home', '4-3-3'); withFormation(b, 'away', '4-4-2'); b.objects.push(I('ball', 52.5, 34)); return b; },
  },
  {
    id: 'f-4231-352', category: 'formations', name: () => '4-2-3-1 vs 3-5-2',
    build: () => { const b = newBoard('static', '4-2-3-1 vs 3-5-2'); withFormation(b, 'home', '4-2-3-1'); withFormation(b, 'away', '3-5-2'); b.objects.push(I('ball', 52.5, 34)); return b; },
  },
  {
    id: 'f-343-532', category: 'formations', name: () => '3-4-3 vs 5-3-2',
    build: () => { const b = newBoard('static', '3-4-3 vs 5-3-2'); withFormation(b, 'home', '3-4-3'); withFormation(b, 'away', '5-3-2'); b.objects.push(I('ball', 52.5, 34)); return b; },
  },
  {
    id: 'high-press', category: 'animations', name: () => T('Presing i lartë', 'High press'),
    build: () => {
      const b = newBoard('animated', T('Presing i lartë', 'High press'));
      withFormation(b, 'home', '4-3-3');
      withFormation(b, 'away', '4-4-2');
      b.objects.forEach(o => { if (o.kind === 'player' && o.team === 'home' && o.num !== 1) o.x += 22; });
      const cb = b.objects.find(o => o.kind === 'player' && o.team === 'away' && o.num === 5)!;
      const ball = I('ball', cb.x - 1.5, cb.y + 1); b.objects.push(ball);
      const st = b.objects.find(o => o.kind === 'player' && o.team === 'home' && o.num === 9)!;
      const w = b.objects.find(o => o.kind === 'player' && o.team === 'home' && o.num === 11)!;
      const run1 = Ln('run', [{ x: st.x, y: st.y }, { x: cb.x - 3, y: cb.y + 1 }], 0, '#facc15');
      const run2 = Ln('run', [{ x: w.x, y: w.y }, { x: w.x + 8, y: w.y + 6 }], 0, '#facc15');
      b.drawings.push(run1, run2, Z(80, 2, 105, 30, '#ef4444'), Tx(T('Zona e kurthit', 'Pressing trap'), 92, 6, 11));
      b.frames = [{}, { [st.id]: { x: cb.x - 3, y: cb.y + 1, via: run1.id }, [w.id]: { x: w.x + 8, y: w.y + 6, via: run2.id } }];
      b.notes = notes({ title: T('Presing i lartë', 'High press'), description: T('Sulmuesi mbyll mbrojtësin qendror nga brenda, krahu mbyll pasimin te mbrojtësi anësor.', 'Striker curves the press on the centre-back, winger blocks the pass to the full-back.') });
      return b;
    },
  },
  {
    id: 'corner', category: 'setpieces', name: () => T('Goditje këndi – sulm', 'Corner kick – attack'),
    build: () => {
      const b = newBoard('static', T('Goditje këndi', 'Corner kick'), fieldOf({ view: 'third' }));
      b.objects.push(I('ball', 104.4, 0.8), P('home', 7, 105.5, 0.5));
      [[96, 28, 9], [95, 36, 4], [93, 32, 5], [90, 40, 10], [86, 30, 8], [80, 34, 6]].forEach(([x, y, n]) => b.objects.push(P('home', n, x, y)));
      [[104, 34, 1], [102, 30, 2], [99, 30, 4], [99, 36, 5], [101, 39, 3], [97, 26, 6], [95, 40, 8], [92, 33, 10]].forEach(([x, y, n]) => b.objects.push(P('away', n, x, y, n === 1)));
      b.drawings.push(curve({ x: 104.4, y: 0.8 }, { x: 100, y: 15 }, { x: 99.5, y: 33 }, 'pass', 0, '#facc15'));
      b.drawings.push(Ln('run', [{ x: 96, y: 28 }, { x: 100.5, y: 31 }]), Ln('run', [{ x: 95, y: 36 }, { x: 101, y: 35.5 }]), curve({ x: 93, y: 32 }, { x: 94, y: 38 }, { x: 99, y: 38 }));
      return b;
    },
  },
  {
    id: 'freekick', category: 'setpieces', name: () => T('Gjuajtje e lirë me mur', 'Free kick with wall'),
    build: () => {
      const b = newBoard('static', T('Gjuajtje e lirë', 'Free kick'), fieldOf({ view: 'third' }));
      b.objects.push(I('ball', 83, 27), P('home', 10, 81.5, 25.5), P('home', 7, 81.5, 28.5));
      for (let i = 0; i < 4; i++) b.objects.push(P('away', [4, 5, 6, 8][i], 92.2 + i * 0.25, 29.3 + i * 1.6));
      b.objects.push(P('away', 1, 104, 33, true));
      b.drawings.push(curve({ x: 83, y: 27 }, { x: 96, y: 23 }, { x: 105, y: 31 }, 'pass', 0, '#facc15'));
      return b;
    },
  },
  {
    id: 'counter', category: 'animations', name: () => T('Kundërsulm 4v3', 'Counter-attack 4v3'),
    build: () => {
      const b = newBoard('animated', T('Kundërsulm', 'Counter-attack'));
      const a = P('home', 8, 40, 30), w = P('home', 11, 44, 10), st = P('home', 9, 50, 36), rw = P('home', 7, 44, 58);
      const d1 = P('away', 4, 70, 30), d2 = P('away', 5, 70, 42), d3 = P('away', 6, 58, 34);
      const ball = I('ball', 41.2, 30.8);
      b.objects.push(a, w, st, rw, d1, d2, d3, P('away', 1, 103, 34, true), ball);
      const dr = Ln('dribble', [{ x: 40, y: 30 }, { x: 56, y: 26 }]);
      const r1 = Ln('run', [{ x: 44, y: 10 }, { x: 70, y: 12 }]);
      const r2 = Ln('run', [{ x: 50, y: 36 }, { x: 72, y: 36 }]);
      const r3 = Ln('run', [{ x: 44, y: 58 }, { x: 72, y: 54 }]);
      const p1 = Ln('pass', [{ x: 56.5, y: 26.6 }, { x: 72, y: 13 }], 1);
      const r4 = curve({ x: 72, y: 36 }, { x: 84, y: 38 }, { x: 94, y: 33 }, 'run', 1);
      const p2 = curve({ x: 72, y: 13 }, { x: 88, y: 16 }, { x: 93.5, y: 32.5 }, 'pass', 2, '#facc15');
      const s1 = Ln('double', [{ x: 94, y: 33 }, { x: 105, y: 31.5 }], 3, '#facc15');
      b.drawings.push(dr, r1, r2, r3, p1, r4, p2, s1);
      b.frames = [{},
        { [a.id]: { x: 56, y: 26, via: dr.id }, [ball.id]: { x: 56.5, y: 26.6, via: dr.id }, [w.id]: { x: 70, y: 12, via: r1.id }, [st.id]: { x: 72, y: 36, via: r2.id }, [rw.id]: { x: 72, y: 54, via: r3.id }, [d1.id]: { x: 78, y: 26 }, [d2.id]: { x: 80, y: 40 }, [d3.id]: { x: 62, y: 28 } },
        { [ball.id]: { x: 72, y: 13, via: p1.id }, [st.id]: { x: 94, y: 33, via: r4.id }, [d1.id]: { x: 82, y: 20 }, [d2.id]: { x: 88, y: 38 } },
        { [ball.id]: { x: 93.5, y: 32.5, via: p2.id } },
        { [ball.id]: { x: 105, y: 31.5, via: s1.id } }];
      b.notes = notes({ title: T('Kundërsulm 4v3', 'Counter-attack 4v3') });
      return b;
    },
  },
];

// ===================================================================
// Academy U-5 … U-19
// ===================================================================
type Ctx = { b: Board; L: number; W: number };
type NoteSpec = { d: [string, string]; o: [string, string]; c?: [string, string]; dur: string; pl: string; eq: [string, string] };

function academy(id: string, age: string, size: FieldSize, type: Board['type'], name: [string, string], field: Partial<FieldCfg>, n: NoteSpec, build: (c: Ctx) => void): TemplateDef {
  return {
    id, category: 'academy', age, name: () => `${age} · ${T(name[0], name[1])}`,
    build: () => {
      const b = newBoard(type, `${age} ${T(name[0], name[1])}`, fieldOf({ size, ...field }));
      b.age = age;
      const d = fieldDims(size);
      build({ b, L: d.L, W: d.W });
      b.notes = notes({
        title: `${age} – ${T(name[0], name[1])}`, description: T(n.d[0], n.d[1]), objectives: T(n.o[0], n.o[1]),
        coaching: n.c ? T(n.c[0], n.c[1]) : '', duration: n.dur, players: n.pl, equipment: T(n.eq[0], n.eq[1]),
      });
      return b;
    },
  };
}

function dribbleGates({ b, L, W }: Ctx, players: number, gates: number) {
  const w = Math.min(L * 0.8, 30), hh = Math.min(W * 0.8, 22), cx = L / 2, cy = W / 2;
  square(b, cx, cy, w, hh);
  const cols = ['#facc15', '#ef4444', '#2563eb', '#22c55e', '#ec4899', '#8b5cf6'];
  const rows = Math.ceil(gates / 3);
  for (let i = 0; i < gates; i++) {
    const gx = cx - w / 2 + w * ((i % 3) + 0.5) / 3 + (i % 2 ? 1.5 : -1.5);
    const gy = cy - hh / 2 + hh * (Math.floor(i / 3) + 0.5) / rows;
    b.objects.push(I('marker', gx, gy - 1, 'pyramid', cols[i % cols.length]), I('marker', gx, gy + 1, 'pyramid', cols[i % cols.length]));
  }
  for (let i = 0; i < players; i++) {
    const x = cx - w / 2 + 2 + ((i * 7.3) % (w - 4)), y = cy - hh / 2 + 2 + ((i * 5.1) % (hh - 4));
    b.objects.push(P(i % 2 ? 'away' : 'home', i + 2, x, y), I('ball', x + 0.9, y + 0.6, 'small'));
  }
}

function rondo({ b, L, W }: Ctx, att: number, def: number, side: number, cx = L / 2, cy = W / 2) {
  square(b, cx, cy, side, side, '#ff7a1a', '#38bdf8');
  for (let i = 0; i < att; i++) {
    let x: number, y: number;
    if (att === 4) { x = [cx, cx + side / 2, cx, cx - side / 2][i]; y = [cy - side / 2, cy, cy + side / 2, cy][i]; }
    else {
      const s = (i / att) * 4;
      if (s < 1) { x = cx - side / 2 + side * s; y = cy - side / 2; }
      else if (s < 2) { x = cx + side / 2; y = cy - side / 2 + side * (s - 1); }
      else if (s < 3) { x = cx + side / 2 - side * (s - 2); y = cy + side / 2; }
      else { x = cx - side / 2; y = cy + side / 2 - side * (s - 3); }
    }
    b.objects.push(P('home', [2, 4, 6, 8, 10, 7, 11, 3, 5][i] || i + 2, x, y));
  }
  for (let i = 0; i < def; i++) b.objects.push(P('away', [9, 10, 8][i] || i + 2, cx + (i - (def - 1) / 2) * 3, cy + (i % 2 ? 1.5 : -1.5)));
  const hs = b.objects.filter(o => o.kind === 'player' && o.team === 'home');
  b.objects.push(I('ball', hs[0].x + 0.8, hs[0].y + 0.8));
  if (hs.length > 2) b.drawings.push(Ln('pass', [{ x: hs[0].x, y: hs[0].y }, { x: hs[1].x, y: hs[1].y }], 0), Ln('pass', [{ x: hs[1].x, y: hs[1].y }, { x: hs[2].x, y: hs[2].y }], 0));
}

function finishing({ b, L, W }: Ctx, shooters: number) {
  const gx = L, gy = W / 2;
  b.objects.push(P('away', 1, gx - 1, gy, true));
  const sx = L - Math.min(18, L * 0.4);
  for (let i = 0; i < shooters; i++) {
    const y = gy + (i - (shooters - 1) / 2) * 6;
    b.objects.push(P('home', 7 + i, sx - i * 1.2, y), I('ball', sx - i * 1.2 + 1, y + 0.8), I('cone', sx + 3, y, 'small', '#facc15'));
    b.drawings.push(Ln('dribble', [{ x: sx - i * 1.2, y }, { x: sx + 6, y: y - (y - gy) * 0.4 }]));
    b.drawings.push(Ln('double', [{ x: sx + 6.5, y: y - (y - gy) * 0.4 }, { x: gx, y: gy + (i % 2 ? 1.5 : -1.5) }], 0, '#facc15'));
  }
  b.objects.push(I('ballbag', sx - 6, gy));
}

function ssg({ b }: Ctx, home: string, away: string) {
  withFormation(b, 'home', home); withFormation(b, 'away', away);
  const d = fieldDims(b.field.size);
  b.objects.push(I('ball', d.L / 2, d.W / 2));
}

function agility({ b, L, W }: Ctx, withBall: boolean) {
  const y = W / 2, x0 = Math.max(4, L * 0.18);
  b.objects.push(I('ladder', x0 + 2.5, y - 4, 'long', '#facc15'));
  [0, 1, 2].forEach(i => b.objects.push(I('hurdle', x0 + 8 + i * 1.6, y - 4, 'low', '#ef4444')));
  [0, 1, 2, 3, 4].forEach(i => b.objects.push(I('pole', x0 + 14 + i * 2, y - 4 + (i % 2 ? 1 : -1), 'slalom', '#facc15')));
  [0, 1, 2, 3].forEach(i => b.objects.push(I('ring', x0 + 5 + i * 1.6, y + 4 + (i % 2 ? 0.8 : -0.8), 'flat', '#22d3ee', 0, 0.8)));
  [0, 1].forEach(i => b.objects.push(I('hurdle', x0 + 13 + i * 2.2, y + 4, 'mid', '#2563eb')));
  b.objects.push(I('mannequin', x0 + 20, y + 4, 'single', '#2563eb'));
  b.objects.push(P('home', 7, x0 - 3, y - 4), P('home', 8, x0 - 3, y + 4));
  if (withBall) b.objects.push(I('ball', x0 + 17, y + 4), I('goal', Math.min(L - 1, x0 + 26), y + 4, 'mini'));
  b.drawings.push(Ln('run', [{ x: x0 - 2, y: y - 4 }, { x: x0 + 0.5, y: y - 4 }]), Ln('run', [{ x: x0 - 2, y: y + 4 }, { x: x0 + 3, y: y + 4 }]));
}

function oneVone({ b, L, W }: Ctx, attackers: number, defenders: number, goals: 'mini' | 'full') {
  const cw = Math.min(W * 0.5, 14), cx = L * 0.6, x0 = cx - Math.min(9, L * 0.2), x1 = cx + Math.min(9, L * 0.2);
  b.drawings.push(Z(x0, W / 2 - cw / 2, x1, W / 2 + cw / 2, '#a3e635'));
  [[x0, -1], [x0, 1], [x1, -1], [x1, 1]].forEach(([x, s]) => b.objects.push(I('marker', x, W / 2 + s * cw / 2, 'disc', '#facc15')));
  if (goals === 'mini') { b.objects.push(I('goal', x1 + 1.5, W / 2 - cw / 4, 'mini'), I('goal', x1 + 1.5, W / 2 + cw / 4, 'mini')); }
  else { b.objects.push(P('away', 1, L - 1, W / 2, true)); }
  for (let i = 0; i < attackers; i++) b.objects.push(P('home', 9 + i, x0 - 1, W / 2 + (i - (attackers - 1) / 2) * 4));
  for (let i = 0; i < defenders; i++) b.objects.push(P('away', 4 + i, cx + 2, W / 2 + (i - (defenders - 1) / 2) * 3));
  b.objects.push(I('ball', x0 + 0.2, W / 2 + (attackers > 1 ? -1.2 : 0.8)));
  b.drawings.push(Ln('dribble', [{ x: x0 - 1, y: W / 2 + (attackers > 1 ? -2 : 0) }, { x: cx - 1, y: W / 2 - 2 }]));
}

function possessionZones({ b, L, W }: Ctx, n: number, jokers: number) {
  const x0 = L * 0.55, x1 = L * 0.95, y0 = W * 0.18, y1 = W * 0.82;
  b.drawings.push(Z(x0, y0, x1, y1, '#a3e635'));
  b.drawings.push(Z(x0 + (x1 - x0) / 3, y0, x0 + (x1 - x0) * 2 / 3, y1, '#facc15'));
  [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y]) => b.objects.push(I('cone', x, y, 'tall')));
  for (let i = 0; i < n; i++) {
    b.objects.push(P('home', 2 + i, x0 + 3 + ((i * 6.7) % (x1 - x0 - 6)), y0 + 3 + ((i * 9.3) % (y1 - y0 - 6))));
    b.objects.push(P('away', 2 + i, x0 + 5 + ((i * 7.9) % (x1 - x0 - 8)), y0 + 5 + ((i * 6.1) % (y1 - y0 - 8))));
  }
  for (let j = 0; j < jokers; j++) b.objects.push(I('neutral', j % 2 ? x1 : x0, (y0 + y1) / 2 + (j > 1 ? 6 : 0)));
  b.objects.push(I('ball', x0 + 3.8, y0 + 3.8));
}

function crossing({ b, L, W }: Ctx) {
  b.objects.push(P('away', 1, L - 1, W / 2, true));
  const wx = L - 25, wy = 4;
  const w = P('home', 7, wx, wy), s1 = P('home', 9, L - 22, W / 2 - 4), s2 = P('home', 10, L - 24, W / 2 + 6);
  const ball = I('ball', wx + 1, wy + 0.8);
  b.objects.push(w, s1, s2, ball, I('pole', L - 15, wy + 2, 'flag', '#ef4444'), I('cone', L - 9, wy + 1, 'tall'));
  b.objects.push(I('mannequin', L - 8, W / 2 - 2, 'single', '#facc15'), I('mannequin', L - 8, W / 2 + 3, 'single', '#facc15'));
  const d = Ln('dribble', [{ x: wx, y: wy }, { x: L - 9, y: wy + 2 }]);
  const c = curve({ x: L - 8.5, y: wy + 2.5 }, { x: L - 3, y: W / 2 - 8 }, { x: L - 6, y: W / 2 - 1 }, 'pass', 1, '#facc15');
  const r1 = curve({ x: L - 22, y: W / 2 - 4 }, { x: L - 12, y: W / 2 - 8 }, { x: L - 6, y: W / 2 - 1 }, 'run', 0);
  const r2 = Ln('run', [{ x: L - 24, y: W / 2 + 6 }, { x: L - 11, y: W / 2 + 4 }]);
  b.drawings.push(d, c, r1, r2);
  if (b.type === 'animated') b.frames = [{}, { [w.id]: { x: L - 9, y: wy + 2, via: d.id }, [ball.id]: { x: L - 8.5, y: wy + 2.5, via: d.id }, [s1.id]: { x: L - 6, y: W / 2 - 1, via: r1.id }, [s2.id]: { x: L - 11, y: W / 2 + 4, via: r2.id } }, { [ball.id]: { x: L - 6, y: W / 2 - 1, via: c.id } }];
}

function buildUp({ b }: Ctx) {
  withFormation(b, 'home', '4-3-3');
  const g = (n: number) => b.objects.find(o => o.kind === 'player' && o.team === 'home' && o.num === n)!;
  const gk = g(1), cb = g(4), dm = g(6), lb = g(3);
  [[30, 24], [30, 44], [24, 34]].forEach(([x, y], i) => b.objects.push(P('away', [9, 10, 8][i], x, y)));
  const ball = I('ball', gk.x + 1.5, gk.y); b.objects.push(ball);
  const p1 = Ln('pass', [{ x: ball.x, y: ball.y }, { x: cb.x, y: cb.y + 1 }], 0);
  const m2 = Ln('run', [{ x: dm.x, y: dm.y }, { x: dm.x - 2, y: dm.y - 3 }], 0);
  const p2 = Ln('pass', [{ x: cb.x, y: cb.y + 1 }, { x: dm.x - 2, y: dm.y - 2 }], 1);
  const m3 = Ln('run', [{ x: lb.x, y: lb.y }, { x: lb.x + 12, y: lb.y - 1 }], 1);
  const p3 = Ln('pass', [{ x: dm.x - 2, y: dm.y - 2 }, { x: lb.x + 12, y: lb.y }], 2);
  b.drawings.push(p1, p2, m2, p3, m3);
  b.frames = [{},
    { [ball.id]: { x: cb.x, y: cb.y + 1, via: p1.id }, [dm.id]: { x: dm.x - 2, y: dm.y - 3, via: m2.id } },
    { [ball.id]: { x: dm.x - 2, y: dm.y - 2, via: p2.id }, [lb.id]: { x: lb.x + 12, y: lb.y - 1, via: m3.id } },
    { [ball.id]: { x: lb.x + 12, y: lb.y, via: p3.id } }];
}

function passingY({ b, L, W }: Ctx) {
  const cx = L * 0.62, cy = W / 2;
  const pts = [{ x: cx - 12, y: cy }, { x: cx - 4, y: cy }, { x: cx + 4, y: cy - 6 }, { x: cx + 4, y: cy + 6 }];
  pts.forEach(p => b.objects.push(I('marker', p.x, p.y, 'disc', '#facc15')));
  b.objects.push(P('home', 2, pts[0].x - 1, pts[0].y), P('home', 6, pts[1].x, pts[1].y), P('home', 8, pts[2].x, pts[2].y), P('home', 10, pts[3].x, pts[3].y));
  b.objects.push(I('ball', pts[0].x, pts[0].y + 0.9), P('away', 1, L - 1, cy, true));
  b.drawings.push(Ln('pass', [pts[0], pts[1]]), Ln('pass', [pts[1], { x: pts[0].x + 2, y: cy + 0.5 }]), Ln('pass', [{ x: pts[0].x + 2, y: cy }, pts[2]]), Ln('double', [pts[2], { x: L, y: cy - 1.5 }], 0, '#facc15'));
}

function cornerDefence({ b, L, W }: Ctx) {
  b.objects.push(I('ball', L - 0.6, 0.8), P('away', 7, L + 0.5, 0.5));
  b.objects.push(P('home', 1, L - 1, W / 2, true));
  [[L - 1.5, W / 2 - 3.6], [L - 1.5, W / 2 + 3.6], [L - 5.5, W / 2 - 4], [L - 5.5, W / 2], [L - 5.5, W / 2 + 4], [L - 11, W / 2 - 5], [L - 11, W / 2], [L - 11, W / 2 + 5], [L - 18, W / 2 - 6], [L - 18, W / 2 + 4]].forEach(([x, y], i) => b.objects.push(P('home', [2, 3, 4, 5, 6, 8, 9, 10, 7, 11][i], x, y)));
  [[L - 8, W / 2 - 2], [L - 9, W / 2 + 3], [L - 13, W / 2 - 1], [L - 14, W / 2 + 6], [L - 16, W / 2 - 7]].forEach(([x, y], i) => b.objects.push(P('away', [4, 5, 9, 10, 8][i], x, y)));
  b.drawings.push(Z(L - 6, W / 2 - 9, L, W / 2 + 9, '#ef4444'), Tx(T('Zona', 'Zonal'), L - 3, W / 2 - 11, 10));
}

const ACADEMY: TemplateDef[] = [
  // ---------------- U-5 (3v3) ----------------
  academy('u5-hoops', 'U-5', '3', 'static', ['Lojë me rrathë', 'Hoop game'], { lines: 'outline' },
    { d: ['Fëmijët vrapojnë me top dhe ndalojnë topin brenda rrathëve me ngjyra kur trajneri thërret ngjyrën.', 'Children dribble and stop the ball inside the coloured hoop the coach calls.'], o: ['Koordinim, kontroll i topit, reagim.', 'Coordination, ball control, reaction.'], dur: '10 min', pl: '6–8', eq: ['6 rrathë, 1 top për lojtar', '6 hoops, 1 ball each'] },
    c => { ['#ef4444', '#2563eb', '#facc15', '#22c55e', '#ec4899', '#22d3ee'].forEach((col, i) => c.b.objects.push(I('ring', 4 + (i % 3) * 7, 4 + Math.floor(i / 3) * 8, 'hoop', col))); for (let i = 0; i < 5; i++) { const x = 3 + i * 3.8, y = i % 2 ? 6 : 10; c.b.objects.push(P(i % 2 ? 'away' : 'home', i + 2, x, y), I('ball', x + 0.8, y + 0.6, 'small')); } c.b.objects.push(I('coach', 11, 15)); }),
  academy('u5-gates', 'U-5', '3', 'static', ['Dribling nëpër portëza', 'Dribble through gates'], { lines: 'outline' },
    { d: ['Çdo fëmijë ka një top dhe kalon sa më shumë portëza me ngjyra në 60 sekonda.', 'Each child has a ball and dribbles through as many coloured gates as possible in 60 seconds.'], o: ['Dribling me të dyja këmbët, ndryshim drejtimi.', 'Dribbling with both feet, changing direction.'], dur: '8 min', pl: '6', eq: ['12 piramida, 6 topa', '12 pyramids, 6 balls'] },
    c => dribbleGates(c, 6, 6)),
  academy('u5-1v1', 'U-5', '3', 'static', ['1v1 te konet', '1v1 to the cones'], { lines: 'outline' },
    { d: ['Dy fëmijë garojnë: kush e çon topin i pari mes dy koneve fiton pikën.', 'Two children race: whoever dribbles the ball between the two cones first wins.'], o: ['Guxim në 1v1, shpejtësi me top.', 'Courage in 1v1, speed with the ball.'], dur: '8 min', pl: '4–8', eq: ['4 kone, topa', '4 cones, balls'] },
    c => { c.b.objects.push(I('cone', 20, 5, 'tall', '#ef4444'), I('cone', 20, 11, 'tall', '#ef4444'), I('cone', 2, 5, 'tall', '#2563eb'), I('cone', 2, 11, 'tall', '#2563eb'), P('home', 7, 8, 8), P('away', 9, 14, 8), I('ball', 11, 8)); c.b.drawings.push(Ln('dribble', [{ x: 11, y: 8 }, { x: 19, y: 8 }])); }),
  academy('u5-treasure', 'U-5', '3', 'static', ['Gjueti thesari', 'Treasure hunt'], { lines: 'outline' },
    { d: ['Topat janë në mes; çdo ekip i çon me dribling në "shtëpinë" e vet (katrori me kone).', 'Balls are in the middle; each team dribbles them into its "house" (cone square).'], o: ['Kontroll i topit, lojë në grup.', 'Ball control, playing together.'], dur: '10 min', pl: '6', eq: ['8 kone, 8 topa', '8 cones, 8 balls'] },
    c => { square(c.b, 4, 8, 5, 5, '#2563eb', '#2563eb'); square(c.b, 18, 8, 5, 5, '#ef4444', '#ef4444'); for (let i = 0; i < 6; i++) c.b.objects.push(I('ball', 9.5 + (i % 3) * 1.5, 6.5 + Math.floor(i / 3) * 3, i % 2 ? 'color' : 'classic', '#facc15')); [6, 7, 8].forEach((n, i) => c.b.objects.push(P('home', n, 6.5, 4 + i * 4))); [6, 7, 8].forEach((n, i) => c.b.objects.push(P('away', n, 15.5, 4 + i * 4))); }),
  academy('u5-3v3', 'U-5', '3', 'static', ['Lojë 3v3', '3v3 game'], { lines: 'full', goals: true },
    { d: ['Lojë 3v3 pa portier në fushë të vogël.', '3v3 game without goalkeepers on a small pitch.'], o: ['Kënaqësi në lojë, shumë prekje.', 'Fun, many touches.'], dur: '2 x 6 min', pl: '6', eq: ['2 porta të vogla, 1 top, bibs', '2 mini goals, 1 ball, bibs'] },
    c => ssg(c, '1-2', '2-1')),
  // ---------------- U-7 (4v4) ----------------
  academy('u7-gates', 'U-7', '4', 'static', ['Portëza me ngjyra', 'Coloured gates'], { lines: 'outline' },
    { d: ['Dribling i lirë; trajneri thërret ngjyrën dhe lojtarët kalojnë portëzën e asaj ngjyre.', 'Free dribbling; the coach calls a colour and players dribble through that gate.'], o: ['Koka lart, ndryshim drejtimi.', 'Head up, change of direction.'], dur: '10 min', pl: '8', eq: ['12 piramida, 8 topa', '12 pyramids, 8 balls'] },
    c => dribbleGates(c, 8, 6)),
  academy('u7-agility', 'U-7', '4', 'static', ['Qark koordinimi', 'Coordination circuit'], { lines: 'none' },
    { d: ['Shkallë → pengesa të ulëta → slalom me shtylla → rrathë; përfundim me gjuajtje në portën e vogël.', 'Ladder → low hurdles → slalom poles → rings; finish with a shot at the mini goal.'], o: ['Koordinim, ekuilibër, ritëm.', 'Coordination, balance, rhythm.'], dur: '12 min', pl: '8–10', eq: ['shkallë, 3 pengesa, 5 shtylla, 4 rrathë, portë e vogël', 'ladder, 3 hurdles, 5 poles, 4 rings, mini goal'] },
    c => agility(c, true)),
  academy('u7-1v1', 'U-7', '4', 'static', ['1v1 në porta të vogla', '1v1 to mini goals'], { lines: 'outline' },
    { d: ['Sulmuesi përpiqet të shënojë në njërën nga dy portat e vogla.', 'The attacker tries to score in one of two mini goals.'], o: ['Finta, mbrojtja e topit.', 'Feints, shielding the ball.'], dur: '10 min', pl: '6–8', eq: ['2 porta të vogla, 4 disqe', '2 mini goals, 4 discs'] },
    c => oneVone(c, 1, 1, 'mini')),
  academy('u7-passgates', 'U-7', '4', 'static', ['Pasime nëpër portëza', 'Passing through gates'], { lines: 'outline' },
    { d: ['Në çifte: pasim nëpër portëza të ndryshme, pikë për çdo portëz.', 'In pairs: pass through different gates, a point for each gate.'], o: ['Pasimi me pjesën e brendshme, komunikimi.', 'Inside-foot pass, communication.'], dur: '8 min', pl: '8', eq: ['12 piramida, 4 topa', '12 pyramids, 4 balls'] },
    c => { dribbleGates(c, 0, 6); [[5, 5, 10, 6], [5, 15, 11, 14], [17, 9, 24, 11]].forEach(([x1, y1, x2, y2], i) => { c.b.objects.push(P('home', 2 + i * 2, x1, y1), P('home', 3 + i * 2, x2, y2), I('ball', x1 + 0.8, y1 + 0.6, 'small')); c.b.drawings.push(Ln('pass', [{ x: x1, y: y1 }, { x: x2, y: y2 }])); }); }),
  academy('u7-4v4', 'U-7', '4', 'static', ['Lojë 4v4', '4v4 game'], { lines: 'full' },
    { d: ['Lojë 4v4 (me portier) në fushë 30x20 m.', '4v4 game (with goalkeepers) on a 30x20 m pitch.'], o: ['Lojë, vendimmarrje e thjeshtë.', 'Play, simple decision making.'], dur: '3 x 6 min', pl: '8', eq: ['2 porta, 1 top, bibs', '2 goals, 1 ball, bibs'] },
    c => ssg(c, '1-2', '2-1')),
  // ---------------- U-9 (5v5) ----------------
  academy('u9-rondo', 'U-9', '5', 'static', ['Rondo 3v1', 'Rondo 3v1'], { lines: 'outline' },
    { d: ['3 lojtarë mbajnë topin kundër 1 në katror 8x8 m.', '3 players keep the ball against 1 in an 8x8 m square.'], o: ['Pozicioni i trupit, pasim i saktë.', 'Body position, accurate passing.'], c: ['Hap trupin, kërko vijën e pasimit.', 'Open your body, find the passing line.'], dur: '10 min', pl: '4–8', eq: ['4 kone, topa', '4 cones, balls'] },
    c => rondo(c, 3, 1, 8)),
  academy('u9-diamond', 'U-9', '5', 'static', ['Pasime në romb', 'Diamond passing'], { lines: 'outline' },
    { d: ['Pasim dhe ndjek pasimin rreth rombit me 4 disqe.', 'Pass and follow the pass around a diamond of 4 discs.'], o: ['Pritja e topit me këmbën larg, pasim i fortë.', 'Receive on the back foot, firm passing.'], dur: '10 min', pl: '6–8', eq: ['4 disqe, 2 topa', '4 discs, 2 balls'] },
    c => { const cx = c.L / 2, cy = c.W / 2, r = 7; const pts = [{ x: cx - r, y: cy }, { x: cx, y: cy - r }, { x: cx + r, y: cy }, { x: cx, y: cy + r }]; pts.forEach((p, i) => { c.b.objects.push(I('marker', p.x, p.y, 'disc', '#facc15'), P('home', 2 + i, p.x, p.y)); }); c.b.objects.push(P('home', 6, pts[0].x - 1.5, pts[0].y), I('ball', pts[0].x + 0.8, pts[0].y + 0.7)); for (let i = 0; i < 4; i++) c.b.drawings.push(Ln('pass', [pts[i], pts[(i + 1) % 4]])); }),
  academy('u9-2v1', 'U-9', '5', 'static', ['2v1 në korridor', '2v1 in a channel'], { lines: 'outline' },
    { d: ['Dy sulmues kundër një mbrojtësi në korridor; përfundim në portë me portier.', 'Two attackers against one defender in a channel; finish on goal with a goalkeeper.'], o: ['Kur të pasosh e kur të driblosh.', 'When to pass and when to dribble.'], dur: '12 min', pl: '8', eq: ['4 disqe, portë, topa', '4 discs, goal, balls'] },
    c => oneVone(c, 2, 1, 'full')),
  academy('u9-finishing', 'U-9', '5', 'static', ['Dribling dhe gjuajtje', 'Dribble and shoot'], { lines: 'full' },
    { d: ['Dribling rreth konit dhe gjuajtje në portë nga dy anë.', 'Dribble round the cone and shoot from both sides.'], o: ['Gjuajtje me qafën e këmbës.', 'Shooting with the laces.'], dur: '12 min', pl: '8', eq: ['2 kone, topa, thes topash', '2 cones, balls, ball bag'] },
    c => finishing(c, 2)),
  academy('u9-5v5', 'U-9', '5', 'static', ['Lojë 5v5', '5v5 game'], { lines: 'full' },
    { d: ['Lojë 5v5 me portier.', '5v5 game with goalkeepers.'], o: ['Ruajtja e formës 2-2, ndërtim nga portieri.', 'Keep the 2-2 shape, build from the keeper.'], dur: '3 x 8 min', pl: '10', eq: ['2 porta, top, bibs', '2 goals, ball, bibs'] },
    c => ssg(c, '2-2', '1-2-1')),
  // ---------------- U-11 (7v7) ----------------
  academy('u11-rondo', 'U-11', '7', 'static', ['Rondo 4v2', 'Rondo 4v2'], { lines: 'training', view: 'half' },
    { d: ['4 lojtarë kundër 2 në katror 12x12 m, maksimumi 2 prekje.', '4 v 2 in a 12x12 m square, max 2 touches.'], o: ['Pasime të shpejta, presing pas humbjes.', 'Quick passing, counter-press.'], dur: '4 x 3 min', pl: '6', eq: ['4 kone, topa', '4 cones, balls'] },
    c => rondo(c, 4, 2, 12, c.L * 0.75, c.W / 2)),
  academy('u11-y', 'U-11', '7', 'static', ['Pasime Y me gjuajtje', 'Y-passing with shot'], { lines: 'full' },
    { d: ['Model pasimesh në formë Y që përfundon me gjuajtje në portë.', 'Y-shaped passing pattern ending with a shot on goal.'], o: ['Kombinim një-dy, saktësi.', 'One-two combination, accuracy.'], dur: '12 min', pl: '8', eq: ['4 disqe, topa, portë', '4 discs, balls, goal'] },
    c => passingY(c)),
  academy('u11-agility', 'U-11', '7', 'static', ['Qark teknik me top', 'Technical circuit with ball'], { lines: 'none' },
    { d: ['Shkallë, pengesa, slalom me top dhe përfundim në portë të vogël.', 'Ladder, hurdles, slalom with the ball and finish in a mini goal.'], o: ['Këmbë të shpejta dhe kontroll i topit.', 'Fast feet and ball control.'], dur: '12 min', pl: '8–10', eq: ['shkallë, 5 pengesa, 5 shtylla, rrathë, manekin, portë e vogël', 'ladder, 5 hurdles, 5 poles, rings, mannequin, mini goal'] },
    c => agility(c, true)),
  academy('u11-2v1', 'U-11', '7', 'static', ['2v1 + portier', '2v1 + goalkeeper'], { lines: 'full' },
    { d: ['2v1 në korridor qendror me përfundim.', '2v1 in a central channel with a finish.'], o: ['Tërhiq mbrojtësin, paso në kohën e duhur.', 'Commit the defender, pass at the right time.'], dur: '12 min', pl: '7–9', eq: ['4 disqe, topa, portë', '4 discs, balls, goal'] },
    c => oneVone(c, 2, 1, 'full')),
  academy('u11-7v7', 'U-11', '7', 'static', ['Lojë 7v7 (2-3-1)', '7v7 game (2-3-1)'], { lines: 'full' },
    { d: ['Lojë 7v7: 2-3-1 kundër 3-2-1.', '7v7 game: 2-3-1 v 3-2-1.'], o: ['Gjerësia dhe thellësia në lojë.', 'Width and depth in play.'], dur: '2 x 15 min', pl: '14', eq: ['2 porta, top, bibs', '2 goals, ball, bibs'] },
    c => ssg(c, '2-3-1', '3-2-1')),
  // ---------------- U-13 (9v9) ----------------
  academy('u13-rondo', 'U-13', '9', 'static', ['Rondo 5v2', 'Rondo 5v2'], { lines: 'training', view: 'half' },
    { d: ['5 kundër 2 në katror 14x14 m; 10 pasime = 1 pikë.', '5 v 2 in a 14x14 m square; 10 passes = 1 point.'], o: ['Lëvizje pa top, linja pasimi.', 'Movement off the ball, passing lanes.'], dur: '4 x 3 min', pl: '7', eq: ['4 kone, topa', '4 cones, balls'] },
    c => rondo(c, 5, 2, 14, c.L * 0.75, c.W / 2)),
  academy('u13-possession', 'U-13', '9', 'static', ['Posedim 4v4 + 2', 'Possession 4v4 + 2'], { lines: 'training' },
    { d: ['Posedim 4v4 me 2 jokerë anësorë; topi duhet të kalojë zonën e mesme.', '4v4 possession with 2 side jokers; the ball must pass through the middle zone.'], o: ['Lojë mes linjave, ndryshim i krahut.', 'Play between lines, switching play.'], dur: '4 x 4 min', pl: '10', eq: ['4 kone, bibs, topa', '4 cones, bibs, balls'] },
    c => possessionZones(c, 4, 2)),
  academy('u13-crossing', 'U-13', '9', 'animated', ['Krosim dhe përfundim', 'Crossing and finishing'], { lines: 'full', view: 'half' },
    { d: ['Krahu driblon dhe kroson; dy sulmues sulmojnë shtyllën e parë dhe të dytë.', 'Winger dribbles and crosses; two strikers attack the near and far post.'], o: ['Koha e vrapimit në zonë.', 'Timing of runs into the box.'], dur: '15 min', pl: '8–10', eq: ['2 manekinë, 1 shtyllë me flamur, kon, topa', '2 mannequins, 1 flag pole, cone, balls'] },
    c => crossing(c)),
  academy('u13-1v1def', 'U-13', '9', 'static', ['Mbrojtja 1v1', '1v1 defending'], { lines: 'full', view: 'half' },
    { d: ['Mbrojtësi del në presion dhe e drejton sulmuesin nga krahu.', 'The defender presses and shows the attacker outside.'], o: ['Afrimi, pozicioni anësor, durimi.', 'Approach, side-on stance, patience.'], dur: '12 min', pl: '8', eq: ['4 disqe, topa, portë', '4 discs, balls, goal'] },
    c => oneVone(c, 1, 1, 'full')),
  academy('u13-9v9', 'U-13', '9', 'static', ['Lojë 9v9 (3-3-2)', '9v9 game (3-3-2)'], { lines: 'full' },
    { d: ['Lojë 9v9: 3-3-2 kundër 3-2-3.', '9v9 game: 3-3-2 v 3-2-3.'], o: ['Ndërtimi nga mbrapa, linjat e lojës.', 'Building from the back, lines of play.'], dur: '2 x 20 min', pl: '18', eq: ['2 porta, top, bibs', '2 goals, ball, bibs'] },
    c => ssg(c, '3-3-2', '3-2-3')),
  // ---------------- U-15 (11v11) ----------------
  academy('u15-rondo', 'U-15', '11', 'static', ['Rondo pozicional 6v3', 'Positional rondo 6v3'], { lines: 'training', view: 'half' },
    { d: ['6 kundër 3 në zonë 18x18 m me një lojtar në mes.', '6 v 3 in an 18x18 m area with one player in the centre.'], o: ['Lojtari i tretë, pasimi vertikal.', 'Third man, vertical pass.'], dur: '4 x 4 min', pl: '9', eq: ['4 kone, topa, bibs', '4 cones, balls, bibs'] },
    c => { rondo(c, 5, 3, 18, c.L * 0.75, c.W / 2); c.b.objects.push(P('home', 8, c.L * 0.75, c.W / 2 + 4)); }),
  academy('u15-buildup', 'U-15', '11', 'animated', ['Ndërtim nga mbrapa', 'Build-up from the back'], { lines: 'positional' },
    { d: ['Portieri → mbrojtësi qendror → mesfushori (6) → mbrojtësi anësor që ngjitet.', 'Keeper → centre-back → holding mid (6) → advancing full-back.'], o: ['Kalimi i linjës së parë të presingut.', 'Beating the first pressing line.'], dur: '15 min', pl: '11 + 3', eq: ['topa, bibs', 'balls, bibs'] },
    c => buildUp(c)),
  academy('u15-press', 'U-15', '11', 'static', ['Presing 6v6 + portier', 'Pressing 6v6 + goalkeeper'], { lines: 'thirds', view: 'half' },
    { d: ['Ekipi pa top preson në 1/3 e fundit; topi i fituar → gjuajtje brenda 6 sekondave.', 'The team without the ball presses in the final third; ball won → shot within 6 seconds.'], o: ['Presing kolektiv, kurthe.', 'Collective press, pressing traps.'], dur: '4 x 5 min', pl: '13', eq: ['portë, bibs, topa, 4 kone', 'goal, bibs, balls, 4 cones'] },
    c => { possessionZones(c, 6, 0); c.b.objects.push(P('away', 1, c.L - 1, c.W / 2, true)); }),
  academy('u15-combo', 'U-15', '11', 'static', ['Kombinim dhe gjuajtje', 'Combination and finishing'], { lines: 'full', view: 'half' },
    { d: ['Pasim te sulmuesi, kthim, pasim në thellësi dhe përfundim.', 'Pass into the striker, lay-off, through ball and finish.'], o: ['Kombinimi i lojtarit të tretë, përfundim me prekje të parë.', 'Third-man combination, first-time finish.'], dur: '15 min', pl: '8–10', eq: ['disqe, topa, portë', 'discs, balls, goal'] },
    c => passingY(c)),
  academy('u15-11v11', 'U-15', '11', 'static', ['Lojë 11v11 (4-3-3)', '11v11 game (4-3-3)'], { lines: 'full' },
    { d: ['4-3-3 kundër 4-4-2.', '4-3-3 v 4-4-2.'], o: ['Organizimi në fazat e lojës.', 'Organisation in the phases of play.'], dur: '2 x 25 min', pl: '22', eq: ['top, bibs', 'ball, bibs'] },
    c => ssg(c, '4-3-3', '4-4-2')),
  // ---------------- U-17 ----------------
  academy('u17-possession', 'U-17', '11', 'static', ['Posedim 7v7 + 3', 'Possession 7v7 + 3'], { lines: 'thirds' },
    { d: ['Posedim në 3 zona me 3 jokerë; pikë kur topi kalon nga një zonë anësore në tjetrën.', 'Possession in 3 zones with 3 jokers; point when the ball goes from one end zone to the other.'], o: ['Ndryshimi i krahut, lojë pozicionale.', 'Switching play, positional play.'], dur: '4 x 5 min', pl: '17', eq: ['4 kone, bibs, topa', '4 cones, bibs, balls'] },
    c => possessionZones(c, 7, 3)),
  academy('u17-transition', 'U-17', '11', 'static', ['Kalim 4v4 + 4', 'Transition 4v4 + 4'], { lines: 'training' },
    { d: ['Dy skuadra 4v4 në qendër dhe katër jokerë; kur fitohet topi, sulm i shpejtë drejt portës.', 'Two teams 4v4 in the centre with four jokers; when the ball is won, fast attack on goal.'], o: ['Reagimi pas humbjes dhe fitimit të topit.', 'Reaction after losing and winning the ball.'], dur: '4 x 4 min', pl: '14', eq: ['2 porta, kone, bibs, topa', '2 goals, cones, bibs, balls'] },
    c => { possessionZones(c, 4, 4); c.b.objects.push(P('away', 1, c.L - 1, c.W / 2, true)); }),
  academy('u17-crossing', 'U-17', '11', 'animated', ['Krosime me sulm në zonë', 'Crosses and box attack'], { lines: 'full', view: 'half' },
    { d: ['Krahu kroson pas driblingut; sulmuesit kryqëzojnë vrapimet.', 'Winger crosses after the dribble; strikers cross their runs.'], o: ['Sulmi i shtyllës së parë dhe të dytë.', 'Attacking near and far post.'], dur: '15 min', pl: '8–10', eq: ['2 manekinë, shtyllë, kon, topa', '2 mannequins, pole, cone, balls'] },
    c => crossing(c)),
  academy('u17-counter', 'U-17', '11', 'static', ['Kundërsulm 3v2', 'Counter-attack 3v2'], { lines: 'thirds', view: 'half' },
    { d: ['Pas fitimit të topit, 3 sulmues sulmojnë 2 mbrojtës + portier.', 'After winning the ball 3 attackers attack 2 defenders + keeper.'], o: ['Vrapimet në thellësi, vendimmarrje e shpejtë.', 'Runs in behind, quick decisions.'], dur: '12 min', pl: '9', eq: ['portë, topa, bibs', 'goal, balls, bibs'] },
    c => oneVone(c, 3, 2, 'full')),
  academy('u17-corner', 'U-17', '11', 'static', ['Mbrojtja e kornerit (zonë)', 'Corner defence (zonal)'], { lines: 'full', view: 'third' },
    { d: ['Mbrojtje zonale me 6 lojtarë + 2 në shtylla + 2 për topat e dytë.', 'Zonal marking with 6 players + 2 on the posts + 2 for second balls.'], o: ['Sulmo topin, mos prit.', 'Attack the ball, do not wait.'], dur: '10 min', pl: '16', eq: ['topa, bibs', 'balls, bibs'] },
    c => cornerDefence(c)),
  // ---------------- U-19 ----------------
  academy('u19-press', 'U-19', '11', 'animated', ['Presing i lartë 4-3-3', 'High press 4-3-3'], { lines: 'full' },
    { d: ['Presing i organizuar ndaj ndërtimit të kundërshtarit; sulmuesi mbyll nga brenda.', 'Organised press against the opponent build-up; striker curves the press.'], o: ['Kurthi në krah, mbyllja e linjave.', 'Wide pressing trap, closing lanes.'], dur: '20 min', pl: '22', eq: ['topa, bibs', 'balls, bibs'] },
    c => { const t = GENERAL.find(x => x.id === 'high-press')!.build(); c.b.objects = t.objects; c.b.drawings = t.drawings; c.b.frames = t.frames; }),
  academy('u19-rondo', 'U-19', '11', 'static', ['Rondo 8v3', 'Rondo 8v3'], { lines: 'training', view: 'half' },
    { d: ['8 kundër 3 në zonë 22x22 m, 2 prekje.', '8 v 3 in a 22x22 m area, 2 touches.'], o: ['Ritëm i lartë, presing i menjëhershëm pas humbjes.', 'High tempo, immediate counter-press.'], dur: '5 x 3 min', pl: '11', eq: ['4 kone, topa, bibs', '4 cones, balls, bibs'] },
    c => rondo(c, 8, 3, 22, c.L * 0.75, c.W / 2)),
  academy('u19-finishing', 'U-19', '11', 'static', ['Përfundim nën presion', 'Finishing under pressure'], { lines: 'full', view: 'half' },
    { d: ['Sulmuesi merr topin me shpinë nga porta, kthehet dhe gjuan me mbrojtësin pas.', 'Striker receives with his back to goal, turns and shoots with a defender behind.'], o: ['Prekja e parë, gjuajtje e shpejtë.', 'First touch, quick finish.'], dur: '15 min', pl: '8', eq: ['portë, topa, mur manekinësh', 'goal, balls, mannequin wall'] },
    c => { finishing(c, 3); c.b.objects.push(I('mannequin', c.L - 20, c.W / 2, 'wall3', '#ef4444')); }),
  academy('u19-freekick', 'U-19', '11', 'static', ['Gjuajtje e lirë', 'Direct free kick'], { lines: 'full', view: 'third' },
    { d: ['Variantet e gjuajtjes së lirë: direkt ose me pasim anash.', 'Free-kick options: direct or with a short pass.'], o: ['Saktësi dhe koordinim.', 'Accuracy and timing.'], dur: '10 min', pl: '6', eq: ['mur manekinësh, topa', 'mannequin wall, balls'] },
    c => { const t = GENERAL.find(x => x.id === 'freekick')!.build(); c.b.objects = t.objects.filter(o => !(o.kind === 'player' && o.team === 'away' && o.num !== 1)); c.b.objects.push(I('mannequin', 92.5, 31, 'wall5', '#ef4444', 75)); c.b.drawings = t.drawings; }),
  academy('u19-match', 'U-19', '11', 'static', ['Modeli i ndeshjes 4-2-3-1', 'Match model 4-2-3-1'], { lines: 'positional' },
    { d: ['4-2-3-1 kundër 3-5-2: pozicionet në fazën e sulmit.', '4-2-3-1 v 3-5-2: positions in the attacking phase.'], o: ['Zonat e lojës pozicionale.', 'Positional play zones.'], dur: '—', pl: '22', eq: ['—', '—'] },
    c => ssg(c, '4-2-3-1', '3-5-2')),
];


// ===================================================================
// v0.3 – more templates: set pieces, animations, formations, drills
// ===================================================================
type Actor = [TeamId | 'ball', number, number, number, string?]; // team, num, x, y, (ball variant)
type Move = [string, number, number, LineStyle?, number?]; // key, x, y, style, bend (fraction of length, +/-)
interface SeqSpec {
  id: string; cat: string; name: [string, string]; d: [string, string]; o?: [string, string]; c?: [string, string];
  field?: Partial<FieldCfg>; actors: Record<string, Actor>; steps: Move[][]; dur?: string; pl?: string; eq?: [string, string];
  extra?: (b: Board, obj: Record<string, PlayerObj | ItemObj>) => void; staticBoard?: boolean;
}
const YEL = '#facc15';
function seqT(s: SeqSpec): TemplateDef {
  return {
    id: s.id, category: s.cat, name: () => T(s.name[0], s.name[1]),
    build: () => {
      const b = newBoard(s.staticBoard ? 'static' : 'animated', T(s.name[0], s.name[1]), fieldOf(s.field || {}));
      const obj: Record<string, PlayerObj | ItemObj> = {};
      const cur: Record<string, { x: number; y: number }> = {};
      for (const [k, a] of Object.entries(s.actors)) {
        const o = a[0] === 'ball' ? I('ball', a[2], a[3], a[4] || 'classic') : P(a[0], a[1], a[2], a[3], a[1] === 1);
        obj[k] = o; cur[k] = { x: a[2], y: a[3] }; b.objects.push(o);
      }
      b.frames = [{}];
      s.steps.forEach((moves, i) => {
        const fr: Board['frames'][number] = {};
        for (const [k, x, y, st, bend] of moves) {
          const o = obj[k]; const from = cur[k];
          const isBall = o.kind === 'item';
          const style: LineStyle = st || (isBall ? 'pass' : 'run');
          const col = isBall && style !== 'dribble' ? YEL : '#ffffff';
          let line: LineObj;
          if (bend) {
            const dx = x - from.x, dy = y - from.y;
            line = curve(from, { x: (from.x + x) / 2 - dy * bend, y: (from.y + y) / 2 + dx * bend }, { x, y }, style, i, col);
          } else line = Ln(style, [{ ...from }, { x, y }], i, col);
          const showLine = !(isBall && style === 'dribble');
          if (showLine) b.drawings.push(line);
          fr[o.id] = { x, y, via: showLine ? line.id : undefined };
          cur[k] = { x, y };
        }
        b.frames.push(fr);
      });
      if (s.staticBoard) { b.frames = [{}]; b.drawings.forEach(d => { if (d.kind === 'line') d.step = 0; }); }
      s.extra?.(b, obj);
      b.notes = notes({ title: T(s.name[0], s.name[1]), description: T(s.d[0], s.d[1]), objectives: s.o ? T(s.o[0], s.o[1]) : '', coaching: s.c ? T(s.c[0], s.c[1]) : '', duration: s.dur || '', players: s.pl || '', equipment: s.eq ? T(s.eq[0], s.eq[1]) : '' });
      return b;
    },
  };
}
/** Opponent defenders in the box for attacking set pieces (away team, defending the right goal). */
const boxDef = (): Record<string, Actor> => ({ ag: ['away', 1, 104, 34], a2: ['away', 2, 100, 29], a3: ['away', 3, 100, 39], a4: ['away', 4, 97, 31], a5: ['away', 5, 97, 37], a6: ['away', 6, 94, 34], a8: ['away', 8, 92, 28], a10: ['away', 10, 92, 41] });
const third = { view: 'third' as const };
const half = { view: 'half' as const };

const MORE: TemplateDef[] = [
  // ------------------------------------------------ formations
  { id: 'f-4141-433', category: 'formations', name: () => '4-1-4-1 vs 4-3-3', build: () => { const b = newBoard('static', '4-1-4-1 vs 4-3-3'); withFormation(b, 'home', '4-1-4-1'); withFormation(b, 'away', '4-3-3'); b.objects.push(I('ball', 52.5, 34)); return b; } },
  { id: 'f-442d-4231', category: 'formations', name: () => '4-4-2 ◊ vs 4-2-3-1', build: () => { const b = newBoard('static', '4-4-2 ◊ vs 4-2-3-1'); withFormation(b, 'home', '4-4-2 ◊'); withFormation(b, 'away', '4-2-3-1'); b.objects.push(I('ball', 52.5, 34)); return b; } },
  { id: 'f-3421-442', category: 'formations', name: () => '3-4-2-1 vs 4-4-2', build: () => { const b = newBoard('static', '3-4-2-1 vs 4-4-2'); withFormation(b, 'home', '3-4-2-1'); withFormation(b, 'away', '4-4-2'); b.objects.push(I('ball', 52.5, 34)); return b; } },
  { id: 'f-451-352', category: 'formations', name: () => '4-5-1 vs 3-5-2', build: () => { const b = newBoard('static', '4-5-1 vs 3-5-2'); withFormation(b, 'home', '4-5-1'); withFormation(b, 'away', '3-5-2'); b.objects.push(I('ball', 52.5, 34)); return b; } },
  { id: 'f-4312-343', category: 'formations', name: () => '4-3-1-2 vs 3-4-3', build: () => { const b = newBoard('static', '4-3-1-2 vs 3-4-3'); withFormation(b, 'home', '4-3-1-2'); withFormation(b, 'away', '3-4-3'); b.objects.push(I('ball', 52.5, 34)); return b; } },

  // ------------------------------------------------ set pieces (attack)
  seqT({ id: 'sp-corner-short', cat: 'setpieces', name: ['Korner i shkurtër 2v1', 'Short corner 2v1'], field: third,
    d: ['Gjuajtësi pason shkurt, merr topin mbrapsht (një-dy) dhe kroson nga një kënd më i mirë.', 'The taker plays short, gets the return (one-two) and crosses from a better angle.'], o: ['Krijimi i epërsisë 2v1 në krah.', 'Create a 2v1 out wide.'],
    actors: { k: ['home', 7, 105.4, 0.6], b: ['ball', 0, 104.6, 0.9], s: ['home', 10, 98, 6], h9: ['home', 9, 93, 30], h5: ['home', 5, 91, 37], h4: ['home', 4, 89, 33], ...boxDef(), a7: ['away', 7, 99, 9] },
    steps: [[['b', 98, 6.5], ['k', 101, 4]], [['b', 100.5, 10.5], ['k', 100.5, 10]], [['b', 100, 33, 'pass', 0.25], ['h9', 99.5, 32], ['h5', 99, 38], ['h4', 95, 34]], [['b', 105, 35.5, 'double']]] }),
  seqT({ id: 'sp-corner-near', cat: 'setpieces', name: ['Korner – shtylla e parë (flick-on)', 'Corner – near-post flick-on'], field: third,
    d: ['Krosim i fortë në shtyllën e parë, lojtari e zgjat topin me kokë drejt shtyllës së dytë.', 'Driven in-swinger to the near post, flicked on towards the far post.'], o: ['Sulmimi i shtyllës së parë, vrapime të sinkronizuara.', 'Attack the near post, synchronised runs.'],
    actors: { k: ['home', 11, 105.4, 0.6], b: ['ball', 104.6, 104.6, 0.9], h4: ['home', 4, 94, 31], h5: ['home', 5, 93, 37], h9: ['home', 9, 96, 40], h8: ['home', 8, 88, 34], ...boxDef() },
    steps: [[['h4', 100.5, 27.5], ['h9', 102, 40], ['h5', 99, 35], ['b', 100.5, 27, 'pass', 0.18]], [['b', 102.5, 40, 'pass', -0.1]], [['b', 105, 37, 'double']]] }),
  seqT({ id: 'sp-corner-far', cat: 'setpieces', name: ['Korner – shtylla e dytë', 'Corner – far post'], field: third,
    d: ['Krosim i lartë në shtyllën e dytë; koka kthehet në mes për sulmuesin që vjen.', 'High out-swinger to the far post; header back across for the arriving striker.'], o: ['Topi i dytë dhe ndryshimi i lojës brenda zonës.', 'Second ball and switching inside the box.'],
    actors: { k: ['home', 7, 105.4, 0.6], b: ['ball', 0, 104.6, 0.9], h5: ['home', 5, 94, 46], h9: ['home', 9, 92, 33], h4: ['home', 4, 95, 28], h10: ['home', 10, 85, 36], ...boxDef() },
    steps: [[['h5', 99.5, 46], ['h4', 100, 30], ['h9', 96.5, 34], ['b', 99.5, 46.5, 'pass', 0.2]], [['b', 97, 35, 'pass'], ['h10', 90, 35]], [['b', 105, 33, 'double']]] }),
  seqT({ id: 'sp-corner-mark', cat: 'setpieces', name: ['Mbrojtja e kornerit – njeri më njeri', 'Corner defence – man marking'], field: third, staticBoard: true,
    d: ['Çdo mbrojtës ndjek kundërshtarin e vet; 1 lojtar në shtyllën e parë, 1 në zonën e topit të dytë.', 'Each defender follows his man; 1 on the near post, 1 on the second-ball zone.'], o: ['Kontakti trup me trup, gjithmonë mes kundërshtarit dhe portës.', 'Body contact, always between opponent and goal.'],
    actors: { k: ['away', 7, 105.4, 0.6], b: ['ball', 0, 104.6, 0.9], g: ['home', 1, 104, 34], h2: ['home', 2, 103.5, 30], h4: ['home', 4, 98.5, 31.5], h5: ['home', 5, 98, 37.5], h6: ['home', 6, 95.5, 34.5], h3: ['home', 3, 96.5, 41.5], h8: ['home', 8, 93.5, 28], h10: ['home', 10, 88, 34], a4: ['away', 4, 99, 30.5], a5: ['away', 5, 98.5, 36.5], a9: ['away', 9, 96, 33.5], a3: ['away', 3, 97, 40.5], a8: ['away', 8, 94, 27] },
    steps: [], extra: b => b.drawings.push(curve({ x: 104.6, y: 0.9 }, { x: 101, y: 18 }, { x: 99, y: 33 }, 'pass', 0, YEL), Z(85, 28, 91, 40, '#38bdf8'), Tx(T('Topi i dytë', 'Second ball'), 88, 26, 10)) }),
  seqT({ id: 'sp-fk-wide', cat: 'setpieces', name: ['Gjuajtje e lirë anësore – krosim', 'Wide free kick – cross'], field: third,
    d: ['Topi lëshohet në zonën mes portierit dhe linjës mbrojtëse; vrapime të vonuara nga pas linjës.', 'Ball whipped into the space between keeper and defensive line; late runs from behind the line.'], o: ['Ritmi i vrapimit, dalja nga jashtë loje.', 'Timing of runs, beating the offside line.'],
    actors: { k: ['home', 10, 84, 10], b: ['ball', 0, 84.8, 10.5], h4: ['home', 4, 88, 26], h5: ['home', 5, 88, 32], h9: ['home', 9, 88, 38], h6: ['home', 6, 84, 44], ag: ['away', 1, 104, 34], a2: ['away', 2, 89, 24], a3: ['away', 3, 89, 30], a4: ['away', 4, 89, 35], a5: ['away', 5, 89, 40], a8: ['away', 8, 88, 13.5], a10: ['away', 10, 88, 15] },
    steps: [[['h4', 98, 28], ['h5', 99, 33], ['h9', 97, 38], ['h6', 93, 44], ['b', 98.5, 32.5, 'pass', 0.12]], [['b', 105, 31.5, 'double']]] }),
  seqT({ id: 'sp-fk-layoff', cat: 'setpieces', name: ['Gjuajtje e lirë – pasim anash dhe gjuajtje', 'Free kick – lay-off and shot'], field: third,
    d: ['Gjuajtësi i parë kalon mbi top, i dyti e shtyn anash dhe i treti gjuan me prekje të parë anash murit.', 'First taker steps over, second rolls it sideways and the third shoots first-time around the wall.'], o: ['Hapja e këndit të gjuajtjes.', 'Opening the shooting angle.'],
    actors: { k1: ['home', 10, 81.5, 26], k2: ['home', 8, 82, 30], s: ['home', 7, 80, 36], b: ['ball', 0, 83, 29], w1: ['away', 4, 92.2, 27.5], w2: ['away', 5, 92.4, 29], w3: ['away', 6, 92.6, 30.5], w4: ['away', 8, 92.8, 32], ag: ['away', 1, 104, 33] },
    steps: [[['k1', 84.5, 29.5], ['b', 84, 35.5, 'pass'], ['s', 83, 35]], [['b', 105, 37, 'double', -0.05]]] }),
  seqT({ id: 'sp-fk-def', cat: 'setpieces', name: ['Gjuajtje e lirë mbrojtëse – muri dhe linja', 'Defensive free kick – wall and line'], field: third, staticBoard: true,
    d: ['Muri me 4 lojtarë mbulon shtyllën e afërt; portieri mbulon pjesën tjetër; linja mbrojtëse në lartësinë e zonës.', 'A 4-man wall covers the near post; the keeper covers the rest; the defensive line holds at the edge of the box.'], o: ['Organizim i shpejtë, komunikimi i portierit.', 'Quick organisation, keeper communication.'],
    actors: { b: ['ball', 0, 83, 27], k: ['away', 10, 81.5, 26], g: ['home', 1, 104, 35], w1: ['home', 9, 92.2, 27.2], w2: ['home', 10, 92.4, 28.7], w3: ['home', 7, 92.6, 30.2], w4: ['home', 11, 92.8, 31.7], l1: ['home', 4, 89, 36], l2: ['home', 5, 89, 40], l3: ['home', 3, 89, 44], l4: ['home', 2, 89, 22], l6: ['home', 6, 85, 33], o9: ['away', 9, 90, 38], o4: ['away', 4, 90, 42] },
    steps: [], extra: b => b.drawings.push(Ln('dashed', [{ x: 89, y: 18 }, { x: 89, y: 50 }], 0, '#38bdf8'), Tx(T('Linja', 'Line'), 89, 16, 10)) }),
  seqT({ id: 'sp-penalty', cat: 'setpieces', name: ['Penallti dhe topi i kthyer', 'Penalty and rebound'], field: third,
    d: ['Gjuajtësi gjuan; dy lojtarë sulmojnë topin e kthyer nga jashtë zonës.', 'The taker shoots; two players attack the rebound from outside the box.'], o: ['Përqendrimi dhe ndjekja e topit.', 'Focus and following in.'],
    actors: { k: ['home', 9, 92, 34], b: ['ball', 0, 94, 34], h10: ['home', 10, 87.5, 30], h7: ['home', 7, 87.5, 38.5], g: ['away', 1, 104.7, 34], a4: ['away', 4, 87.3, 28], a5: ['away', 5, 87.3, 40] },
    steps: [[['k', 93.6, 34], ['b', 104.7, 37, 'double']], [['b', 99, 36.5, 'pass'], ['h7', 98.5, 36.5], ['h10', 97, 31], ['a5', 96, 39]], [['b', 105, 33, 'double']]] }),
  seqT({ id: 'sp-throw', cat: 'setpieces', name: ['Hedhje anësore – kombinim në krah', 'Throw-in – wing combination'], field: half,
    d: ['Mbrojtësi hedh te mesfushori që kthehet, një-dy dhe vrapim pas mbrojtjes.', 'The full-back throws to the midfielder who drops, one-two and a run in behind.'], o: ['Lëvizja para hedhjes, krijimi i hapësirës.', 'Movement before the throw, creating space.'],
    actors: { t: ['home', 2, 75, 68.4], b: ['ball', 0, 75, 68.2], m: ['home', 8, 80, 58], w: ['home', 7, 86, 64], a3: ['away', 3, 84, 62], a8: ['away', 8, 80, 55] },
    steps: [[['m', 77, 63], ['b', 77, 63.5, 'pass']], [['b', 78, 66.5, 'pass'], ['t', 78, 66], ['w', 86, 56]], [['b', 92, 64, 'pass'], ['w', 91, 63.5, 'run', 0.2]], [['b', 98, 40, 'pass', 0.1]]] }),
  seqT({ id: 'sp-longthrow', cat: 'setpieces', name: ['Hedhje e gjatë në zonë', 'Long throw into the box'], field: third,
    d: ['Hedhje e gjatë në shtyllën e parë; zgjatje me kokë dhe sulm në shtyllën e dytë.', 'Long throw to the near post; flick-on and attack the far post.'], o: ['Sulmimi i topave të dytë.', 'Attacking second balls.'],
    actors: { t: ['home', 3, 96, -0.4], b: ['ball', 0, 96, -0.2], h5: ['home', 5, 96, 22], h9: ['home', 9, 93, 34], h4: ['home', 4, 92, 30], ...boxDef() },
    steps: [[['b', 100, 26, 'pass', 0.08], ['h5', 100, 25.5]], [['b', 101.5, 38, 'pass'], ['h9', 101, 38], ['h4', 97, 33]], [['b', 105, 35.5, 'double']]] }),
  seqT({ id: 'sp-kickoff', cat: 'setpieces', name: ['Fillimi i lojës – rutinë', 'Kick-off routine'], field: {},
    d: ['Pasim mbrapa te mesfushori, topi i gjatë te krahu që vrapon në thellësi.', 'Pass back to the midfielder, long ball to the winger running in behind.'], o: ['Presioni i menjëhershëm në gjysmën kundërshtare.', 'Immediate pressure in the opposing half.'],
    actors: { h9: ['home', 9, 52, 34], b: ['ball', 0, 52.5, 34], h10: ['home', 10, 51, 36.5], h6: ['home', 6, 42, 34], h11: ['home', 11, 50, 8], h7: ['home', 7, 50, 60], a3: ['away', 3, 67, 8], a2: ['away', 2, 67, 60], a4: ['away', 4, 69, 29], a5: ['away', 5, 69, 39] },
    steps: [[['b', 42.5, 34.5, 'pass'], ['h9', 64, 32], ['h11', 64, 7], ['h7', 63, 58]], [['b', 80, 10, 'pass', 0.06], ['h11', 79, 9.5, 'run', 0.12]]] }),
  seqT({ id: 'sp-goalkick-short', cat: 'setpieces', name: ['Goditje nga porta – ndërtim i shkurtër', 'Goal kick – short build-up'], field: half,
    d: ['Mbrojtësit qendrorë hapen në cepat e zonës; portieri pason, topi kalon te 6 që kthehet.', 'Centre-backs split to the box corners; keeper passes, ball goes to the 6 who drops.'], o: ['Kalimi i presingut të parë me pasime të shkurtra.', 'Beating the first press with short passes.'],
    actors: { g: ['home', 1, 4, 34], b: ['ball', 0, 5.5, 34.5], h4: ['home', 4, 9, 28], h5: ['home', 5, 9, 40], h6: ['home', 6, 22, 34], h2: ['home', 2, 20, 62], h3: ['home', 3, 20, 6], a9: ['away', 9, 18, 30], a10: ['away', 10, 18, 40], a8: ['away', 8, 27, 36] },
    steps: [[['h4', 14, 18], ['h5', 14, 50], ['h6', 18, 34], ['b', 14, 18.8, 'pass'], ['a9', 16, 24]], [['b', 17.5, 33.5, 'pass'], ['a8', 22, 36]], [['b', 15, 49.5, 'pass'], ['h2', 32, 62]], [['b', 32, 61, 'pass']]] }),
  seqT({ id: 'sp-goalkick-long', cat: 'setpieces', name: ['Goditje nga porta – i gjatë dhe topi i dytë', 'Goal kick – long and second ball'], field: {},
    d: ['Topi i gjatë te sulmuesi i fortë; mesfushorët mbyllin rreth tij për topin e dytë.', 'Long ball to the target striker; midfielders crowd around him for the second ball.'], o: ['Fitimi i topit të dytë.', 'Winning the second ball.'],
    actors: { g: ['home', 1, 4, 34], b: ['ball', 0, 5.5, 34.5], h9: ['home', 9, 55, 34], h8: ['home', 8, 46, 28], h10: ['home', 10, 47, 41], h7: ['home', 7, 52, 52], a4: ['away', 4, 57, 33], a6: ['away', 6, 50, 38] },
    steps: [[['b', 56, 34.5, 'pass', 0.05], ['h8', 52, 30], ['h10', 53, 39]], [['b', 53, 39.5, 'pass'], ['h7', 63, 50]], [['b', 64, 49, 'pass']]] }),

  // ------------------------------------------------ animations
  seqT({ id: 'an-overlap', cat: 'animations', name: ['Mbivendosja (overlap)', 'Overlap'], field: half,
    d: ['Krahu e merr topin dhe hyn brenda; mbrojtësi anësor vrapon jashtë tij dhe kroson.', 'The winger receives and comes inside; the full-back runs outside him and crosses.'], o: ['Krijimi i 2v1 në krah.', 'Creating 2v1 on the flank.'],
    actors: { w: ['home', 7, 78, 60], fb: ['home', 2, 70, 63], b: ['ball', 0, 78.8, 60.5], st: ['home', 9, 86, 38], a3: ['away', 3, 85, 60], a5: ['away', 5, 95, 40], ag: ['away', 1, 104, 34] },
    steps: [[['w', 84, 53, 'dribble'], ['b', 84.8, 53.3, 'dribble'], ['fb', 84, 64, 'run', -0.12], ['a3', 85, 56]], [['b', 92, 63.5, 'pass'], ['fb', 91.5, 63.5]], [['b', 98, 37, 'pass', 0.15], ['st', 97.5, 37]], [['b', 105, 33, 'double']]] }),
  seqT({ id: 'an-underlap', cat: 'animations', name: ['Nën-vrapimi (underlap)', 'Underlap'], field: half,
    d: ['Krahu qëndron i gjerë; mesfushori vrapon në korridorin e brendshëm dhe merr pasimin në thellësi.', 'Winger holds the width; the midfielder runs in the inside channel and receives in behind.'], o: ['Sulmi i hapësirës mes mbrojtësit anësor dhe qendror.', 'Attacking the gap between full-back and centre-back.'],
    actors: { w: ['home', 11, 80, 6], b: ['ball', 0, 80.8, 6.6], m: ['home', 8, 74, 20], st: ['home', 9, 88, 34], a2: ['away', 2, 87, 9], a4: ['away', 4, 92, 26], ag: ['away', 1, 104, 34] },
    steps: [[['m', 92, 16, 'run', 0.1], ['a2', 85, 7]], [['b', 93, 16.5, 'pass']], [['b', 99, 31, 'pass'], ['st', 98.5, 31]], [['b', 105, 35, 'double']]] }),
  seqT({ id: 'an-thirdman', cat: 'animations', name: ['Lojtari i tretë', 'Third-man run'], field: half,
    d: ['A pason te B (sulmuesi me shpinë), B e kthen te C që ka dalë nga pas dhe pason në thellësi.', 'A passes into B (striker, back to goal), B lays off to C arriving from behind, who plays the through ball.'], o: ['Lëvizja e lojtarit të tretë.', 'Third-man movement.'],
    actors: { a: ['home', 4, 58, 30], b: ['ball', 0, 58.8, 30.5], s: ['home', 9, 78, 34], c: ['home', 8, 64, 40], w: ['home', 11, 76, 14], d1: ['away', 4, 82, 33], d2: ['away', 6, 70, 34] },
    steps: [[['b', 77.5, 34, 'pass'], ['c', 72, 38, 'run']], [['b', 72.5, 37.5, 'pass'], ['w', 86, 18, 'run', 0.1]], [['b', 92, 21, 'pass'], ['w', 91.5, 20.5]], [['b', 105, 31, 'double']]] }),
  seqT({ id: 'an-switch', cat: 'animations', name: ['Ndryshimi i krahut', 'Switch of play'], field: {},
    d: ['Topi lëviz shpejt nga mesfushori te mbrojtësi i krahut tjetër që merr hapësirën e lirë.', 'The ball travels quickly from midfield to the opposite full-back who exploits the free space.'], o: ['Tërhiqe kundërshtarin në një krah, sulmo në krahun tjetër.', 'Overload one side, attack the other.'],
    actors: { l: ['home', 3, 60, 10], b: ['ball', 0, 60.8, 10.5], m: ['home', 8, 55, 25], m6: ['home', 6, 48, 36], r: ['home', 2, 58, 60], w: ['home', 7, 72, 62], o1: ['away', 7, 65, 14], o2: ['away', 8, 60, 22], o3: ['away', 10, 58, 30], o4: ['away', 2, 75, 15] },
    steps: [[['b', 55, 25.5, 'pass'], ['o2', 57, 25]], [['b', 48.5, 36.5, 'pass'], ['o3', 52, 33]], [['b', 66, 60, 'pass', 0.08], ['r', 65.5, 59.5], ['w', 82, 60]], [['b', 82, 59.5, 'pass']]] }),
  seqT({ id: 'an-wingplay', cat: 'animations', name: ['Loja në krah – një-dy dhe krosim', 'Wing play – one-two and cross'], field: half,
    d: ['Krahu luan një-dy me mesfushorin, depërton deri në vijën e fundit dhe kthen topin prapa.', 'Winger plays a one-two with the midfielder, reaches the byline and cuts it back.'], o: ['Krosimi prapa (cut-back).', 'The cut-back.'],
    actors: { w: ['home', 11, 76, 8], b: ['ball', 0, 76.8, 8.5], m: ['home', 10, 78, 20], st: ['home', 9, 88, 30], m8: ['home', 8, 82, 36], a2: ['away', 2, 82, 9], a4: ['away', 4, 95, 28], a5: ['away', 5, 95, 36], ag: ['away', 1, 104, 34] },
    steps: [[['b', 78, 19.5, 'pass']], [['w', 92, 8, 'run'], ['b', 91.5, 9, 'pass']], [['w', 101, 14, 'dribble'], ['b', 101.5, 14.5, 'dribble'], ['st', 100, 31], ['m8', 93, 30]], [['b', 93, 30.5, 'pass']], [['b', 105, 36, 'double']]] }),
  seqT({ id: 'an-counterpress', cat: 'animations', name: ['Kundër-presingu pas humbjes', 'Counter-press after losing the ball'], field: half,
    d: ['Topi humbet; 3 lojtarët më të afërt sulmojnë mbajtësin menjëherë, të tjerët mbyllin linjat e pasimit.', 'Ball lost; the 3 nearest players attack the carrier immediately, the others close the passing lanes.'], o: ['Rifitimi i topit brenda 5 sekondave.', 'Win the ball back within 5 seconds.'],
    actors: { o: ['away', 8, 70, 34], b: ['ball', 0, 69.2, 34.5], p1: ['home', 8, 74, 30], p2: ['home', 10, 74, 39], p3: ['home', 9, 66, 33], p4: ['home', 7, 72, 52], p5: ['home', 6, 62, 40], o2: ['away', 6, 60, 46], o3: ['away', 10, 64, 20] },
    steps: [[['p1', 71, 32.5], ['p2', 71.5, 36], ['p3', 68, 34], ['p4', 64, 46], ['p5', 63, 26]], [['b', 70.5, 33, 'pass'], ['p1', 70.8, 32.8]], [['b', 82, 34, 'pass'], ['p2', 82, 38]]] }),
  seqT({ id: 'an-lowblock', cat: 'animations', name: ['Blloku i ulët – zhvendosja 4-4-2', 'Low block – 4-4-2 shift'], field: half,
    d: ['Dy linjat prej 4 zhvendosen bashkë drejt krahut të topit dhe mbeten kompakte.', 'Both lines of four shift together towards the ball side and stay compact.'], o: ['Distancat mes linjave 10–12 m.', 'Distances between lines 10–12 m.'],
    actors: { g: ['away', 1, 104, 34], d2: ['away', 2, 92, 52], d5: ['away', 5, 93, 40], d4: ['away', 4, 93, 28], d3: ['away', 3, 92, 16], m7: ['away', 7, 81, 54], m8: ['away', 8, 82, 41], m6: ['away', 6, 82, 27], m11: ['away', 11, 81, 14], f9: ['away', 9, 70, 30], f10: ['away', 10, 70, 40], ob: ['home', 3, 76, 6], b: ['ball', 0, 76.8, 6.5], o2: ['home', 2, 70, 60], o8: ['home', 8, 68, 30] },
    steps: [[['d2', 93, 40], ['d5', 94, 31], ['d4', 94, 22], ['d3', 91, 12], ['m7', 82, 39], ['m8', 82, 28], ['m6', 81, 18], ['m11', 79, 8], ['f9', 70, 20], ['f10', 72, 30]]] , extra: b => b.drawings.push(Z(88, 10, 96, 44, '#ef4444'), Z(77, 6, 86, 42, '#facc15')) }),
  seqT({ id: 'an-midpress', cat: 'animations', name: ['Presing në mes 4-4-2 – kurthi në krah', 'Mid-block 4-4-2 – wide trap'], field: {},
    d: ['Sulmuesit lejojnë pasimin te mbrojtësi anësor; krahu, mesfushori dhe mbrojtësi mbyllin rreth tij.', 'Strikers allow the pass to the full-back; winger, midfielder and full-back close him in.'], o: ['Kurthi i presingut pranë vijës anësore.', 'Pressing trap near the touchline.'],
    actors: { c4: ['away', 4, 25, 28], b: ['ball', 0, 25.8, 28.5], c5: ['away', 5, 25, 40], lb: ['away', 3, 30, 8], dm: ['away', 6, 34, 34], s9: ['home', 9, 40, 30], s10: ['home', 10, 40, 40], w11: ['home', 11, 45, 14], m8: ['home', 8, 52, 26], m6: ['home', 6, 52, 40], d2: ['home', 2, 62, 14] },
    steps: [[['b', 30, 8.6, 'pass'], ['s9', 32, 24, 'run'], ['w11', 34, 10], ['m8', 40, 16], ['d2', 50, 10], ['s10', 36, 34]], [['b', 33.5, 10, 'pass'], ['w11', 33.6, 10.3]]] }),
  seqT({ id: 'an-through', cat: 'animations', name: ['Pasimi në thellësi – thyerja e jashtë lojës', 'Through ball – beat the offside line'], field: half,
    d: ['Sulmuesi bën një lëvizje mashtruese drejt topit, pastaj vrapon në diagonale pas linjës.', 'The striker shows short, then runs diagonally in behind the line.'], o: ['Koha e vrapimit dhe pesha e pasimit.', 'Timing of the run and weight of the pass.'],
    actors: { m: ['home', 10, 68, 36], b: ['ball', 0, 68.8, 36.5], st: ['home', 9, 84, 30], w: ['home', 7, 82, 52], d4: ['away', 4, 86, 31], d5: ['away', 5, 86, 39], d2: ['away', 2, 85, 50], ag: ['away', 1, 104, 34] },
    steps: [[['st', 80, 33], ['d4', 84, 32]], [['st', 95, 40, 'run', 0.15], ['b', 95, 40.5, 'pass'], ['d4', 90, 37]], [['b', 105, 37, 'double']]] }),
  seqT({ id: 'an-buildup3', cat: 'animations', name: ['Ndërtim 3+1 kundër presingut', 'Build-up 3+1 against the press'], field: half,
    d: ['6 zbret mes qendrorëve (3 në linjë), mbrojtësit anësorë ngjiten; topi del nga presioni në krah.', 'The 6 drops between the centre-backs (back three), full-backs push on; the ball escapes the press out wide.'], o: ['Epërsi numerike në linjën e parë.', 'Numerical superiority in the first line.'],
    actors: { g: ['home', 1, 4, 34], c4: ['home', 4, 14, 26], b: ['ball', 0, 14.8, 26.5], c5: ['home', 5, 14, 42], dm: ['home', 6, 26, 34], lb: ['home', 3, 22, 8], rb: ['home', 2, 22, 60], m8: ['home', 8, 34, 24], s9: ['away', 9, 26, 30], s10: ['away', 10, 26, 40], w7: ['away', 7, 30, 14] },
    steps: [[['dm', 14, 34], ['c4', 12, 18, 'dribble'], ['b', 12.8, 18.5, 'dribble'], ['c5', 12, 50], ['lb', 34, 6], ['rb', 34, 62], ['s9', 16, 24], ['w7', 22, 12]], [['b', 33.5, 23.5, 'pass', -0.1], ['m8', 33, 23]], [['b', 34, 6.5, 'pass']]] }),
  seqT({ id: 'an-fastbreak', cat: 'animations', name: ['Sulm i shpejtë 3v2', 'Fast break 3v2'], field: half,
    d: ['Driblim drejt qendrës për të tërhequr mbrojtësin, pasim te lojtari i lirë dhe gjuajtje.', 'Dribble at the centre to commit a defender, pass to the free man and shoot.'], o: ['Vendimmarrje e shpejtë në epërsi numerike.', 'Quick decisions with a numerical advantage.'],
    actors: { c: ['home', 10, 62, 34], b: ['ball', 0, 62.8, 34.5], l: ['home', 11, 64, 16], r: ['home', 7, 64, 52], d1: ['away', 4, 84, 30], d2: ['away', 5, 84, 40], ag: ['away', 1, 104, 34] },
    steps: [[['c', 80, 34, 'dribble'], ['b', 80.8, 34.4, 'dribble'], ['l', 84, 22], ['r', 84, 48], ['d1', 83, 32], ['d2', 82, 36]], [['b', 91, 46, 'pass'], ['r', 90.5, 45.5]], [['b', 105, 37, 'double']]] }),
  seqT({ id: 'an-onetwo', cat: 'animations', name: ['Një-dy (pasim muri)', 'One-two (wall pass)'], field: half,
    d: ['Mbajtësi i topit sulmon mbrojtësin, pason te shoku që e kthen me një prekje pas mbrojtësit.', 'The carrier attacks the defender, passes to a team-mate who returns it first-time behind the defender.'], o: ['Prekja e parë dhe vrapimi pas pasimit.', 'First touch and running after the pass.'],
    actors: { a: ['home', 8, 70, 30], b: ['ball', 0, 70.8, 30.5], w: ['home', 9, 82, 36], d: ['away', 6, 78, 30], ag: ['away', 1, 104, 34] },
    steps: [[['b', 81.5, 35.5, 'pass'], ['a', 84, 28, 'run', 0.15]], [['b', 86, 28.5, 'pass']], [['b', 105, 31, 'double']]] }),
];

// ------------------------------------------------ warm-ups & possession & defending (general drills)
function drill(id: string, cat: string, size: FieldSize, type: Board['type'], name: [string, string], field: Partial<FieldCfg>, n: NoteSpec, build: (c: Ctx) => void): TemplateDef {
  const t = academy(id, '', size, type, name, field, n, build);
  return { ...t, category: cat, age: undefined, name: () => T(name[0], name[1]), build: () => { const b = t.build(); b.age = undefined; b.name = T(name[0], name[1]); b.notes.title = T(name[0], name[1]); return b; } };
}
const DRILLS: TemplateDef[] = [
  drill('w-dynamic', 'warmup', '11', 'static', ['Ngrohje dinamike me kone', 'Dynamic warm-up with cones'], { lines: 'none', view: 'half' },
    { d: ['4 rreshta kone; lëvizje: vrap i lehtë, gjunjë lart, thembra, hapa anësorë, sprint.', '4 rows of cones; skipping, high knees, heel flicks, side steps, sprint.'], o: ['Aktivizimi i muskujve, parandalimi i dëmtimeve.', 'Muscle activation, injury prevention.'], dur: '10 min', pl: '16', eq: ['20 kone', '20 cones'] },
    c => { for (let r = 0; r < 4; r++) { for (let i = 0; i < 5; i++) c.b.objects.push(I('cone', c.L * 0.6 + i * 6, 18 + r * 10, 'small', ['#ef4444', '#facc15', '#2563eb', '#22c55e'][r])); c.b.objects.push(P('home', 2 + r, c.L * 0.6 - 3, 18 + r * 10)); c.b.drawings.push(Ln('run', [{ x: c.L * 0.6 - 2, y: 18 + r * 10 }, { x: c.L * 0.6 + 26, y: 18 + r * 10 }])); } }),
  drill('w-passing-square', 'warmup', '11', 'static', ['Pasime në katror', 'Square passing'], { lines: 'none', view: 'half' },
    { d: ['Pasim dhe ndiq pasimin rreth katrorit 12x12; ndryshim drejtimi çdo 2 minuta.', 'Pass and follow around a 12x12 square; change direction every 2 minutes.'], o: ['Pasim me të dyja këmbët, prekja e parë.', 'Two-footed passing, first touch.'], dur: '12 min', pl: '8', eq: ['4 kone, 2 topa', '4 cones, 2 balls'] },
    c => { const cx = c.L * 0.7, cy = c.W / 2, s = 12; square(c.b, cx, cy, s, s); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], i) => c.b.objects.push(P('home', 2 + i, cx + x * s / 2, cy + y * s / 2), P('home', 6 + i, cx + x * (s / 2 + 1.4), cy + y * (s / 2 + 1.4)))); c.b.objects.push(I('ball', cx - s / 2 + 0.8, cy - s / 2 + 0.8)); for (let i = 0; i < 4; i++) { const a = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i], z = [[-1, -1], [1, -1], [1, 1], [-1, 1]][(i + 1) % 4]; c.b.drawings.push(Ln('pass', [{ x: cx + a[0] * s / 2, y: cy + a[1] * s / 2 }, { x: cx + z[0] * s / 2, y: cy + z[1] * s / 2 }])); } }),
  drill('w-agility', 'warmup', '11', 'static', ['Qark shpejtësie dhe koordinimi', 'Speed and coordination circuit'], { lines: 'none', view: 'half' },
    { d: ['Shkallë, pengesa, slalom dhe sprint drejt portës.', 'Ladder, hurdles, slalom and sprint to goal.'], o: ['Shpejtësia e këmbëve.', 'Foot speed.'], dur: '12 min', pl: '10', eq: ['shkallë, pengesa, shtylla', 'ladder, hurdles, poles'] },
    c => agility({ ...c, L: c.L / 2 } as Ctx, true)),
  drill('w-technique', 'warmup', '9', 'static', ['Teknikë individuale me top', 'Individual ball technique'], { lines: 'outline' },
    { d: ['Çdo lojtar me top në zonën e koneve: prekje, rrotullime, finta me sinjal të trajnerit.', 'Each player with a ball inside the cone area: touches, turns and feints on the coach’s signal.'], o: ['Kontrolli i ngushtë i topit.', 'Close ball control.'], dur: '10 min', pl: '12', eq: ['8 kone, 12 topa', '8 cones, 12 balls'] },
    c => dribbleGates(c, 12, 6)),
  drill('p-rondo-41', 'possession', '11', 'static', ['Rondo 4v1', 'Rondo 4v1'], { lines: 'training', view: 'half' },
    { d: ['4 kundër 1 në katror 10x10 m, maksimum 2 prekje.', '4 v 1 in a 10x10 m square, max 2 touches.'], o: ['Pozicioni i trupit, linjat e pasimit.', 'Body shape, passing lanes.'], dur: '4 x 2 min', pl: '5', eq: ['4 kone, topa', '4 cones, balls'] },
    c => rondo(c, 4, 1, 10, c.L * 0.75, c.W / 2)),
  drill('p-rondo-double', 'possession', '11', 'static', ['Rondo i dyfishtë 4v2 + 4v2', 'Double rondo 4v2 + 4v2'], { lines: 'training', view: 'half' },
    { d: ['Dy rondo krah për krah; kur mbrojtësit fitojnë topin, e pasojnë në katrorin tjetër.', 'Two rondos side by side; when defenders win the ball they pass it into the other square.'], o: ['Kalimi i shpejtë, kundër-presing.', 'Quick transition, counter-press.'], dur: '4 x 3 min', pl: '12', eq: ['6 kone, topa, bibs', '6 cones, balls, bibs'] },
    c => { rondo(c, 4, 2, 12, c.L * 0.66, c.W / 2 - 8); rondo(c, 4, 2, 12, c.L * 0.66, c.W / 2 + 8); }),
  drill('p-4v4-3', 'possession', '11', 'static', ['Posedim 4v4 + 3 jokerë', 'Possession 4v4 + 3 jokers'], { lines: 'training' },
    { d: ['Ekipi në posedim luan me 3 jokerë (7v4); 8 pasime = 1 pikë.', 'The team in possession plays with 3 jokers (7v4); 8 passes = 1 point.'], o: ['Gjetja e lojtarit të lirë, hapja e fushës.', 'Finding the free player, making the pitch big.'], dur: '4 x 4 min', pl: '11', eq: ['4 kone, bibs, topa', '4 cones, bibs, balls'] },
    c => possessionZones(c, 4, 3)),
  drill('p-positional', 'possession', '11', 'static', ['Lojë pozicionale 6v6 + 3', 'Positional game 6v6 + 3'], { lines: 'positional', view: 'half' },
    { d: ['Fusha e ndarë në korridore; jo më shumë se 2 lojtarë në të njëjtin korridor.', 'Pitch split in channels; no more than 2 players in the same channel.'], o: ['Gjerësia, lojtarët mes linjave.', 'Width, players between the lines.'], dur: '4 x 5 min', pl: '15', eq: ['kone, bibs, topa', 'cones, bibs, balls'] },
    c => possessionZones(c, 6, 3)),
  drill('d-1v1-channel', 'defending', '11', 'static', ['Mbrojtja 1v1 në korridor', '1v1 defending in a channel'], { lines: 'full', view: 'half' },
    { d: ['Mbrojtësi pason te sulmuesi dhe del në presion; sulmuesi duhet të kalojë vijën e koneve.', 'The defender passes to the attacker and closes down; the attacker must cross the cone line.'], o: ['Afrimi i kontrolluar, pozicion anësor.', 'Controlled approach, side-on stance.'], dur: '12 min', pl: '8', eq: ['6 kone, topa', '6 cones, balls'] },
    c => oneVone(c, 1, 1, 'full')),
  drill('d-back4', 'defending', '11', 'animated', ['Linja e 4 mbrojtësve – mbulimi', 'Back four – cover and balance'], { lines: 'full', view: 'half' },
    { d: ['Kur topi lëviz në krah, mbrojtësi i krahut del, qendrorët mbulojnë, krahu tjetër mbyll brenda.', 'When the ball goes wide the full-back presses, centre-backs cover and the far full-back tucks in.'], o: ['Presion – mbulim – ekuilibër.', 'Pressure – cover – balance.'], dur: '15 min', pl: '4 + 4', eq: ['kone, topa, bibs', 'cones, balls, bibs'] },
    c => { const L = c.L, W = c.W; const d2 = P('away', 2, L - 18, W - 14), d5 = P('away', 5, L - 17, W / 2 + 6), d4 = P('away', 4, L - 17, W / 2 - 6), d3 = P('away', 3, L - 18, 14); const a = P('home', 8, L - 32, W / 2), w = P('home', 7, L - 30, W - 8), ball = I('ball', L - 31.2, W / 2 + 0.6); c.b.objects.push(d2, d5, d4, d3, a, w, ball, P('away', 1, L - 1, W / 2, true)); const p = Ln('pass', [{ x: ball.x, y: ball.y }, { x: L - 29, y: W - 8.5 }], 0, YEL); c.b.drawings.push(p); c.b.frames = [{}, { [ball.id]: { x: L - 29, y: W - 8.5, via: p.id }, [d2.id]: { x: L - 24, y: W - 10 }, [d5.id]: { x: L - 19, y: W / 2 + 9 }, [d4.id]: { x: L - 18, y: W / 2 + 1 }, [d3.id]: { x: L - 18, y: W / 2 - 7 } }]; }),
];

// ------------------------------------------------ U-16 age group
const U16: TemplateDef[] = [
  academy('u16-rondo', 'U-16', '11', 'static', ['Rondo 6v2 me dy prekje', 'Rondo 6v2, two touches'], { lines: 'training', view: 'half' },
    { d: ['6 kundër 2 në katror 16x16 m; mbrojtësi që fiton topin ndërron me lojtarin që e humbi.', '6 v 2 in a 16x16 m square; the defender who wins it swaps with the player who lost it.'], o: ['Ritëm, pasimi i dyfishtë.', 'Tempo, splitting passes.'], dur: '4 x 3 min', pl: '8', eq: ['4 kone, topa, bibs', '4 cones, balls, bibs'] },
    c => rondo(c, 6, 2, 16, c.L * 0.75, c.W / 2)),
  academy('u16-buildup', 'U-16', '11', 'animated', ['Ndërtim me 3 mbrojtës', 'Build-up with a back three'], { lines: 'positional' },
    { d: ['Ndërtimi nga portieri me formim 3+1 dhe dalje në krah.', 'Build-up from the keeper with a 3+1 shape and exit out wide.'], o: ['Kalimi i linjës së parë të presingut.', 'Beating the first pressing line.'], dur: '15 min', pl: '11 + 4', eq: ['topa, bibs', 'balls, bibs'] },
    c => { const t = MORE.find(x => x.id === 'an-buildup3')!.build(); c.b.objects = t.objects; c.b.drawings = t.drawings; c.b.frames = t.frames; c.b.field.view = 'full'; }),
  academy('u16-overlap', 'U-16', '11', 'animated', ['Mbivendosja dhe krosimi', 'Overlap and cross'], { lines: 'full', view: 'half' },
    { d: ['Krahu hyn brenda, mbrojtësi anësor mbivendoset dhe kroson për sulmuesin.', 'Winger cuts inside, full-back overlaps and crosses for the striker.'], o: ['Koha e vrapimit dhe cilësia e krosimit.', 'Timing of the run and quality of the cross.'], dur: '15 min', pl: '8–10', eq: ['portë, topa, kone', 'goal, balls, cones'] },
    c => { const t = MORE.find(x => x.id === 'an-overlap')!.build(); c.b.objects = t.objects; c.b.drawings = t.drawings; c.b.frames = t.frames; }),
  academy('u16-press', 'U-16', '11', 'animated', ['Kundër-presingu 5 sekonda', '5-second counter-press'], { lines: 'thirds', view: 'half' },
    { d: ['Pas humbjes së topit 3 lojtarët më të afërt sulmojnë topin, të tjerët mbyllin linjat.', 'After losing the ball the 3 closest players attack it, the rest close the lanes.'], o: ['Reagimi i menjëhershëm.', 'Immediate reaction.'], dur: '4 x 4 min', pl: '12', eq: ['kone, bibs, topa', 'cones, bibs, balls'] },
    c => { const t = MORE.find(x => x.id === 'an-counterpress')!.build(); c.b.objects = t.objects; c.b.drawings = t.drawings; c.b.frames = t.frames; }),
  academy('u16-corner', 'U-16', '11', 'animated', ['Korneri – shtylla e parë', 'Corner – near post'], { lines: 'full', view: 'third' },
    { d: ['Krosim në shtyllën e parë, zgjatje me kokë dhe sulm në shtyllën e dytë.', 'Near-post delivery, flick-on and attack the far post.'], o: ['Vrapime të sinkronizuara.', 'Synchronised runs.'], dur: '10 min', pl: '16', eq: ['topa, bibs', 'balls, bibs'] },
    c => { const t = MORE.find(x => x.id === 'sp-corner-near')!.build(); c.b.objects = t.objects; c.b.drawings = t.drawings; c.b.frames = t.frames; }),
  academy('u16-11v11', 'U-16', '11', 'static', ['Lojë 11v11 (4-2-3-1)', '11v11 game (4-2-3-1)'], { lines: 'full' },
    { d: ['4-2-3-1 kundër 4-3-3.', '4-2-3-1 v 4-3-3.'], o: ['Organizimi në fazat e lojës.', 'Organisation in the phases of play.'], dur: '2 x 30 min', pl: '22', eq: ['top, bibs', 'ball, bibs'] },
    c => ssg(c, '4-2-3-1', '4-3-3')),
];

export const TEMPLATES: TemplateDef[] = [...GENERAL, ...MORE, ...DRILLS, ...ACADEMY, ...U16];
export const AGES = ['U-5', 'U-7', 'U-9', 'U-11', 'U-13', 'U-15', 'U-16', 'U-17', 'U-19'];

export const CATEGORIES: { id: string; name: () => string }[] = [
  { id: 'all', name: () => T('Të gjitha', 'All') },
  { id: 'academy', name: () => T('Akademia U-5 – U-19', 'Academy U-5 – U-19') },
  { id: 'formations', name: () => T('Formacione', 'Formations') },
  { id: 'animations', name: () => T('Animacione', 'Animations') },
  { id: 'setpieces', name: () => T('Goditje standarde', 'Set pieces') },
  { id: 'warmup', name: () => T('Ngrohje & teknikë', 'Warm-up & technique') },
  { id: 'possession', name: () => T('Posedim & rondo', 'Possession & rondos') },
  { id: 'defending', name: () => T('Mbrojtja & presingu', 'Defending & pressing') },
];

export function applyFormation(_p: Project, b: Board, team: TeamId, name: string) {
  b.objects = b.objects.filter(o => !(o.kind === 'player' && o.team === team));
  formationPositions(b.field.size, name, team).forEach(pos => b.objects.push(P(team, pos.num, pos.x, pos.y, pos.num === 1 && b.field.size !== '3')));
}

export function makePlayer(team: TeamId, num: number, x: number, y: number): PlayerObj { return P(team, num, x, y, num === 1); }
