import type { App } from '../app';
import type { Board, DayPlan, MDDay, Presence, Session, SessionBlock } from '../types';
import { h, iconBtn, field, toast, confirmDialog } from '../ui';
import { icon } from '../icons';
import { T, getLang } from '../i18n';
import { MD_DAYS, defaultWeek, stepCount } from '../store';
import { uid, todayISO, addDays, fmtDate } from '../util';
import { itemName } from '../items';
import { renderBoard, boardShot } from '../export';
import type { Block, Report } from '../report';
import { docExport, pageHead, intensityChips } from './shared';
import { statusName } from './squad';

let tab: 'sessions' | 'week' | 'attendance' = 'sessions';
let selected: string | null = null;

const COLOR_NAMES: Record<string, [string, string]> = {
  '#ff7a1a': ['portokalli', 'orange'], '#facc15': ['të verdhë', 'yellow'], '#ef4444': ['të kuq', 'red'], '#2563eb': ['blu', 'blue'],
  '#22c55e': ['jeshil', 'green'], '#f8fafc': ['të bardhë', 'white'], '#ffffff': ['të bardhë', 'white'], '#111827': ['të zi', 'black'],
  '#ec4899': ['rozë', 'pink'], '#8b5cf6': ['vjollcë', 'purple'], '#b8f53b': ['lime', 'lime'], '#22d3ee': ['qiell', 'cyan'],
};
const colorName = (c: string) => { const n = COLOR_NAMES[c.toLowerCase()]; return n ? T(n[0], n[1]) : c; };

export const FOCUS: { md: MDDay; focus: [string, string]; intensity: number; minutes: number }[] = [
  { md: 'MD-4', focus: ['Forcë, dyluftime, hapësira të ngushta', 'Strength, duels, small spaces'], intensity: 4, minutes: 75 },
  { md: 'MD-3', focus: ['Rezistencë, fushë e madhe, lojë 11v11', 'Endurance, big spaces, 11v11'], intensity: 5, minutes: 85 },
  { md: 'MD-2', focus: ['Taktikë, organizim, ritëm mesatar', 'Tactics, organisation, medium tempo'], intensity: 3, minutes: 65 },
  { md: 'MD-1', focus: ['Aktivizim, shpejtësi, goditje standarde', 'Activation, speed, set pieces'], intensity: 2, minutes: 45 },
  { md: 'MD', focus: ['NDESHJA', 'MATCH'], intensity: 5, minutes: 95 },
  { md: 'MD+1', focus: ['Rikuperim / kompensim për rezervat', 'Recovery / top-up for subs'], intensity: 1, minutes: 40 },
];

const MD_COLORS: Record<string, string> = { 'MD-4': '#f97316', 'MD-3': '#ef4444', 'MD-2': '#facc15', 'MD-1': '#22c55e', 'MD': '#b8f53b', 'MD+1': '#38bdf8', 'MD+2': '#38bdf8' };

const durationOf = (b?: Board) => { const m = /(\d+)\s*x\s*(\d+)/.exec(b?.notes.duration || ''); if (m) return +m[1] * +m[2] + (+m[1] - 1); const n = parseInt(b?.notes.duration || '', 10); return isNaN(n) ? 15 : n; };
const sessionMinutes = (s: Session) => s.blocks.reduce((a, b) => a + (b.minutes || 0), 0);
const hhmm = (start: string, add: number) => { const [hh, mm] = (start || '18:00').split(':').map(Number); const t = (hh * 60 + mm + add) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

/** Automatic equipment list from the boards linked to a session. */
export function equipmentList(app: App, s: Session): { label: string; count: number; color?: string }[] {
  const items = new Map<string, { label: string; count: number; color?: string }>();
  let bibs = 0, players = 0, balls = 0;
  s.blocks.forEach(bl => {
    const b = app.project.boards.find(x => x.id === bl.boardId);
    if (!b) return;
    const home = b.objects.filter(o => o.kind === 'player' && o.team === 'home').length;
    const away = b.objects.filter(o => o.kind === 'player' && o.team === 'away').length;
    bibs = Math.max(bibs, away + b.objects.filter(o => o.kind === 'item' && o.type === 'neutral').length);
    players = Math.max(players, home + away);
    const local = new Map<string, number>();
    b.objects.forEach(o => {
      if (o.kind !== 'item' || o.type === 'coach' || o.type === 'referee' || o.type === 'neutral') return;
      if (o.type === 'ball') { balls++; return; }
      const key = `${o.type}|${o.variant}|${o.color}`;
      local.set(key, (local.get(key) || 0) + 1);
    });
    // the same equipment is reused between drills → keep the maximum needed at once
    local.forEach((n, key) => {
      const [type, variant, color] = key.split('|');
      const cur = items.get(key);
      const label = itemName({ type: type as any, variant });
      if (!cur || cur.count < n) items.set(key, { label, count: n, color });
    });
  });
  const out = [...items.values()].sort((a, b) => a.label.localeCompare(b.label));
  if (balls || players) out.unshift({ label: T('Topa', 'Balls'), count: Math.max(balls, Math.ceil(players / 2), 6) });
  if (bibs) out.push({ label: T('Bibs (jelekë)', 'Bibs'), count: bibs });
  return out;
}

function newSession(app: App, date = todayISO(), md: MDDay = '', focus = ''): Session {
  const s: Session = {
    id: uid(), title: T('Seancë stërvitore', 'Training session'), date, start: '18:00', md, focus, objective: '', intensity: 3, extraEquipment: '',
    blocks: [
      { id: uid(), title: T('Ngrohje', 'Warm-up'), minutes: 15 },
      { id: uid(), title: T('Pjesa kryesore 1', 'Main part 1'), minutes: 25 },
      { id: uid(), title: T('Pjesa kryesore 2', 'Main part 2'), minutes: 20 },
      { id: uid(), title: T('Lojë', 'Game'), minutes: 20 },
      { id: uid(), title: T('Shtrirje / qetësim', 'Cool-down'), minutes: 10 },
    ],
  };
  void app;
  return s;
}

export function sessionReport(app: App, s: Session): Report {
  const eq = equipmentList(app, s);
  let t = 0;
  const rows = s.blocks.map((b, i) => {
    const start = hhmm(s.start, t); t += b.minutes || 0;
    const board = app.project.boards.find(x => x.id === b.boardId);
    return [String(i + 1), start, `${b.minutes} min`, b.title + (board ? ` (${board.name})` : ''), b.intensity ? `${b.intensity}/5` : '', b.notes || ''];
  });
  const blocks: Block[] = [
    { t: 'facts', items: [[T('Data', 'Date'), fmtDate(s.date, getLang())], [T('Ora', 'Time'), `${s.start} – ${hhmm(s.start, sessionMinutes(s))}`], [T('Dita', 'Day'), s.md || '—'], [T('Intensiteti', 'Intensity'), s.intensity ? `${s.intensity}/5` : '—']] },
    { t: 'field', label: T('Fokusi', 'Focus'), text: s.focus },
    { t: 'field', label: T('Objektivi', 'Objective'), text: s.objective },
    { t: 'h', text: T('Programi', 'Programme') + ` · ${sessionMinutes(s)} min` },
    { t: 'table', head: ['#', T('Ora', 'Time'), T('Kohë', 'Min'), T('Ushtrimi', 'Drill'), T('Int.', 'Int.'), T('Shënime', 'Notes')], widths: [0.7, 1.4, 1.4, 6, 1, 4], rows },
    { t: 'h', text: T('Pajisjet', 'Equipment') },
    { t: 'table', head: [T('Sasia', 'Qty'), T('Pajisja', 'Item'), T('Ngjyra', 'Colour')], widths: [1, 5, 2], rows: eq.map(e => [String(e.count), e.label, e.color ? colorName(e.color) : '']) },
  ];
  if (s.extraEquipment.trim()) blocks.push({ t: 'field', label: T('Të tjera', 'Other'), text: s.extraEquipment });
  s.blocks.forEach((b, i) => {
    const board = app.project.boards.find(x => x.id === b.boardId);
    if (!board) return;
    blocks.push({ t: 'side', img: boardShot(app.project, board, app.settings, board.type === 'animated' ? stepCount(board) - 1 : 0, 80), title: `${i + 1}. ${b.title} · ${b.minutes} min`, lines: [
      [T('Përshkrimi', 'Description'), board.notes.description], [T('Pikat e trajnerit', 'Coaching points'), board.notes.coaching || board.notes.objectives], [T('Lojtarët', 'Players'), board.notes.players],
    ] });
  });
  return { title: s.title, subtitle: [s.md, fmtDate(s.date, getLang())].filter(Boolean).join(' · '), blocks };
}

// ======================================================================
export function renderPlan(app: App, page: HTMLElement) {
  const club = app.project.club;
  page.append(pageHead(T('Planifikimi i stërvitjes', 'Training planning'), T('Seancat me minuta, lista automatike e pajisjeve, javët MD-4 → MD+1 dhe pjesëmarrja.', 'Sessions with minutes, automatic equipment list, MD-4 → MD+1 weeks and attendance.')));
  page.append(h('div', { class: 'page-tabs' }, ...([
    ['sessions', 'calendar', T('Seancat', 'Sessions')], ['week', 'steps', T('Mikrocikli (java)', 'Microcycle (week)')], ['attendance', 'roster', T('Pjesëmarrja', 'Attendance')],
  ] as const).map(([id, ic, label]) => h('button', { class: tab === id ? 'on' : '', html: icon(ic, 17) + `<span>${label}</span>`, onclick: () => { tab = id; app.renderPage(); } }))));
  const body = h('div', { class: 'page-body' });
  page.append(body);
  if (tab === 'sessions') renderSessions(app, body);
  else if (tab === 'week') renderWeek(app, body);
  else renderAttendance(app, body);
  void club;
}

// ---------------- sessions ----------------
function renderSessions(app: App, body: HTMLElement) {
  const club = app.project.club;
  const upd = (fn: () => void, rerender = false) => { app.commit(fn, false); if (rerender) app.renderPage(); };
  const list = club.sessions.slice().sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  if (!selected || !club.sessions.some(s => s.id === selected)) selected = list[list.length - 1]?.id || null;

  const side = h('div', { class: 'sess-list' },
    h('button', { class: 'btn primary', html: icon('plus', 16) + T(' Seancë e re', ' New session'), onclick: () => { const s = newSession(app); upd(() => club.sessions.push(s)); selected = s.id; app.renderPage(); } }),
    ...list.map(s => h('button', { class: `sess-item ${s.id === selected ? 'on' : ''}`, onclick: () => { selected = s.id; app.renderPage(); } },
      h('i', { class: 'md-dot', style: { background: MD_COLORS[s.md] || '#64748b' } }, s.md || '•'),
      h('div', {}, h('b', {}, s.title), h('small', { class: 'muted' }, `${fmtDate(s.date, getLang())} · ${sessionMinutes(s)} min`)))),
  );
  if (!list.length) side.append(h('p', { class: 'muted small' }, T('Asnjë seancë ende. Krijo të parën ose përdor "Mikrocikli" për të mbushur javën.', 'No sessions yet. Create one or use "Microcycle" to fill the week.')));
  const s = club.sessions.find(x => x.id === selected);
  const editor = h('div', { class: 'sess-editor' });
  body.append(h('div', { class: 'sess-layout' }, side, editor));
  if (!s) return;

  const inp = (key: 'title' | 'date' | 'start' | 'focus' | 'objective' | 'extraEquipment', type = 'text', rows = 0) => {
    const el = (rows ? h('textarea', { class: 'input', rows, value: s[key] }) : h('input', { class: 'input', type, value: s[key] })) as HTMLInputElement;
    el.onchange = () => upd(() => { (s as any)[key] = el.value; }, key === 'title' || key === 'date' || key === 'start');
    return el;
  };
  const mdSel = h('select', { class: 'input' }, ...['', ...MD_DAYS, 'MD+2'].map(m => h('option', { value: m, selected: s.md === m ? 'selected' : undefined }, m || '—'))) as HTMLSelectElement;
  mdSel.onchange = () => upd(() => { s.md = mdSel.value as MDDay; const f = FOCUS.find(x => x.md === s.md); if (f && !s.focus) { s.focus = T(f.focus[0], f.focus[1]); s.intensity = f.intensity; } }, true);

  editor.append(
    h('div', { class: 'row wrap end' },
      field(T('Titulli', 'Title'), inp('title')),
      field(T('Data', 'Date'), inp('date', 'date')),
      field(T('Fillimi', 'Start'), inp('start', 'time')),
      field(T('Dita e ciklit', 'Cycle day'), mdSel),
    ),
    h('div', { class: 'row wrap end' },
      field(T('Fokusi', 'Focus'), inp('focus')),
      field(T('Intensiteti', 'Intensity'), intensityChips(s.intensity, v => upd(() => { s.intensity = v; }))),
    ),
    field(T('Objektivi i seancës', 'Session objective'), inp('objective', 'text', 2)),
  );

  // blocks with minutes
  const total = sessionMinutes(s);
  editor.append(h('div', { class: 'blocks-head' }, h('h3', {}, T('Programi', 'Programme')), h('span', { class: 'pill' }, `${total} min · ${s.start} – ${hhmm(s.start, total)}`)));
  const timeline = h('div', { class: 'timeline' }, ...s.blocks.map(b => h('i', { style: { flex: String(Math.max(1, b.minutes)), background: b.boardId ? 'var(--accent)' : 'var(--line)' }, title: `${b.title} · ${b.minutes} min` })));
  editor.append(timeline);
  const blocks = h('div', { class: 'blocks' });
  let t = 0;
  s.blocks.forEach((b, i) => {
    const start = hhmm(s.start, t); t += b.minutes || 0;
    const title = h('input', { class: 'input', value: b.title }) as HTMLInputElement;
    title.onchange = () => upd(() => { b.title = title.value; });
    const min = h('input', { class: 'input num', type: 'number', min: 0, max: 240, value: b.minutes }) as HTMLInputElement;
    min.onchange = () => upd(() => { b.minutes = Math.max(0, Number(min.value) || 0); }, true);
    const bsel = h('select', { class: 'input' }, h('option', { value: '' }, T('— pa skemë —', '— no board —')), ...app.project.boards.map(x => h('option', { value: x.id, selected: b.boardId === x.id ? 'selected' : undefined }, x.name))) as HTMLSelectElement;
    bsel.onchange = () => upd(() => {
      b.boardId = bsel.value || undefined;
      const bd = app.project.boards.find(x => x.id === b.boardId);
      if (bd && (!b.title || /^(Pjesa|Main|Ushtrim|Drill)/.test(b.title))) b.title = bd.notes.title || bd.name;
    }, true);
    const notes = h('input', { class: 'input', value: b.notes || '', placeholder: T('Shënime (grupet, rregullat…)', 'Notes (groups, rules…)') }) as HTMLInputElement;
    notes.onchange = () => upd(() => { b.notes = notes.value; });
    const board = app.project.boards.find(x => x.id === b.boardId);
    const th = board ? renderBoard(app.project, board, { ...app.settings, watermark: false, showNames: false }, 180, 116, 0) : null;
    if (th) { th.className = 'blk-thumb'; th.title = T('Hap skemën', 'Open board'); th.onclick = () => app.selectBoard(board!.id); }
    blocks.append(h('div', { class: 'block' },
      h('div', { class: 'blk-time' }, h('b', {}, start), h('small', {}, `${b.minutes}'`)),
      th || h('div', { class: 'blk-thumb empty', html: icon('field', 22) }),
      h('div', { class: 'blk-main' },
        h('div', { class: 'row' }, title, min, h('span', { class: 'muted small' }, 'min')),
        h('div', { class: 'row' }, bsel, intensityChips(b.intensity || 0, v => upd(() => { b.intensity = v; }))),
        notes),
      h('div', { class: 'blk-acts' },
        iconBtn('prev', T('Lart', 'Up'), () => { if (i > 0) upd(() => { [s.blocks[i - 1], s.blocks[i]] = [s.blocks[i], s.blocks[i - 1]]; }, true); }, { cls: 'rot90' }),
        iconBtn('next', T('Poshtë', 'Down'), () => { if (i < s.blocks.length - 1) upd(() => { [s.blocks[i + 1], s.blocks[i]] = [s.blocks[i], s.blocks[i + 1]]; }, true); }, { cls: 'rot90' }),
        iconBtn('trash', T('Hiq', 'Remove'), () => upd(() => { s.blocks.splice(i, 1); }, true)),
      ),
    ));
  });
  editor.append(blocks);
  const addFrom = h('select', { class: 'input' }, h('option', { value: '' }, T('+ Shto ushtrim nga skemat e projektit…', '+ Add a drill from the project boards…')), ...app.project.boards.map(x => h('option', { value: x.id }, x.name))) as HTMLSelectElement;
  addFrom.onchange = () => {
    const bd = app.project.boards.find(x => x.id === addFrom.value); if (!bd) return;
    upd(() => { s.blocks.push({ id: uid(), title: bd.notes.title || bd.name, minutes: durationOf(bd), boardId: bd.id } as SessionBlock); }, true);
  };
  editor.append(h('div', { class: 'row' },
    h('button', { class: 'btn ghost sm', html: icon('plus', 15) + T(' Bllok i ri', ' New block'), onclick: () => upd(() => { s.blocks.push({ id: uid(), title: T('Ushtrim', 'Drill'), minutes: 10 }); }, true) }),
    addFrom));

  // automatic equipment list
  const eq = equipmentList(app, s);
  editor.append(h('h3', {}, T('Lista automatike e pajisjeve', 'Automatic equipment list')));
  editor.append(eq.length
    ? h('div', { class: 'equip' }, ...eq.map(e => h('div', { class: 'eq' }, h('b', {}, `${e.count}×`), e.color ? h('i', { style: { background: e.color } }) : null, h('span', {}, e.label + (e.color ? ` (${colorName(e.color)})` : '')))))
    : h('p', { class: 'muted small' }, T('Lidh skemat me blloqet dhe lista e pajisjeve krijohet vetë.', 'Link boards to the blocks and the equipment list is created automatically.')));
  editor.append(field(T('Pajisje të tjera', 'Other equipment'), inp('extraEquipment', 'text', 2)));

  editor.append(h('div', { class: 'row end gap' },
    h('button', { class: 'btn ghost sm', html: icon('copy', 15) + T(' Dyfisho', ' Duplicate'), onclick: () => { const c: Session = JSON.parse(JSON.stringify(s)); c.id = uid(); c.date = addDays(s.date, 7); c.blocks.forEach(b => { b.id = uid(); }); upd(() => club.sessions.push(c)); selected = c.id; app.renderPage(); } }),
    h('button', { class: 'btn danger sm', html: icon('trash', 15) + T(' Fshi', ' Delete'), onclick: async () => { if (await confirmDialog(T(`Të fshihet "${s.title}"?`, `Delete "${s.title}"?`), T('Fshi', 'Delete'), true)) { upd(() => { club.sessions = club.sessions.filter(x => x.id !== s.id); delete club.attendance[s.id]; }); selected = null; app.renderPage(); } } }),
    docExport(app, T('Plani i seancës', 'Session plan'), () => sessionReport(app, s), () => `${s.title}_${s.date}`),
  ));
}

// ---------------- microcycle ----------------
function renderWeek(app: App, body: HTMLElement) {
  const club = app.project.club;
  const wk = club.week;
  if (!wk.days?.length) club.week = defaultWeek();
  const upd = (fn: () => void, rerender = false) => { app.commit(fn, false); if (rerender) app.renderPage(); };
  const ws = h('input', { class: 'input', type: 'date', value: wk.weekStart }) as HTMLInputElement;
  ws.onchange = () => upd(() => { wk.weekStart = ws.value; }, true);
  const opp = h('input', { class: 'input', value: wk.opponent, placeholder: T('p.sh. KF Shqiponja', 'e.g. FC Eagles') }) as HTMLInputElement;
  opp.onchange = () => upd(() => { wk.opponent = opp.value; });
  body.append(h('div', { class: 'row wrap end' },
    field(T('Data e MD-4 (dita e parë)', 'Date of MD-4 (first day)'), ws),
    field(T('Kundërshtari i javës', 'Opponent of the week'), opp),
    h('button', { class: 'btn primary sm', html: icon('magic', 16) + T(' Plotëso automatikisht', ' Quick fill'), onclick: () => upd(() => {
      wk.days = FOCUS.map(f => ({ md: f.md, focus: T(f.focus[0], f.focus[1]), intensity: f.intensity, minutes: f.minutes, sessionId: wk.days.find(d => d.md === f.md)?.sessionId }));
    }, true) }),
    h('button', { class: 'btn ghost sm', html: icon('calendar', 16) + T(' Krijo seancat e javës', ' Create the week\'s sessions'), onclick: () => {
      let n = 0;
      upd(() => {
        wk.days.forEach((d, i) => {
          if (d.md === 'MD' || d.sessionId) return;
          const s = newSession(app, addDays(wk.weekStart, i), d.md, d.focus);
          s.intensity = d.intensity; s.title = `${d.md} · ${d.focus || T('Seancë', 'Session')}`;
          const k = (d.minutes || 75) / sessionMinutes(s);
          s.blocks.forEach(b => { b.minutes = Math.max(5, Math.round((b.minutes * k) / 5) * 5); });
          club.sessions.push(s); d.sessionId = s.id; n++;
        });
      }, true);
      toast(T(`U krijuan ${n} seanca.`, `${n} sessions created.`), 'ok');
    } }),
  ));

  const maxLoad = Math.max(1, ...wk.days.map(d => d.intensity * d.minutes));
  const grid = h('div', { class: 'week' });
  wk.days.forEach((d: DayPlan, i) => {
    const date = addDays(wk.weekStart, i);
    const focus = h('input', { class: 'input', value: d.focus, placeholder: T('Fokusi', 'Focus') }) as HTMLInputElement;
    focus.onchange = () => upd(() => { d.focus = focus.value; });
    const min = h('input', { class: 'input num', type: 'number', min: 0, max: 200, value: d.minutes }) as HTMLInputElement;
    min.onchange = () => upd(() => { d.minutes = Number(min.value) || 0; }, true);
    const sess = h('select', { class: 'input' }, h('option', { value: '' }, T('— pa seancë —', '— no session —')), ...club.sessions.map(s => h('option', { value: s.id, selected: d.sessionId === s.id ? 'selected' : undefined }, `${s.title} (${s.date})`))) as HTMLSelectElement;
    sess.onchange = () => upd(() => { d.sessionId = sess.value || undefined; });
    const notes = h('textarea', { class: 'input', rows: 2, value: d.notes || '', placeholder: T('Shënime', 'Notes') }) as HTMLTextAreaElement;
    notes.onchange = () => upd(() => { d.notes = notes.value; });
    const load = (d.intensity * d.minutes) / maxLoad;
    grid.append(h('div', { class: `day ${d.md === 'MD' ? 'match' : ''}` },
      h('div', { class: 'day-head', style: { borderColor: MD_COLORS[d.md] } }, h('b', { style: { color: MD_COLORS[d.md] } }, d.md), h('small', { class: 'muted' }, fmtDate(date, getLang()))),
      d.md === 'MD' && wk.opponent ? h('div', { class: 'pill' }, 'vs ' + wk.opponent) : null,
      focus,
      h('div', { class: 'row' }, intensityChips(d.intensity, v => upd(() => { d.intensity = v; }, true))),
      h('div', { class: 'row' }, min, h('span', { class: 'muted small' }, 'min')),
      h('div', { class: 'load' }, h('i', { style: { height: `${Math.round(load * 100)}%`, background: MD_COLORS[d.md] } })),
      sess,
      d.sessionId ? h('button', { class: 'btn ghost sm', onclick: () => { selected = d.sessionId!; tab = 'sessions'; app.renderPage(); } }, T('Hap seancën', 'Open session')) : null,
      notes,
    ));
  });
  body.append(grid);
  body.append(h('div', { class: 'row end' }, docExport(app, T('Plani i javës', 'Week plan'), () => ({
    title: T('Mikrocikli', 'Microcycle') + (wk.opponent ? ` – vs ${wk.opponent}` : ''), subtitle: `${fmtDate(wk.weekStart, getLang())} – ${fmtDate(addDays(wk.weekStart, wk.days.length - 1), getLang())}`,
    blocks: [{ t: 'table', head: [T('Dita', 'Day'), T('Data', 'Date'), T('Fokusi', 'Focus'), T('Intensiteti', 'Intensity'), T('Minuta', 'Minutes'), T('Seanca', 'Session'), T('Shënime', 'Notes')], widths: [1.3, 2.6, 5, 1.6, 1.4, 4, 4],
      rows: wk.days.map((d, i) => [d.md, fmtDate(addDays(wk.weekStart, i), getLang()), d.focus, d.intensity ? `${d.intensity}/5` : '', d.minutes ? String(d.minutes) : '', club.sessions.find(s => s.id === d.sessionId)?.title || '', d.notes || '']) }],
  }), () => `Mikrocikli_${wk.weekStart}`)));
}

// ---------------- attendance ----------------
const PRES: { id: Presence; label: string; cls: string; name: () => string }[] = [
  { id: '', label: '·', cls: '', name: () => '—' },
  { id: 'P', label: '✓', cls: 'p', name: () => T('Prezent', 'Present') },
  { id: 'L', label: 'V', cls: 'l', name: () => T('Me vonesë', 'Late') },
  { id: 'A', label: '✗', cls: 'a', name: () => T('Mungon', 'Absent') },
  { id: 'I', label: '+', cls: 'i', name: () => T('I dëmtuar', 'Injured') },
];

function renderAttendance(app: App, body: HTMLElement) {
  const club = app.project.club;
  const roster = app.project.teams.home.roster.slice().sort((a, b) => a.num - b.num);
  const sessions = club.sessions.slice().sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(-12);
  if (!sessions.length) { body.append(h('p', { class: 'muted' }, T('Krijo fillimisht seanca te "Seancat" ose "Mikrocikli".', 'Create sessions first in "Sessions" or "Microcycle".'))); return; }
  body.append(h('p', { class: 'muted small' }, T('Prek kutinë për të ndryshuar: ✓ prezent → V vonesë → ✗ mungon → + i dëmtuar. Zgjidh gatishmërinë 1–5 (1 = e lodhur, 5 = në formë maksimale).', 'Tap a cell to change: ✓ present → L late → ✗ absent → + injured. Pick readiness 1–5 (1 = tired, 5 = top form).')));
  const tbl = h('div', { class: 'att-wrap' });
  const table = h('table', { class: 'att' });
  const head = h('tr', {}, h('th', {}, T('Lojtari', 'Player')), ...sessions.map(s => h('th', { title: s.title }, h('div', {}, s.md || '•'), h('small', {}, s.date.slice(5).split('-').reverse().join('.')))), h('th', {}, '%'), h('th', {}, T('Gat.', 'Ready')));
  table.append(head);
  roster.forEach(r => {
    const tr = h('tr', {}, h('td', { class: 'pl' }, h('b', {}, String(r.num)), ' ', r.name || `${T('Lojtari', 'Player')} ${r.num}`, r.status && r.status !== 'active' ? h('small', { class: 'muted' }, ` (${statusName(r.status)})`) : null));
    let present = 0, counted = 0, rSum = 0, rN = 0;
    sessions.forEach(s => {
      const cell = club.attendance[s.id]?.[r.num] || { s: '' as Presence };
      if (cell.s) { counted++; if (cell.s === 'P' || cell.s === 'L') present++; }
      if (cell.r) { rSum += cell.r; rN++; }
      const p = PRES.find(x => x.id === cell.s)!;
      const btn = h('button', { class: `pres ${p.cls}`, title: p.name(), onclick: () => {
        const next = PRES[(PRES.findIndex(x => x.id === cell.s) + 1) % PRES.length].id;
        app.commit(() => { (club.attendance[s.id] ||= {})[r.num] = { ...cell, s: next }; }, false);
        app.renderPage();
      } }, p.label);
      const rd = h('select', { class: 'ready' }, h('option', { value: '' }, '–'), ...[1, 2, 3, 4, 5].map(n => h('option', { value: n, selected: cell.r === n ? 'selected' : undefined }, String(n)))) as HTMLSelectElement;
      rd.onchange = () => { app.commit(() => { (club.attendance[s.id] ||= {})[r.num] = { ...cell, r: Number(rd.value) || undefined }; }, false); app.renderPage(); };
      tr.append(h('td', {}, btn, rd));
    });
    const pct = counted ? Math.round((present / counted) * 100) : 0;
    tr.append(h('td', { class: `pct ${pct >= 85 ? 'ok' : pct >= 60 ? 'warn' : counted ? 'bad' : ''}` }, counted ? `${pct}%` : '–'), h('td', {}, rN ? (rSum / rN).toFixed(1) : '–'));
    table.append(tr);
  });
  tbl.append(table);
  body.append(tbl);
  body.append(h('div', { class: 'row end' }, docExport(app, T('Regjistri i pjesëmarrjes', 'Attendance register'), () => ({
    title: T('Regjistri i pjesëmarrjes', 'Attendance register'), subtitle: app.project.teams.home.name, landscape: true,
    blocks: [{ t: 'p', text: T('P = prezent, V = me vonesë, M = mungon, D = i dëmtuar, (1–5) = gatishmëria', 'P = present, L = late, A = absent, I = injured, (1–5) = readiness') }, { t: 'table', head: [T('Lojtari', 'Player'), ...sessions.map(s => `${s.md || ''} ${s.date.slice(5).split('-').reverse().join('.')}`), '%'], widths: [4, ...sessions.map(() => 1.3), 1],
      rows: roster.map(r => {
        let present = 0, counted = 0;
        const cells = sessions.map(s => { const c = club.attendance[s.id]?.[r.num]; if (c?.s) { counted++; if (c.s === 'P' || c.s === 'L') present++; } return (c?.s ? ({ P: 'P', L: T('V', 'L'), A: T('M', 'A'), I: T('D', 'I') } as any)[c.s] : '') + (c?.r ? ` (${c.r})` : ''); });
        return [`${r.num} ${r.name}`, ...cells, counted ? `${Math.round((present / counted) * 100)}%` : ''];
      }) }],
  }), () => 'Pjesemarrja')));
}
