import type { App } from '../app';
import type { Board } from '../types';
import { h, field, toast } from '../ui';
import { icon } from '../icons';
import { T, getLang } from '../i18n';
import { FORMATIONS, formationPositions } from '../templates';
import { newBoard, defaultField, stepCount } from '../store';
import { uid, fmtDate } from '../util';
import { renderBoard, boardShot } from '../export';
import type { Block } from '../report';
import { docExport, pageHead } from './shared';
import { posName, statusName } from './squad';

/** Builds a board with the chosen line-up (home team) for preview, export and editing. */
export function lineupBoard(app: App): Board {
  const md = app.project.club.matchday;
  const b = newBoard('static', `${T('Formacioni', 'Line-up')} – ${md.opponent || 'Matchday'}`, { ...defaultField(), view: 'half', lines: 'full' });
  const pos = formationPositions('11', md.formation, 'home');
  const roster = app.project.teams.home.roster;
  // show the line-up attacking upwards over the whole pitch
  b.field = { ...defaultField(), vertical: true };
  pos.forEach((p, i) => {
    const num = md.lineup[i];
    const r = roster.find(x => x.num === num);
    b.objects.push({ id: uid(), kind: 'player', team: 'home', num: num ?? p.num, name: r?.name || undefined, gk: i === 0 || undefined, x: p.x * 1.9, y: p.y });
  });
  return b;
}

export function renderMatchday(app: App, page: HTMLElement) {
  const md = app.project.club.matchday;
  const home = app.project.teams.home;
  const roster = home.roster.slice().sort((a, b) => a.num - b.num);
  const upd = (fn: () => void, rerender = false) => { app.commit(fn, false); if (rerender) app.renderPage(); };
  const inp = (key: 'opponent' | 'date' | 'time' | 'venue' | 'competition' | 'kit' | 'meeting' | 'oppFormation' | 'oppStrengths' | 'oppWeaknesses' | 'oppKeyPlayers' | 'gamePlan' | 'notes', type = 'text', rows = 0, ph = '') => {
    const el = (rows ? h('textarea', { class: 'input', rows, value: md[key], placeholder: ph }) : h('input', { class: 'input', type, value: md[key], placeholder: ph })) as HTMLInputElement;
    el.onchange = () => upd(() => { (md as any)[key] = el.value; }, key === 'opponent');
    return el;
  };
  const sp = (key: keyof typeof md.setPieces, ph: string) => {
    const el = h('input', { class: 'input', value: md.setPieces[key], placeholder: ph }) as HTMLInputElement;
    el.onchange = () => upd(() => { md.setPieces[key] = el.value; });
    return el;
  };
  const label = (num: number | null) => { if (num === null || num === undefined) return '—'; const r = roster.find(x => x.num === num); return `${num} ${r?.name || ''}`.trim(); };

  const report = () => {
    const lb = lineupBoard(app);
    const shot = boardShot(app.project, lb, { ...app.settings, showNames: true }, 0, 70);
    const slots = formationPositions('11', md.formation, 'home');
    const blocks: Block[] = [
      { t: 'facts', items: [[T('Kundërshtari', 'Opponent'), md.opponent], [T('Data', 'Date'), fmtDate(md.date, getLang())], [T('Ora', 'Kick-off'), md.time], [T('Vendi', 'Venue'), md.venue]] },
      { t: 'facts', items: [[T('Garat', 'Competition'), md.competition], [T('Takimi', 'Meeting'), md.meeting], [T('Uniforma', 'Kit'), md.kit], [T('Kapiteni', 'Captain'), md.captain !== null ? label(md.captain) : '']] },
      { t: 'h', text: `${T('Formacioni', 'Line-up')} · ${md.formation}` },
      { t: 'side', img: shot, title: T('Titullarët', 'Starting XI'), lines: [
        [T('Titullarët', 'Starting XI'), md.lineup.map((n, i) => `${slotName(i, md.formation)}: ${label(n)}`).join('\n')],
        [T('Rezervat', 'Substitutes'), md.bench.map(label).join(', ')],
      ] },
      { t: 'h', text: T('Goditjet standarde', 'Set pieces') },
      { t: 'table', head: [T('Situata', 'Situation'), T('Ekzekutuesi / detyra', 'Taker / task')], widths: [1, 3], rows: [
        [T('Kornera', 'Corners'), md.setPieces.corners], [T('Gjuajtje të lira', 'Free kicks'), md.setPieces.freeKicks],
        [T('Penallti', 'Penalties'), md.setPieces.penalties], [T('Gjuajtje anësore', 'Throw-ins'), md.setPieces.throwIns],
      ] },
      { t: 'h', text: T('Analiza e kundërshtarit', 'Opponent analysis') },
      { t: 'field', label: T('Formacioni i tyre', 'Their formation'), text: md.oppFormation },
      { t: 'field', label: T('Pikat e forta', 'Strengths'), text: md.oppStrengths },
      { t: 'field', label: T('Pikat e dobëta', 'Weaknesses'), text: md.oppWeaknesses },
      { t: 'field', label: T('Lojtarët kyç', 'Key players'), text: md.oppKeyPlayers },
      { t: 'field', label: T('Plani i lojës', 'Game plan'), text: md.gamePlan },
      { t: 'field', label: T('Shënime', 'Notes'), text: md.notes },
    ];
    const tb = app.project.boards.find(b => b.id === md.boardId);
    if (tb) blocks.push({ t: 'h', text: T('Skema taktike', 'Tactical board') + ` – ${tb.name}` }, { t: 'img', ...boardShot(app.project, tb, app.settings, tb.type === 'animated' ? stepCount(tb) - 1 : 0, 186, 110) });
    void slots;
    return { title: `Matchday Pack – ${home.name}${md.opponent ? ' vs ' + md.opponent : ''}`, subtitle: [md.competition, fmtDate(md.date, getLang()), md.time].filter(Boolean).join(' · '), blocks };
  };

  page.append(pageHead('Matchday Pack', T('Formacioni, rezervat, goditjet standarde, analiza e kundërshtarit dhe skema taktike në një fletë të vetme.', 'Line-up, bench, set pieces, opponent analysis and tactical board on one sheet.'),
    h('button', { class: 'btn ghost sm', html: icon('field', 15) + T(' Hap formacionin si skemë', ' Open line-up as board'), onclick: () => { const b = lineupBoard(app); app.addBoardCopy(b); app.setView('board'); toast(T('Formacioni u shtua si skemë e re.', 'Line-up added as a new board.'), 'ok'); } }),
    docExport(app, 'Matchday Pack', report, () => `Matchday_${md.opponent || 'ndeshja'}_${md.date}`),
  ));

  const grid = h('div', { class: 'md-grid' });
  page.append(grid);

  // --- match info
  grid.append(h('section', { class: 'card' }, h('h3', {}, T('Ndeshja', 'Match')),
    h('div', { class: 'row wrap' }, field(T('Kundërshtari', 'Opponent'), inp('opponent', 'text', 0, T('p.sh. KF Shqiponja', 'e.g. FC Eagles'))), field(T('Garat', 'Competition'), inp('competition', 'text', 0, T('Kampionati U-15', 'U-15 league')))),
    h('div', { class: 'row wrap' }, field(T('Data', 'Date'), inp('date', 'date')), field(T('Ora e fillimit', 'Kick-off'), inp('time', 'time')), field(T('Vendi', 'Venue'), inp('venue'))),
    h('div', { class: 'row wrap' }, field(T('Takimi (ora / vendi)', 'Meeting (time / place)'), inp('meeting', 'text', 0, '13:30 – stadium')), field(T('Uniforma', 'Kit'), inp('kit', 'text', 0, T('E kuqe / e zezë', 'Red / black')))),
  ));

  // --- line-up
  const forms = Object.keys(FORMATIONS['11']);
  const fsel = h('select', { class: 'input' }, ...forms.map(f => h('option', { value: f, selected: md.formation === f ? 'selected' : undefined }, f))) as HTMLSelectElement;
  fsel.onchange = () => upd(() => { md.formation = fsel.value; }, true);
  const used = new Set<number>([...md.lineup.filter((x): x is number => x !== null), ...md.bench]);
  const slotsEl = h('div', { class: 'slots' });
  formationPositions('11', md.formation, 'home').forEach((_, i) => {
    const cur = md.lineup[i] ?? null;
    const sel = h('select', { class: 'input' }, h('option', { value: '' }, '—'), ...roster.map(r => h('option', {
      value: r.num, selected: cur === r.num ? 'selected' : undefined, disabled: used.has(r.num) && cur !== r.num ? 'disabled' : undefined,
    }, `${r.num} ${r.name || ''}${r.status && r.status !== 'active' ? ' (' + statusName(r.status) + ')' : ''}`))) as HTMLSelectElement;
    sel.onchange = () => upd(() => { md.lineup[i] = sel.value === '' ? null : Number(sel.value); md.bench = md.bench.filter(n => n !== md.lineup[i]); }, true);
    slotsEl.append(h('label', { class: 'slot' }, h('span', {}, slotName(i, md.formation)), sel));
  });
  const preview = h('div', { class: 'md-pitch' });
  const lb = lineupBoard(app);
  const pc = renderBoard(app.project, lb, { ...app.settings, showNames: true, watermark: false }, 520, 760, 0);
  pc.style.width = '260px'; pc.style.height = '380px';
  preview.append(pc);
  const cap = h('select', { class: 'input' }, h('option', { value: '' }, '—'), ...md.lineup.filter((x): x is number => x !== null).map(n => h('option', { value: n, selected: md.captain === n ? 'selected' : undefined }, label(n)))) as HTMLSelectElement;
  cap.onchange = () => upd(() => { md.captain = cap.value === '' ? null : Number(cap.value); });
  const autoBtn = h('button', { class: 'btn ghost sm', html: icon('magic', 15) + T(' Plotëso nga lista', ' Fill from squad'), onclick: () => upd(() => {
    const avail = roster.filter(r => !r.status || r.status === 'active');
    const gk = avail.find(r => r.pos === 'GK') || avail[0];
    const rest = avail.filter(r => r !== gk);
    const order = ['DEF', 'MID', 'FWD'];
    rest.sort((a, b) => order.indexOf(a.pos || 'MID') - order.indexOf(b.pos || 'MID') || a.num - b.num);
    md.lineup = [gk?.num ?? null, ...rest.slice(0, 10).map(r => r.num)];
    while (md.lineup.length < 11) md.lineup.push(null);
    md.bench = rest.slice(10, 19).map(r => r.num);
  }, true) });
  grid.append(h('section', { class: 'card lineup' },
    h('div', { class: 'row' }, h('h3', { class: 'grow' }, T('Formacioni', 'Line-up')), autoBtn),
    h('div', { class: 'row wrap' }, field(T('Sistemi', 'System'), fsel), field(T('Kapiteni', 'Captain'), cap)),
    h('div', { class: 'lineup-body' }, slotsEl, preview),
  ));

  // --- bench
  const bench = h('div', { class: 'bench' });
  roster.filter(r => !md.lineup.includes(r.num)).forEach(r => {
    const c = h('input', { type: 'checkbox', checked: md.bench.includes(r.num) }) as HTMLInputElement;
    c.onchange = () => upd(() => { md.bench = c.checked ? [...md.bench, r.num] : md.bench.filter(n => n !== r.num); });
    bench.append(h('label', { class: 'check' }, c, `${r.num} ${r.name || ''}`, h('small', { class: 'muted' }, ` ${posName(r.pos)}`)));
  });
  grid.append(h('section', { class: 'card' }, h('h3', {}, T('Rezervat', 'Substitutes')), bench));

  // --- set pieces
  grid.append(h('section', { class: 'card' }, h('h3', {}, T('Goditjet standarde', 'Set pieces')),
    field(T('Kornera', 'Corners'), sp('corners', T('p.sh. Majtas: 7, Djathtas: 11', 'e.g. Left: 7, Right: 11'))),
    field(T('Gjuajtje të lira', 'Free kicks'), sp('freeKicks', T('Direkt: 10 · Krosim: 8', 'Direct: 10 · Cross: 8'))),
    field(T('Penallti', 'Penalties'), sp('penalties', '9, 10')),
    field(T('Gjuajtje anësore', 'Throw-ins'), sp('throwIns', T('Të gjata: 3', 'Long: 3'))),
  ));

  // --- opponent
  grid.append(h('section', { class: 'card' }, h('h3', {}, T('Analiza e kundërshtarit', 'Opponent analysis')),
    field(T('Formacioni i tyre', 'Their formation'), inp('oppFormation', 'text', 0, '4-4-2')),
    field(T('Pikat e forta', 'Strengths'), inp('oppStrengths', 'text', 3)),
    field(T('Pikat e dobëta', 'Weaknesses'), inp('oppWeaknesses', 'text', 3)),
    field(T('Lojtarët kyç', 'Key players'), inp('oppKeyPlayers', 'text', 2)),
  ));

  // --- game plan
  const tsel = h('select', { class: 'input' }, h('option', { value: '' }, T('— asnjë —', '— none —')), ...app.project.boards.map(b => h('option', { value: b.id, selected: md.boardId === b.id ? 'selected' : undefined }, b.name))) as HTMLSelectElement;
  tsel.onchange = () => upd(() => { md.boardId = tsel.value || undefined; }, true);
  const tb = app.project.boards.find(b => b.id === md.boardId);
  const tthumb = tb ? renderBoard(app.project, tb, { ...app.settings, watermark: false }, 480, 310, tb.type === 'animated' ? stepCount(tb) - 1 : 0) : null;
  if (tthumb) { tthumb.style.width = '240px'; tthumb.style.height = '155px'; tthumb.className = 'thumb'; }
  grid.append(h('section', { class: 'card' }, h('h3', {}, T('Plani i lojës', 'Game plan')),
    field(T('Plani', 'Plan'), inp('gamePlan', 'text', 4, T('Presing i lartë, sulm nga krahët…', 'High press, attack down the wings…'))),
    field(T('Skema taktike (nga projekti)', 'Tactical board (from the project)'), tsel),
    tthumb,
    field(T('Shënime', 'Notes'), inp('notes', 'text', 3)),
  ));
}

const SLOT_NAMES: Record<string, [string, string][]> = {
  '4-4-2': [['PO', 'GK'], ['MM', 'LB'], ['MQ', 'CB'], ['MQ', 'CB'], ['MD', 'RB'], ['KM', 'LM'], ['MF', 'CM'], ['MF', 'CM'], ['KD', 'RM'], ['SU', 'ST'], ['SU', 'ST']],
  '4-3-3': [['PO', 'GK'], ['MM', 'LB'], ['MQ', 'CB'], ['MQ', 'CB'], ['MD', 'RB'], ['MFM', 'DM'], ['MF', 'CM'], ['MF', 'CM'], ['KM', 'LW'], ['SU', 'ST'], ['KD', 'RW']],
  '4-2-3-1': [['PO', 'GK'], ['MM', 'LB'], ['MQ', 'CB'], ['MQ', 'CB'], ['MD', 'RB'], ['MFM', 'DM'], ['MFM', 'DM'], ['KM', 'LW'], ['MFS', 'AM'], ['KD', 'RW'], ['SU', 'ST']],
  '4-1-4-1': [['PO', 'GK'], ['MM', 'LB'], ['MQ', 'CB'], ['MQ', 'CB'], ['MD', 'RB'], ['MFM', 'DM'], ['KM', 'LM'], ['MF', 'CM'], ['MF', 'CM'], ['KD', 'RM'], ['SU', 'ST']],
  '3-5-2': [['PO', 'GK'], ['MQ', 'CB'], ['MQ', 'CB'], ['MQ', 'CB'], ['KM', 'LWB'], ['MFM', 'DM'], ['MF', 'CM'], ['MF', 'CM'], ['KD', 'RWB'], ['SU', 'ST'], ['SU', 'ST']],
  '3-4-3': [['PO', 'GK'], ['MQ', 'CB'], ['MQ', 'CB'], ['MQ', 'CB'], ['KM', 'LM'], ['MF', 'CM'], ['MF', 'CM'], ['KD', 'RM'], ['KM', 'LW'], ['SU', 'ST'], ['KD', 'RW']],
  '5-3-2': [['PO', 'GK'], ['MM', 'LWB'], ['MQ', 'CB'], ['MQ', 'CB'], ['MQ', 'CB'], ['MD', 'RWB'], ['MF', 'CM'], ['MFM', 'DM'], ['MF', 'CM'], ['SU', 'ST'], ['SU', 'ST']],
};
function slotName(i: number, f: string) { const s = SLOT_NAMES[f]?.[i]; return s ? T(s[0], s[1]) : String(i + 1); }
