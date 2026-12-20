import type { App } from '../app';
import { KIT_COLORS } from '../app';
import type { PlayerStatus, Position, RosterEntry, TeamId } from '../types';
import { h, iconBtn, swatches, seg, confirmDialog } from '../ui';
import { icon } from '../icons';
import { T } from '../i18n';
import { POSITIONS } from '../dialogs';
import { drawPlayerIcon } from '../render';
import { docExport, pageHead } from './shared';
import { openTeamDialog } from '../dialogs';

export const STATUSES: { id: PlayerStatus; name: () => string; cls: string }[] = [
  { id: 'active', name: () => T('Aktiv', 'Available'), cls: 'ok' },
  { id: 'injured', name: () => T('I dëmtuar', 'Injured'), cls: 'bad' },
  { id: 'suspended', name: () => T('I pezulluar', 'Suspended'), cls: 'warn' },
  { id: 'away', name: () => T('Mungon', 'Away'), cls: 'muted' },
];
export const posName = (p?: Position) => POSITIONS.find(x => x.id === (p || ''))?.name() || '—';
export const statusName = (s?: PlayerStatus) => STATUSES.find(x => x.id === (s || 'active'))!.name();

let teamSel: TeamId = 'home';

export function renderSquad(app: App, page: HTMLElement) {
  const team = app.project.teams[teamSel];
  const upd = (fn: () => void) => app.commit(fn, false);
  const roster = team.roster.slice().sort((a, b) => a.num - b.num);

  page.append(pageHead(T('Lista e lojtarëve', 'Squad list'), T('Emrat, pozicionet, statusi dhe uniforma e çdo lojtari. Përdoren në tabelë, në 3D, në pjesëmarrje dhe në Matchday.', 'Names, positions, status and kit of every player. Used on the board, in 3D, in attendance and on Matchday.'),
    seg([{ id: 'home', label: app.project.teams.home.name }, { id: 'away', label: app.project.teams.away.name }], teamSel, v => { teamSel = v; app.renderPage(); }),
    h('button', { class: 'btn ghost sm', html: icon('settings', 15) + T(' Uniforma & ekipi', ' Kit & team'), onclick: () => openTeamDialog(app, teamSel) }),
    docExport(app, T('Eksporto listën', 'Export list'), () => ({
      title: T('Lista e lojtarëve', 'Squad list'), subtitle: team.name,
      blocks: [{ t: 'table', head: ['#', T('Emri', 'Name'), T('Pozicioni', 'Position'), T('Roli', 'Role'), T('Këmba', 'Foot'), T('Viti', 'Born'), T('Statusi', 'Status')], widths: [1, 5, 3, 4, 1.5, 2, 3],
        rows: roster.map(r => [String(r.num), r.name, posName(r.pos), r.role || '', r.foot || '', r.born || '', statusName(r.status)]) }],
    }), () => `${team.name}_lista`),
  ));

  // summary
  const count = (fn: (r: RosterEntry) => boolean) => roster.filter(fn).length;
  page.append(h('div', { class: 'stat-row' },
    ...[
      [T('Lojtarë', 'Players'), roster.length],
      [T('Portierë', 'Goalkeepers'), count(r => r.pos === 'GK')],
      [T('Mbrojtës', 'Defenders'), count(r => r.pos === 'DEF')],
      [T('Mesfushorë', 'Midfielders'), count(r => r.pos === 'MID')],
      [T('Sulmues', 'Forwards'), count(r => r.pos === 'FWD')],
      [T('Të dëmtuar', 'Injured'), count(r => r.status === 'injured')],
    ].map(([k, v]) => h('div', { class: 'stat' }, h('b', {}, String(v)), h('span', {}, String(k))))));

  const table = h('div', { class: 'squad-table' });
  table.append(h('div', { class: 'sq-row head' }, ...['', '#', T('Emri', 'Name'), T('Pozicioni', 'Position'), T('Roli', 'Role'), T('Këmba', 'Foot'), T('Viti', 'Born'), T('Statusi', 'Status'), T('Fanella', 'Shirt'), ''].map(x => h('span', {}, x))));
  roster.forEach(r => {
    const c = h('canvas');
    drawPlayerIcon(c, app.project, app.settings, { id: '', kind: 'player', team: teamSel, num: r.num, gk: r.pos === 'GK' || r.num === 1, x: 0, y: 0 }, 30);
    const num = h('input', { class: 'input num', type: 'number', min: 0, max: 99, value: r.num }) as HTMLInputElement;
    num.onchange = () => upd(() => { r.num = Number(num.value) || 0; });
    const name = h('input', { class: 'input', value: r.name, placeholder: T('Emri Mbiemri', 'Full name') }) as HTMLInputElement;
    name.onchange = () => upd(() => { r.name = name.value.trim(); });
    const pos = h('select', { class: 'input' }, ...POSITIONS.map(p => h('option', { value: p.id, selected: (r.pos || '') === p.id ? 'selected' : undefined }, p.name()))) as HTMLSelectElement;
    pos.onchange = () => upd(() => { r.pos = pos.value as Position; });
    const role = h('input', { class: 'input', value: r.role || '', placeholder: T('p.sh. Mbrojtës qendror', 'e.g. Centre-back') }) as HTMLInputElement;
    role.onchange = () => upd(() => { r.role = role.value; });
    const foot = h('select', { class: 'input' }, ...[['', '—'], ['R', T('D', 'R')], ['L', T('M', 'L')], ['B', T('Të dyja', 'Both')]].map(([v, l]) => h('option', { value: v, selected: (r.foot || '') === v ? 'selected' : undefined }, l))) as HTMLSelectElement;
    foot.onchange = () => upd(() => { r.foot = foot.value as any; });
    const born = h('input', { class: 'input', value: r.born || '', placeholder: '2010' }) as HTMLInputElement;
    born.onchange = () => upd(() => { r.born = born.value; });
    const st = h('select', { class: `input status-${STATUSES.find(x => x.id === (r.status || 'active'))!.cls}` }, ...STATUSES.map(s => h('option', { value: s.id, selected: (r.status || 'active') === s.id ? 'selected' : undefined }, s.name()))) as HTMLSelectElement;
    st.onchange = () => { upd(() => { r.status = st.value as PlayerStatus; }); app.renderPage(); };
    const shirt = h('details', { class: 'shirt-pick' }, h('summary', {}, h('i', { style: { background: r.shirt || team.primary } })),
      swatches(r.shirt || team.primary, col => { upd(() => { r.shirt = col; }); app.renderPage(); }, KIT_COLORS),
      h('button', { class: 'btn ghost sm', onclick: () => { upd(() => { r.shirt = undefined; }); app.renderPage(); } }, T('Ngjyra e ekipit', 'Team colour')));
    table.append(h('div', { class: 'sq-row' }, c, num, name, pos, role, foot, born, st, shirt,
      iconBtn('trash', T('Hiq lojtarin', 'Remove player'), async () => {
        if (await confirmDialog(T(`Të hiqet #${r.num} ${r.name}?`, `Remove #${r.num} ${r.name}?`), T('Hiq', 'Remove'), true)) { upd(() => { team.roster = team.roster.filter(x => x !== r); }); app.renderPage(); }
      })));
  });
  page.append(table);
  page.append(h('button', { class: 'btn primary', html: icon('plus', 16) + T(' Shto lojtar', ' Add player'), onclick: () => {
    const used = new Set(team.roster.map(r => r.num)); let n = 1; while (used.has(n)) n++;
    upd(() => { team.roster.push({ num: n, name: '', status: 'active' }); });
    app.renderPage();
  } }));
}
