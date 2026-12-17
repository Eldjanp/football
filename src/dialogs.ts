import type { App } from './app';
import type { Board, FieldCfg, FieldLines, FieldSize, FieldView, Pattern, TeamId } from './types';
import { h, modal, seg, field, toast, swatches, promptDialog, confirmDialog, iconBtn } from './ui';
import { icon } from './icons';
import { T, setLang } from './i18n';
import { renderBoard, exportPNG, exportPDF, exportVideo, type Aspect, type DocTemplate, sizeFor, videoMime } from './export';
import { newBoard, stepCount, loadLibrary, saveLibrary, cloneBoard, normalizeProject, uid } from './store';
import { TEMPLATES, CATEGORIES } from './templates';
import { drawPlayerIcon } from './render';
import { pickFile, imageToDataURL, encodeShare, decodeShare } from './platform';

function thumb(app: App, b: Board, w = 220, hgt = 140, step = 0) {
  const c = renderBoard(app.project, b, { ...app.settings, watermark: false, showNames: false }, w * 2, hgt * 2, step);
  c.className = 'thumb';
  c.style.width = w + 'px'; c.style.height = hgt + 'px';
  return c;
}

// ======================= FIELD =======================
const LINE_TYPES: { id: FieldLines; name: () => string }[] = [
  { id: 'full', name: () => T('Standarde', 'Standard') },
  { id: 'outline', name: () => T('Vetëm kufiri', 'Outline') },
  { id: 'none', name: () => T('Pa vija', 'No lines') },
  { id: 'thirds', name: () => T('Tri zona', 'Thirds') },
  { id: 'channels', name: () => T('5 korsi', '5 channels') },
  { id: 'positional', name: () => T('Lojë pozicionale', 'Positional play') },
  { id: 'zones18', name: () => T('18 zona', '18 zones') },
  { id: 'grid', name: () => T('Rrjetë', 'Grid') },
  { id: 'training', name: () => T('Stërvitje', 'Training') },
];

const FIELD_PRESETS: { name: () => string; c1: string; c2: string; line: string }[] = [
  { name: () => T('Klasike', 'Classic'), c1: '#3f9b4a', c2: '#378a42', line: '#f4f7f2' },
  { name: () => T('E çelët', 'Bright'), c1: '#7cc25a', c2: '#6db34c', line: '#ffffff' },
  { name: () => T('Natë', 'Night'), c1: '#1f5c38', c2: '#1a5131', line: '#dfe9e2' },
  { name: () => T('Tabelë', 'Board'), c1: '#1e293b', c2: '#1b2536', line: '#cbd5e1' },
  { name: () => T('Futsall', 'Futsal'), c1: '#2f6db5', c2: '#2a63a4', line: '#ffffff' },
  { name: () => T('Letër', 'Paper'), c1: '#f8fafc', c2: '#eef2f6', line: '#1e293b' },
];

export function openFieldDialog(app: App) {
  const f: FieldCfg = { ...app.board.field };
  let applyAll = false;
  const body = h('div', { class: 'field-dlg' });
  const grid = h('div', { class: 'field-grid' });
  const drawGrid = () => {
    grid.innerHTML = '';
    LINE_TYPES.forEach(lt => {
      const b = newBoard('static', '', { ...f, lines: lt.id, view: 'full', vertical: false });
      const card = h('button', { class: `field-card ${f.lines === lt.id ? 'on' : ''}`, onclick: () => { f.lines = lt.id; drawGrid(); drawPreview(); } }, thumb(app, b, 150, 98), h('span', {}, lt.name()));
      grid.append(card);
    });
  };
  const preview = h('div', { class: 'field-preview' });
  const drawPreview = () => {
    preview.innerHTML = '';
    const b = { ...app.board, field: f };
    preview.append(thumb(app, b as Board, 320, 210, app.step));
  };
  const colorInputs = h('div', { class: 'row wrap' });
  const drawColors = () => {
    colorInputs.innerHTML = '';
    const ci = (label: string, key: 'color1' | 'color2' | 'lineColor') => {
      const inp = h('input', { type: 'color', value: f[key] }) as HTMLInputElement;
      inp.oninput = () => { f[key] = inp.value; drawPreview(); };
      inp.onchange = () => drawGrid();
      return h('label', { class: 'color-in' }, inp, h('span', {}, label));
    };
    colorInputs.append(ci(T('Bari 1', 'Grass 1'), 'color1'), ci(T('Bari 2', 'Grass 2'), 'color2'), ci(T('Vijat', 'Lines'), 'lineColor'));
  };
  const presets = h('div', { class: 'presets' }, ...FIELD_PRESETS.map(p => h('button', {
    class: 'preset', title: p.name(), onclick: () => { f.color1 = p.c1; f.color2 = p.c2; f.lineColor = p.line; drawColors(); drawGrid(); drawPreview(); },
  }, h('i', { style: { background: `linear-gradient(90deg, ${p.c1} 50%, ${p.c2} 50%)`, borderColor: p.line } }), h('span', {}, p.name()))));

  const goals = h('input', { type: 'checkbox', checked: f.goals }) as HTMLInputElement;
  goals.onchange = () => { f.goals = goals.checked; drawGrid(); drawPreview(); };
  const all = h('input', { type: 'checkbox' }) as HTMLInputElement;
  all.onchange = () => { applyAll = all.checked; };

  body.append(
    h('div', { class: 'field-top' },
      h('div', { class: 'grow' },
        h('h4', {}, T('Vijat e fushës', 'Pitch markings')), grid,
      ),
      h('div', { class: 'field-side' },
        preview,
        field(T('Madhësia', 'Size'), seg<FieldSize>([{ id: '11', label: '11v11' }, { id: '9', label: '9v9' }, { id: '7', label: '7v7' }, { id: '5', label: '5v5' }], f.size, v => { f.size = v; drawGrid(); drawPreview(); })),
        field(T('Kamera', 'Camera'), seg<FieldView>([{ id: 'full', label: T('E plotë', 'Full') }, { id: 'half', label: T('Gjysma', 'Half') }, { id: 'third', label: T('1/3', '1/3') }, { id: 'box', label: T('Zona', 'Box') }], f.view, v => { f.view = v; drawPreview(); })),
        field(T('Orientimi', 'Orientation'), seg([{ id: 'h', label: T('Horizontale', 'Horizontal') }, { id: 'v', label: T('Vertikale', 'Vertical') }], f.vertical ? 'v' : 'h', v => { f.vertical = v === 'v'; drawPreview(); })),
        field(T('Bari', 'Grass'), seg([{ id: 'stripes', label: T('Shirita', 'Stripes') }, { id: 'checks', label: T('Kuadrate', 'Checks') }, { id: 'plain', label: T('I thjeshtë', 'Plain') }], f.grass, v => { f.grass = v; drawGrid(); drawPreview(); })),
        h('label', { class: 'check' }, goals, T('Përfshi portat', 'Include goals')),
      ),
    ),
    h('h4', {}, T('Ngjyrat', 'Colours')), presets, colorInputs,
    h('label', { class: 'check' }, all, T('Apliko në të gjitha skemat e projektit', 'Apply to all boards in the project')),
  );
  drawGrid(); drawPreview(); drawColors();
  modal(T('Fusha', 'Field'), body, [
    { label: T('Anulo', 'Cancel') },
    { label: 'OK', kind: 'primary', onClick: () => { app.commit(() => { (applyAll ? app.project.boards : [app.board]).forEach(b => { b.field = { ...f }; }); }); app.refreshAll(); } },
  ], { wide: true });
}

// ======================= BOARDS =======================
export function openBoardsDialog(app: App) {
  const body = h('div', { class: 'boards-dlg' });
  let close = () => {};
  const draw = () => {
    body.innerHTML = '';
    for (const type of ['animated', 'static'] as const) {
      const list = app.project.boards.filter(b => b.type === type);
      body.append(h('div', { class: 'boards-head' },
        h('h4', { html: icon(type === 'animated' ? 'steps' : 'boards', 18) + (type === 'animated' ? T(' Skema të animuara', ' Animated boards') : T(' Skema statike', ' Static boards')) }),
        h('button', { class: 'btn ghost sm', html: icon('plus', 15) + T(' Shto', ' Add'), onclick: () => { app.addBoard(type); close(); } }),
      ));
      const grid = h('div', { class: 'boards-grid' });
      list.forEach(b => {
        const card = h('div', { class: `board-card ${b.id === app.project.current ? 'on' : ''}` });
        const t = thumb(app, b, 200, 128, b.type === 'animated' ? stepCount(b) - 1 : 0);
        t.onclick = () => { app.selectBoard(b.id); close(); };
        card.append(t,
          h('div', { class: 'board-meta' },
            h('b', {}, b.name),
            h('small', { class: 'muted' }, b.type === 'animated' ? `${stepCount(b)} ${T('hapa', 'steps')}` : `${b.objects.length} ${T('objekte', 'objects')}`)),
          h('div', { class: 'board-acts' },
            iconBtn('edit', T('Riemërto', 'Rename'), async () => { const n = await promptDialog(T('Emri i skemës', 'Board name'), b.name); if (n?.trim()) { app.commit(() => { b.name = n.trim(); }); draw(); } }),
            iconBtn('copy', T('Dyfisho', 'Duplicate'), () => { app.duplicateBoard(b.id); draw(); }),
            iconBtn('mirror', T('Pasqyro', 'Mirror'), () => { app.mirror(b.id); draw(); }),
            iconBtn('trash', T('Fshi', 'Delete'), async () => { if (await confirmDialog(T(`Të fshihet "${b.name}"?`, `Delete "${b.name}"?`), T('Fshi', 'Delete'), true)) { app.deleteBoard(b.id); draw(); } }),
          ));
        grid.append(card);
      });
      if (!list.length) grid.append(h('p', { class: 'muted small' }, T('Asnjë skemë ende.', 'No boards yet.')));
      body.append(grid);
    }
  };
  draw();
  close = modal(T('Skemat e projektit', 'Project boards'), body, [], { wide: true });
}

// ======================= SHARE / EXPORT =======================
export function openShareDialog(app: App) {
  const b = app.board;
  const body = h('div', { class: 'share-dlg' });
  let tab: 'image' | 'video' | 'doc' | 'code' = 'image';
  let aspect: Aspect = 'board';
  let step = b.type === 'animated' ? stepCount(b) - 1 : 0;
  let tpl: DocTemplate = 'exercise';
  const draw = () => {
    body.innerHTML = '';
    const tabs: { id: typeof tab; ic: string; name: string; dis?: boolean }[] = [
      { id: 'image', ic: 'image', name: T('Imazh', 'Image') },
      { id: 'video', ic: 'video', name: 'Video', dis: b.type !== 'animated' },
      { id: 'doc', ic: 'pdf', name: T('Dokument A4', 'A4 document') },
      { id: 'code', ic: 'code', name: T('Ndaj me kod', 'Share code') },
    ];
    body.append(h('div', { class: 'share-tabs' }, ...tabs.map(t => h('button', {
      class: `share-tab ${tab === t.id ? 'on' : ''}`, disabled: t.dis, title: t.dis ? T('Video kërkon skemë të animuar', 'Video needs an animated board') : t.name,
      onclick: () => { tab = t.id; draw(); }, html: icon(t.ic, 26) + `<span>${t.name}</span>`,
    }))));
    const pane = h('div', { class: 'share-pane' });
    body.append(pane);
    const aspectSel = () => field(T('Formati', 'Format'), seg<Aspect>([
      { id: 'board', label: T('Skema', 'Board') }, { id: '16:9', label: '16:9' }, { id: '4:3', label: '4:3' },
      { id: '1:1', label: 'Instagram 1:1' }, { id: '4:5', label: '4:5' }, { id: '9:16', label: 'Story 9:16' },
    ], aspect, v => { aspect = v; draw(); }, 'wrap'));
    if (tab === 'image' || tab === 'video') {
      const { w, h: hh } = sizeFor(b, aspect, tab === 'image' ? app.settings.imageHeight : app.settings.videoHeight);
      const pw = 360, ph = Math.round(pw * hh / w);
      const prev = renderBoard(app.project, b, app.settings, pw * 2, ph * 2, tab === 'video' ? 0 : step);
      prev.className = 'share-prev'; prev.style.width = pw + 'px'; prev.style.height = Math.min(ph, 420) + 'px'; prev.style.objectFit = 'contain';
      const opts = h('div', { class: 'share-opts' }, aspectSel());
      if (tab === 'image') {
        if (b.type === 'animated') opts.append(field(T('Hapi', 'Step'), seg(Array.from({ length: stepCount(b) }, (_, i) => ({ id: String(i), label: String(i + 1) })), String(step), v => { step = Number(v); draw(); })));
        opts.append(field(T('Cilësia', 'Quality'), seg([{ id: '1080', label: 'HD' }, { id: '1536', label: 'Full HD+' }, { id: '2160', label: '4K' }], String(app.settings.imageHeight), v => { app.settings.imageHeight = Number(v); app.saveSettings(); draw(); })));
        opts.append(h('p', { class: 'muted small' }, `${w} × ${hh} px · PNG`));
        opts.append(h('button', { class: 'btn primary', html: icon('download', 18) + T(' Shkarko PNG', ' Download PNG'), onclick: async () => {
          try { const r = await exportPNG(app.project, b, app.settings, aspect, step); if (r) toast(T('Imazhi u ruajt.', 'Image saved.'), 'ok'); } catch (e: any) { toast(String(e?.message || e), 'err'); }
        } }));
      } else {
        opts.append(field(T('Rezolucioni', 'Resolution'), seg([{ id: '720', label: '720p' }, { id: '1080', label: '1080p' }], String(app.settings.videoHeight), v => { app.settings.videoHeight = Number(v); app.saveSettings(); draw(); })));
        opts.append(field('FPS', seg([{ id: '30', label: '30' }, { id: '60', label: '60' }], String(app.settings.videoFps), v => { app.settings.videoFps = Number(v); app.saveSettings(); })));
        const vm = videoMime();
        opts.append(h('p', { class: 'muted small' }, `${w} × ${hh} px · ${vm.ext.toUpperCase()} · ${T('kohëzgjatja', 'length')} ≈ ${(0.8 + (stepCount(b) - 1) * app.settings.stepDuration + 1.4).toFixed(1)}s`));
        const bar = h('div', { class: 'progress' }, h('i'));
        const sig = { cancel: false };
        const btn = h('button', { class: 'btn primary', html: icon('video', 18) + T(' Regjistro videon', ' Record video') }) as HTMLButtonElement;
        btn.onclick = async () => {
          btn.disabled = true; bar.classList.add('show');
          try {
            const r = await exportVideo(app.project, b, app.settings, aspect, f => { (bar.firstChild as HTMLElement).style.width = `${Math.round(f * 100)}%`; }, sig);
            if (r) toast(T('Videoja u ruajt.', 'Video saved.'), 'ok');
          } catch (e: any) { toast(String(e?.message || e), 'err'); }
          btn.disabled = false; bar.classList.remove('show');
        };
        opts.append(btn, bar);
      }
      pane.append(h('div', { class: 'share-row' }, h('div', { class: 'prev-wrap' }, prev), opts));
    } else if (tab === 'doc') {
      const tpls: { id: DocTemplate; name: string; desc: string; dis?: boolean }[] = [
        { id: 'exercise', name: T('Fletë ushtrimi', 'Drill sheet'), desc: T('A4 vertikale: skema + përshkrimi, objektivat, pajisjet', 'A4 portrait: board + description, objectives, equipment') },
        { id: 'landscape', name: T('Skemë e madhe', 'Large board'), desc: T('A4 horizontale me skemën në madhësi të plotë', 'A4 landscape with the full-size board') },
        { id: 'steps', name: T('Hap pas hapi', 'Step by step'), desc: T('Çdo hap i animacionit si imazh', 'Every animation step as an image'), dis: b.type !== 'animated' },
        { id: 'all', name: T('Të gjitha skemat', 'All boards'), desc: T('2 skema për faqe me shënimet', '2 boards per page with notes') },
        { id: 'session', name: T('Plani i seancës', 'Session plan'), desc: T('Lista e ushtrimeve të projektit me kohë dhe lojtarë', 'All drills in the project with time and players') },
      ];
      pane.append(h('div', { class: 'tpl-grid' }, ...tpls.map(t => h('button', { class: `tpl ${tpl === t.id ? 'on' : ''}`, disabled: t.dis, onclick: () => { tpl = t.id; draw(); } }, h('b', {}, t.name), h('small', {}, t.desc)))));
      const crestNote = app.settings.clubCrest || app.project.teams.home.crest ? T('Stema e klubit do të shfaqet në krye.', 'The club crest will appear in the header.') : T('Shto stemën e klubit te Cilësimet ose te Ekipi.', 'Add the club crest in Settings or Team.');
      pane.append(h('p', { class: 'muted small' }, crestNote));
      pane.append(h('button', { class: 'btn primary', html: icon('pdf', 18) + T(' Krijo PDF', ' Create PDF'), onclick: async () => {
        try { const r = await exportPDF(app.project, b, app.settings, tpl); if (r) toast(T('PDF u ruajt.', 'PDF saved.'), 'ok'); } catch (e: any) { toast(String(e?.message || e), 'err'); }
      } }));
    } else {
      const out = h('textarea', { class: 'input mono', rows: 4, readonly: true, placeholder: T('Kodi do të shfaqet këtu', 'The code will appear here') }) as HTMLTextAreaElement;
      const which = { v: 'board' as 'board' | 'project' };
      pane.append(
        h('p', { class: 'muted small' }, T('Krijo një kod dhe dërgoja lojtarëve ose trajnerëve të tjerë (WhatsApp, email). Ata e hapin te "Hap nga kodi".', 'Create a code and send it to players or other coaches (WhatsApp, email). They open it with "Open from code".')),
        field(T('Çfarë të ndash', 'What to share'), seg([{ id: 'board', label: T('Skemën aktuale', 'Current board') }, { id: 'project', label: T('Gjithë projektin', 'Whole project') }], which.v, v => { which.v = v; })),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', html: icon('code', 16) + T(' Krijo kodin', ' Create code'), onclick: async () => {
            const payload = which.v === 'board' ? { ...app.project, boards: [b], current: b.id } : app.project;
            out.value = await encodeShare(payload);
          } }),
          h('button', { class: 'btn ghost', html: icon('copy', 16) + T(' Kopjo', ' Copy'), onclick: async () => {
            if (!out.value) return;
            try { await navigator.clipboard.writeText(out.value); toast(T('Kodi u kopjua.', 'Code copied.'), 'ok'); } catch { out.select(); document.execCommand('copy'); }
          } }),
        ),
        out,
        h('h4', {}, T('Hap nga kodi', 'Open from code')),
      );
      const inp = h('textarea', { class: 'input mono', rows: 3, placeholder: 'FT1.…' }) as HTMLTextAreaElement;
      pane.append(inp, h('button', { class: 'btn ghost', html: icon('upload', 16) + T(' Shto skemat në projekt', ' Add boards to project'), onclick: async () => {
        try {
          const p = normalizeProject(await decodeShare(inp.value));
          app.commit(() => {
            p.boards.forEach(x => { const c = cloneBoard(x); app.project.boards.push(c); app.project.current = c.id; });
          });
          app.refreshAll();
          toast(T(`U shtuan ${p.boards.length} skema.`, `${p.boards.length} boards added.`), 'ok');
        } catch { toast(T('Kodi nuk është i vlefshëm.', 'Invalid code.'), 'err'); }
      } }));
    }
  };
  draw();
  modal(T('Eksporto & ndaj', 'Export & share'), body, [], { wide: true });
}

// ======================= SETTINGS =======================
export function openSettingsDialog(app: App) {
  const s = app.settings;
  const body = h('div', { class: 'settings-dlg' });
  const chk = (label: string, key: 'showHomePath' | 'showAwayPath' | 'showBallPath' | 'ballPathDashed' | 'possession' | 'nameOnTop' | 'showNames' | 'watermark') => {
    const c = h('input', { type: 'checkbox', checked: s[key] }) as HTMLInputElement;
    c.onchange = () => { s[key] = c.checked; app.saveSettings(); app.requestDraw(); };
    return h('label', { class: 'check' }, c, label);
  };
  const club = h('input', { class: 'input', value: s.clubName, placeholder: T('p.sh. KF Tirana Akademia', 'e.g. FC Academy') }) as HTMLInputElement;
  club.onchange = () => { s.clubName = club.value.trim(); app.saveSettings(); app.requestDraw(); };
  const crestWrap = h('div', { class: 'row' });
  const drawCrest = () => {
    crestWrap.innerHTML = '';
    if (s.clubCrest) crestWrap.append(h('img', { src: s.clubCrest, class: 'crest-prev' }));
    crestWrap.append(h('button', { class: 'btn ghost sm', html: icon('upload', 15) + T(' Ngarko stemën', ' Upload crest'), onclick: async () => {
      const f = await pickFile('image/*'); if (!f) return;
      s.clubCrest = await imageToDataURL(f, 256); app.saveSettings(); drawCrest();
    } }));
    if (s.clubCrest) crestWrap.append(h('button', { class: 'btn ghost sm', onclick: () => { s.clubCrest = undefined; app.saveSettings(); drawCrest(); } }, T('Hiq', 'Remove')));
  };
  drawCrest();
  const ts = h('input', { type: 'range', min: 0.6, max: 1.6, step: 0.05, value: s.tokenScale }) as HTMLInputElement;
  ts.oninput = () => { s.tokenScale = Number(ts.value); app.requestDraw(); };
  ts.onchange = () => app.saveSettings();

  body.append(
    h('div', { class: 'cols' },
      h('div', {},
        h('h4', {}, T('Të përgjithshme', 'General')),
        field(T('Gjuha', 'Language'), seg([{ id: 'sq', label: 'Shqip' }, { id: 'en', label: 'English' }], s.lang, v => { s.lang = v; app.saveSettings(); setLang(v); app.refreshAll(); toast(v === 'sq' ? 'Gjuha: Shqip' : 'Language: English', 'ok'); })),
        field(T('Tema', 'Theme'), seg([{ id: 'dark', label: T('E errët', 'Dark') }, { id: 'light', label: T('E çelët', 'Light') }], s.theme, v => { s.theme = v; app.saveSettings(); app.applyTheme(); })),
        field(T('Emri i klubit', 'Club name'), club),
        field(T('Stema e klubit (për PDF dhe watermark)', 'Club crest (for PDF and watermark)'), crestWrap),
        field(T('Madhësia e lojtarëve', 'Player size'), ts),
        chk(T('Shfaq emrat e lojtarëve', 'Show player names'), 'showNames'),
        chk(T('Emri sipër lojtarit', 'Name above the player'), 'nameOnTop'),
        chk(T('Shenja "Football Tactics" në fushë', '"Football Tactics" watermark on the pitch'), 'watermark'),
      ),
      h('div', {},
        h('h4', {}, T('Animacioni', 'Animation')),
        field(T('Kurba e shpejtësisë', 'Speed curve'), seg([{ id: 'smooth', label: T('E butë', 'Smooth') }, { id: 'linear', label: T('Lineare', 'Linear') }], s.easing, v => { s.easing = v; app.saveSettings(); })),
        field(T('Kohëzgjatja e hapit', 'Step duration'), seg([1, 1.5, 2, 3, 4].map(x => ({ id: String(x), label: `${x}s` })), String(s.stepDuration), v => { s.stepDuration = Number(v); app.saveSettings(); app.renderAnimBar(); })),
        chk(T('Gjurma e lojtarëve vendas (Ghost Trail)', 'Home players trail (Ghost Trail)'), 'showHomePath'),
        chk(T('Gjurma e lojtarëve kundërshtarë', 'Away players trail'), 'showAwayPath'),
        chk(T('Gjurma e topit', 'Ball trail'), 'showBallPath'),
        chk(T('Gjurma e topit me vijë të ndërprerë', 'Ball trail dashed'), 'ballPathDashed'),
        chk(T('Shëno posedimin e topit', 'Highlight ball possession'), 'possession'),
        h('h4', {}, T('Rreth', 'About')),
        h('p', { class: 'muted small' }, `Football Tactics v${__APP_VERSION__} · © Eldjanp`),
      ),
    ),
  );
  modal(T('Cilësimet', 'Settings'), body, [{ label: 'OK', kind: 'primary', onClick: () => app.refreshAll() }], { wide: true });
}

// ======================= TEAM =======================
export function openTeamDialog(app: App, id: TeamId) {
  const team = JSON.parse(JSON.stringify(app.project.teams[id])) as App['project']['teams']['home'];
  const body = h('div', { class: 'team-dlg' });
  const prev = h('div', { class: 'team-prev' });
  const drawPrev = () => {
    prev.innerHTML = '';
    const p = { ...app.project, teams: { ...app.project.teams, [id]: team } };
    for (const n of [1, 7, 10]) {
      const c = h('canvas');
      drawPlayerIcon(c, p, app.settings, { id: '', kind: 'player', team: id, num: n, gk: n === 1, x: 0, y: 0 }, 54);
      prev.append(c);
    }
  };
  const name = h('input', { class: 'input', value: team.name }) as HTMLInputElement;
  name.oninput = () => { team.name = name.value; };
  const colorField = (label: string, key: 'primary' | 'secondary' | 'numberColor' | 'gkColor') => field(label, swatches(team[key], c => { team[key] = c; drawPrev(); },
    ['#ffffff', '#111827', '#dc2626', '#1d4ed8', '#0ea5e9', '#16a34a', '#facc15', '#f97316', '#7c3aed', '#be185d', '#78350f']));
  const crestWrap = h('div', { class: 'row' });
  const drawCrest = () => {
    crestWrap.innerHTML = '';
    if (team.crest) crestWrap.append(h('img', { src: team.crest, class: 'crest-prev' }));
    crestWrap.append(h('button', { class: 'btn ghost sm', html: icon('upload', 15) + T(' Ngarko stemën', ' Upload crest'), onclick: async () => {
      const f = await pickFile('image/*'); if (!f) return; team.crest = await imageToDataURL(f, 256); drawCrest();
    } }));
    if (team.crest) crestWrap.append(h('button', { class: 'btn ghost sm', onclick: () => { team.crest = undefined; drawCrest(); } }, T('Hiq', 'Remove')));
  };
  const roster = h('div', { class: 'roster' });
  const drawRoster = () => {
    roster.innerHTML = '';
    team.roster.sort((a, b) => a.num - b.num).forEach((r, i) => {
      const num = h('input', { class: 'input num', type: 'number', min: 0, max: 99, value: r.num }) as HTMLInputElement;
      num.onchange = () => { r.num = Number(num.value) || 0; };
      const nm = h('input', { class: 'input', value: r.name, placeholder: `${T('Lojtari', 'Player')} ${r.num}` }) as HTMLInputElement;
      nm.oninput = () => { r.name = nm.value; };
      roster.append(h('div', { class: 'roster-row' }, num, nm, iconBtn('trash', T('Hiq', 'Remove'), () => { team.roster.splice(i, 1); drawRoster(); })));
    });
    roster.append(h('button', { class: 'btn ghost sm', html: icon('plus', 15) + T(' Shto lojtar', ' Add player'), onclick: () => {
      const used = new Set(team.roster.map(r => r.num)); let n = 1; while (used.has(n)) n++;
      team.roster.push({ num: n, name: '' }); drawRoster();
    } }));
  };
  body.append(h('div', { class: 'cols' },
    h('div', {},
      prev,
      field(T('Emri i ekipit', 'Team name'), name),
      field(T('Stema', 'Crest'), crestWrap),
      colorField(T('Ngjyra kryesore', 'Primary colour'), 'primary'),
      colorField(T('Ngjyra dytësore', 'Secondary colour'), 'secondary'),
      field(T('Modeli i fanellës', 'Shirt pattern'), seg<Pattern>([{ id: 'solid', label: T('Njëngjyrëshe', 'Solid') }, { id: 'stripes', label: T('Vija vertikale', 'Stripes') }, { id: 'hoops', label: T('Vija horizontale', 'Hoops') }, { id: 'half', label: T('Gjysmë', 'Halves') }], team.pattern, v => { team.pattern = v; drawPrev(); }, 'wrap')),
      colorField(T('Ngjyra e numrit', 'Number colour'), 'numberColor'),
      colorField(T('Portieri', 'Goalkeeper'), 'gkColor'),
    ),
    h('div', {}, h('h4', {}, T('Lista e lojtarëve', 'Squad list')), roster),
  ));
  drawPrev(); drawCrest(); drawRoster();
  modal(T('Ekipi', 'Team') + ' – ' + team.name, body, [
    { label: T('Anulo', 'Cancel') },
    { label: 'OK', kind: 'primary', onClick: () => { app.commit(() => { app.project.teams[id] = team; }); app.refreshAll(); } },
  ], { wide: true });
}

// ======================= LIBRARY =======================
export function openLibraryDialog(app: App) {
  const body = h('div', { class: 'lib-dlg' });
  let cat = 'all';
  let close = () => {};
  const add = (b: Board) => {
    const c = cloneBoard(b);
    app.commit(() => { app.project.boards.push(c); app.project.current = c.id; app.step = 0; });
    app.refreshAll();
    close();
    toast(T(`"${c.name}" u shtua në projekt.`, `"${c.name}" added to the project.`), 'ok');
  };
  const draw = () => {
    body.innerHTML = '';
    const side = h('div', { class: 'lib-cats' },
      ...CATEGORIES.map(c => h('button', { class: cat === c.id ? 'on' : '', onclick: () => { cat = c.id; draw(); } }, c.name())),
      h('button', { class: cat === 'mine' ? 'on' : '', onclick: () => { cat = 'mine'; draw(); }, html: icon('star', 15) + T(' Biblioteka ime', ' My library') }),
    );
    const grid = h('div', { class: 'lib-grid' });
    if (cat === 'mine') {
      const lib = loadLibrary();
      grid.append(h('button', { class: 'lib-card add', onclick: async () => {
        const n = await promptDialog(T('Emri në bibliotekë', 'Name in library'), app.board.notes.title || app.board.name);
        if (!n) return;
        const l = loadLibrary();
        l.unshift({ id: uid(), name: n, category: 'mine', board: JSON.parse(JSON.stringify(app.board)), created: Date.now() });
        try { saveLibrary(l); toast(T('U ruajt në bibliotekë.', 'Saved to library.'), 'ok'); } catch { toast(T('Memoria e bibliotekës është plot.', 'Library storage is full.'), 'err'); }
        draw();
      }, html: icon('plus', 28) + `<span>${T('Ruaj skemën aktuale', 'Save current board')}</span>` }));
      lib.forEach(e => {
        grid.append(h('div', { class: 'lib-card' },
          (() => { const t = thumb(app, e.board, 200, 128); t.onclick = () => add(e.board); return t; })(),
          h('b', {}, e.name),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary sm grow', onclick: () => add(e.board) }, T('Përdor', 'Use')),
            iconBtn('trash', T('Fshi', 'Delete'), async () => { if (await confirmDialog(T(`Të fshihet "${e.name}" nga biblioteka?`, `Delete "${e.name}" from library?`), T('Fshi', 'Delete'), true)) { saveLibrary(loadLibrary().filter(x => x.id !== e.id)); draw(); } }),
          )));
      });
    } else {
      TEMPLATES.filter(t => cat === 'all' || t.category === cat).forEach(t => {
        const b = t.build();
        grid.append(h('div', { class: 'lib-card' },
          (() => { const th = thumb(app, b, 200, 128, b.type === 'animated' ? stepCount(b) - 1 : 0); th.onclick = () => add(t.build()); return th; })(),
          h('b', {}, t.name()),
          h('small', { class: 'muted' }, (t.age ? t.age + ' · ' : '') + (b.type === 'animated' ? `${T('Animacion', 'Animation')} · ${stepCount(b)} ${T('hapa', 'steps')}` : T('Statike', 'Static'))),
          h('button', { class: 'btn primary sm', onclick: () => add(t.build()) }, T('Shto në projekt', 'Add to project'))));
      });
    }
    body.append(side, grid);
  };
  draw();
  close = modal(T('Biblioteka & shabllonet', 'Library & templates'), body, [], { wide: true, cls: 'xl' });
}

