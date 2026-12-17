import type { Board, FieldCfg, ItemObj, ItemType, LineObj, PlayerObj, Project, ShapeObj, TeamId, TextObj, LineStyle, PathMode } from './types';
import { defaultField, newBoard, uid } from './store';
import { fieldDims } from './geometry';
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
};

export function formationPositions(size: FieldCfg['size'], name: string, team: TeamId) {
  const d = fieldDims(size);
  const f = FORMATIONS[size]?.[name] || Object.values(FORMATIONS[size])[0];
  return f.map(([fx, fy, num]) => {
    const x = team === 'home' ? fx : 1 - fx;
    const y = team === 'home' ? fy : 1 - fy;
    return { x: x * d.L, y: y * d.W, num };
  });
}

// ---------- template builders ----------
const P = (team: TeamId, num: number, x: number, y: number, gk = false): PlayerObj => ({ id: uid(), kind: 'player', team, num, x, y, gk: gk || undefined });
const I = (type: ItemType, x: number, y: number, color = '#ff7a1a', rot = 0, scale = 1): ItemObj => ({ id: uid(), kind: 'item', type, x, y, color, rot, scale });
const Ln = (style: LineStyle, pts: { x: number; y: number }[], step = 0, color = '#ffffff', path: PathMode = 'straight'): LineObj => ({ id: uid(), kind: 'line', style, path, pts, color, width: 3, step });
const Z = (x1: number, y1: number, x2: number, y2: number, color = '#facc15', shape: 'rect' | 'ellipse' = 'rect'): ShapeObj => ({ id: uid(), kind: 'shape', shape, x1, y1, x2, y2, color, fill: true, dashed: true, step: -1 });
const Tx = (text: string, x: number, y: number, size = 12): TextObj => ({ id: uid(), kind: 'text', text, x, y, color: '#ffffff', size, bg: true, step: -1 });

function withFormation(b: Board, team: TeamId, name: string) {
  formationPositions(b.field.size, name, team).forEach(p => b.objects.push(P(team, p.num, p.x, p.y, p.num === 1)));
}

export interface TemplateDef { id: string; name: () => string; category: string; age?: string; build: () => Board; }

const fieldOf = (patch: Partial<FieldCfg>): FieldCfg => ({ ...defaultField(), ...patch });

export const TEMPLATES: TemplateDef[] = [
  {
    id: 'f-433-442', category: 'formations', name: () => '4-3-3 vs 4-4-2',
    build: () => { const b = newBoard('static', '4-3-3 vs 4-4-2'); withFormation(b, 'home', '4-3-3'); withFormation(b, 'away', '4-4-2'); b.objects.push(I('ball', 52.5, 34, '#fff')); return b; },
  },
  {
    id: 'f-4231-352', category: 'formations', name: () => '4-2-3-1 vs 3-5-2',
    build: () => { const b = newBoard('static', '4-2-3-1 vs 3-5-2'); withFormation(b, 'home', '4-2-3-1'); withFormation(b, 'away', '3-5-2'); b.objects.push(I('ball', 52.5, 34, '#fff')); return b; },
  },
  {
    id: 'u13-231', category: 'academy', age: 'U-13', name: () => 'U-13 · 7v7 · 2-3-1 vs 3-2-1',
    build: () => { const b = newBoard('static', 'U-13 7v7', fieldOf({ size: '7' })); withFormation(b, 'home', '2-3-1'); withFormation(b, 'away', '3-2-1'); b.objects.push(I('ball', 27.5, 18, '#fff')); b.notes.title = 'U-13 · 7v7'; return b; },
  },
  {
    id: 'u15-332', category: 'academy', age: 'U-15', name: () => 'U-15 · 9v9 · 3-3-2 vs 3-2-3',
    build: () => { const b = newBoard('static', 'U-15 9v9', fieldOf({ size: '9' })); withFormation(b, 'home', '3-3-2'); withFormation(b, 'away', '3-2-3'); b.objects.push(I('ball', 36, 25, '#fff')); b.notes.title = 'U-15 · 9v9'; return b; },
  },
  {
    id: 'rondo-42', category: 'drills', name: () => T('Rondo 4v2', 'Rondo 4v2'),
    build: () => {
      const b = newBoard('static', 'Rondo 4v2', fieldOf({ lines: 'training', view: 'half' }));
      const cx = 75, cy = 34, s = 7;
      b.drawings.push(Z(cx - s, cy - s, cx + s, cy + s, '#38bdf8'));
      [[cx - s, cy - s], [cx + s, cy - s], [cx + s, cy + s], [cx - s, cy + s]].forEach(([x, y]) => b.objects.push(I('disc', x, y, '#f97316')));
      b.objects.push(P('home', 2, cx, cy - s), P('home', 4, cx + s, cy), P('home', 6, cx, cy + s), P('home', 8, cx - s, cy));
      b.objects.push(P('away', 9, cx - 1.8, cy - 1), P('away', 10, cx + 1.8, cy + 1));
      b.objects.push(I('ball', cx + 0.5, cy - s + 1, '#fff'));
      b.drawings.push(Ln('pass', [{ x: cx, y: cy - s }, { x: cx + s, y: cy }]), Ln('pass', [{ x: cx + s, y: cy }, { x: cx, y: cy + s }]));
      b.notes = { ...b.notes, title: 'Rondo 4v2', description: T('4 lojtarë mbajnë topin kundër 2 presuesve në katror 14x14 m. Maksimumi 2 prekje.', '4 players keep the ball against 2 pressers in a 14x14 m square. Max 2 touches.'), objectives: T('Pasime të shpejta, orientim i trupit, presing pas humbjes.', 'Quick passing, body orientation, counter-press.'), duration: '4 x 3 min', players: '6', equipment: T('4 disqe, topa', '4 discs, balls') };
      return b;
    },
  },
  {
    id: 'possession-5v5', category: 'drills', name: () => T('Posedim 5v5 + 2 joker', 'Possession 5v5 + 2 jokers'),
    build: () => {
      const b = newBoard('static', T('Posedim 5v5+2', 'Possession 5v5+2'), fieldOf({ lines: 'grid' }));
      b.drawings.push(Z(30, 14, 75, 54, '#a3e635'));
      [[30, 14], [75, 14], [75, 54], [30, 54]].forEach(([x, y]) => b.objects.push(I('cone', x, y)));
      [[38, 22], [50, 18], [62, 26], [44, 40], [66, 44]].forEach(([x, y], i) => b.objects.push(P('home', [2, 4, 6, 8, 10][i], x, y)));
      [[42, 30], [56, 22], [58, 38], [48, 48], [70, 32]].forEach(([x, y], i) => b.objects.push(P('away', [3, 5, 7, 9, 11][i], x, y)));
      b.objects.push(I('neutral', 30, 34, '#facc15'), I('neutral', 75, 34, '#facc15'), I('ball', 39, 23.5, '#fff'));
      b.notes = { ...b.notes, title: T('Posedim 5v5 + 2 joker', 'Possession 5v5 + 2 jokers'), description: T('Ekipi me top luan me dy jokerët anësorë. 10 pasime = 1 pikë.', 'Team in possession plays with two side jokers. 10 passes = 1 point.'), duration: '4 x 4 min', players: '12', equipment: T('4 kone, bibs, topa', '4 cones, bibs, balls') };
      return b;
    },
  },
  {
    id: 'finishing', category: 'drills', name: () => T('Kombinim dhe gjuajtje', 'Combination and finishing'),
    build: () => {
      const b = newBoard('animated', T('Kombinim dhe gjuajtje', 'Combination and finishing'), fieldOf({ view: 'half' }));
      const gk = P('away', 1, 104, 34, true);
      const a = P('home', 8, 66, 40), c = P('home', 9, 82, 30), ball = I('ball', 67.2, 40.8, '#fff');
      b.objects.push(gk, a, c, ball, I('mannequin', 80, 40, '#f59e0b'), I('pole', 72, 33, '#facc15'));
      const l1 = Ln('pass', [{ x: 67.2, y: 40.8 }, { x: 81, y: 31 }]);
      const l2 = Ln('run', [{ x: 66, y: 40 }, { x: 89, y: 39 }], 0, '#ffffff', 'curve'); l2.pts = [{ x: 66, y: 40 }, { x: 76, y: 46 }, { x: 89, y: 39 }];
      const l3 = Ln('pass', [{ x: 82, y: 30.5 }, { x: 88.5, y: 38 }], 1);
      const l4 = Ln('pass', [{ x: 89, y: 39 }, { x: 104.5, y: 36 }], 2, '#facc15');
      b.drawings.push(l1, l2, l3, l4);
      b.frames = [{}, { [ball.id]: { x: 81, y: 31, via: l1.id }, [a.id]: { x: 89, y: 39, via: l2.id } }, { [ball.id]: { x: 88.5, y: 38.6, via: l3.id } }, { [ball.id]: { x: 104.5, y: 36, via: l4.id } }];
      b.notes = { ...b.notes, title: T('Kombinim dhe gjuajtje', 'Combination and finishing'), description: T('Pasim te sulmuesi, vrapim prapa manekinit, pasim kthimi dhe gjuajtje.', 'Pass into the striker, run around the mannequin, lay-off and finish.'), duration: '12 min', players: '6–10', equipment: T('1 manekin, 1 shtyllë, topa', '1 mannequin, 1 pole, balls') };
      return b;
    },
  },
  {
    id: 'high-press', category: 'animations', name: () => T('Presing i lartë', 'High press'),
    build: () => {
      const b = newBoard('animated', T('Presing i lartë', 'High press'));
      withFormation(b, 'home', '4-3-3');
      withFormation(b, 'away', '4-4-2');
      // move home team high
      b.objects.forEach(o => { if (o.kind === 'player' && o.team === 'home' && o.num !== 1) o.x += 22; });
      const ball = I('ball', 89, 18, '#fff'); b.objects.push(ball);
      const cb = b.objects.find(o => o.kind === 'player' && o.team === 'away' && o.num === 5)!;
      ball.x = cb.x - 1.5; ball.y = cb.y + 1;
      const st = b.objects.find(o => o.kind === 'player' && o.team === 'home' && o.num === 9)!;
      const w = b.objects.find(o => o.kind === 'player' && o.team === 'home' && o.num === 11)!;
      const run1 = Ln('run', [{ x: st.x, y: st.y }, { x: cb.x - 3, y: cb.y + 1 }], 0, '#facc15');
      const run2 = Ln('run', [{ x: w.x, y: w.y }, { x: w.x + 8, y: w.y + 6 }], 0, '#facc15');
      b.drawings.push(run1, run2, Z(80, 2, 105, 30, '#ef4444'), Tx(T('Zona e kurthit', 'Pressing trap'), 92, 6, 11));
      b.frames = [{}, { [st.id]: { x: cb.x - 3, y: cb.y + 1, via: run1.id }, [w.id]: { x: w.x + 8, y: w.y + 6, via: run2.id } }];
      b.notes = { ...b.notes, title: T('Presing i lartë', 'High press'), description: T('Sulmuesi mbyll mbrojtësin qendror nga brenda, krahu mbyll pasimin te mbrojtësi anësor.', 'Striker curves the press on the centre-back, winger blocks the pass to the full-back.') };
      return b;
    },
  },
  {
    id: 'build-up', category: 'animations', name: () => T('Ndërtim nga mbrapa', 'Build-up from the back'),
    build: () => {
      const b = newBoard('animated', T('Ndërtim nga mbrapa', 'Build-up from the back'), fieldOf({ lines: 'positional' }));
      withFormation(b, 'home', '4-3-3');
      const g = (n: number) => b.objects.find(o => o.kind === 'player' && o.team === 'home' && o.num === n)!;
      const gk = g(1), cb = g(4), dm = g(6), lb = g(3);
      const ball = I('ball', gk.x + 1.5, gk.y, '#fff'); b.objects.push(ball);
      const p1 = Ln('pass', [{ x: ball.x, y: ball.y }, { x: cb.x, y: cb.y + 1 }], 0);
      const p2 = Ln('pass', [{ x: cb.x, y: cb.y + 1 }, { x: dm.x - 2, y: dm.y - 2 }], 1);
      const m2 = Ln('run', [{ x: dm.x, y: dm.y }, { x: dm.x - 2, y: dm.y - 3 }], 0);
      const p3 = Ln('pass', [{ x: dm.x - 2, y: dm.y - 2 }, { x: lb.x + 12, y: lb.y }], 2);
      const m3 = Ln('run', [{ x: lb.x, y: lb.y }, { x: lb.x + 12, y: lb.y - 1 }], 1);
      b.drawings.push(p1, p2, m2, p3, m3);
      b.frames = [{},
        { [ball.id]: { x: cb.x, y: cb.y + 1, via: p1.id }, [dm.id]: { x: dm.x - 2, y: dm.y - 3, via: m2.id } },
        { [ball.id]: { x: dm.x - 2, y: dm.y - 2, via: p2.id }, [lb.id]: { x: lb.x + 12, y: lb.y - 1, via: m3.id } },
        { [ball.id]: { x: lb.x + 12, y: lb.y, via: p3.id } }];
      b.notes = { ...b.notes, title: T('Ndërtim nga mbrapa', 'Build-up from the back') };
      return b;
    },
  },
  {
    id: 'corner', category: 'setpieces', name: () => T('Goditje këndi – sulm', 'Corner kick – attack'),
    build: () => {
      const b = newBoard('static', T('Goditje këndi', 'Corner kick'), fieldOf({ view: 'third' }));
      b.objects.push(I('ball', 104.4, 0.8, '#fff'), P('home', 7, 105.5, 0.5));
      [[96, 28, 9], [95, 36, 4], [93, 32, 5], [90, 40, 10], [86, 30, 8], [80, 34, 6]].forEach(([x, y, n]) => b.objects.push(P('home', n, x, y)));
      [[104, 34, 1], [102, 30, 2], [99, 30, 4], [99, 36, 5], [101, 39, 3], [97, 26, 6], [95, 40, 8], [92, 33, 10]].forEach(([x, y, n]) => b.objects.push(P('away', n, x, y, n === 1)));
      b.drawings.push(Ln('pass', [{ x: 104.4, y: 0.8 }, { x: 100, y: 15 }, { x: 99.5, y: 33 }], 0, '#facc15', 'curve'));
      b.drawings.push(Ln('run', [{ x: 96, y: 28 }, { x: 100.5, y: 31 }]), Ln('run', [{ x: 95, y: 36 }, { x: 101, y: 35.5 }]), Ln('run', [{ x: 93, y: 32 }, { x: 99, y: 38 }], 0, '#ffffff', 'curve'));
      b.drawings[b.drawings.length - 1].kind === 'line' && ((b.drawings[b.drawings.length - 1] as LineObj).pts = [{ x: 93, y: 32 }, { x: 94, y: 38 }, { x: 99, y: 38 }]);
      return b;
    },
  },
  {
    id: 'freekick', category: 'setpieces', name: () => T('Gjuajtje e lirë me mur', 'Free kick with wall'),
    build: () => {
      const b = newBoard('static', T('Gjuajtje e lirë', 'Free kick'), fieldOf({ view: 'third' }));
      b.objects.push(I('ball', 83, 27, '#fff'), P('home', 10, 81.5, 25.5), P('home', 7, 81.5, 28.5));
      for (let i = 0; i < 4; i++) b.objects.push(P('away', [4, 5, 6, 8][i], 92.2 + i * 0.25, 29.3 + i * 1.6));
      b.objects.push(P('away', 1, 104, 33, true));
      b.drawings.push(Ln('pass', [{ x: 83, y: 27 }, { x: 96, y: 23 }, { x: 105, y: 31 }], 0, '#facc15', 'curve'));
      return b;
    },
  },
  {
    id: 'counter', category: 'animations', name: () => T('Kundërsulm', 'Counter-attack'),
    build: () => {
      const b = newBoard('animated', T('Kundërsulm', 'Counter-attack'));
      const a = P('home', 8, 40, 30), w = P('home', 11, 44, 10), st = P('home', 9, 50, 36), rw = P('home', 7, 44, 58);
      const d1 = P('away', 4, 70, 30), d2 = P('away', 5, 70, 42), d3 = P('away', 6, 58, 34);
      const ball = I('ball', 41.2, 30.8, '#fff');
      b.objects.push(a, w, st, rw, d1, d2, d3, P('away', 1, 103, 34, true), ball);
      const dr = Ln('dribble', [{ x: 40, y: 30 }, { x: 56, y: 26 }]);
      const r1 = Ln('run', [{ x: 44, y: 10 }, { x: 70, y: 12 }]);
      const r2 = Ln('run', [{ x: 50, y: 36 }, { x: 72, y: 36 }]);
      const r3 = Ln('run', [{ x: 44, y: 58 }, { x: 72, y: 54 }]);
      const p1 = Ln('pass', [{ x: 56.5, y: 26.6 }, { x: 72, y: 13 }], 1);
      const r4 = Ln('run', [{ x: 72, y: 36 }, { x: 94, y: 33 }], 1, '#ffffff', 'curve'); r4.pts = [{ x: 72, y: 36 }, { x: 84, y: 38 }, { x: 94, y: 33 }];
      const p2 = Ln('pass', [{ x: 72, y: 13 }, { x: 93.5, y: 32.5 }], 2, '#facc15', 'curve'); p2.pts = [{ x: 72, y: 13 }, { x: 88, y: 16 }, { x: 93.5, y: 32.5 }];
      const s1 = Ln('pass', [{ x: 94, y: 33 }, { x: 105, y: 31.5 }], 3, '#facc15');
      b.drawings.push(dr, r1, r2, r3, p1, r4, p2, s1);
      b.frames = [{},
        { [a.id]: { x: 56, y: 26, via: dr.id }, [ball.id]: { x: 56.5, y: 26.6, via: dr.id }, [w.id]: { x: 70, y: 12, via: r1.id }, [st.id]: { x: 72, y: 36, via: r2.id }, [rw.id]: { x: 72, y: 54, via: r3.id }, [d1.id]: { x: 78, y: 26 }, [d2.id]: { x: 80, y: 40 }, [d3.id]: { x: 62, y: 28 } },
        { [ball.id]: { x: 72, y: 13, via: p1.id }, [st.id]: { x: 94, y: 33, via: r4.id }, [d1.id]: { x: 82, y: 20 }, [d2.id]: { x: 88, y: 38 } },
        { [ball.id]: { x: 93.5, y: 32.5, via: p2.id } },
        { [ball.id]: { x: 105, y: 31.5, via: s1.id } }];
      b.notes = { ...b.notes, title: T('Kundërsulm 4v3', 'Counter-attack 4v3') };
      return b;
    },
  },
];

export const CATEGORIES: { id: string; name: () => string }[] = [
  { id: 'all', name: () => T('Të gjitha', 'All') },
  { id: 'formations', name: () => T('Formacione', 'Formations') },
  { id: 'academy', name: () => T('Akademi U-13–U-19', 'Academy U-13–U-19') },
  { id: 'drills', name: () => T('Ushtrime', 'Drills') },
  { id: 'animations', name: () => T('Animacione', 'Animations') },
  { id: 'setpieces', name: () => T('Goditje standarde', 'Set pieces') },
];

/** Quick one-click scenarios inserted into the current board. */
export function applyFormation(p: Project, b: Board, team: TeamId, name: string) {
  b.objects = b.objects.filter(o => !(o.kind === 'player' && o.team === team));
  formationPositions(b.field.size, name, team).forEach(pos => b.objects.push(P(team, pos.num, pos.x, pos.y, pos.num === 1)));
  void p;
}

export function makeItem(type: ItemType, x: number, y: number): ItemObj {
  const colors: Partial<Record<ItemType, string>> = {
    ball: '#ffffff', cone: '#ff7a1a', disc: '#facc15', pole: '#facc15', flag: '#ef4444', goal: '#ffffff',
    minigoal: '#ffffff', ladder: '#facc15', hurdle: '#ef4444', mannequin: '#2563eb', ring: '#22d3ee', coach: '#e5e7eb', neutral: '#facc15', ballbag: '#334155',
  };
  return I(type, x, y, colors[type] || '#ffffff');
}

export function makePlayer(team: TeamId, num: number, x: number, y: number): PlayerObj { return P(team, num, x, y, num === 1); }
