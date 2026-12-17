import type {
  Board, DrawObj, ItemType, LineObj, LineStyle, MovableObj, PathMode, Project, Pt, Settings, ShapeObj, TeamId, TextObj, Tool,
} from './types';
import {
  History, autosave, cloneBoard, defaultField, ease, loadProject, loadSettings, mirrorBoard, newBoard, newProject,
  normalizeProject, posAt, saveSettings, setPos, stepCount, uid,
} from './store';
import { render, tokenR, itemExtent, lineWidthPx, textBox, drawItemIcon, drawPlayerIcon, ACCENT } from './render';
import { type View, dist, distToPoly, samplePath, simplify, toScreen, toWorld, fieldDims } from './geometry';
import { icon, lineStyleIcon, pathModeIcon } from './icons';
import { T, setLang } from './i18n';
import { h, iconBtn, toast, modal, promptDialog, confirmDialog, choiceDialog, seg, field, swatches } from './ui';
import { FORMATIONS, applyFormation, makeItem, makePlayer } from './templates';
import { pickFile, isNative, saveBlob } from './platform';
import { openFieldDialog, openBoardsDialog, openShareDialog, openSettingsDialog, openTeamDialog, openLibraryDialog } from './dialogs';

type Pending = { kind: 'player'; team: TeamId; num: number } | { kind: 'item'; type: ItemType } | null;
type Drag =
  | { kind: 'move'; id: string; off: Pt; moved: boolean }
  | { kind: 'draw-move'; id: string; last: Pt; moved: boolean }
  | { kind: 'handle'; id: string; idx: number; moved: boolean }
  | { kind: 'line'; pts: Pt[] }
  | { kind: 'shape'; a: Pt; b: Pt }
  | { kind: 'erase' }
  | null;

export const ITEM_TYPES: { type: ItemType; name: () => string }[] = [
  { type: 'ball', name: () => T('Top', 'Ball') },
  { type: 'cone', name: () => T('Kon', 'Cone') },
  { type: 'disc', name: () => T('Disk', 'Disc') },
  { type: 'pole', name: () => T('Shtyllë', 'Pole') },
  { type: 'flag', name: () => T('Flamur', 'Flag') },
  { type: 'goal', name: () => T('Portë', 'Goal') },
  { type: 'minigoal', name: () => T('Portë e vogël', 'Mini goal') },
  { type: 'ladder', name: () => T('Shkallë', 'Ladder') },
  { type: 'hurdle', name: () => T('Pengesë', 'Hurdle') },
  { type: 'mannequin', name: () => T('Manekin', 'Mannequin') },
  { type: 'ring', name: () => T('Rreth', 'Ring') },
  { type: 'coach', name: () => T('Trajner', 'Coach') },
  { type: 'neutral', name: () => T('Joker', 'Joker') },
  { type: 'ballbag', name: () => T('Thes topash', 'Ball bag') },
];

export const LINE_STYLES: { id: LineStyle; name: () => string }[] = [
  { id: 'run', name: () => T('Vrapim', 'Run') },
  { id: 'pass', name: () => T('Pasim', 'Pass') },
  { id: 'dribble', name: () => T('Driblim', 'Dribble') },
  { id: 'double', name: () => T('Gjuajtje', 'Shot') },
  { id: 'block', name: () => T('Bllokim', 'Block') },
  { id: 'plain', name: () => T('Vijë', 'Line') },
  { id: 'dashed', name: () => T('Vijë e ndërprerë', 'Dashed line') },
];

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
  tab: 'team' | 'items' | 'props' | 'notes' = 'team';
  teamTab: TeamId = 'home';
  playing = false;
  anim: { k: number; t: number } | null = null;
  playT0 = 0;
  dirty = false;
  fileHandle: any = null;
  panelOpen = window.innerWidth > 1100;

  view: View | null = null;
  canvas!: HTMLCanvasElement;
  ctx!: CanvasRenderingContext2D;
  dpr = 1;
  cw = 0; ch = 0;
  drag: Drag = null;
  preDrag = '';
  rafPending = false;
  root!: HTMLElement;
  els: Record<string, HTMLElement> = {};

  constructor() {
    this.settings = loadSettings();
    setLang(this.settings.lang);
    this.project = loadProject() || newProject();
  }

  get board(): Board { return this.project.boards.find(b => b.id === this.project.current) || this.project.boards[0]; }

  // ---------------- boot ----------------
  mount(root: HTMLElement) {
    this.root = root;
    this.applyTheme();
    root.innerHTML = '';
    const top = h('header', { class: 'topbar' });
    const rail = h('aside', { class: 'rail' });
    const opts = h('div', { class: 'toolopts' });
    this.canvas = h('canvas', { class: 'board-canvas' });
    const hint = h('div', { class: 'stage-hint' });
    const animbar = h('div', { class: 'animbar' });
    const stage = h('section', { class: 'stage' }, opts, h('div', { class: 'canvas-wrap' }, this.canvas, hint), animbar);
    const side = h('aside', { class: 'side' });
    const main = h('main', { class: 'main' }, rail, stage, side);
    root.append(top, main);
    this.els = { top, rail, opts, stage, side, animbar, hint, main };
    this.ctx = this.canvas.getContext('2d')!;

    new ResizeObserver(() => this.resize()).observe(this.canvas.parentElement!);
    this.bindCanvas();
    this.bindKeys();
    this.refreshAll();
    window.addEventListener('beforeunload', () => autosave(this.project));
  }

  applyTheme() {
    document.documentElement.dataset.theme = this.settings.theme;
  }

  resize() {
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

  preview: DrawObj | null = null;
  draw() {
    if (!this.cw) return;
    this.view = render(this.ctx, this.cw, this.ch, this.dpr, {
      project: this.project, board: this.board, settings: this.settings,
      step: this.step, anim: this.anim, mode: this.playing ? 'play' : 'edit',
      selectedId: this.selectedId, preview: this.preview,
    });
  }

  refreshAll() {
    this.renderTop(); this.renderRail(); this.renderOpts(); this.renderSide(); this.renderAnimBar(); this.renderHint();
    this.els.main.classList.toggle('panel-closed', !this.panelOpen);
    this.requestDraw();
  }

  // ---------------- state changes ----------------
  /** Wrap a mutation with undo history + autosave. */
  commit(fn: () => void, refresh = true) {
    this.history.push(this.project);
    fn();
    this.changed(refresh);
  }
  changed(refresh = true) {
    this.dirty = true;
    autosave(this.project);
    if (refresh) { this.renderSide(); this.renderAnimBar(); this.renderTop(); }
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
    this.project.current = id; this.step = 0; this.selectedId = null;
    autosave(this.project);
    this.refreshAll();
  }

  setTool(t: Tool) {
    this.tool = t; this.pending = null;
    if (t !== 'select') this.selectedId = null;
    this.renderRail(); this.renderOpts(); this.renderHint(); this.renderSide(); this.requestDraw();
  }

  select(id: string | null) {
    this.selectedId = id;
    if (id && this.tab !== 'props' && window.innerWidth > 1100) this.tab = 'props';
    this.renderSide(); this.requestDraw();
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
    if (this.selectedId === id) this.selectedId = null;
  }

  deleteSelected() {
    if (!this.selectedId) return;
    const id = this.selectedId;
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
    const used = new Set(this.board.objects.filter(o => o.kind === 'player' && o.team === team).map(o => (o as any).num));
    const r = this.project.teams[team].roster.find(x => !used.has(x.num));
    if (r) return r.num;
    for (let n = 1; n < 100; n++) if (!used.has(n)) return n;
    return null;
  }

  placeAt(w: Pt) {
    const pd = this.pending;
    if (!pd) return;
    const b = this.board;
    if (pd.kind === 'player') {
      const p = makePlayer(pd.team, pd.num, w.x, w.y);
      this.commit(() => { b.objects.push(p); });
      const n = this.nextNum(pd.team);
      this.pending = n !== null ? { kind: 'player', team: pd.team, num: n } : null;
    } else {
      const it = makeItem(pd.type, w.x, w.y);
      if (pd.type === 'goal' || pd.type === 'minigoal') it.rot = w.x > fieldDims(b.field.size).L / 2 ? 0 : 180;
      this.commit(() => { b.objects.push(it); });
    }
    this.renderHint(); this.renderSide();
  }

  // ---------------- animation ----------------
  addStep() {
    const b = this.board;
    if (b.type !== 'animated') return;
    if (b.frames.length >= 5) { toast(T('Maksimumi është 5 hapa për animacion.', 'Maximum is 5 steps per animation.')); return; }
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
        // fold step 1 positions into base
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

  /** Auto-generate the next step from the arrows drawn in the current step. */
  generateFromArrows() {
    const b = this.board;
    if (b.type !== 'animated') return;
    const k = this.step;
    const lines = b.drawings.filter(d => d.kind === 'line' && d.step === k && ['run', 'pass', 'dribble', 'double'].includes(d.style)) as LineObj[];
    if (!lines.length) { toast(T('Vizato fillimisht shigjeta nga lojtarët ose topi në këtë hap.', 'First draw arrows from players or the ball in this step.')); return; }
    if (k + 1 >= 5 && !b.frames[k + 1]) { toast(T('Ky është hapi i fundit (5).', 'This is the last step (5).')); return; }
    const v = this.view!;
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
        const pool = l.style === 'pass' || l.style === 'double' ? [...balls, ...players] : [...players, ...balls];
        let best: MovableObj | null = null; let bd = tol;
        for (const o of pool) {
          if (used.has(o.id)) continue;
          const d = dist(posAt(b, o, k), start);
          if (d < bd - 0.01 || (best && d <= bd && o.kind === pool[0].kind && best.kind !== pool[0].kind)) { bd = d; best = o; }
        }
        if (!best) continue;
        if ((l.style === 'pass' || l.style === 'double') && best.kind === 'player') {
          // the passer is a player: move the ball he owns instead
          const ball = balls.find(x => !used.has(x.id) && dist(posAt(b, x, k), posAt(b, best!, k)) < tol * 1.4);
          if (ball) best = ball;
        }
        used.add(best.id);
        f[best.id] = { x: end.x, y: end.y, via: l.id };
        count++;
        if (l.style === 'dribble' && best.kind === 'player') {
          const ball = balls.find(x => !used.has(x.id) && dist(posAt(b, x, k), posAt(b, best!, k)) < tol * 1.4);
          if (ball) {
            const bp = posAt(b, ball, k), pp = posAt(b, best, k);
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
      this.anim = { k, t: ease(this.settings.easing, (el - k * dur) / dur) };
      this.draw();
      this.updateStepChips();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  stop() { if (this.playing) { this.playing = false; this.anim = null; this.renderAnimBar?.(); this.requestDraw(); } }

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

  // ======================= RENDER UI =======================
  renderTop() {
    const t = this.els.top;
    t.innerHTML = '';
    const nameBtn = h('button', { class: 'proj-name', title: T('Riemërto projektin', 'Rename project'), onclick: async () => {
      const n = await promptDialog(T('Emri i projektit', 'Project name'), this.project.name);
      if (n !== null && n.trim()) this.commit(() => { this.project.name = n.trim(); });
    } }, this.project.name + (this.dirty ? ' •' : ''));
    t.append(
      h('div', { class: 'brand' }, h('span', { class: 'brand-logo', html: icon('logo', 26) }), h('span', { class: 'brand-name' }, h('b', {}, 'Football'), ' Tactics'), nameBtn),
      h('nav', { class: 'top-actions' },
        iconBtn('new', T('Projekt i ri', 'New project'), () => this.newProjectFlow(), { label: T('I ri', 'New') }),
        iconBtn('open', T('Hap projekt', 'Open project'), () => this.openProject(), { label: T('Hap', 'Open') }),
        iconBtn('save', T('Ruaj (Ctrl+S)', 'Save (Ctrl+S)'), () => this.saveProject(false), { label: T('Ruaj', 'Save') }),
        iconBtn('saveas', T('Ruaj si…', 'Save as…'), () => this.saveProject(true), { label: T('Ruaj si', 'Save as'), cls: 'hide-sm' }),
        h('span', { class: 'sep' }),
        iconBtn('boards', T('Skemat e projektit', 'Project boards'), () => openBoardsDialog(this), { label: T('Skemat', 'Boards') }),
        iconBtn('field', T('Fusha', 'Field'), () => openFieldDialog(this), { label: T('Fusha', 'Field') }),
        iconBtn('library', T('Biblioteka & shabllonet', 'Library & templates'), () => openLibraryDialog(this), { label: T('Biblioteka', 'Library') }),
        iconBtn('share', T('Eksporto & ndaj', 'Export & share'), () => openShareDialog(this), { label: T('Eksporto', 'Export'), cls: 'accent' }),
        h('span', { class: 'sep' }),
        iconBtn('settings', T('Cilësimet', 'Settings'), () => openSettingsDialog(this), { label: '' }),
        iconBtn('panel', T('Paneli anësor', 'Side panel'), () => { this.panelOpen = !this.panelOpen; this.els.main.classList.toggle('panel-closed', !this.panelOpen); setTimeout(() => this.resize(), 260); }, { active: this.panelOpen }),
      ),
    );
  }

  renderRail() {
    const r = this.els.rail;
    r.innerHTML = '';
    const tools: { id: Tool; ic: string; name: string; key: string }[] = [
      { id: 'select', ic: 'select', name: T('Zgjidh / lëviz', 'Select / move'), key: 'V' },
      { id: 'line', ic: 'line', name: T('Shigjeta & vija', 'Arrows & lines'), key: 'L' },
      { id: 'shape', ic: 'shape', name: T('Zona', 'Zones'), key: 'Z' },
      { id: 'text', ic: 'text', name: T('Tekst', 'Text'), key: 'T' },
      { id: 'eraser', ic: 'eraser', name: T('Gomë', 'Eraser'), key: 'E' },
    ];
    tools.forEach(tl => r.append(iconBtn(tl.ic, `${tl.name} (${tl.key})`, () => this.setTool(tl.id), { active: this.tool === tl.id && !this.pending })));
    r.append(h('div', { class: 'rail-sep' }));
    r.append(iconBtn('undo', T('Zhbëj (Ctrl+Z)', 'Undo (Ctrl+Z)'), () => this.undo()));
    r.append(iconBtn('redo', T('Ribëj (Ctrl+Y)', 'Redo (Ctrl+Y)'), () => this.redo()));
    r.append(h('div', { class: 'rail-sep' }));
    r.append(iconBtn('clear', T('Pastro skemën', 'Clear board'), async () => {
      if (await confirmDialog(T('Të fshihen të gjithë lojtarët, pajisjet dhe vizatimet nga kjo skemë?', 'Delete all players, equipment and drawings from this board?'), T('Pastro', 'Clear'), true))
        this.commit(() => { const b = this.board; b.objects = []; b.drawings = []; b.frames = [{}]; this.step = 0; this.selectedId = null; });
    }));
    r.append(h('div', { class: 'rail-grow' }));
    r.append(iconBtn('cube', T('Pamja 3D (së shpejti)', '3D view (coming soon)'), () => toast(T('Pamja 3D do të vijë në versionin e ardhshëm.', '3D view is coming in the next version.')), { cls: 'soon' }));
  }

  renderOpts() {
    const o = this.els.opts;
    o.innerHTML = '';
    const grp = (...c: Node[]) => h('div', { class: 'opt-grp' }, ...c);
    const colorRow = () => swatches(this.color, c => { this.color = c; });
    if (this.tool === 'line') {
      o.append(grp(...LINE_STYLES.map(s => h('button', { class: `opt ${this.lineStyle === s.id ? 'on' : ''}`, title: s.name(), html: lineStyleIcon(s.id), onclick: () => { this.lineStyle = s.id; this.renderOpts(); } }))));
      o.append(grp(...(['straight', 'curve', 'free'] as PathMode[]).map(m => h('button', {
        class: `opt ${this.pathMode === m ? 'on' : ''}`, title: m === 'straight' ? T('E drejtë', 'Straight') : m === 'curve' ? T('E lakuar', 'Curved') : T('Dorë e lirë', 'Freehand'),
        html: pathModeIcon(m), onclick: () => { this.pathMode = m; this.renderOpts(); },
      }))));
      o.append(grp(...[2, 3, 5].map(w => h('button', { class: `opt w ${this.width === w ? 'on' : ''}`, title: T('Trashësia', 'Thickness'), onclick: () => { this.width = w; this.renderOpts(); } }, h('i', { style: { height: w + 'px' } })))));
      o.append(grp(colorRow()));
    } else if (this.tool === 'shape') {
      o.append(grp(
        h('button', { class: `opt ${this.shapeKind === 'rect' ? 'on' : ''}`, onclick: () => { this.shapeKind = 'rect'; this.renderOpts(); } }, T('Drejtkëndësh', 'Rectangle')),
        h('button', { class: `opt ${this.shapeKind === 'ellipse' ? 'on' : ''}`, onclick: () => { this.shapeKind = 'ellipse'; this.renderOpts(); } }, T('Elips', 'Ellipse')),
      ));
      o.append(grp(
        h('button', { class: `opt ${this.shapeFill ? 'on' : ''}`, onclick: () => { this.shapeFill = !this.shapeFill; this.renderOpts(); } }, T('Mbushje', 'Fill')),
        h('button', { class: `opt ${this.shapeDashed ? 'on' : ''}`, onclick: () => { this.shapeDashed = !this.shapeDashed; this.renderOpts(); } }, T('E ndërprerë', 'Dashed')),
      ));
      if (this.color === '#ffffff') this.color = '#facc15';
      o.append(grp(colorRow()));
    } else if (this.tool === 'text') {
      o.append(grp(h('span', { class: 'opt-lbl' }, T('Madhësia', 'Size')), ...[9, 12, 16, 22].map(s => h('button', { class: `opt ${this.textSize === s ? 'on' : ''}`, onclick: () => { this.textSize = s; this.renderOpts(); } }, String(s)))));
      o.append(grp(colorRow()));
    } else if (this.tool === 'eraser') {
      o.append(grp(h('span', { class: 'opt-lbl' }, T('Prek ose tërhiq mbi objektet për t\'i fshirë', 'Tap or drag over objects to delete them'))));
    } else {
      o.append(grp(h('span', { class: 'opt-lbl' }, T('Tërhiq lojtarët dhe pajisjet nga paneli djathtas, ose zgjidh një mjet majtas.', 'Drag players and equipment from the right panel, or pick a tool on the left.'))));
    }
  }

  renderHint() {
    const el = this.els.hint;
    const pd = this.pending;
    if (pd) {
      const what = pd.kind === 'player'
        ? `${this.project.teams[pd.team].name} #${pd.num}`
        : ITEM_TYPES.find(i => i.type === pd.type)!.name();
      el.innerHTML = '';
      el.append(h('span', {}, T(`Prek fushën për të vendosur: ${what}`, `Tap the pitch to place: ${what}`)), h('button', { class: 'btn ghost sm', onclick: () => { this.pending = null; this.renderHint(); this.renderRail(); this.renderSide(); } }, T('Mbaro', 'Done')));
      el.classList.add('show');
    } else el.classList.remove('show');
    this.canvas.style.cursor = pd ? 'copy' : this.tool === 'select' ? 'default' : this.tool === 'eraser' ? 'not-allowed' : 'crosshair';
  }

  updateStepChips() {
    this.els.animbar.querySelectorAll<HTMLElement>('.step-chip').forEach((c, i) => c.classList.toggle('on', i === this.step));
  }

  renderAnimBar() {
    const a = this.els.animbar;
    a.innerHTML = '';
    const b = this.board;
    const boardBtn = h('button', { class: 'board-pill', title: T('Skemat', 'Boards'), onclick: () => openBoardsDialog(this), html: icon(b.type === 'animated' ? 'steps' : 'boards', 16) + `<span>${escapeHtml(b.name)}</span>` });
    a.append(boardBtn);
    if (b.type !== 'animated') {
      a.append(h('button', { class: 'btn ghost sm', html: icon('play', 14) + T(' Kthe në animacion', ' Make animated'), onclick: () => this.commit(() => { b.type = 'animated'; }) }));
      return;
    }
    const n = stepCount(b);
    a.append(iconBtn('restart', T('Nga fillimi', 'From start'), () => { this.stop(); this.step = 0; this.renderAnimBar(); this.requestDraw(); }));
    a.append(iconBtn(this.playing ? 'pause' : 'play', this.playing ? T('Pauzë', 'Pause') : T('Luaj (Space)', 'Play (Space)'), () => (this.playing ? this.stop() : this.play()), { cls: 'play' }));
    const chips = h('div', { class: 'steps' });
    for (let i = 0; i < n; i++) chips.append(h('button', { class: `step-chip ${i === this.step ? 'on' : ''}`, title: T(`Hapi ${i + 1}`, `Step ${i + 1}`), onclick: () => { this.stop(); this.step = i; this.selectedId = null; this.renderAnimBar(); this.renderSide(); this.requestDraw(); } }, String(i + 1)));
    if (n < 5) chips.append(h('button', { class: 'step-chip add', title: T('Shto hap', 'Add step'), html: icon('plus', 14), onclick: () => this.addStep() }));
    a.append(chips);
    a.append(iconBtn('trash', T('Fshi hapin aktual', 'Delete current step'), () => this.deleteStep(), { disabled: n <= 1 }));
    a.append(iconBtn('magic', T('Gjenero hapin tjetër nga shigjetat', 'Generate next step from arrows'), () => this.generateFromArrows(), { label: T('Nga shigjetat', 'From arrows'), cls: 'gen' }));
    const sp = h('select', { class: 'mini-select', title: T('Kohëzgjatja e hapit', 'Step duration'), onchange: (e: Event) => { this.settings.stepDuration = Number((e.target as HTMLSelectElement).value); this.saveSettings(); } },
      ...[1, 1.5, 2, 3, 4].map(s => h('option', { value: s, selected: this.settings.stepDuration === s ? 'selected' : undefined }, `${s}s`)));
    a.append(sp);
  }

  // ---------------- side panel ----------------
  renderSide() {
    const s = this.els.side;
    s.innerHTML = '';
    const tabs: { id: App['tab']; ic: string; name: string }[] = [
      { id: 'team', ic: 'team', name: T('Ekipet', 'Teams') },
      { id: 'items', ic: 'items', name: T('Pajisjet', 'Equipment') },
      { id: 'props', ic: 'props', name: T('Vetitë', 'Properties') },
      { id: 'notes', ic: 'notes', name: T('Shënime', 'Notes') },
    ];
    s.append(h('div', { class: 'side-tabs' }, ...tabs.map(t => h('button', { class: this.tab === t.id ? 'on' : '', onclick: () => { this.tab = t.id; this.renderSide(); }, html: icon(t.ic, 18) + `<span>${t.name}</span>` }))));
    const body = h('div', { class: 'side-body' });
    s.append(body);
    if (this.tab === 'team') this.renderTeamTab(body);
    else if (this.tab === 'items') this.renderItemsTab(body);
    else if (this.tab === 'props') this.renderPropsTab(body);
    else this.renderNotesTab(body);
  }

  renderTeamTab(body: HTMLElement) {
    const b = this.board;
    const teamSel = h('div', { class: 'team-switch' }, ...(['home', 'away'] as TeamId[]).map(id => {
      const t = this.project.teams[id];
      return h('button', { class: this.teamTab === id ? 'on' : '', onclick: () => { this.teamTab = id; this.renderSide(); } },
        t.crest ? h('img', { src: t.crest, alt: '' }) : h('i', { class: 'dot', style: { background: t.primary, borderColor: t.secondary } }),
        h('span', {}, t.name));
    }));
    body.append(teamSel);
    const team = this.project.teams[this.teamTab];
    const forms = Object.keys(FORMATIONS[b.field.size] || {});
    const fsel = h('select', { class: 'input' }, ...forms.map(f => h('option', { value: f }, f))) as HTMLSelectElement;
    body.append(h('div', { class: 'row' },
      fsel,
      h('button', { class: 'btn primary sm', html: icon('formation', 16) + T(' Vendos', ' Apply'), onclick: () => this.commit(() => applyFormation(this.project, b, this.teamTab, fsel.value)) }),
    ));
    body.append(h('div', { class: 'row' },
      h('button', { class: 'btn ghost sm grow', html: icon('settings', 15) + T(' Ekipi', ' Team'), onclick: () => openTeamDialog(this, this.teamTab) }),
      h('button', { class: 'btn ghost sm grow', html: icon('trash', 15) + T(' Hiq lojtarët', ' Remove players'), onclick: () => this.commit(() => { b.objects.filter(o => o.kind === 'player' && o.team === this.teamTab).forEach(o => this.removeObj(o.id)); }) }),
    ));
    body.append(h('p', { class: 'muted small' }, T('Tërhiq lojtarin në fushë ose prek për ta vendosur.', 'Drag a player onto the pitch, or tap to place.')));
    const grid = h('div', { class: 'chips' });
    const onBoard = new Map<number, string>();
    b.objects.forEach(o => { if (o.kind === 'player' && o.team === this.teamTab) onBoard.set(o.num, o.id); });
    team.roster.forEach(r => {
      const c = h('canvas');
      drawPlayerIcon(c, this.project, this.settings, { id: '', kind: 'player', team: this.teamTab, num: r.num, gk: r.num === 1, x: 0, y: 0 }, 34);
      const isPending = this.pending?.kind === 'player' && this.pending.team === this.teamTab && this.pending.num === r.num;
      const chip = h('button', { class: `chip ${onBoard.has(r.num) ? 'on' : ''} ${isPending ? 'pending' : ''}`, title: r.name || `#${r.num}` }, c, h('span', {}, r.name || `${T('Lojtari', 'Player')} ${r.num}`));
      this.makeDraggable(chip, () => {
        const id = onBoard.get(r.num);
        if (id) { this.setTool('select'); this.select(id); return null; }
        return { kind: 'player', team: this.teamTab, num: r.num };
      });
      grid.append(chip);
    });
    body.append(grid);
  }

  renderItemsTab(body: HTMLElement) {
    body.append(h('p', { class: 'muted small' }, T('Tërhiq në fushë ose prek dhe pastaj prek fushën (mund të vendosësh disa njëherësh).', 'Drag onto the pitch, or tap then tap the pitch (you can place several).')));
    const grid = h('div', { class: 'items-grid' });
    ITEM_TYPES.forEach(it => {
      const c = h('canvas');
      drawItemIcon(c, makeItem(it.type, 0, 0), 40);
      const on = this.pending?.kind === 'item' && this.pending.type === it.type;
      const btn = h('button', { class: `item-btn ${on ? 'on' : ''}` }, c, h('span', {}, it.name()));
      this.makeDraggable(btn, () => ({ kind: 'item', type: it.type }));
      grid.append(btn);
    });
    body.append(grid);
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
    const upd = (fn: () => void) => this.commit(fn, false);
    if (o.kind === 'player') {
      body.append(h('h3', {}, T('Lojtari', 'Player')));
      body.append(field(T('Ekipi', 'Team'), seg([{ id: 'home', label: this.project.teams.home.name }, { id: 'away', label: this.project.teams.away.name }], o.team, v => upd(() => { o.team = v; }))));
      const num = h('input', { class: 'input', type: 'number', min: 0, max: 99, value: o.num }) as HTMLInputElement;
      num.onchange = () => upd(() => { o.num = Math.max(0, Math.min(99, Number(num.value) || 0)); });
      const nm = h('input', { class: 'input', value: o.name || '', placeholder: this.project.teams[o.team].roster.find(r => r.num === o.num)?.name || T('Emri (opsional)', 'Name (optional)') }) as HTMLInputElement;
      nm.onchange = () => upd(() => { o.name = nm.value.trim() || undefined; });
      body.append(h('div', { class: 'row' }, field(T('Numri', 'Number'), num), field(T('Emri', 'Name'), nm)));
      const gk = h('input', { type: 'checkbox', checked: !!o.gk }) as HTMLInputElement;
      gk.onchange = () => upd(() => { o.gk = gk.checked || undefined; });
      body.append(h('label', { class: 'check' }, gk, T('Portier', 'Goalkeeper')));
    } else if (o.kind === 'item') {
      body.append(h('h3', {}, ITEM_TYPES.find(i => i.type === o.type)?.name() || T('Pajisje', 'Equipment')));
      body.append(field(T('Ngjyra', 'Colour'), swatches(o.color, c => upd(() => { o.color = c; }))));
      body.append(field(T('Rrotullimi', 'Rotation'), h('div', { class: 'row' },
        iconBtn('rotate', '-15°', () => upd(() => { o.rot = (o.rot - 15) % 360; }), { cls: 'flip' }),
        h('span', { class: 'muted' }, `${Math.round(o.rot)}°`),
        iconBtn('rotate', '+15°', () => upd(() => { o.rot = (o.rot + 15) % 360; })),
        h('button', { class: 'btn ghost sm', onclick: () => upd(() => { o.rot = (o.rot + 90) % 360; }) }, '+90°'),
      )));
      const sc = h('input', { type: 'range', min: 0.5, max: 2.5, step: 0.1, value: o.scale }) as HTMLInputElement;
      sc.oninput = () => { o.scale = Number(sc.value); this.requestDraw(); };
      sc.onchange = () => this.changed(false);
      body.append(field(T('Madhësia', 'Size'), sc));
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
  makeDraggable(el: HTMLElement, getPending: () => Pending) {
    el.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button !== 0) return;
      const sx = e.clientX, sy = e.clientY;
      let ghost: HTMLElement | null = null;
      const move = (ev: PointerEvent) => {
        if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) {
          const pd = getPending();
          if (!pd) { cleanup(); return; }
          this.pending = pd;
          ghost = el.cloneNode(true) as HTMLElement;
          const srcC = el.querySelector('canvas');
          const dstC = ghost.querySelector('canvas');
          if (srcC && dstC) { dstC.width = srcC.width; dstC.height = srcC.height; dstC.getContext('2d')!.drawImage(srcC, 0, 0); }
          ghost.classList.add('drag-ghost');
          document.body.append(ghost);
        }
        if (ghost) { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; }
      };
      const up = (ev: PointerEvent) => {
        cleanup();
        if (ghost) {
          ghost.remove();
          const r = this.canvas.getBoundingClientRect();
          if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom && this.view) {
            const w = toWorld(this.view, { x: ev.clientX - r.left, y: ev.clientY - r.top });
            this.placeAt(w);
            this.pending = null;
            this.renderHint(); this.renderSide();
            if (window.innerWidth <= 900) { /* keep panel */ }
          } else { this.pending = null; }
        } else {
          const pd = getPending();
          if (pd) {
            const same = JSON.stringify(pd) === JSON.stringify(this.pending);
            this.pending = same ? null : pd;
            this.tool = 'select'; this.selectedId = null;
            this.renderHint(); this.renderRail(); this.renderSide(); this.requestDraw();
            if (this.pending && window.innerWidth <= 1100) { this.panelOpen = false; this.els.main.classList.add('panel-closed'); }
          }
        }
      };
      const cleanup = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });
  }

  // ---------------- canvas interaction ----------------
  hitTest(sp: Pt): { type: 'handle'; id: string; idx: number } | { type: 'obj'; id: string } | null {
    const v = this.view; if (!v) return null;
    const b = this.board;
    const R = tokenR(v, this.settings);
    const sel = this.findObj(this.selectedId);
    if (sel && sel.kind === 'line') {
      const idxs = sel.path === 'free' ? [0, sel.pts.length - 1] : sel.pts.map((_, i) => i);
      for (const i of idxs) if (dist(toScreen(v, sel.pts[i]), sp) < 13) return { type: 'handle', id: sel.id, idx: i };
    }
    if (sel && sel.kind === 'shape') {
      const corners = [{ x: sel.x1, y: sel.y1 }, { x: sel.x2, y: sel.y2 }, { x: sel.x1, y: sel.y2 }, { x: sel.x2, y: sel.y1 }];
      for (let i = 0; i < 4; i++) if (dist(toScreen(v, corners[i]), sp) < 13) return { type: 'handle', id: sel.id, idx: i };
    }
    const visible = (d: DrawObj) => b.type !== 'animated' || d.step < 0 || d.step === this.step;
    for (const d of [...b.drawings].reverse()) {
      if (d.kind === 'text' && visible(d)) { const bx = textBox(this.ctx, v, d, R); if (sp.x >= bx.x && sp.x <= bx.x + bx.w && sp.y >= bx.y && sp.y <= bx.y + bx.h) return { type: 'obj', id: d.id }; }
    }
    const order = [...b.objects].sort((a, c) => rank(c) - rank(a));
    for (const o of order) {
      const p = toScreen(v, posAt(b, o, this.step));
      const r = o.kind === 'player' ? R : itemExtent(o, R, v);
      if (dist(p, sp) <= r + 4) return { type: 'obj', id: o.id };
    }
    for (const d of [...b.drawings].reverse()) {
      if (d.kind !== 'line' || !visible(d)) continue;
      const poly = samplePath(d).map(p => toScreen(v, p));
      if (distToPoly(sp, poly) < Math.max(9, lineWidthPx(d, R) + 5)) return { type: 'obj', id: d.id };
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
    c.addEventListener('pointerdown', e => {
      if (!this.view || e.button === 2) return;
      if (this.playing) this.stop();
      c.setPointerCapture(e.pointerId);
      const s = sp(e), w = toWorld(this.view, s);
      if (this.pending) { this.placeAt(w); return; }
      this.preDrag = JSON.stringify(this.project);
      const b = this.board;
      switch (this.tool) {
        case 'select': {
          const hit = this.hitTest(s);
          if (!hit) { this.select(null); this.drag = null; return; }
          if (hit.type === 'handle') { this.drag = { kind: 'handle', id: hit.id, idx: hit.idx, moved: false }; return; }
          if (this.selectedId !== hit.id) this.select(hit.id);
          const o = this.findObj(hit.id)!;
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
          if (hit?.type === 'obj') { this.history.pushStr(this.preDrag); this.removeObj(hit.id); this.changed(); }
          break;
        }
      }
    });

    c.addEventListener('pointermove', e => {
      if (!this.view || !this.drag) return;
      const s = sp(e), w = toWorld(this.view, s);
      const b = this.board;
      const d = this.drag;
      if (d.kind === 'move') {
        const o = b.objects.find(x => x.id === d.id); if (!o) return;
        d.moved = true;
        setPos(b, o, this.step, w.x - d.off.x, w.y - d.off.y);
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
        if (hit?.type === 'obj') {
          if (this.preDrag) { this.history.pushStr(this.preDrag); this.preDrag = ''; }
          this.removeObj(hit.id); this.changed(false);
        }
      }
    });

    const end = () => {
      const d = this.drag; this.drag = null;
      if (!d) return;
      const b = this.board;
      if ((d.kind === 'move' || d.kind === 'draw-move' || d.kind === 'handle') && d.moved) {
        this.history.pushStr(this.preDrag);
        this.changed(false);
        if (this.tab === 'props') this.renderSide();
      } else if (d.kind === 'line') {
        this.preview = null;
        const l = this.buildLine(d.pts);
        const len = l ? samplePath(l).reduce((s, p, i, a) => (i ? s + dist(a[i - 1], p) : 0), 0) : 0;
        if (l && len > 1) this.commit(() => { b.drawings.push(l); });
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
      if (!this.view) return;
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
      if (!this.view) return;
      const hit = this.hitTest({ x: e.offsetX, y: e.offsetY });
      if (hit?.type === 'obj') { this.setTool('select'); this.select(hit.id); this.tab = 'props'; this.panelOpen = true; this.els.main.classList.remove('panel-closed'); this.renderSide(); }
    });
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
      if (document.querySelector('.modal-back')) return;
      if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (ctrl && k === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); }
      else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); this.redo(); }
      else if (ctrl && k === 's') { e.preventDefault(); this.saveProject(e.shiftKey); }
      else if (ctrl && k === 'o') { e.preventDefault(); this.openProject(); }
      else if (ctrl && k === 'd') { e.preventDefault(); this.duplicateSelected(); }
      else if (k === 'delete' || k === 'backspace') { if (this.selectedId) { e.preventDefault(); this.deleteSelected(); } }
      else if (k === 'escape') { this.pending = null; this.select(null); this.renderHint(); this.renderRail(); }
      else if (k === ' ') { e.preventDefault(); this.playing ? this.stop() : this.play(); }
      else if (!ctrl && k === 'v') this.setTool('select');
      else if (!ctrl && k === 'l') this.setTool('line');
      else if (!ctrl && k === 'z') this.setTool('shape');
      else if (!ctrl && k === 't') this.setTool('text');
      else if (!ctrl && k === 'e') this.setTool('eraser');
      else if (k === 'arrowright' && this.board.type === 'animated') { this.step = Math.min(stepCount(this.board) - 1, this.step + 1); this.renderAnimBar(); this.requestDraw(); }
      else if (k === 'arrowleft' && this.board.type === 'animated') { this.step = Math.max(0, this.step - 1); this.renderAnimBar(); this.requestDraw(); }
    });
  }

  // helpers used by dialogs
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
}

function rank(o: MovableObj) { return o.kind === 'item' && o.type === 'ball' ? 3 : o.kind === 'player' ? 2 : 1; }
function escapeHtml(s: string) { return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }

export { ACCENT };
