import type {
  Board, FieldCfg, FramePos, MovableObj, Notes, Project, Settings, Team, TeamId, Pt, LineObj, ClubData, Matchday, Microcycle, MDDay,
} from './types';
import { pointAt, samplePath, fieldDims } from './geometry';
import { migrateItem } from './items';
import { uid, todayISO, addDays } from './util';
export { uid };

export const defaultField = (): FieldCfg => ({
  lines: 'full', size: '11', view: 'full', vertical: false, autoOrient: true, goals: true,
  grass: 'stripes', color1: '#3f9b4a', color2: '#378a42', lineColor: '#f4f7f2',
});

export const defaultEffects = () => ({ connectors: 'none' as const, voronoi: false, highlights: [] as string[] });

export const emptyNotes = (): Notes => ({
  title: '', description: '', objectives: '', duration: '', players: '', equipment: '', coaching: '',
});

const roster = (n = 25) => Array.from({ length: n }, (_, i) => ({ num: i + 1, name: '' }));

export const defaultTeams = (): Record<TeamId, Team> => ({
  home: { name: 'Ekipi A', primary: '#1d4ed8', secondary: '#ffffff', shorts: '#ffffff', socks: '#1d4ed8', numberColor: '#ffffff', gkColor: '#facc15', gkShorts: '#111827', pattern: 'solid', roster: roster() },
  away: { name: 'Ekipi B', primary: '#dc2626', secondary: '#111111', shorts: '#111111', socks: '#dc2626', numberColor: '#ffffff', gkColor: '#22c55e', gkShorts: '#111827', pattern: 'solid', roster: roster() },
});

export const MD_DAYS: MDDay[] = ['MD-4', 'MD-3', 'MD-2', 'MD-1', 'MD', 'MD+1'];

function mondayISO() { const d = new Date(); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return d.toISOString().slice(0, 10); }

export const defaultWeek = (): Microcycle => ({
  weekStart: mondayISO(), opponent: '',
  days: MD_DAYS.map(md => ({ md, focus: '', intensity: 0, minutes: 0 })),
});

export const defaultMatchday = (): Matchday => ({
  opponent: '', date: addDays(todayISO(), 5), time: '15:00', venue: '', competition: '', kit: '', meeting: '',
  formation: '4-3-3', lineup: Array(11).fill(null), bench: [], captain: null,
  setPieces: { corners: '', freeKicks: '', penalties: '', throwIns: '' },
  oppFormation: '', oppStrengths: '', oppWeaknesses: '', oppKeyPlayers: '', gamePlan: '', notes: '',
});

export const defaultClub = (): ClubData => ({ sessions: [], week: defaultWeek(), attendance: {}, matchday: defaultMatchday() });

export function newBoard(type: Board['type'], name: string, field?: FieldCfg): Board {
  return {
    id: uid(), name, type, field: field ? { ...field } : defaultField(),
    objects: [], drawings: [], frames: [{}], notes: emptyNotes(),
  };
}

export function newProject(): Project {
  const b = newBoard('static', 'Skema 1');
  return { version: 2, name: 'Projekt i ri', teams: defaultTeams(), boards: [b], current: b.id, club: defaultClub() };
}

export const defaultSettings = (): Settings => ({
  lang: 'sq', theme: 'dark', easing: 'smooth', stepDuration: 2,
  showHomePath: false, showAwayPath: false, showBallPath: false, ballPathDashed: true, showMoveLines: false, settingsRev: 4,
  possession: true, nameOnTop: false, showNames: true, watermark: true, tokenScale: 1,
  clubName: '', imageHeight: 1536, videoHeight: 1080, videoFps: 30,
  imageFormat: 'png', videoFormat: 'mp4', docFormat: 'pdf', penOnly: false, show3dNumbers: true,
  show3dNames: false, scale3d: 1.3, body3d: 'man', animateGK: true, skinMix: true, quality3d: 'high',
});

// ---------- persistence ----------
const LS_PROJECT = 'ft.project';
const LS_SETTINGS = 'ft.settings';
const LS_LIBRARY = 'ft.library';

export function loadSettings(): Settings {
  try {
    const st: Settings = { ...defaultSettings(), ...JSON.parse(localStorage.getItem(LS_SETTINGS) || '{}') };
    if ((st.settingsRev || 0) < 4) {
      // v0.4: clean, match-like playback (no trails / arrows while the animation runs)
      st.showHomePath = st.showAwayPath = st.showBallPath = false; st.showMoveLines = false; st.settingsRev = 4;
    }
    return st;
  }
  catch { return defaultSettings(); }
}
export function saveSettings(s: Settings) { try { localStorage.setItem(LS_SETTINGS, JSON.stringify(s)); } catch { /* full */ } }

export function loadProject(): Project | null {
  try {
    const raw = localStorage.getItem(LS_PROJECT);
    return raw ? normalizeProject(JSON.parse(raw)) : null;
  } catch { return null; }
}
export function autosave(p: Project) { try { localStorage.setItem(LS_PROJECT, JSON.stringify(p)); } catch { /* full */ } }

export function normalizeProject(p: any): Project {
  if (!p || !Array.isArray(p.boards) || !p.boards.length) throw new Error('bad project');
  const base = newProject();
  const teams = { home: { ...base.teams.home, ...(p.teams?.home || {}) }, away: { ...base.teams.away, ...(p.teams?.away || {}) } };
  (['home', 'away'] as TeamId[]).forEach(id => {
    const t = teams[id] as Team;
    if (!p.teams?.[id]?.socks) t.socks = t.primary;
    if (!Array.isArray(t.roster)) t.roster = roster();
  });
  const boards: Board[] = p.boards.map((b: any) => ({
    ...newBoard(b.type === 'animated' ? 'animated' : 'static', b.name || 'Skema'),
    ...b,
    field: { ...defaultField(), ...(b.field || {}) },
    notes: { ...emptyNotes(), ...(b.notes || {}) },
    frames: Array.isArray(b.frames) && b.frames.length ? b.frames : [{}],
    objects: (b.objects || []).map((o: any) => (o.kind === 'item' ? migrateItem(o) : o)), drawings: b.drawings || [],
  }));
  const current = boards.some(b => b.id === p.current) ? p.current : boards[0].id;
  const dc = defaultClub();
  const club: ClubData = {
    sessions: Array.isArray(p.club?.sessions) ? p.club.sessions : [],
    week: { ...dc.week, ...(p.club?.week || {}) },
    attendance: p.club?.attendance || {},
    matchday: { ...dc.matchday, ...(p.club?.matchday || {}), setPieces: { ...dc.matchday.setPieces, ...(p.club?.matchday?.setPieces || {}) } },
  };
  return { version: 2, name: p.name || 'Projekt', teams, boards, current, club };
}

export interface LibEntry { id: string; name: string; category: string; board: Board; teams?: Project['teams']; created: number; }
export function loadLibrary(): LibEntry[] {
  try { return JSON.parse(localStorage.getItem(LS_LIBRARY) || '[]'); } catch { return []; }
}
export function saveLibrary(l: LibEntry[]) { localStorage.setItem(LS_LIBRARY, JSON.stringify(l)); }

// ---------- history ----------
export class History {
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  push(p: Project) { this.pushStr(JSON.stringify(p)); }
  pushStr(s: string) {
    if (this.undoStack[this.undoStack.length - 1] === s) return;
    this.undoStack.push(s);
    if (this.undoStack.length > 80) this.undoStack.shift();
    this.redoStack = [];
  }
  undo(cur: Project): Project | null {
    const s = this.undoStack.pop();
    if (!s) return null;
    this.redoStack.push(JSON.stringify(cur));
    return JSON.parse(s);
  }
  redo(cur: Project): Project | null {
    const s = this.redoStack.pop();
    if (!s) return null;
    this.undoStack.push(JSON.stringify(cur));
    return JSON.parse(s);
  }
  clear() { this.undoStack = []; this.redoStack = []; }
}

// ---------- animation helpers ----------
export function stepCount(b: Board) { return b.type === 'animated' ? Math.max(1, b.frames.length) : 1; }

export function posAt(b: Board, o: MovableObj, step: number): FramePos {
  for (let j = Math.min(step, b.frames.length - 1); j >= 1; j--) {
    const f = b.frames[j]?.[o.id];
    if (f) return f;
  }
  return { x: o.x, y: o.y };
}

/** Does the object change position during transition k (step k -> k+1)? */
function movesIn(b: Board, o: MovableObj, k: number): boolean {
  if (k < 0 || k >= b.frames.length - 1) return false;
  const n = b.frames[k + 1]?.[o.id];
  if (!n) return false;
  const a = posAt(b, o, k);
  return Math.hypot(n.x - a.x, n.y - a.y) > 0.05;
}

/**
 * Realistic per-object timing.
 * - A passed / shot ball leaves the foot fast and slows down.
 * - Players accelerate from a standstill and decelerate before stopping, but keep running
 *   (no stop) when they also move in the previous / next step.
 */
export function objEase(b: Board, o: MovableObj, k: number, t: number, mode: 'smooth' | 'linear' = 'smooth'): number {
  t = Math.max(0, Math.min(1, t));
  if (mode === 'linear') return t;
  const next = b.frames[k + 1]?.[o.id];
  const via = next?.via ? (b.drawings.find(d => d.id === next.via) as LineObj | undefined) : undefined;
  const isBall = o.kind === 'item' && o.type === 'ball';
  if (isBall && via && (via.style === 'pass' || via.style === 'double')) {
    // short wait for the kick, then a fast ball that decelerates
    const s = Math.max(0, (t - 0.08) / 0.92);
    return 1 - Math.pow(1 - s, 2.2);
  }
  const fromRest = !movesIn(b, o, k - 1), toRest = !movesIn(b, o, k + 1);
  if (fromRest && toRest) {
    // accelerate (~30 % of the time), cruise, decelerate (~30 %) – smootherstep shape
    return t * t * t * (t * (t * 6 - 15) + 10);
  }
  if (fromRest) return 1 - Math.cos(t * Math.PI / 2) // ease-in, ends at running speed
  if (toRest) return Math.sin(t * Math.PI / 2); // keeps running in, slows to a stop
  return t; // running through
}

/** Catmull-Rom (centripetal-like) point for 4 control points. */
function catmull(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const t2 = t * t, t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) };
}

/** Position of an object during transition from step k to k+1 at (linear) time fraction t. */
export function posBetween(b: Board, o: MovableObj, k: number, tRaw: number, mode: 'smooth' | 'linear' = 'smooth'): Pt {
  const a = posAt(b, o, k);
  const next = b.frames[k + 1]?.[o.id];
  if (!next) return { x: a.x, y: a.y };
  const t = objEase(b, o, k, tRaw, mode);
  if (next.via) {
    const l = b.drawings.find(d => d.id === next.via) as LineObj | undefined;
    if (l) {
      const poly = samplePath(l);
      // anchor polyline to actual start/end positions
      const p = pointAt(poly, t);
      const s = poly[0], e = poly[poly.length - 1];
      const dxs = a.x - s.x, dys = a.y - s.y, dxe = next.x - e.x, dye = next.y - e.y;
      return { x: p.x + dxs * (1 - t) + dxe * t, y: p.y + dys * (1 - t) + dye * t };
    }
  }
  if (mode === 'linear') return { x: a.x + (next.x - a.x) * t, y: a.y + (next.y - a.y) * t };
  // smooth curved run through the neighbouring steps (no sharp zig-zag corners)
  const prev = movesIn(b, o, k - 1) ? posAt(b, o, k - 1) : null;
  const after = movesIn(b, o, k + 1) ? posAt(b, o, k + 2) : null;
  if (!prev && !after) return { x: a.x + (next.x - a.x) * t, y: a.y + (next.y - a.y) * t };
  const p0 = prev ? { x: a.x + (prev.x - a.x) * 0.6, y: a.y + (prev.y - a.y) * 0.6 } : { x: 2 * a.x - next.x, y: 2 * a.y - next.y };
  const p3 = after ? { x: next.x + (after.x - next.x) * 0.6, y: next.y + (after.y - next.y) * 0.6 } : { x: 2 * next.x - a.x, y: 2 * next.y - a.y };
  return catmull(p0, a, next, p3, t);
}

export function setPos(b: Board, o: MovableObj, step: number, x: number, y: number) {
  if (b.type !== 'animated' || step === 0) {
    // moving base position: keep later steps that had no own override following
    o.x = x; o.y = y;
  } else {
    while (b.frames.length <= step) b.frames.push({});
    b.frames[step][o.id] = { x, y };
  }
}

export const ease = (kind: Settings['easing'], t: number) =>
  kind === 'linear' ? t : t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export function mirrorBoard(b: Board) {
  const L = fieldDims(b.field.size).L;
  const fx = (x: number) => L - x;
  b.objects.forEach(o => { o.x = fx(o.x); if (o.kind === 'item') o.rot = (180 - o.rot + 360) % 360; });
  b.frames.forEach(f => Object.values(f).forEach(p => { p.x = fx(p.x); }));
  b.drawings.forEach(d => {
    if (d.kind === 'line') d.pts.forEach(p => { p.x = fx(p.x); });
    else if (d.kind === 'shape') { d.x1 = fx(d.x1); d.x2 = fx(d.x2); }
    else d.x = fx(d.x);
  });
}

export function cloneBoard(b: Board): Board {
  const c: Board = JSON.parse(JSON.stringify(b));
  c.id = uid();
  // remap ids to keep them unique
  const map: Record<string, string> = {};
  c.objects.forEach(o => { const n = uid(); map[o.id] = n; o.id = n; });
  c.drawings.forEach(d => { const n = uid(); map[d.id] = n; d.id = n; });
  c.frames = c.frames.map(f => {
    const nf: Record<string, FramePos> = {};
    Object.entries(f).forEach(([k, v]) => { nf[map[k] || k] = { ...v, via: v.via ? map[v.via] : undefined }; });
    return nf;
  });
  return c;
}
