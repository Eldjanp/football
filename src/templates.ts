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

export const TEMPLATES: TemplateDef[] = [...GENERAL, ...ACADEMY];
export const AGES = ['U-5', 'U-7', 'U-9', 'U-11', 'U-13', 'U-15', 'U-17', 'U-19'];

export const CATEGORIES: { id: string; name: () => string }[] = [
  { id: 'all', name: () => T('Të gjitha', 'All') },
  { id: 'academy', name: () => T('Akademia U-5 – U-19', 'Academy U-5 – U-19') },
  { id: 'formations', name: () => T('Formacione', 'Formations') },
  { id: 'animations', name: () => T('Animacione', 'Animations') },
  { id: 'setpieces', name: () => T('Goditje standarde', 'Set pieces') },
];

export function applyFormation(_p: Project, b: Board, team: TeamId, name: string) {
  b.objects = b.objects.filter(o => !(o.kind === 'player' && o.team === team));
  formationPositions(b.field.size, name, team).forEach(pos => b.objects.push(P(team, pos.num, pos.x, pos.y, pos.num === 1 && b.field.size !== '3')));
}

export function makePlayer(team: TeamId, num: number, x: number, y: number): PlayerObj { return P(team, num, x, y, num === 1); }
