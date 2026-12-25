import type {
  Board, DrawObj, ItemObj, ItemType, LineObj, LineStyle, MovableObj, PathMode, PlayerObj, Project, Pt, Settings, ShapeObj, TeamId, TextObj, Tool,
} from './types';
import {
  History, autosave, cloneBoard, defaultField, loadProject, loadSettings, mirrorBoard, newBoard, newProject,
  normalizeProject, posAt, saveSettings, setPos, stepCount, uid,
} from './store';
import { render, tokenR, itemExtent, lineWidthPx, textBox, drawItemIcon, drawPlayerIcon, objHandles, playerKit, ACCENT } from './render';
import { type View, dist, distToPoly, samplePath, simplify, toScreen, toWorld, fieldDims, viewRect } from './geometry';
import { icon, lineStyleIcon, pathModeIcon } from './icons';
import { T, setLang } from './i18n';
import { h, iconBtn, toast, promptDialog, confirmDialog, choiceDialog, seg, field, swatches, modal } from './ui';
import { FORMATIONS, applyFormation, makePlayer } from './templates';
import { ITEM_DEFS, ITEM_CATS, ITEM_COLORS, itemDef, itemName, makeItem, isPersonItem } from './items';
import { pickFile, isNative, saveBlob } from './platform';
import { openFieldDialog, openBoardsDialog, openShareDialog, openSettingsDialog, openTeamDialog, openLibraryDialog, openEffectsDialog } from './dialogs';
import { escapeHtml } from './util';
import { defaultEffects } from './store';

export type Pending =
  | { kind: 'player'; team: TeamId; num: number }
  | { kind: 'item'; type: ItemType; variant: string; color: string }
  | null;

type Drag =
  | { kind: 'move'; id: string; off: Pt; moved: boolean }
  | { kind: 'draw-move'; id: string; last: Pt; moved: boolean }
  | { kind: 'handle'; id: string; idx: number; moved: boolean }
  | { kind: 'rotate'; id: string; moved: boolean }
  | { kind: 'resize'; id: string; d0: number; s0: number; moved: boolean }
  | { kind: 'line'; pts: Pt[] }
  | { kind: 'shape'; a: Pt; b: Pt }
  | { kind: 'erase' }
  | null;

type Hit =
  | { type: 'handle'; id: string; idx: number }
  | { type: 'h-del' | 'h-rot' | 'h-size'; id: string }
  | { type: 'obj'; id: string }
  | null;

export type PanelTab = 'team' | 'items' | 'props' | 'notes';
export type AppView = 'board' | 'plan' | 'squad' | 'matchday';

export const LINE_STYLES: { id: LineStyle; name: () => string }[] = [
  { id: 'run', name: () => T('Vrapim', 'Run') },
  { id: 'pass', name: () => T('Pasim', 'Pass') },
  { id: 'dribble', name: () => T('Driblim', 'Dribble') },
  { id: 'double', name: () => T('Gjuajtje', 'Shot') },
  { id: 'block', name: () => T('Bllokim', 'Block') },
  { id: 'plain', name: () => T('Vijë', 'Line') },
  { id: 'dashed', name: () => T('Vijë e ndërprerë', 'Dashed line') },
];

export const KIT_COLORS = ['#ffffff', '#111827', '#dc2626', '#1d4ed8', '#0ea5e9', '#16a34a', '#facc15', '#f97316', '#7c3aed', '#be185d', '#78350f', '#9ca3af'];

export class App {
  project: Project;
  settings: Settings;
  history = new History();
  step = 0;
  tool: Tool = 'select';
  lineStyle: LineStyle = 'run';
  pathMode: PathMode = 'straight';
  color = '#ffffff';
  width = 3;
  shapeKind: 'rect' | 'ellipse' = 'rect';
  shapeFill = true;
  shapeDashed = true;
  textSize = 12;
  selectedId: string | null = null;
  pending: Pending = null;
  /** 2D zoom / pan of the pitch (not saved in the project). */
  zoom = { k: 1, x: 0, y: 0 };
  touches = new Map<number, { x: number; y: number }>();
  pinch: { d: number; mx: number; my: number; k: number; x: number; y: number } | null = null;
  panDrag: { sx: number; sy: number; x: number; y: number; moved: boolean } | null = null;
  zoomEl: HTMLElement | null = null;
  tab: PanelTab = 'team';
  tabL: PanelTab = 'team';
  teamTab: TeamId = 'home';
  itemCat = 'cones';
  itemColors: Partial<Record<ItemType, string>> = {};
  playing = false;
  anim: { k: number; t: number } | null = null;
  playT0 = 0;
  dirty = false;
  fileHandle: any = null;
  panelOpen = true;
  sheetOpen = false;
  view: AppView = 'board';

  vw: View | null = null;
  canvas!: HTMLCanvasElement;
  ctx!: CanvasRenderingContext2D;
  dpr = 1;
  cw = 0; ch = 0;
  drag: Drag = null;
  preDrag = '';
  rafPending = false;
  root!: HTMLElement;
  els: Record<string, HTMLElement> = {};
  penDownAt = 0;
  activePointer: number | null = null;
  preview: DrawObj | null = null;

  constructor() {
    this.settings = loadSettings();
    setLang(this.settings.lang);
    this.project = loadProject() || newProject();
  }

  get board(): Board { return this.project.boards.find(b => b.id === this.project.current) || this.project.boards[0]; }
  get compact() { return window.innerWidth <= 1100; }
  /** Effective orientation of the board on this screen. */
  get vertical(): boolean {
    const f = this.board.field;
    if (f.autoOrient) return window.innerHeight > window.innerWidth;
    return f.vertical;
  }
  get split() { return !this.compact && this.vertical && this.view === 'board'; }

  // ---------------- boot ----------------
  mount(root: HTMLElement) {
    this.root = root;
    this.applyTheme();
    root.innerHTML = '';
    const top = h('header', { class: 'topbar' });
    const toolbar = h('div', { class: 'toolbar' });
    const subbar = h('div', { class: 'subbar' });
    this.canvas = h('canvas', { class: 'board-canvas' });
    const hint = h('div', { class: 'stage-hint' });
    const stage = h('section', { class: 'stage' }, h('div', { class: 'canvas-wrap' }, this.canvas, hint, this.buildZoomControl()));
    const sideL = h('aside', { class: 'side side-l' });
    const side = h('aside', { class: 'side side-r' });
    const main = h('div', { class: 'main' }, sideL, stage, side);
    const animbar = h('div', { class: 'animbar' });
    const bottomnav = h('nav', { class: 'bottomnav' });
    const boardView = h('section', { class: 'board-view' }, toolbar, subbar, main, animbar, bottomnav);
    const page = h('section', { class: 'page-view' });
    root.append(top, boardView, page);
    this.els = { top, toolbar, subbar, stage, side, sideL, animbar, hint, main, bottomnav, boardView, page };
    this.ctx = this.canvas.getContext('2d')!;

    new ResizeObserver(() => this.resize()).observe(this.canvas.parentElement!);
    let lastCompact = this.compact, lastVert = this.vertical;
    window.addEventListener('resize', () => {
      if (this.compact !== lastCompact || this.vertical !== lastVert) { lastCompact = this.compact; lastVert = this.vertical; this.refreshAll(); }
    });
    this.bindCanvas();
    this.bindKeys();
    this.refreshAll();
    window.addEventListener('beforeunload', () => autosave(this.project));
  }

  applyTheme() { document.documentElement.dataset.theme = this.settings.theme; }

  /** Give the side panel(s) the space that would otherwise be empty grass beside the pitch. */
  layoutPanels() {
    const main = this.els.main;
    if (!main || this.compact || !this.panelOpen || this.view !== 'board') { main?.style.removeProperty('--side-w'); return; }
    const W = main.clientWidth, H = main.clientHeight - 16;
    if (W < 200 || H < 100) return;
    const r = viewRect(this.board.field);
    const ratio = this.vertical ? r.h / r.w : r.w / r.h;
    const need = H * ratio + 16;
    const sides = this.split ? 2 : 1;
    const w = Math.round(Math.max(340, Math.min(this.split ? 460 : 620, (W - need) / sides)));
    if (main.style.getPropertyValue('--side-w') !== w + 'px') main.style.setProperty('--side-w', w + 'px');
  }

  resize() {
    this.layoutPanels();
    const wrap = this.canvas.parentElement!;
    const r = wrap.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.cw = Math.max(50, r.width); this.ch = Math.max(50, r.height);
    this.canvas.width = Math.round(this.cw * this.dpr);
    this.canvas.height = Math.round(this.ch * this.dpr);
    this.canvas.style.width = this.cw + 'px';
    this.canvas.style.height = this.ch + 'px';
    this.draw();
  }

  requestDraw() {
    if (this.rafPending) return;
    this.rafPending = true;
    requestAnimationFrame(() => { this.rafPending = false; this.draw(); });
  }

  draw() {
    if (!this.cw || this.view !== 'board') return;
    this.vw = render(this.ctx, this.cw, this.ch, this.dpr, {
      project: this.project, board: this.board, settings: this.settings,
      step: this.step, anim: this.anim, mode: this.playing ? 'play' : 'edit',
      selectedId: this.selectedId, preview: this.preview, vertical: this.vertical, zoom: this.zoom,
    });
    this.updateZoomLabel();
  }

  // ---------------- 2D zoom / pan ----------------
  clampPan() {
    const z = this.zoom;
    const mx = Math.max(0, (z.k - 1) * this.cw / 2 + 40), my = Math.max(0, (z.k - 1) * this.ch / 2 + 40);
    z.x = Math.max(-mx, Math.min(mx, z.x)); z.y = Math.max(-my, Math.min(my, z.y));
    if (z.k <= 1.001) { z.k = 1; z.x = 0; z.y = 0; }
  }
  /** Zoom to factor k keeping the screen point (sx, sy) fixed. */
  zoomAt(k: number, sx = this.cw / 2, sy = this.ch / 2) {
    const z = this.zoom;
    k = Math.max(1, Math.min(6, k));
    const cx = this.cw / 2, cy = this.ch / 2;
    const p0x = cx + (sx - cx - z.x) / z.k, p0y = cy + (sy - cy - z.y) / z.k;
    z.x = sx - cx - k * (p0x - cx); z.y = sy - cy - k * (p0y - cy); z.k = k;
    this.clampPan(); this.requestDraw();
  }
  resetZoom() { this.zoom = { k: 1, x: 0, y: 0 }; this.requestDraw(); }
  updateZoomLabel() {
    const l = this.zoomEl?.querySelector('.zl'); if (l) l.textContent = Math.round(this.zoom.k * 100) + '%';
    const p = this.zoomEl?.querySelector('.pl');
    const o = this.findObj(this.selectedId);
    const one = !!o && (o.kind === 'player' || o.kind === 'item');
    if (p) p.textContent = Math.round((one ? ((o as MovableObj).scale || 1) : this.settings.tokenScale) * 100) + '%';
    const lb = this.zoomEl?.querySelector('.zc-who'); if (lb) lb.textContent = one ? T('I zgjedhuri', 'Selected') : T('Të gjithë', 'All');
    this.zoomEl?.querySelector('.zc-size')?.classList.toggle('one', one);
  }
  buildZoomControl() {
    const btn = (ic: string, title: string, fn: () => void, txt?: string) => h('button', { class: 'zc-btn', title, onclick: (e: Event) => { e.stopPropagation(); fn(); }, html: txt ?? icon(ic, 18) });
    const size = (d: number) => {
      const o = this.findObj(this.selectedId);
      if (o && (o.kind === 'player' || o.kind === 'item')) {
        // only the selected player / equipment
        if (o.locked) { toast(T('Objekti është i kyçur.', 'The object is locked.')); return; }
        this.commit(() => { o.scale = Math.max(0.4, Math.min(3, +((o.scale || 1) + d).toFixed(2))); });
        this.renderSub();
      } else {
        this.settings.tokenScale = Math.max(0.5, Math.min(2.5, +(this.settings.tokenScale + d).toFixed(2))); this.saveSettings();
      }
      this.requestDraw();
    };
    this.zoomEl = h('div', { class: 'zoom-ctl' },
      h('div', { class: 'zc-grp', title: T('Zmadhimi i fushës', 'Pitch zoom') },
        btn('', T('Zvogëlo fushën', 'Zoom out'), () => this.zoomAt(this.zoom.k / 1.25), '−'),
        h('button', { class: 'zc-btn zl', title: T('Kthe në 100%', 'Reset to 100%'), onclick: (e: Event) => { e.stopPropagation(); this.resetZoom(); } }, '100%'),
        btn('', T('Zmadho fushën', 'Zoom in'), () => this.zoomAt(this.zoom.k * 1.25), '+')),
      h('div', { class: 'zc-grp zc-size', title: T('Madhësia: e objektit të zgjedhur, ose e të gjithëve kur s\'ka zgjedhje', 'Size: of the selected object, or of all when nothing is selected') },
        h('span', { class: 'zc-ic', html: icon('person', 16) }), h('span', { class: 'zc-who' }, T('Të gjithë', 'All')),
        btn('', T('Lojtarë më të vegjël', 'Smaller players'), () => size(-0.1), '−'),
        h('span', { class: 'zc-btn pl' }, '100%'),
        btn('', T('Lojtarë më të mëdhenj', 'Bigger players'), () => size(0.1), '+')),
    );
    return this.zoomEl;
  }

  refreshAll() {
    this.renderTop();
    const isBoard = this.view === 'board';
    this.els.boardView.style.display = isBoard ? '' : 'none';
    this.els.page.style.display = isBoard ? 'none' : '';
    if (!isBoard) { this.renderPage(); return; }
    this.renderToolbar(); this.renderSub(); this.renderSide(); this.renderAnimBar(); this.renderHint(); this.renderBottomNav();
    this.els.main.classList.toggle('split', this.split);
    this.els.main.classList.toggle('panel-closed', !this.compact && !this.panelOpen);
    this.els.main.classList.toggle('sheet-open', this.compact && this.sheetOpen);
    this.layoutPanels();
    this.requestDraw();
  }

  setView(v: AppView) {
    this.stop();
    this.view = v;
    this.refreshAll();
  }

  async renderPage() {
    const page = this.els.page;
    const view = this.view;
    let mod: any;
    if (view === 'plan') mod = await import('./views/plan');
    else if (view === 'squad') mod = await import('./views/squad');
    else mod = await import('./views/matchday');
    if (this.view !== view) return;
    page.innerHTML = '';
    if (view === 'plan') mod.renderPlan(this, page);
    else if (view === 'squad') mod.renderSquad(this, page);
    else mod.renderMatchday(this, page);
  }

  // ---------------- state changes ----------------
  commit(fn: () => void, refresh = true) {
    this.history.push(this.project);
    fn();
    this.changed(refresh);
  }
  changed(refresh = true) {
    this.dirty = true;
    autosave(this.project);
    if (refresh && this.view === 'board') { this.renderSide(); this.renderAnimBar(); this.renderSub(); }
    this.renderTop();
    this.requestDraw();
  }
  setProject(p: Project, resetHistory = true) {
    this.stop();
    this.project = p; this.step = 0; this.selectedId = null; this.pending = null;
    if (resetHistory) this.history.clear();
    autosave(p);
    this.refreshAll();
  }
  undo() { const p = this.history.undo(this.project); if (p) { this.project = p; this.afterHistory(); } }
  redo() { const p = this.history.redo(this.project); if (p) { this.project = p; this.afterHistory(); } }
  afterHistory() {
    this.selectedId = null;
    this.step = Math.min(this.step, stepCount(this.board) - 1);
    autosave(this.project); this.dirty = true;
    this.refreshAll();
  }
  saveSettings() { saveSettings(this.settings); }

  selectBoard(id: string) {
    this.stop();
    this.project.current = id; this.step = 0; this.selectedId = null; this.zoom = { k: 1, x: 0, y: 0 };
    autosave(this.project);
    this.view = 'board';
    this.refreshAll();
  }

  setTool(t: Tool) {
    this.tool = t; this.pending = null;
    if (t !== 'select') this.selectedId = null;
    this.renderToolbar(); this.renderSub(); this.renderHint(); this.renderSide(); this.requestDraw();
  }

  select(id: string | null) {
    this.selectedId = id;
    this.renderSub(); this.renderSide(); this.requestDraw();
  }

  // ---------------- objects ----------------
  findObj(id: string | null) {
    if (!id) return null;
    return (this.board.objects.find(o => o.id === id) as MovableObj | undefined) || this.board.drawings.find(d => d.id === id) || null;
  }

  removeObj(id: string) {
    const b = this.board;
    b.objects = b.objects.filter(o => o.id !== id);
    b.drawings = b.drawings.filter(d => d.id !== id);
    b.frames.forEach(f => { delete f[id]; Object.values(f).forEach(p => { if (p.via === id) delete p.via; }); });
    if (b.effects) b.effects.highlights = b.effects.highlights.filter(x => x !== id);
    if (this.selectedId === id) this.selectedId = null;
  }

  deleteSelected() {
    if (!this.selectedId) return;
    const id = this.selectedId;
    if (this.findObj(id)?.locked) { toast(T('Objekti është i kyçur. Zhbllokoje fillimisht.', 'The object is locked. Unlock it first.')); return; }
    this.commit(() => this.removeObj(id));
  }

  duplicateSelected() {
    const o = this.findObj(this.selectedId);
    if (!o) return;
    const c = JSON.parse(JSON.stringify(o));
    c.id = uid();
    const off = 2;
    if ('pts' in c) c.pts.forEach((p: Pt) => { p.x += off; p.y += off; });
    else if (c.kind === 'shape') { c.x1 += off; c.x2 += off; c.y1 += off; c.y2 += off; }
    else { c.x += off; c.y += off; }
    if (c.kind === 'player') c.num = this.nextNum(c.team) ?? c.num;
    this.commit(() => {
      if (c.kind === 'player' || c.kind === 'item') this.board.objects.push(c); else this.board.drawings.push(c);
      this.selectedId = c.id;
    });
  }

  nextNum(team: TeamId): number | null {
    const used = new Set(this.board.objects.filter(o => o.kind === 'player' && o.team === team).map(o => (o as PlayerObj).num));
    const r = this.project.teams[team].roster.slice().sort((a, b) => a.num - b.num).find(x => !used.has(x.num));
    if (r) return r.num;
    for (let n = 1; n < 100; n++) if (!used.has(n)) return n;
    return null;
  }

  placeAt(w: Pt) {
    const pd = this.pending;
    if (!pd) return;
    const b = this.board;
    if (pd.kind === 'player') {
      const r = this.project.teams[pd.team].roster.find(x => x.num === pd.num);
      const p = makePlayer(pd.team, pd.num, w.x, w.y);
      if (r?.pos === 'GK') p.gk = true;
      this.commit(() => { b.objects.push(p); });
      this.selectedId = p.id;
    } else {
      const it = makeItem(pd.type, w.x, w.y, pd.variant, pd.color);
      if (pd.type === 'goal') it.rot = w.x > fieldDims(b.field.size).L / 2 ? 0 : 180;
      this.commit(() => { b.objects.push(it); });
      this.selectedId = it.id;
    }
    // placed once: the object is selected so it can be moved, resized, copied or deleted from its options
    this.pending = null;
    this.renderHint(); this.renderSide(); this.renderSub(); this.renderToolbar(); this.requestDraw();
  }

  // ---------------- animation ----------------
  addStep() {
    const b = this.board;
    if (b.type !== 'animated') return;
    this.commit(() => { b.frames.push({}); });
    this.step = b.frames.length - 1;
    this.renderAnimBar(); this.requestDraw();
  }

  deleteStep() {
    const b = this.board;
    if (b.type !== 'animated' || b.frames.length <= 1) return;
    const k = this.step;
    this.commit(() => {
      if (k === 0) {
        const f1 = b.frames[1] || {};
        b.objects.forEach(o => { const p = f1[o.id]; if (p) { o.x = p.x; o.y = p.y; } });
        b.frames.splice(1, 1);
        b.drawings = b.drawings.filter(d => d.step !== 0).map(d => (d.step > 0 ? { ...d, step: d.step - 1 } : d));
      } else {
        b.frames.splice(k, 1);
        b.drawings = b.drawings.filter(d => d.step !== k).map(d => (d.step > k ? { ...d, step: d.step - 1 } : d));
      }
    });
    this.step = Math.max(0, Math.min(k, b.frames.length - 1) - (k > 0 ? 1 : 0));
    this.renderAnimBar(); this.requestDraw();
  }

  generateFromArrows() {
    const b = this.board;
    if (b.type !== 'animated') return;
    const k = this.step;
    const lines = b.drawings.filter(d => d.kind === 'line' && d.step === k && ['run', 'pass', 'dribble', 'double'].includes(d.style)) as LineObj[];
    if (!lines.length) { toast(T('Vizato fillimisht shigjeta nga lojtarët ose topi në këtë hap.', 'First draw arrows from players or the ball in this step.')); return; }
    const v = this.vw!;
    const tol = (tokenR(v, this.settings) * 1.8) / v.s;
    let count = 0;
    this.commit(() => {
      while (b.frames.length <= k + 1) b.frames.push({});
      const f = b.frames[k + 1];
      const used = new Set<string>();
      const balls = b.objects.filter(o => o.kind === 'item' && o.type === 'ball');
      const players = b.objects.filter(o => o.kind === 'player');
      for (const l of lines) {
        const start = l.pts[0], end = l.pts[l.pts.length - 1];
        const isPass = l.style === 'pass' || l.style === 'double';
        const nearest = (list: MovableObj[]) => {
          let best: MovableObj | null = null; let bd = tol;
          for (const o of list) { if (used.has(o.id)) continue; const d = dist(posAt(b, o, k), start); if (d < bd) { bd = d; best = o; } }
          return best;
        };
        let best: MovableObj | null = nearest(isPass ? balls : players) || nearest(isPass ? players : balls);
        if (!best) continue;
        if (isPass && best.kind === 'player') {
          const pp = posAt(b, best, k);
          const ball = balls.find(x => !used.has(x.id) && dist(posAt(b, x, k), pp) < tol * 1.4);
          if (ball) best = ball;
        }
        used.add(best.id);
        f[best.id] = { x: end.x, y: end.y, via: l.id };
        count++;
        if (l.style === 'dribble' && best.kind === 'player') {
          const pp = posAt(b, best, k);
          const ball = balls.find(x => !used.has(x.id) && dist(posAt(b, x, k), pp) < tol * 1.4);
          if (ball) {
            const bp = posAt(b, ball, k);
            used.add(ball.id);
            f[ball.id] = { x: end.x + (bp.x - pp.x), y: end.y + (bp.y - pp.y), via: l.id };
          }
        }
      }
    });
    if (count) {
      this.step = k + 1;
      toast(T(`U krijua hapi ${k + 2} nga ${count} shigjeta.`, `Step ${k + 2} created from ${count} arrows.`), 'ok');
    } else toast(T('Asnjë shigjetë nuk nis nga një lojtar ose top.', 'No arrow starts at a player or ball.'));
    this.renderAnimBar(); this.requestDraw();
  }

  play() {
    const b = this.board;
    if (b.type !== 'animated' || stepCount(b) < 2) { toast(T('Shto të paktën 2 hapa për të luajtur animacionin.', 'Add at least 2 steps to play the animation.')); return; }
    this.selectedId = null;
    this.playing = true;
    const start = this.step >= stepCount(b) - 1 ? 0 : this.step;
    this.playT0 = performance.now() - start * this.settings.stepDuration * 1000;
    this.renderAnimBar();
    const loop = () => {
      if (!this.playing) return;
      const el = (performance.now() - this.playT0) / 1000;
      const dur = this.settings.stepDuration;
      const k = Math.floor(el / dur);
      const n = stepCount(this.board);
      if (k >= n - 1) {
        this.anim = null; this.step = n - 1; this.playing = false;
        this.renderAnimBar(); this.draw();
        return;
      }
      this.step = k;
      this.anim = { k, t: (el - k * dur) / dur };
      this.draw();
      this.updateStepChips();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  stop() { if (this.playing) { this.playing = false; this.anim = null; this.renderAnimBar(); this.requestDraw(); } }

  // ---------------- file ops ----------------
  async newProjectFlow() {
    if (this.dirty) {
      const c = await choiceDialog(T('Projekt i ri', 'New project'), T('Ndryshimet e paruajtura do të humbasin. Dëshironi t\'i ruani para se të krijoni një projekt të ri?', 'Unsaved changes will be lost. Save them before creating a new project?'), [
        { id: 'cancel', label: T('Anulo', 'Cancel') }, { id: 'no', label: T('Jo', 'No') }, { id: 'yes', label: T('Po, ruaj', 'Yes, save'), kind: 'primary' },
      ]);
      if (!c || c === 'cancel') return;
      if (c === 'yes' && !(await this.saveProject(false))) return;
    }
    const p = newProject();
    p.teams = JSON.parse(JSON.stringify(this.project.teams));
    this.fileHandle = null;
    this.setProject(p);
    this.dirty = false;
  }

  async saveProject(saveAs: boolean): Promise<boolean> {
    const data = JSON.stringify(this.project, null, 1);
    const blob = new Blob([data], { type: 'application/json' });
    const name = (this.project.name || 'projekt').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '_') + '.ftac';
    try {
      if (!saveAs && this.fileHandle) {
        const ws = await this.fileHandle.createWritable(); await ws.write(blob); await ws.close();
      } else if (!isNative() && typeof (window as any).showSaveFilePicker === 'function') {
        const handle = await (window as any).showSaveFilePicker({ suggestedName: name, types: [{ description: 'Football Tactics', accept: { 'application/json': ['.ftac'] } }] });
        const ws = await handle.createWritable(); await ws.write(blob); await ws.close();
        this.fileHandle = handle;
      } else {
        const r = await saveBlob(blob, name, 'Football Tactics');
        if (!r) return false;
      }
      this.dirty = false;
      this.renderTop();
      toast(T('Projekti u ruajt.', 'Project saved.'), 'ok');
      return true;
    } catch (e: any) {
      if (e?.name !== 'AbortError') toast(T('Ruajtja dështoi: ', 'Save failed: ') + (e?.message || e), 'err');
      return false;
    }
  }

  async openProject() {
    let file: File | null = null;
    this.fileHandle = null;
    if (!isNative() && typeof (window as any).showOpenFilePicker === 'function') {
      try {
        const [hd] = await (window as any).showOpenFilePicker({ types: [{ description: 'Football Tactics', accept: { 'application/json': ['.ftac', '.json'] } }] });
        file = await hd.getFile(); this.fileHandle = hd;
      } catch (e: any) { if (e?.name === 'AbortError') return; }
    }
    if (!file) file = await pickFile('.ftac,.json,application/json');
    if (!file) return;
    try {
      const p = normalizeProject(JSON.parse(await file.text()));
      this.setProject(p); this.dirty = false;
      toast(T('Projekti u hap.', 'Project opened.'), 'ok');
    } catch {
      toast(T('Skedari nuk është projekt i vlefshëm i Football Tactics.', 'Not a valid Football Tactics project file.'), 'err');
    }
  }

  async open3D() {
    this.stop();
    try {
      const m = await import('./three3d');
      m.open3D(this);
    } catch (e: any) {
      toast(T('Pamja 3D nuk u hap: ', '3D view failed: ') + (e?.message || e), 'err');
    }
  }

  // ======================= RENDER UI =======================
  menuActions() {
    return [
      { ic: 'new', label: T('Projekt i ri', 'New project'), fn: () => this.newProjectFlow() },
      { ic: 'open', label: T('Hap projekt', 'Open project'), fn: () => this.openProject() },
      { ic: 'save', label: T('Ruaj', 'Save'), fn: () => this.saveProject(false) },
      { ic: 'saveas', label: T('Ruaj si…', 'Save as…'), fn: () => this.saveProject(true) },
      { ic: 'boards', label: T('Skemat', 'Boards'), fn: () => openBoardsDialog(this) },
      { ic: 'field', label: T('Fusha', 'Field'), fn: () => openFieldDialog(this) },
      { ic: 'library', label: T('Biblioteka', 'Library'), fn: () => openLibraryDialog(this) },
      { ic: 'cube', label: T('Pamja 3D', '3D view'), fn: () => this.open3D() },
      { ic: 'share', label: T('Eksporto', 'Export'), fn: () => openShareDialog(this) },
      { ic: 'settings', label: T('Cilësimet', 'Settings'), fn: () => openSettingsDialog(this) },
    ];
  }

  openMenuSheet() {
    let close = () => {};
    const list = h('div', { class: 'menu-sheet' }, ...this.menuActions().map(a => h('button', { class: 'menu-item', html: icon(a.ic, 22) + `<span>${a.label}</span>`, onclick: () => { close(); a.fn(); } })));
    close = modal(T('Menyja', 'Menu'), list, [], { cls: 'sheet' });
  }

  renderTop() {
    const t = this.els.top;
    t.innerHTML = '';
    const nameBtn = h('button', { class: 'proj-name', title: T('Riemërto projektin', 'Rename project'), onclick: async () => {
      const n = await promptDialog(T('Emri i projektit', 'Project name'), this.project.name);
      if (n !== null && n.trim()) this.commit(() => { this.project.name = n.trim(); });
    } }, this.project.name + (this.dirty ? ' •' : ''));
    const nav = h('nav', { class: 'nav-tabs' }, ...([
      { id: 'board', ic: 'field', label: T('Tabela', 'Board') },
      { id: 'plan', ic: 'calendar', label: T('Stërvitja', 'Training') },
      { id: 'squad', ic: 'roster', label: T('Lojtarët', 'Squad') },
      { id: 'matchday', ic: 'star', label: 'Matchday' },
    ] as const).map(n => h('button', { class: this.view === n.id ? 'on' : '', title: n.label, onclick: () => this.setView(n.id), html: icon(n.ic, 18) + `<span>${n.label}</span>` })));
    const actions = h('div', { class: 'top-actions' });
    if (this.compact) {
      actions.append(
        iconBtn('save', T('Ruaj', 'Save'), () => this.saveProject(false)),
        iconBtn('share', T('Eksporto', 'Export'), () => openShareDialog(this), { cls: 'accent' }),
        iconBtn('menu', T('Menyja', 'Menu'), () => this.openMenuSheet()),
      );
    } else {
      actions.append(
        iconBtn('new', T('Projekt i ri', 'New project'), () => this.newProjectFlow()),
        iconBtn('open', T('Hap projekt', 'Open project'), () => this.openProject()),
        iconBtn('save', T('Ruaj (Ctrl+S)', 'Save (Ctrl+S)'), () => this.saveProject(false)),
        iconBtn('saveas', T('Ruaj si…', 'Save as…'), () => this.saveProject(true)),
        h('span', { class: 'sep' }),
        iconBtn('boards', T('Skemat e projektit', 'Project boards'), () => openBoardsDialog(this), { label: T('Skemat', 'Boards') }),
        iconBtn('field', T('Fusha', 'Field'), () => openFieldDialog(this), { label: T('Fusha', 'Field') }),
        iconBtn('library', T('Biblioteka & shabllonet', 'Library & templates'), () => openLibraryDialog(this), { label: T('Biblioteka', 'Library') }),
        iconBtn('cube', T('Pamja 3D', '3D view'), () => this.open3D(), { label: '3D' }),
        iconBtn('share', T('Eksporto & ndaj', 'Export & share'), () => openShareDialog(this), { label: T('Eksporto', 'Export'), cls: 'accent' }),
        h('span', { class: 'sep' }),
        iconBtn('settings', T('Cilësimet', 'Settings'), () => openSettingsDialog(this)),
      );
      if (this.view === 'board') actions.append(iconBtn('panel', T('Paneli anësor', 'Side panel'), () => { this.panelOpen = !this.panelOpen; this.refreshAll(); }, { active: this.panelOpen }));
    }
    t.append(
      h('div', { class: 'brand' }, h('span', { class: 'brand-logo', html: icon('logo', 26) }), h('span', { class: 'brand-name' }, h('b', {}, 'Football'), ' Tactics'), nameBtn),
      nav, actions,
    );
  }

  /** Main tools row (under the program name). */
  renderToolbar() {
    const r = this.els.toolbar;
    r.innerHTML = '';
    const tools: { id: Tool; ic: string; name: string; key: string }[] = [
      { id: 'select', ic: 'select', name: T('Zgjidh', 'Select'), key: 'V' },
      { id: 'line', ic: 'line', name: T('Shigjeta', 'Arrows'), key: 'L' },
      { id: 'shape', ic: 'shape', name: T('Zona', 'Zones'), key: 'Z' },
      { id: 'text', ic: 'text', name: T('Tekst', 'Text'), key: 'T' },
      { id: 'eraser', ic: 'eraser', name: T('Gomë', 'Eraser'), key: 'E' },
    ];
    const lbl = (s: string) => (window.innerWidth < 520 || window.innerHeight < 560 ? '' : s);
    const grp = h('div', { class: 'tb-grp' });
    tools.forEach(tl => grp.append(iconBtn(tl.ic, `${tl.name} (${tl.key})`, () => this.setTool(tl.id), { active: this.tool === tl.id && !this.pending, label: lbl(tl.name) })));
    r.append(grp);
    r.append(h('div', { class: 'tb-grp' },
      iconBtn('undo', T('Zhbëj (Ctrl+Z)', 'Undo (Ctrl+Z)'), () => this.undo(), { label: this.compact ? '' : T('Zhbëj', 'Undo') }),
      iconBtn('redo', T('Ribëj (Ctrl+Y)', 'Redo (Ctrl+Y)'), () => this.redo(), { label: this.compact ? '' : T('Ribëj', 'Redo') }),
    ));
    const fx = this.board.effects;
    const fxOn = !!fx && (fx.connectors !== 'none' || fx.voronoi || fx.highlights.length > 0);
    r.append(h('div', { class: 'tb-grp' },
      iconBtn('effects', T('Efektet: lidhjet, gjurma, theksimet, Voronoi', 'Effects: connectors, trail, highlights, Voronoi'), () => openEffectsDialog(this), { label: this.compact || window.innerHeight < 560 ? '' : T('Efektet', 'Effects'), active: fxOn }),
    ));
    r.append(h('div', { class: 'tb-grp' },
      iconBtn('clear', T('Pastro skemën', 'Clear board'), async () => {
        if (await confirmDialog(T('Të fshihen të gjithë lojtarët, pajisjet dhe vizatimet nga kjo skemë?', 'Delete all players, equipment and drawings from this board?'), T('Pastro', 'Clear'), true))
          this.commit(() => { const b = this.board; b.objects = []; b.drawings = []; b.frames = [{}]; this.step = 0; this.selectedId = null; });
      }, { label: this.compact ? '' : T('Pastro', 'Clear') }),
    ));
    if (this.compact) r.append(h('div', { class: 'tb-grp' }, iconBtn('cube', '3D', () => this.open3D(), { label: '3D' })));
  }

  /** Sub-options of the active tool (or of the selected object). */
  renderSub() {
    const o = this.els.subbar;
    if (!o) return;
    o.innerHTML = '';
    o.classList.remove('idle');
    const grp = (...c: Node[]) => h('div', { class: 'opt-grp' }, ...c);
    const label = (s: string) => h('span', { class: 'opt-lbl' }, s);
    const colorRow = () => swatches(this.color, c => { this.color = c; });
    if (this.tool === 'line') {
      o.append(grp(...LINE_STYLES.map(s => h('button', { class: `opt ${this.lineStyle === s.id ? 'on' : ''}`, title: s.name(), html: lineStyleIcon(s.id), onclick: () => { this.lineStyle = s.id; this.renderSub(); } }))));
      o.append(grp(...(['straight', 'curve', 'free'] as PathMode[]).map(m => h('button', {
        class: `opt ${this.pathMode === m ? 'on' : ''}`, title: m === 'straight' ? T('E drejtë', 'Straight') : m === 'curve' ? T('E lakuar', 'Curved') : T('Dorë e lirë', 'Freehand'),
        html: pathModeIcon(m), onclick: () => { this.pathMode = m; this.renderSub(); },
      }))));
      o.append(grp(...[2, 3, 5].map(w => h('button', { class: `opt w ${this.width === w ? 'on' : ''}`, title: T('Trashësia', 'Thickness'), onclick: () => { this.width = w; this.renderSub(); } }, h('i', { style: { height: w + 'px' } })))));
      o.append(grp(colorRow()));
      return;
    }
    if (this.tool === 'shape') {
      o.append(grp(
        h('button', { class: `opt ${this.shapeKind === 'rect' ? 'on' : ''}`, onclick: () => { this.shapeKind = 'rect'; this.renderSub(); } }, T('Drejtkëndësh', 'Rectangle')),
        h('button', { class: `opt ${this.shapeKind === 'ellipse' ? 'on' : ''}`, onclick: () => { this.shapeKind = 'ellipse'; this.renderSub(); } }, T('Elips', 'Ellipse')),
      ));
      o.append(grp(
        h('button', { class: `opt ${this.shapeFill ? 'on' : ''}`, onclick: () => { this.shapeFill = !this.shapeFill; this.renderSub(); } }, T('Mbushje', 'Fill')),
        h('button', { class: `opt ${this.shapeDashed ? 'on' : ''}`, onclick: () => { this.shapeDashed = !this.shapeDashed; this.renderSub(); } }, T('E ndërprerë', 'Dashed')),
      ));
      if (this.color === '#ffffff') this.color = '#facc15';
      o.append(grp(colorRow()));
      return;
    }
    if (this.tool === 'text') {
      o.append(grp(label(T('Madhësia', 'Size')), ...[9, 12, 16, 22].map(s => h('button', { class: `opt ${this.textSize === s ? 'on' : ''}`, onclick: () => { this.textSize = s; this.renderSub(); } }, String(s)))));
      o.append(grp(colorRow()));
      return;
    }
    if (this.tool === 'eraser') { o.append(grp(label(T('Prek ose tërhiq mbi objektet për t\'i fshirë', 'Tap or drag over objects to delete them')))); return; }

    // select tool: quick actions for the selection
    const sel = this.findObj(this.selectedId);
    const upd = (fn: () => void) => this.commit(fn, true);
    const lockBtn = (o: { locked?: boolean }) => iconBtn(o.locked ? 'lock' : 'unlock', o.locked ? T('E kyçur – kliko për ta zhbllokuar', 'Locked – click to unlock') : T('Kyçe (nuk lëviz dot)', 'Lock (cannot be moved)'), () => upd(() => { o.locked = !o.locked || undefined; }), { active: !!o.locked, label: o.locked ? T('E kyçur', 'Locked') : '' });
    const hlBtn = (id: string) => {
      const on = !!this.board.effects?.highlights.includes(id);
      return iconBtn('spot', T('Thekso me prozhektor', 'Highlight with a spotlight'), () => upd(() => {
        const fx = (this.board.effects ||= defaultEffects());
        fx.highlights = on ? fx.highlights.filter(x => x !== id) : [...fx.highlights, id];
      }), { active: on, label: T('Thekso', 'Highlight') });
    };
    const delGrp = (o?: { locked?: boolean }) => grp(...(o ? [lockBtn(o)] : []), iconBtn('copy', T('Dyfisho', 'Duplicate'), () => this.duplicateSelected()), iconBtn('trash', T('Fshi (Delete)', 'Delete'), () => this.deleteSelected(), { cls: 'danger', disabled: !!o?.locked }));
    if (sel && sel.kind === 'item') {
      o.append(grp(label(itemName(sel))));
      if (!isPersonItem(sel.type)) {
        o.append(grp(
          iconBtn('rotate', T('Rrotullo majtas 15°', 'Rotate left 15°'), () => upd(() => { sel.rot = (sel.rot - 15 + 360) % 360; }), { cls: 'flip' }),
          h('span', { class: 'opt-lbl' }, `${Math.round(sel.rot)}°`),
          iconBtn('rotate', T('Rrotullo djathtas 15°', 'Rotate right 15°'), () => upd(() => { sel.rot = (sel.rot + 15) % 360; })),
          h('button', { class: 'opt', title: T('Rrotullo 90°', 'Rotate 90°'), onclick: () => upd(() => { sel.rot = (sel.rot + 90) % 360; }) }, '90°'),
          h('button', { class: `opt ${sel.flipX ? 'on' : ''}`, title: T('Pasqyro horizontalisht', 'Flip horizontally'), onclick: () => upd(() => { sel.flipX = !sel.flipX; }) }, '⇋'),
          h('button', { class: `opt ${sel.flipY ? 'on' : ''}`, title: T('Përmbys (lart–poshtë)', 'Flip vertically'), onclick: () => upd(() => { sel.flipY = !sel.flipY; }) }, '⇅'),
        ));
      }
      o.append(grp(
        iconBtn('minus', T('Zvogëlo', 'Smaller'), () => upd(() => { sel.scale = Math.max(0.3, +(sel.scale - 0.1).toFixed(2)); })),
        h('span', { class: 'opt-lbl' }, `${Math.round(sel.scale * 100)}%`),
        iconBtn('plus', T('Zmadho', 'Bigger'), () => upd(() => { sel.scale = Math.min(4, +(sel.scale + 0.1).toFixed(2)); })),
      ));
      if (itemDef(sel.type)?.colors) o.append(grp(swatches(sel.color, c => upd(() => { sel.color = c; this.itemColors[sel.type] = c; }), ITEM_COLORS)));
      if (isPersonItem(sel.type)) o.append(grp(hlBtn(sel.id)));
      o.append(delGrp(sel));
      return;
    }
    if (sel && sel.kind === 'player') {
      const kit = playerKit(this.project, sel);
      o.append(grp(label(`${this.project.teams[sel.team].name} #${sel.num}`)));
      o.append(grp(label(T('Fanella', 'Shirt')), swatches(kit.shirt, c => upd(() => { sel.color = c; }), KIT_COLORS)));
      if (sel.color) o.append(grp(h('button', { class: 'opt', onclick: () => upd(() => { sel.color = undefined; }) }, T('Ngjyra e ekipit', 'Team colour'))));
      o.append(grp(h('button', { class: `opt ${sel.gk ? 'on' : ''}`, onclick: () => upd(() => { sel.gk = !sel.gk || undefined; }) }, T('Portier', 'Goalkeeper')), hlBtn(sel.id)));
      o.append(delGrp(sel));
      return;
    }
    if (sel) {
      o.append(grp(label(sel.kind === 'line' ? (LINE_STYLES.find(s => s.id === sel.style)?.name() || '') : sel.kind === 'shape' ? T('Zona', 'Zone') : T('Teksti', 'Text'))));
      o.append(grp(swatches(sel.color, c => upd(() => { (sel as any).color = c; }))));
      if (sel.kind === 'line') o.append(grp(...LINE_STYLES.map(s => h('button', { class: `opt ${sel.style === s.id ? 'on' : ''}`, title: s.name(), html: lineStyleIcon(s.id), onclick: () => upd(() => { sel.style = s.id; }) }))));
      if (sel.kind === 'text') {
        o.append(grp(
          h('button', { class: 'opt', title: T('Më e vogël', 'Smaller'), onclick: () => upd(() => { sel.size = Math.max(6, sel.size - 2); }) }, 'A−'),
          h('span', { class: 'opt-lbl' }, String(sel.size)),
          h('button', { class: 'opt', title: T('Më e madhe', 'Bigger'), onclick: () => upd(() => { sel.size = Math.min(48, sel.size + 2); }) }, 'A+'),
          iconBtn('rotate', T('Rrotullo 15°', 'Rotate 15°'), () => upd(() => { sel.rot = ((sel.rot || 0) + 15) % 360; })),
          h('button', { class: `opt ${sel.bg ? 'on' : ''}`, onclick: () => upd(() => { sel.bg = !sel.bg; }) }, T('Sfond', 'Background')),
          iconBtn('edit', T('Ndrysho tekstin', 'Edit text'), () => { promptDialog(T('Ndrysho tekstin', 'Edit text'), sel.text, true).then(t => { if (t !== null && t.trim()) upd(() => { sel.text = t; }); }); }),
        ));
      }
      o.append(delGrp(sel));
      return;
    }
    o.classList.add('idle');
    o.append(grp(label(this.compact
      ? T('Hap "Ekipet" ose "Pajisjet" poshtë dhe prek fushën për të vendosur.', 'Open "Teams" or "Equipment" below and tap the pitch to place.')
      : T('Tërhiq lojtarët dhe pajisjet nga paneli në fushë. Kliko një objekt për ta ndryshuar.', 'Drag players and equipment from the panel onto the pitch. Click an object to edit it.'))));
  }

  renderHint() {
    const el = this.els.hint;
    const pd = this.pending;
    if (pd) {
      const what = pd.kind === 'player' ? `${this.project.teams[pd.team].name} #${pd.num}` : itemName(pd);
      el.innerHTML = '';
      el.append(h('span', {}, T(`Prek fushën për të vendosur: ${what}`, `Tap the pitch to place: ${what}`)), h('button', { class: 'btn ghost sm', onclick: () => { this.pending = null; this.renderHint(); this.renderToolbar(); this.renderSide(); } }, T('Mbaro', 'Done')));
      el.classList.add('show');
    } else el.classList.remove('show');
    this.canvas.style.cursor = pd ? 'copy' : this.tool === 'select' ? 'default' : this.tool === 'eraser' ? 'not-allowed' : 'crosshair';
  }

  updateStepChips() {
    this.els.animbar.querySelectorAll<HTMLElement>('.step-chip').forEach((c, i) => c.classList.toggle('on', i === this.step));
  }

  renderAnimBar() {
    const a = this.els.animbar;
    if (!a) return;
    a.innerHTML = '';
    const b = this.board;
    a.append(h('button', { class: 'board-pill', title: T('Skemat', 'Boards'), onclick: () => openBoardsDialog(this), html: icon(b.type === 'animated' ? 'steps' : 'boards', 16) + `<span>${escapeHtml(b.name)}</span>` }));
    if (b.type !== 'animated') {
      a.append(h('button', { class: 'btn ghost sm', html: icon('play', 14) + T(' Kthe në animacion', ' Make animated'), onclick: () => this.commit(() => { b.type = 'animated'; }) }));
      return;
    }
    const n = stepCount(b);
    a.append(iconBtn('restart', T('Nga fillimi', 'From start'), () => { this.stop(); this.step = 0; this.renderAnimBar(); this.requestDraw(); }));
    a.append(iconBtn(this.playing ? 'pause' : 'play', this.playing ? T('Pauzë', 'Pause') : T('Luaj (Space)', 'Play (Space)'), () => (this.playing ? this.stop() : this.play()), { cls: 'play' }));
    const chips = h('div', { class: 'steps' });
    for (let i = 0; i < n; i++) chips.append(h('button', { class: `step-chip ${i === this.step ? 'on' : ''}`, title: T(`Hapi ${i + 1}`, `Step ${i + 1}`), onclick: () => { this.stop(); this.step = i; this.selectedId = null; this.renderAnimBar(); this.renderSub(); this.renderSide(); this.requestDraw(); } }, String(i + 1)));
    chips.append(h('button', { class: 'step-chip add', title: T('Shto hap', 'Add step'), html: icon('plus', 14), onclick: () => this.addStep() }));
    a.append(chips);
    a.append(iconBtn('trash', T('Fshi hapin aktual', 'Delete current step'), () => this.deleteStep(), { disabled: n <= 1 }));
    a.append(iconBtn('magic', T('Gjenero hapin tjetër nga shigjetat', 'Generate next step from arrows'), () => this.generateFromArrows(), { label: T('Nga shigjetat', 'From arrows'), cls: 'gen' }));
    a.append(h('select', { class: 'mini-select', title: T('Kohëzgjatja e hapit', 'Step duration'), onchange: (e: Event) => { this.settings.stepDuration = Number((e.target as HTMLSelectElement).value); this.saveSettings(); } },
      ...[1, 1.5, 2, 3, 4].map(s => h('option', { value: s, selected: this.settings.stepDuration === s ? 'selected' : undefined }, `${s}s`))));
  }

  // ---------------- panels ----------------
  tabDefs(): { id: PanelTab; ic: string; name: string }[] {
    return [
      { id: 'team', ic: 'team', name: T('Ekipet', 'Teams') },
      { id: 'items', ic: 'items', name: T('Pajisjet', 'Equipment') },
      { id: 'props', ic: 'props', name: T('Vetitë', 'Properties') },
      { id: 'notes', ic: 'notes', name: T('Shënime', 'Notes') },
    ];
  }

  renderBottomNav() {
    const n = this.els.bottomnav;
    n.innerHTML = '';
    if (!this.compact) return;
    this.tabDefs().forEach(t => n.append(h('button', {
      class: this.sheetOpen && this.tab === t.id ? 'on' : '',
      onclick: () => {
        if (this.sheetOpen && this.tab === t.id) this.sheetOpen = false;
        else { this.tab = t.id; this.sheetOpen = true; }
        this.renderSide(); this.renderBottomNav();
        this.els.main.classList.toggle('sheet-open', this.sheetOpen);
      },
      html: icon(t.ic, 20) + `<span>${t.name}</span>`,
    })));
  }

  closeSheet() {
    if (!this.compact || !this.sheetOpen) return;
    this.sheetOpen = false;
    this.els.main.classList.remove('sheet-open');
    this.renderBottomNav();
  }

  renderSide() {
    if (!this.els.side) return;
    const defs = this.tabDefs();
    if (this.split) {
      this.fillPanel(this.els.sideL, defs.filter(d => d.id === 'team' || d.id === 'items'), 'tabL');
      this.fillPanel(this.els.side, defs.filter(d => d.id === 'props' || d.id === 'notes'), 'tab');
    } else {
      this.els.sideL.innerHTML = '';
      this.fillPanel(this.els.side, defs, 'tab');
    }
  }

  fillPanel(el: HTMLElement, tabs: { id: PanelTab; ic: string; name: string }[], key: 'tab' | 'tabL') {
    const scroll = el.querySelector('.side-body')?.scrollTop || 0;
    el.innerHTML = '';
    if (!tabs.some(t => t.id === this[key])) this[key] = tabs[0].id;
    const active = this[key];
    if (this.compact) {
      el.append(h('div', { class: 'sheet-head' }, h('b', {}, tabs.find(t => t.id === active)!.name), iconBtn('close', T('Mbyll', 'Close'), () => this.closeSheet())));
    } else {
      el.append(h('div', { class: 'side-tabs', style: { gridTemplateColumns: `repeat(${tabs.length}, 1fr)` } }, ...tabs.map(t => h('button', { class: active === t.id ? 'on' : '', onclick: () => { this[key] = t.id; this.renderSide(); }, html: icon(t.ic, 18) + `<span>${t.name}</span>` }))));
    }
    const body = h('div', { class: 'side-body' });
    el.append(body);
    if (active === 'team') this.renderTeamTab(body);
    else if (active === 'items') this.renderItemsTab(body);
    else if (active === 'props') this.renderPropsTab(body);
    else this.renderNotesTab(body);
    body.scrollTop = scroll;
  }

  renderTeamTab(body: HTMLElement) {
    const b = this.board;
    body.append(h('div', { class: 'team-switch' }, ...(['home', 'away'] as TeamId[]).map(id => {
      const t = this.project.teams[id];
      return h('button', { class: this.teamTab === id ? 'on' : '', onclick: () => { this.teamTab = id; this.renderSide(); } },
        t.crest ? h('img', { src: t.crest, alt: '' }) : h('i', { class: 'dot', style: { background: t.primary, borderColor: t.secondary } }),
        h('span', {}, t.name));
    })));
    const team = this.project.teams[this.teamTab];
    const forms = Object.keys(FORMATIONS[b.field.size] || {});
    if (forms.length) {
      const fsel = h('select', { class: 'input' }, ...forms.map(f => h('option', { value: f }, f))) as HTMLSelectElement;
      body.append(h('div', { class: 'row' }, fsel,
        h('button', { class: 'btn primary sm', html: icon('formation', 16) + T(' Vendos', ' Apply'), onclick: () => this.commit(() => applyFormation(this.project, b, this.teamTab, fsel.value)) })));
    }
    const kitRow = (lbl: string, key: 'primary' | 'shorts' | 'socks') => h('div', { class: 'kit-row' }, h('span', {}, lbl),
      swatches(team[key], c => this.commit(() => { if (key === 'primary' && team.socks === team.primary) team.socks = c; team[key] = c; }), KIT_COLORS));
    body.append(h('details', { class: 'kit' },
      h('summary', { html: icon('team', 16) + T(' Uniforma e ekipit (2D + 3D)', ' Team kit (2D + 3D)') }),
      kitRow(T('Fanella', 'Shirt'), 'primary'), kitRow(T('Pantallonat', 'Shorts'), 'shorts'), kitRow(T('Çorapet', 'Socks'), 'socks'),
    ));
    body.append(h('div', { class: 'row' },
      h('button', { class: 'btn ghost sm grow', html: icon('settings', 15) + T(' Ekipi', ' Team'), onclick: () => openTeamDialog(this, this.teamTab) }),
      h('button', { class: 'btn ghost sm grow', html: icon('trash', 15) + T(' Hiq lojtarët', ' Remove players'), onclick: () => this.commit(() => { b.objects.filter(o => o.kind === 'player' && o.team === this.teamTab).forEach(o => this.removeObj(o.id)); }) }),
    ));
    body.append(h('p', { class: 'muted small' }, this.compact ? T('Prek lojtarin, pastaj prek fushën.', 'Tap a player, then tap the pitch.') : T('Tërhiq lojtarin në fushë ose kliko për ta vendosur.', 'Drag a player onto the pitch, or click to place.')));
    const grid = h('div', { class: 'chips' });
    const onBoard = new Map<number, string>();
    b.objects.forEach(o => { if (o.kind === 'player' && o.team === this.teamTab) onBoard.set(o.num, o.id); });
    team.roster.slice().sort((x, y) => x.num - y.num).forEach(r => {
      const c = h('canvas');
      drawPlayerIcon(c, this.project, this.settings, { id: '', kind: 'player', team: this.teamTab, num: r.num, gk: r.num === 1 || r.pos === 'GK', x: 0, y: 0 }, 34);
      const isPending = this.pending?.kind === 'player' && this.pending.team === this.teamTab && this.pending.num === r.num;
      const chip = h('button', { class: `chip ${onBoard.has(r.num) ? 'on' : ''} ${isPending ? 'pending' : ''}`, title: r.name || `#${r.num}` }, c, h('span', {}, r.name || `${T('Lojtari', 'Player')} ${r.num}`));
      this.makeDraggable(chip, () => {
        const id = onBoard.get(r.num);
        if (id) { this.setTool('select'); this.select(id); this.closeSheet(); return null; }
        return { kind: 'player', team: this.teamTab, num: r.num };
      });
      grid.append(chip);
    });
    grid.append(h('button', { class: 'chip add', title: T('Shto lojtar', 'Add player'), html: icon('plus', 22) + `<span>${T('Shto', 'Add')}</span>`, onclick: () => {
      const used = new Set(team.roster.map(r => r.num)); let n = 1; while (used.has(n)) n++;
      this.commit(() => { team.roster.push({ num: n, name: '' }); });
    } }));
    body.append(grid);
  }

  renderItemsTab(body: HTMLElement) {
    const nav = h('div', { class: 'cat-chips sticky' });
    body.append(nav);
    body.append(h('p', { class: 'muted small' }, T('Rrëshqit poshtë për të parë të gjitha pajisjet. Zgjidh ngjyrën, pastaj tërhiq ose prek – mund të vendosësh sa të duash.', 'Scroll to see all equipment. Pick a colour, then drag or tap – place as many as you like.')));
    const sections: Record<string, HTMLElement> = {};
    ITEM_CATS.forEach(cat => {
      const head = h('h4', { class: 'cat-head', 'data-cat': cat.id }, cat.name());
      sections[cat.id] = head;
      body.append(head);
      ITEM_DEFS.filter(d => d.cat === cat.id).forEach(d => {
        const color = this.itemColors[d.type];
        const sec = h('div', { class: 'item-sec' }, h('div', { class: 'item-sec-head' }, h('b', {}, d.name())));
        if (d.colors) sec.append(swatches(color || d.variants[0].color, c => { this.itemColors[d.type] = c; this.renderSide(); }, ITEM_COLORS));
        const grid = h('div', { class: 'items-grid' });
        d.variants.forEach(vr => {
          const col = d.colors ? (color || vr.color) : vr.color;
          const c = h('canvas');
          drawItemIcon(c, makeItem(d.type, 0, 0, vr.id, col), 48);
          const on = this.pending?.kind === 'item' && this.pending.type === d.type && this.pending.variant === vr.id;
          const btn = h('button', { class: `item-btn ${on ? 'on' : ''}` }, c, h('span', {}, vr.name()));
          this.makeDraggable(btn, () => ({ kind: 'item', type: d.type, variant: vr.id, color: col }));
          grid.append(btn);
        });
        sec.append(grid);
        body.append(sec);
      });
    });
    const topOf = (el: HTMLElement) => el.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop;
    const mark = (cur: string) => nav.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.getAttribute('data-cat') === cur));
    let jumping = 0, jumpTop = 0;
    ITEM_CATS.forEach(cat => nav.append(h('button', { 'data-cat': cat.id, onclick: () => {
      this.itemCat = cat.id; mark(cat.id);
      jumpTop = Math.max(0, Math.min(body.scrollHeight - body.clientHeight, topOf(sections[cat.id]) - nav.offsetHeight - 6));
      jumping = performance.now() + 2000;
      body.scrollTo({ top: jumpTop, behavior: 'smooth' });
    } }, cat.name())));
    // highlight the category currently in view while scrolling
    const spy = () => {
      if (jumping) {
        if (Math.abs(body.scrollTop - jumpTop) > 3 && performance.now() < jumping) return;
        jumping = 0; return; // arrived: keep the chip the user picked
      }
      let cur = ITEM_CATS[0].id;
      for (const cat of ITEM_CATS) if (topOf(sections[cat.id]) - nav.offsetHeight - 24 <= body.scrollTop) cur = cat.id;
      if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4) cur = ITEM_CATS[ITEM_CATS.length - 1].id;
      this.itemCat = cur; mark(cur);
    };
    body.addEventListener('scroll', spy, { passive: true });
    requestAnimationFrame(spy);
  }

  renderPropsTab(body: HTMLElement) {
    const o = this.findObj(this.selectedId);
    const b = this.board;
    if (!o) {
      body.append(h('h3', {}, T('Skema', 'Board')));
      const nm = h('input', { class: 'input', value: b.name }) as HTMLInputElement;
      nm.onchange = () => this.commit(() => { b.name = nm.value.trim() || b.name; });
      body.append(field(T('Emri', 'Name'), nm));
      body.append(field(T('Lloji', 'Type'), seg([{ id: 'static', label: T('Statike', 'Static') }, { id: 'animated', label: T('Animacion', 'Animation') }], b.type, v => this.commit(() => { b.type = v; this.step = 0; }))));
      body.append(h('p', { class: 'muted small' }, T('Zgjidh një objekt në fushë për të ndryshuar vetitë e tij.', 'Select an object on the pitch to edit its properties.')));
      const counts = { p: b.objects.filter(x => x.kind === 'player').length, i: b.objects.filter(x => x.kind === 'item').length, d: b.drawings.length };
      body.append(h('div', { class: 'stats' },
        h('div', {}, h('b', {}, String(counts.p)), h('span', {}, T('lojtarë', 'players'))),
        h('div', {}, h('b', {}, String(counts.i)), h('span', {}, T('pajisje', 'equipment'))),
        h('div', {}, h('b', {}, String(counts.d)), h('span', {}, T('vizatime', 'drawings'))),
      ));
      return;
    }
    const actions = h('div', { class: 'row' },
      h('button', { class: 'btn ghost sm grow', html: icon('copy', 15) + T(' Dyfisho', ' Duplicate'), onclick: () => this.duplicateSelected() }),
      h('button', { class: 'btn danger sm grow', html: icon('trash', 15) + T(' Fshi', ' Delete'), onclick: () => this.deleteSelected() }),
    );
    const upd = (fn: () => void) => this.commit(fn, true);
    if (o.kind === 'player') {
      body.append(h('h3', {}, T('Lojtari', 'Player')));
      body.append(field(T('Ekipi', 'Team'), seg([{ id: 'home', label: this.project.teams.home.name }, { id: 'away', label: this.project.teams.away.name }], o.team, v => upd(() => { o.team = v; }))));
      const num = h('input', { class: 'input', type: 'number', min: 0, max: 99, value: o.num }) as HTMLInputElement;
      num.onchange = () => upd(() => { o.num = Math.max(0, Math.min(99, Number(num.value) || 0)); });
      const nm = h('input', { class: 'input', value: o.name || '', placeholder: this.project.teams[o.team].roster.find(r => r.num === o.num)?.name || T('Emri (opsional)', 'Name (optional)') }) as HTMLInputElement;
      nm.onchange = () => upd(() => { o.name = nm.value.trim() || undefined; });
      body.append(h('div', { class: 'row' }, field(T('Numri', 'Number'), num), field(T('Emri', 'Name'), nm)));
      const kit = playerKit(this.project, o);
      body.append(field(T('Ngjyra e fanellës (vetëm ky lojtar)', 'Shirt colour (this player only)'), swatches(kit.shirt, c => upd(() => { o.color = c; }), KIT_COLORS)));
      const r = this.project.teams[o.team].roster.find(x => x.num === o.num);
      if (r) {
        if (o.color) body.append(h('button', { class: 'btn ghost sm', onclick: () => upd(() => { r.shirt = o.color; o.color = undefined; }) }, T('Ruaje si uniformë e lojtarit (çdo skemë + 3D)', 'Save as the player\'s kit (all boards + 3D)')));
        if (r.shirt || o.color) body.append(h('button', { class: 'btn ghost sm', onclick: () => upd(() => { r.shirt = undefined; o.color = undefined; }) }, T('Kthe ngjyrat e ekipit', 'Back to team colours')));
      }
      const gk = h('input', { type: 'checkbox', checked: !!o.gk }) as HTMLInputElement;
      gk.onchange = () => upd(() => { o.gk = gk.checked || undefined; });
      body.append(h('label', { class: 'check' }, gk, T('Portier', 'Goalkeeper')));
    } else if (o.kind === 'item') {
      body.append(h('h3', {}, itemName(o)));
      const d = itemDef(o.type);
      if (d.variants.length > 1) body.append(field(T('Lloji', 'Type'), seg(d.variants.map(x => ({ id: x.id, label: x.name() })), o.variant, v => upd(() => { o.variant = v; }), 'wrap')));
      if (d.colors) body.append(field(T('Ngjyra', 'Colour'), swatches(o.color, c => upd(() => { o.color = c; }), ITEM_COLORS)));
      const rot = h('input', { type: 'range', min: 0, max: 359, step: 1, value: o.rot }) as HTMLInputElement;
      rot.oninput = () => { o.rot = Number(rot.value); this.requestDraw(); };
      rot.onchange = () => this.changed(true);
      body.append(field(T('Rrotullimi', 'Rotation') + ` (${Math.round(o.rot)}°)`, rot));
      const sc = h('input', { type: 'range', min: 0.3, max: 4, step: 0.05, value: o.scale }) as HTMLInputElement;
      sc.oninput = () => { o.scale = Number(sc.value); this.requestDraw(); };
      sc.onchange = () => this.changed(true);
      body.append(field(T('Madhësia', 'Size') + ` (${Math.round(o.scale * 100)}%)`, sc));
      const fx = h('input', { type: 'checkbox', checked: !!o.flipX }) as HTMLInputElement; fx.onchange = () => upd(() => { o.flipX = fx.checked; });
      const fy = h('input', { type: 'checkbox', checked: !!o.flipY }) as HTMLInputElement; fy.onchange = () => upd(() => { o.flipY = fy.checked; });
      body.append(h('div', { class: 'row' }, h('label', { class: 'check' }, fx, T('Pasqyro ⇋', 'Flip ⇋')), h('label', { class: 'check' }, fy, T('Përmbys ⇅', 'Flip ⇅'))));
    } else if (o.kind === 'line') {
      body.append(h('h3', {}, LINE_STYLES.find(s => s.id === o.style)?.name() || T('Vija', 'Line')));
      body.append(field(T('Stili', 'Style'), h('div', { class: 'opt-grp wrap' }, ...LINE_STYLES.map(s => h('button', { class: `opt ${o.style === s.id ? 'on' : ''}`, title: s.name(), html: lineStyleIcon(s.id), onclick: () => upd(() => { o.style = s.id; }) })))));
      body.append(field(T('Forma', 'Path'), seg([{ id: 'straight', label: T('E drejtë', 'Straight') }, { id: 'curve', label: T('E lakuar', 'Curved') }, { id: 'free', label: T('E lirë', 'Free') }], o.path, v => upd(() => {
        const a = o.pts[0], z = o.pts[o.pts.length - 1];
        if (v === 'curve' && o.pts.length < 3) { const m = { x: (a.x + z.x) / 2, y: (a.y + z.y) / 2 }; const dx = z.x - a.x, dy = z.y - a.y; o.pts = [a, { x: m.x - dy * 0.2, y: m.y + dx * 0.2 }, z]; }
        if (v === 'straight') o.pts = [a, z];
        o.path = v;
      }))));
      body.append(field(T('Ngjyra', 'Colour'), swatches(o.color, c => upd(() => { o.color = c; }))));
      body.append(field(T('Trashësia', 'Thickness'), seg([{ id: '2', label: T('E hollë', 'Thin') }, { id: '3', label: T('Mesatare', 'Medium') }, { id: '5', label: T('E trashë', 'Thick') }], String(o.width) as any, v => upd(() => { o.width = Number(v); }))));
    } else if (o.kind === 'shape') {
      body.append(h('h3', {}, T('Zona', 'Zone')));
      body.append(field(T('Forma', 'Shape'), seg([{ id: 'rect', label: T('Drejtkëndësh', 'Rectangle') }, { id: 'ellipse', label: T('Elips', 'Ellipse') }], o.shape, v => upd(() => { o.shape = v; }))));
      body.append(field(T('Ngjyra', 'Colour'), swatches(o.color, c => upd(() => { o.color = c; }))));
      const fl = h('input', { type: 'checkbox', checked: o.fill }) as HTMLInputElement; fl.onchange = () => upd(() => { o.fill = fl.checked; });
      const ds = h('input', { type: 'checkbox', checked: o.dashed }) as HTMLInputElement; ds.onchange = () => upd(() => { o.dashed = ds.checked; });
      body.append(h('label', { class: 'check' }, fl, T('Mbushje', 'Fill')), h('label', { class: 'check' }, ds, T('Kufi i ndërprerë', 'Dashed border')));
    } else if (o.kind === 'text') {
      body.append(h('h3', {}, T('Teksti', 'Text')));
      const ta = h('textarea', { class: 'input', rows: 3, value: o.text }) as HTMLTextAreaElement;
      ta.onchange = () => upd(() => { o.text = ta.value || ' '; });
      body.append(ta);
      body.append(field(T('Madhësia', 'Size'), seg([9, 12, 16, 22].map(x => ({ id: String(x), label: String(x) })), String(o.size), v => upd(() => { o.size = Number(v); }))));
      body.append(field(T('Ngjyra', 'Colour'), swatches(o.color, c => upd(() => { o.color = c; }))));
      const bg = h('input', { type: 'checkbox', checked: o.bg }) as HTMLInputElement; bg.onchange = () => upd(() => { o.bg = bg.checked; });
      body.append(h('label', { class: 'check' }, bg, T('Sfond i errët', 'Dark background')));
    }
    if (b.type === 'animated' && (o.kind === 'shape' || o.kind === 'text' || o.kind === 'line')) {
      const d = o as DrawObj;
      const all = h('input', { type: 'checkbox', checked: d.step < 0 }) as HTMLInputElement;
      all.onchange = () => upd(() => { d.step = all.checked ? -1 : this.step; });
      body.append(h('label', { class: 'check' }, all, T('Shfaq në të gjithë hapat', 'Show in all steps')));
    }
    body.append(actions);
  }

  renderNotesTab(body: HTMLElement) {
    const n = this.board.notes;
    const mk = (key: keyof typeof n, label: string, rows = 0, ph = '') => {
      const el = (rows ? h('textarea', { class: 'input', rows, value: n[key], placeholder: ph }) : h('input', { class: 'input', value: n[key], placeholder: ph })) as HTMLInputElement;
      el.onchange = () => this.commit(() => { n[key] = el.value; }, false);
      return field(label, el);
    };
    body.append(mk('title', T('Titulli i ushtrimit', 'Drill title'), 0, this.board.name));
    body.append(mk('description', T('Përshkrimi / organizimi', 'Description / organisation'), 4));
    body.append(mk('objectives', T('Objektivat', 'Objectives'), 2));
    body.append(mk('coaching', T('Pikat e trajnerit', 'Coaching points'), 2));
    body.append(h('div', { class: 'row' }, mk('duration', T('Kohëzgjatja', 'Duration'), 0, '15 min'), mk('players', T('Lojtarët', 'Players'), 0, '12')));
    body.append(mk('equipment', T('Pajisjet', 'Equipment'), 0, T('kone, topa, bibs', 'cones, balls, bibs')));
  }

  // ---------------- drag from palette ----------------
  /**
   * Palette buttons (players / equipment).
   * Mouse: drag to the pitch, or click to pick and then click on the pitch.
   * Touch / pen: swipe scrolls the list; a long press (~0.3 s) grabs the object for dragging; a quick tap picks it.
   */
  makeDraggable(el: HTMLElement, getPending: () => Pending) {
    let dragging = false;
    el.addEventListener('contextmenu', e => e.preventDefault());
    // while dragging on touch, stop the list from scrolling
    el.addEventListener('touchmove', e => { if (dragging) e.preventDefault(); }, { passive: false });
    el.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button !== 0) return;
      const touch = e.pointerType !== 'mouse';
      const sx = e.clientX, sy = e.clientY;
      let lx = sx, ly = sy;
      let ghost: HTMLElement | null = null;
      let cancelled = false;
      let timer = 0;
      const startDrag = (x: number, y: number) => {
        const pd = getPending();
        if (!pd) { cleanup(); return; }
        this.pending = pd;
        dragging = true;
        ghost = el.cloneNode(true) as HTMLElement;
        const srcC = el.querySelector('canvas');
        const dstC = ghost.querySelector('canvas');
        if (srcC && dstC) { dstC.width = srcC.width; dstC.height = srcC.height; dstC.getContext('2d')!.drawImage(srcC, 0, 0); }
        ghost.classList.add('drag-ghost');
        if (touch) ghost.classList.add('touch');
        ghost.style.left = x + 'px'; ghost.style.top = y + 'px';
        document.body.append(ghost);
        el.classList.add('grabbed');
        try { navigator.vibrate?.(18); } catch { /* not supported */ }
        this.closeSheet();
      };
      if (touch) {
        el.classList.add('pressing');
        timer = window.setTimeout(() => { timer = 0; el.classList.remove('pressing'); if (!cancelled) startDrag(lx, ly); }, 320);
      }
      const move = (ev: PointerEvent) => {
        lx = ev.clientX; ly = ev.clientY;
        const moved = Math.hypot(ev.clientX - sx, ev.clientY - sy);
        if (!ghost) {
          if (touch) {
            // finger moved before the long press: it is a scroll, not a grab
            if (moved > 9) { cancelled = true; cleanup(); }
            return;
          }
          if (moved > 10) startDrag(ev.clientX, ev.clientY);
        }
        if (ghost) { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; }
      };
      const up = (ev: PointerEvent) => {
        const wasCancel = ev.type === 'pointercancel';
        cleanup();
        if (ghost) {
          ghost.remove();
          const r = this.canvas.getBoundingClientRect();
          if (!wasCancel && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom && this.vw) {
            const w = toWorld(this.vw, { x: ev.clientX - r.left, y: ev.clientY - r.top });
            this.placeAt(w);
          }
          this.pending = null;
          this.renderHint(); this.renderSide();
        } else if (!wasCancel && !cancelled) {
          const pd = getPending();
          if (pd) {
            const same = JSON.stringify(pd) === JSON.stringify(this.pending);
            this.pending = same ? null : pd;
            this.tool = 'select'; this.selectedId = null;
            this.renderHint(); this.renderToolbar(); this.renderSide(); this.renderSub(); this.requestDraw();
            if (this.pending) this.closeSheet();
          }
        }
      };
      const cleanup = () => {
        if (timer) { clearTimeout(timer); timer = 0; }
        dragging = false;
        el.classList.remove('pressing', 'grabbed');
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });
  }

  // ---------------- canvas interaction ----------------
  hitTest(sp: Pt): Hit {
    const v = this.vw; if (!v) return null;
    const b = this.board;
    const R = tokenR(v, this.settings);
    const sel = this.findObj(this.selectedId);
    if (sel && (sel.kind === 'item' || sel.kind === 'player')) {
      const hd = objHandles(sel, toScreen(v, posAt(b, sel, this.step)), R, v);
      const near = (p: Pt, r = 14) => dist(p, sp) <= r;
      if (near(hd.del)) return { type: 'h-del', id: sel.id };
      if (sel.kind === 'item' && !sel.locked && near(hd.rotate)) return { type: 'h-rot', id: sel.id };
      if (sel.kind === 'item' && !sel.locked && near(hd.resize)) return { type: 'h-size', id: sel.id };
    }
    if (sel && sel.kind === 'line') {
      const idxs = sel.path === 'free' ? [0, sel.pts.length - 1] : sel.pts.map((_, i) => i);
      for (const i of idxs) if (dist(toScreen(v, sel.pts[i]), sp) < 14) return { type: 'handle', id: sel.id, idx: i };
    }
    if (sel && sel.kind === 'shape') {
      const corners = [{ x: sel.x1, y: sel.y1 }, { x: sel.x2, y: sel.y2 }, { x: sel.x1, y: sel.y2 }, { x: sel.x2, y: sel.y1 }];
      for (let i = 0; i < 4; i++) if (dist(toScreen(v, corners[i]), sp) < 14) return { type: 'handle', id: sel.id, idx: i };
    }
    const visible = (d: DrawObj) => b.type !== 'animated' || d.step < 0 || d.step === this.step;
    for (const d of [...b.drawings].reverse()) {
      if (d.kind === 'text' && visible(d)) { const bx = textBox(this.ctx, v, d, R); if (sp.x >= bx.x && sp.x <= bx.x + bx.w && sp.y >= bx.y && sp.y <= bx.y + bx.h) return { type: 'obj', id: d.id }; }
    }
    const order = [...b.objects].sort((a, c) => rank(c) - rank(a));
    for (const o of order) {
      const p = toScreen(v, posAt(b, o, this.step));
      const r = o.kind === 'player' ? R * (o.scale || 1) : itemExtent(o, R, v);
      if (dist(p, sp) <= Math.max(r, 10) + 4) return { type: 'obj', id: o.id };
    }
    for (const d of [...b.drawings].reverse()) {
      if (d.kind !== 'line' || !visible(d)) continue;
      const poly = samplePath(d).map(p => toScreen(v, p));
      if (distToPoly(sp, poly) < Math.max(10, lineWidthPx(d, R) + 6)) return { type: 'obj', id: d.id };
    }
    for (const d of [...b.drawings].reverse()) {
      if (d.kind !== 'shape' || !visible(d)) continue;
      const a = toScreen(v, { x: d.x1, y: d.y1 }), c = toScreen(v, { x: d.x2, y: d.y2 });
      const x0 = Math.min(a.x, c.x), x1 = Math.max(a.x, c.x), y0 = Math.min(a.y, c.y), y1 = Math.max(a.y, c.y);
      if (d.shape === 'rect' ? sp.x >= x0 && sp.x <= x1 && sp.y >= y0 && sp.y <= y1
        : (((sp.x - (x0 + x1) / 2) / ((x1 - x0) / 2 || 1)) ** 2 + ((sp.y - (y0 + y1) / 2) / ((y1 - y0) / 2 || 1)) ** 2) <= 1) return { type: 'obj', id: d.id };
    }
    return null;
  }

  bindCanvas() {
    const c = this.canvas;
    c.style.touchAction = 'none';
    const sp = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    // ---- pinch zoom (two fingers) / pan ----
    const endPinch = (e: PointerEvent) => {
      this.touches.delete(e.pointerId);
      if (this.touches.size < 2) this.pinch = null;
    };
    c.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') {
        this.touches.set(e.pointerId, sp(e));
        if (this.touches.size === 2) {
          // second finger: cancel whatever the first finger started and begin pinch
          this.drag = null; this.preview = null; this.panDrag = null;
          if (this.activePointer !== null) { try { c.releasePointerCapture(this.activePointer); } catch { /* */ } }
          this.activePointer = null;
          const [a, b2] = [...this.touches.values()];
          this.pinch = { d: Math.max(10, dist(a, b2)), mx: (a.x + b2.x) / 2, my: (a.y + b2.y) / 2, k: this.zoom.k, x: this.zoom.x, y: this.zoom.y };
          this.requestDraw();
          return;
        }
      }
      if (this.pinch) return;
      if (e.button === 1 || (e.button === 0 && e.altKey)) {
        // middle mouse / Alt+drag = pan
        e.preventDefault();
        this.panDrag = { sx: e.clientX, sy: e.clientY, x: this.zoom.x, y: this.zoom.y, moved: true };
        c.setPointerCapture(e.pointerId);
        return;
      }
    });
    c.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch' && this.touches.has(e.pointerId)) this.touches.set(e.pointerId, sp(e));
      if (this.pinch && this.touches.size >= 2) {
        const [a, b2] = [...this.touches.values()];
        const pz = this.pinch, d = Math.max(10, dist(a, b2));
        const mx = (a.x + b2.x) / 2, my = (a.y + b2.y) / 2;
        // restore pinch-start state, then zoom about the start midpoint and follow the finger movement
        this.zoom = { k: pz.k, x: pz.x, y: pz.y };
        this.zoomAt(pz.k * d / pz.d, pz.mx, pz.my);
        this.zoom.x += mx - pz.mx; this.zoom.y += my - pz.my;
        this.clampPan(); this.requestDraw();
        return;
      }
      if (this.panDrag) {
        const pd = this.panDrag;
        this.zoom.x = pd.x + (e.clientX - pd.sx); this.zoom.y = pd.y + (e.clientY - pd.sy);
        if (Math.hypot(e.clientX - pd.sx, e.clientY - pd.sy) > 4) pd.moved = true;
        this.clampPan(); this.requestDraw();
      }
    });
    const panEnd = (e: PointerEvent) => {
      if (e.pointerType === 'touch') endPinch(e);
      if (this.panDrag) {
        const pd = this.panDrag; this.panDrag = null;
        if (!pd.moved) this.select(null);
      }
    };
    c.addEventListener('pointerup', panEnd);
    c.addEventListener('pointercancel', panEnd);
    c.addEventListener('pointerdown', e => {
      if (!this.vw || e.button === 2 || e.button === 1 || this.pinch || this.panDrag) return;
      // stylus support: palm rejection + optional "pen only" mode
      if (e.pointerType === 'pen') this.penDownAt = performance.now();
      if (e.pointerType === 'touch') {
        if (performance.now() - this.penDownAt < 1500) return;
        if (this.settings.penOnly && this.tool !== 'select' && !this.pending) return;
      }
      if (this.activePointer !== null && this.activePointer !== e.pointerId) return;
      this.activePointer = e.pointerId;
      if (this.playing) this.stop();
      c.setPointerCapture(e.pointerId);
      const s = sp(e), w = toWorld(this.vw, s);
      if (this.pending) { this.placeAt(w); return; }
      this.preDrag = JSON.stringify(this.project);
      const b = this.board;
      switch (this.tool) {
        case 'select': {
          const hit = this.hitTest(s);
          if (!hit) {
            this.drag = null;
            if (this.zoom.k > 1.001) { this.activePointer = null; this.panDrag = { sx: e.clientX, sy: e.clientY, x: this.zoom.x, y: this.zoom.y, moved: false }; return; }
            this.select(null); return;
          }
          if (hit.type === 'h-del') {
            const ho = this.findObj(hit.id);
            if (ho?.locked) { this.commit(() => { ho.locked = undefined; }); toast(T('U zhbllokua.', 'Unlocked.')); }
            else { this.selectedId = hit.id; this.deleteSelected(); }
            this.drag = null; return;
          }
          if (hit.type === 'h-rot') { this.drag = { kind: 'rotate', id: hit.id, moved: false }; return; }
          if (hit.type === 'h-size') {
            const o = this.findObj(hit.id) as ItemObj;
            const cp = toScreen(this.vw, posAt(b, o, this.step));
            this.drag = { kind: 'resize', id: hit.id, d0: Math.max(8, dist(cp, s)), s0: o.scale, moved: false };
            return;
          }
          if (hit.type === 'handle') { this.drag = { kind: 'handle', id: hit.id, idx: hit.idx, moved: false }; return; }
          if (this.selectedId !== hit.id) this.select(hit.id);
          const o = this.findObj(hit.id)!;
          if (o.locked) { this.drag = null; return; }
          if (o.kind === 'player' || o.kind === 'item') {
            const p = posAt(b, o, this.step);
            this.drag = { kind: 'move', id: o.id, off: { x: w.x - p.x, y: w.y - p.y }, moved: false };
          } else this.drag = { kind: 'draw-move', id: o.id, last: w, moved: false };
          break;
        }
        case 'line': {
          let start = w;
          const hit = this.hitTest(s);
          const o = hit?.type === 'obj' ? this.findObj(hit.id) : null;
          if (o && (o.kind === 'player' || o.kind === 'item')) { const p = posAt(b, o, this.step); start = { x: p.x, y: p.y }; }
          this.drag = { kind: 'line', pts: [start, w] };
          break;
        }
        case 'shape': this.drag = { kind: 'shape', a: w, b: w }; break;
        case 'text': {
          this.drag = null;
          this.activePointer = null;
          promptDialog(T('Shkruaj tekstin', 'Enter text'), '', true, T('p.sh. Presing i lartë', 'e.g. High press')).then(txt => {
            if (!txt || !txt.trim()) return;
            const t: TextObj = { id: uid(), kind: 'text', x: w.x, y: w.y, text: txt.trim(), color: this.color, size: this.textSize, bg: true, step: -1 };
            this.commit(() => { b.drawings.push(t); });
          });
          break;
        }
        case 'eraser': {
          this.drag = { kind: 'erase' };
          const hit = this.hitTest(s);
          if (hit?.type === 'obj' && !this.findObj(hit.id)?.locked) { this.history.pushStr(this.preDrag); this.preDrag = ''; this.removeObj(hit.id); this.changed(); }
          break;
        }
      }
    });

    c.addEventListener('pointermove', e => {
      if (!this.vw || !this.drag || (this.activePointer !== null && e.pointerId !== this.activePointer)) return;
      const s = sp(e), w = toWorld(this.vw, s);
      const b = this.board;
      const d = this.drag;
      if (d.kind === 'move') {
        const o = b.objects.find(x => x.id === d.id); if (!o) return;
        d.moved = true;
        setPos(b, o, this.step, w.x - d.off.x, w.y - d.off.y);
        this.requestDraw();
      } else if (d.kind === 'rotate') {
        const o = this.findObj(d.id) as ItemObj; if (!o) return;
        const cp = toScreen(this.vw, posAt(b, o, this.step));
        let deg = (Math.atan2(s.y - cp.y, s.x - cp.x) * 180) / Math.PI + 90 + (this.vw.vertical ? 90 : 0);
        deg = ((deg % 360) + 360) % 360;
        const snap = Math.round(deg / 45) * 45;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15; else if (Math.abs(deg - snap) < 4) deg = snap % 360;
        o.rot = Math.round(deg) % 360; d.moved = true;
        this.requestDraw();
      } else if (d.kind === 'resize') {
        const o = this.findObj(d.id) as ItemObj; if (!o) return;
        const cp = toScreen(this.vw, posAt(b, o, this.step));
        o.scale = Math.max(0.3, Math.min(4, +(d.s0 * dist(cp, s) / d.d0).toFixed(2)));
        d.moved = true;
        this.requestDraw();
      } else if (d.kind === 'draw-move') {
        const o = this.findObj(d.id) as DrawObj; if (!o) return;
        const dx = w.x - d.last.x, dy = w.y - d.last.y; d.last = w; d.moved = true;
        if (o.kind === 'line') o.pts.forEach(p => { p.x += dx; p.y += dy; });
        else if (o.kind === 'shape') { o.x1 += dx; o.x2 += dx; o.y1 += dy; o.y2 += dy; }
        else { o.x += dx; o.y += dy; }
        this.requestDraw();
      } else if (d.kind === 'handle') {
        const o = this.findObj(d.id) as DrawObj; if (!o) return;
        d.moved = true;
        if (o.kind === 'line') o.pts[d.idx] = { x: w.x, y: w.y };
        else if (o.kind === 'shape') {
          if (d.idx === 0) { o.x1 = w.x; o.y1 = w.y; } else if (d.idx === 1) { o.x2 = w.x; o.y2 = w.y; }
          else if (d.idx === 2) { o.x1 = w.x; o.y2 = w.y; } else { o.x2 = w.x; o.y1 = w.y; }
        }
        this.requestDraw();
      } else if (d.kind === 'line') {
        if (this.pathMode === 'free') { d.pts.push(w); } else d.pts[1] = w;
        this.preview = this.buildLine(d.pts);
        this.requestDraw();
      } else if (d.kind === 'shape') {
        d.b = w;
        this.preview = this.buildShape(d.a, d.b);
        this.requestDraw();
      } else if (d.kind === 'erase') {
        const hit = this.hitTest(s);
        if (hit?.type === 'obj' && !this.findObj(hit.id)?.locked) {
          if (this.preDrag) { this.history.pushStr(this.preDrag); this.preDrag = ''; }
          this.removeObj(hit.id); this.changed(false);
        }
      }
    });

    const end = (e: PointerEvent) => {
      if (this.activePointer !== null && e.pointerId !== this.activePointer) return;
      this.activePointer = null;
      const d = this.drag; this.drag = null;
      if (!d) return;
      const b = this.board;
      if ((d.kind === 'move' || d.kind === 'draw-move' || d.kind === 'handle' || d.kind === 'rotate' || d.kind === 'resize') && d.moved) {
        this.history.pushStr(this.preDrag);
        this.changed(false);
        this.renderSub();
        if (this.tab === 'props') this.renderSide();
      } else if (d.kind === 'line') {
        this.preview = null;
        const l = this.buildLine(d.pts);
        const len = samplePath(l).reduce((s, p, i, a) => (i ? s + dist(a[i - 1], p) : 0), 0);
        if (len > 1) this.commit(() => { b.drawings.push(l); });
        else this.requestDraw();
      } else if (d.kind === 'shape') {
        this.preview = null;
        const sh = this.buildShape(d.a, d.b);
        if (Math.abs(d.a.x - d.b.x) > 1 && Math.abs(d.a.y - d.b.y) > 1) this.commit(() => { b.drawings.push(sh); });
        else this.requestDraw();
      } else if (d.kind === 'erase') {
        this.renderSide(); this.renderTop();
      }
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('dblclick', e => {
      if (!this.vw) return;
      const hit = this.hitTest({ x: e.offsetX, y: e.offsetY });
      const o = hit?.type === 'obj' ? this.findObj(hit.id) : null;
      if (o?.kind === 'text') {
        promptDialog(T('Ndrysho tekstin', 'Edit text'), o.text, true).then(txt => { if (txt !== null && txt.trim()) this.commit(() => { o.text = txt; }); });
      } else if (o?.kind === 'player') {
        promptDialog(T('Emri i lojtarit', 'Player name'), o.name || '').then(txt => { if (txt !== null) this.commit(() => { o.name = txt.trim() || undefined; }); });
      }
    });
    c.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (!this.vw) return;
      const hit = this.hitTest({ x: e.offsetX, y: e.offsetY });
      if (hit?.type === 'obj') {
        this.setTool('select'); this.select(hit.id); this.tab = 'props';
        if (this.compact) this.sheetOpen = true; else this.panelOpen = true;
        this.refreshAll();
      }
    });
    // mouse wheel over a selected item: resize (Shift = rotate)
    c.addEventListener('wheel', e => {
      const o = this.findObj(this.selectedId);
      if (!o || o.kind !== 'item' || e.ctrlKey) {
        // zoom the pitch around the mouse pointer (Ctrl + wheel / touchpad pinch included)
        e.preventDefault();
        const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
        this.zoomAt(this.zoom.k * f, e.offsetX, e.offsetY);
        return;
      }
      e.preventDefault();
      if (e.shiftKey) o.rot = (o.rot + (e.deltaY > 0 ? 15 : -15) + 360) % 360;
      else o.scale = Math.max(0.3, Math.min(4, +(o.scale * (e.deltaY > 0 ? 0.92 : 1.08)).toFixed(2)));
      this.changed(false); this.renderSub();
    }, { passive: false });
  }

  buildLine(pts: Pt[]): LineObj {
    const b = this.board;
    const step = b.type === 'animated' ? this.step : 0;
    let out: Pt[];
    const a = pts[0], z = pts[pts.length - 1];
    if (this.pathMode === 'free') out = simplify(pts, 0.6);
    else if (this.pathMode === 'curve') {
      const m = { x: (a.x + z.x) / 2, y: (a.y + z.y) / 2 }; const dx = z.x - a.x, dy = z.y - a.y;
      out = [a, { x: m.x - dy * 0.22, y: m.y + dx * 0.22 }, z];
    } else out = [a, z];
    return { id: uid(), kind: 'line', style: this.lineStyle, path: this.pathMode, pts: out.map(p => ({ x: p.x, y: p.y })), color: this.color, width: this.width, step };
  }

  buildShape(a: Pt, z: Pt): ShapeObj {
    return { id: uid(), kind: 'shape', shape: this.shapeKind, x1: a.x, y1: a.y, x2: z.x, y2: z.y, color: this.color, fill: this.shapeFill, dashed: this.shapeDashed, step: -1 };
  }

  bindKeys() {
    window.addEventListener('keydown', e => {
      const tgt = e.target as HTMLElement;
      if (document.querySelector('.modal-back') || document.querySelector('.v3d')) return;
      if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (ctrl && k === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); return; }
      if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); this.redo(); return; }
      if (ctrl && k === 's') { e.preventDefault(); this.saveProject(e.shiftKey); return; }
      if (ctrl && k === 'o') { e.preventDefault(); this.openProject(); return; }
      if (this.view !== 'board') return;
      const selItem = () => { const o = this.findObj(this.selectedId); return o?.kind === 'item' ? o : null; };
      if (ctrl && k === 'd') { e.preventDefault(); this.duplicateSelected(); }
      else if (k === 'delete' || k === 'backspace') { if (this.selectedId) { e.preventDefault(); this.deleteSelected(); } }
      else if (k === 'escape') { this.pending = null; this.select(null); this.renderHint(); this.renderToolbar(); }
      else if (k === ' ') { e.preventDefault(); this.playing ? this.stop() : this.play(); }
      else if (!ctrl && k === 'r' && selItem()) { const o = selItem()!; this.commit(() => { o.rot = (o.rot + (e.shiftKey ? -15 : 15) + 360) % 360; }); }
      else if (!ctrl && (k === '+' || k === '=') && selItem()) { const o = selItem()!; this.commit(() => { o.scale = Math.min(4, +(o.scale + 0.1).toFixed(2)); }); }
      else if (!ctrl && k === '-' && selItem()) { const o = selItem()!; this.commit(() => { o.scale = Math.max(0.3, +(o.scale - 0.1).toFixed(2)); }); }
      else if (!ctrl && k === 'v') this.setTool('select');
      else if (!ctrl && k === 'l') this.setTool('line');
      else if (!ctrl && k === 'z') this.setTool('shape');
      else if (!ctrl && k === 't') this.setTool('text');
      else if (!ctrl && k === 'e') this.setTool('eraser');
      else if (k === 'arrowright' && this.board.type === 'animated') { this.step = Math.min(stepCount(this.board) - 1, this.step + 1); this.renderAnimBar(); this.requestDraw(); }
      else if (k === 'arrowleft' && this.board.type === 'animated') { this.step = Math.max(0, this.step - 1); this.renderAnimBar(); this.requestDraw(); }
    });
  }

  // helpers used by dialogs and pages
  addBoard(type: Board['type']) {
    const n = this.project.boards.filter(b => b.type === type).length + 1;
    const b = newBoard(type, type === 'animated' ? `${T('Animacion', 'Animation')} ${n}` : `${T('Skema', 'Board')} ${n}`, this.board?.field || defaultField());
    this.commit(() => { this.project.boards.push(b); this.project.current = b.id; this.step = 0; });
    this.refreshAll();
  }
  duplicateBoard(id: string) {
    const src = this.project.boards.find(b => b.id === id); if (!src) return;
    const c = cloneBoard(src); c.name = src.name + T(' (kopje)', ' (copy)');
    this.commit(() => { this.project.boards.splice(this.project.boards.indexOf(src) + 1, 0, c); });
  }
  deleteBoard(id: string) {
    if (this.project.boards.length <= 1) { toast(T('Projekti duhet të ketë të paktën një skemë.', 'A project needs at least one board.')); return; }
    this.commit(() => {
      this.project.boards = this.project.boards.filter(b => b.id !== id);
      if (this.project.current === id) { this.project.current = this.project.boards[0].id; this.step = 0; }
    });
    this.refreshAll();
  }
  mirror(id: string) { const b = this.project.boards.find(x => x.id === id); if (b) this.commit(() => mirrorBoard(b)); }
  addBoardCopy(b: Board, makeCurrent = true) {
    const c = cloneBoard(b);
    this.commit(() => { this.project.boards.push(c); if (makeCurrent) { this.project.current = c.id; this.step = 0; } });
    return c;
  }
}

function rank(o: MovableObj) { return o.kind === 'item' && o.type === 'ball' ? 3 : o.kind === 'player' || (o.kind === 'item' && isPersonItem(o.type)) ? 2 : 1; }

export { ACCENT };
