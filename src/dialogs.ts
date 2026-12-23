import type { App } from './app';
import { KIT_COLORS } from './app';
import type { Board, FieldCfg, FieldLines, FieldSize, FieldView, Pattern, Position, TeamId } from './types';
import { h, modal, seg, field, toast, swatches, promptDialog, confirmDialog, iconBtn } from './ui';
import { icon } from './icons';
import { T, setLang } from './i18n';
import { renderBoard, exportImage, exportDoc, exportVideo, type Aspect, type DocTemplate, sizeFor, videoMime } from './export';
import { newBoard, stepCount, loadLibrary, saveLibrary, cloneBoard, normalizeProject, uid, defaultEffects } from './store';
import { TEMPLATES, CATEGORIES, AGES } from './templates';
import { drawPlayerIcon } from './render';
import { pickFile, imageToDataURL, encodeShare, decodeShare } from './platform';

function thumb(app: App, b: Board, w = 220, hgt = 140, step = 0, vertical?: boolean) {
  const bb = vertical === undefined ? b : { ...b, field: { ...b.field, vertical, autoOrient: false } };
  const c = renderBoard(app.project, bb, { ...app.settings, watermark: false, showNames: false }, w * 2, hgt * 2, step);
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
  const orient = () => (f.autoOrient ? 'auto' : f.vertical ? 'v' : 'h');
  const previewVertical = () => (f.autoOrient ? window.innerHeight > window.innerWidth : f.vertical);
  const body = h('div', { class: 'field-dlg' });
  const grid = h('div', { class: 'field-grid' });
  const drawGrid = () => {
    grid.innerHTML = '';
    grid.classList.toggle('vert', previewVertical());
    LINE_TYPES.forEach(lt => {
      const b = newBoard('static', '', { ...f, lines: lt.id, view: 'full' });
      const v = previewVertical();
      const card = h('button', { class: `field-card ${f.lines === lt.id ? 'on' : ''}`, onclick: () => { f.lines = lt.id; drawGrid(); drawPreview(); } },
        thumb(app, b, v ? 98 : 150, v ? 150 : 98, 0, v), h('span', {}, lt.name()));
      grid.append(card);
    });
  };
  const preview = h('div', { class: 'field-preview' });
  const drawPreview = () => {
    preview.innerHTML = '';
    const v = previewVertical();
    preview.classList.toggle('vert', v);
    preview.append(thumb(app, { ...app.board, field: f } as Board, v ? 200 : 320, v ? 300 : 210, app.step, v));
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

  const orientCards = h('div', { class: 'orient-cards' });
  const drawOrient = () => {
    orientCards.innerHTML = '';
    ([
      { id: 'h', label: T('Horizontale', 'Horizontal'), ic: '<svg viewBox="0 0 40 26" width="40" height="26"><rect x="1" y="1" width="38" height="24" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 1v24" stroke="currentColor" stroke-width="2"/></svg>' },
      { id: 'v', label: T('Vertikale', 'Vertical'), ic: '<svg viewBox="0 0 26 40" width="26" height="40"><rect x="1" y="1" width="24" height="38" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M1 20h24" stroke="currentColor" stroke-width="2"/></svg>' },
      { id: 'auto', label: T('Automatike (sipas ekranit)', 'Automatic (follows screen)'), ic: '<svg viewBox="0 0 40 40" width="34" height="34"><rect x="3" y="9" width="26" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="17" y="3" width="18" height="30" rx="2" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2"/></svg>' },
    ] as const).forEach(o => orientCards.append(h('button', { class: `orient ${orient() === o.id ? 'on' : ''}`, onclick: () => {
      f.autoOrient = o.id === 'auto'; f.vertical = o.id === 'v';
      drawOrient(); drawGrid(); drawPreview();
    }, html: o.ic + `<span>${o.label}</span>` })));
  };

  body.append(
    h('div', { class: 'field-top' },
      h('div', { class: 'grow' },
        h('h4', {}, T('Orientimi i fushës', 'Pitch orientation')), orientCards,
        h('h4', {}, T('Vijat e fushës', 'Pitch markings')), grid,
      ),
      h('div', { class: 'field-side' },
        preview,
        field(T('Madhësia', 'Size'), seg<FieldSize>([{ id: '11', label: '11v11' }, { id: '9', label: '9v9' }, { id: '7', label: '7v7' }, { id: '5', label: '5v5' }, { id: '4', label: '4v4' }, { id: '3', label: '3v3' }], f.size, v => { f.size = v; drawGrid(); drawPreview(); }, 'wrap')),
        field(T('Kamera', 'Camera'), seg<FieldView>([{ id: 'full', label: T('E plotë', 'Full') }, { id: 'half', label: T('Gjysma', 'Half') }, { id: 'third', label: '1/3' }, { id: 'box', label: T('Zona', 'Box') }], f.view, v => { f.view = v; drawPreview(); })),
        field(T('Bari', 'Grass'), seg([{ id: 'stripes', label: T('Shirita', 'Stripes') }, { id: 'checks', label: T('Kuadrate', 'Checks') }, { id: 'plain', label: T('I thjeshtë', 'Plain') }], f.grass, v => { f.grass = v; drawGrid(); drawPreview(); })),
        h('label', { class: 'check' }, goals, T('Përfshi portat', 'Include goals')),
      ),
    ),
    h('h4', {}, T('Ngjyrat', 'Colours')), presets, colorInputs,
    h('label', { class: 'check' }, all, T('Apliko në të gjitha skemat e projektit', 'Apply to all boards in the project')),
  );
  drawOrient(); drawGrid(); drawPreview(); drawColors();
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
        const t = thumb(app, b, 200, 128, b.type === 'animated' ? stepCount(b) - 1 : 0, false);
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
  const s = app.settings;
  const body = h('div', { class: 'share-dlg' });
  let tab: 'image' | 'video' | 'doc' | 'code' = 'image';
  let aspect: Aspect = 'board';
  let step = b.type === 'animated' ? stepCount(b) - 1 : 0;
  let tpl: DocTemplate = 'exercise';
  const fmtSeg = <K extends 'imageFormat' | 'videoFormat' | 'docFormat'>(key: K, opts: { id: string; label: string }[]) =>
    field(T('Formati i skedarit', 'File format'), seg(opts as any, s[key] as any, (v: any) => { (s as any)[key] = v; app.saveSettings(); draw(); }));
  const draw = () => {
    body.innerHTML = '';
    const tabs: { id: typeof tab; ic: string; name: string; dis?: boolean }[] = [
      { id: 'image', ic: 'image', name: T('Imazh', 'Image') },
      { id: 'video', ic: 'video', name: 'Video / GIF', dis: b.type !== 'animated' },
      { id: 'doc', ic: 'pdf', name: T('Dokument (PDF / Word)', 'Document (PDF / Word)') },
      { id: 'code', ic: 'code', name: T('Ndaj me kod', 'Share code') },
    ];
    body.append(h('div', { class: 'share-tabs' }, ...tabs.map(t => h('button', {
      class: `share-tab ${tab === t.id ? 'on' : ''}`, disabled: t.dis, title: t.dis ? T('Video kërkon skemë të animuar', 'Video needs an animated board') : t.name,
      onclick: () => { tab = t.id; draw(); }, html: icon(t.ic, 26) + `<span>${t.name}</span>`,
    }))));
    const pane = h('div', { class: 'share-pane' });
    body.append(pane);
    const aspectSel = () => field(T('Përmasat', 'Dimensions'), seg<Aspect>([
      { id: 'board', label: T('Skema', 'Board') }, { id: '16:9', label: '16:9' }, { id: '4:3', label: '4:3' },
      { id: '1:1', label: 'Instagram 1:1' }, { id: '4:5', label: '4:5' }, { id: '9:16', label: 'Story 9:16' },
    ], aspect, v => { aspect = v; draw(); }, 'wrap'));
    if (tab === 'image' || tab === 'video') {
      const { w, h: hh } = sizeFor(b, aspect, tab === 'image' ? s.imageHeight : s.videoHeight);
      const pw = 360, ph = Math.round(pw * hh / w);
      const prev = renderBoard(app.project, b, s, pw * 2, ph * 2, tab === 'video' ? 0 : step);
      prev.className = 'share-prev'; prev.style.width = (ph > 420 ? Math.round(420 * w / hh) : pw) + 'px'; prev.style.height = Math.min(ph, 420) + 'px';
      const opts = h('div', { class: 'share-opts' }, aspectSel());
      if (tab === 'image') {
        opts.append(fmtSeg('imageFormat', [{ id: 'png', label: 'PNG' }, { id: 'jpeg', label: 'JPG' }, { id: 'webp', label: 'WEBP' }]));
        if (b.type === 'animated') opts.append(field(T('Hapi', 'Step'), seg(Array.from({ length: stepCount(b) }, (_, i) => ({ id: String(i), label: String(i + 1) })), String(step), v => { step = Number(v); draw(); })));
        opts.append(field(T('Cilësia', 'Quality'), seg([{ id: '1080', label: 'HD' }, { id: '1536', label: 'Full HD+' }, { id: '2160', label: '4K' }], String(s.imageHeight), v => { s.imageHeight = Number(v); app.saveSettings(); draw(); })));
        opts.append(h('p', { class: 'muted small' }, `${w} × ${hh} px · ${s.imageFormat.toUpperCase()}`));
        opts.append(h('button', { class: 'btn primary', html: icon('download', 18) + T(' Shkarko imazhin', ' Download image'), onclick: async () => {
          try { const r = await exportImage(app.project, b, s, aspect, step, s.imageFormat); if (r) toast(T('Imazhi u ruajt.', 'Image saved.'), 'ok'); } catch (e: any) { toast(String(e?.message || e), 'err'); }
        } }));
      } else {
        opts.append(fmtSeg('videoFormat', [{ id: 'mp4', label: 'MP4' }, { id: 'webm', label: 'WEBM' }, { id: 'gif', label: 'GIF' }]));
        opts.append(field(T('Rezolucioni', 'Resolution'), seg([{ id: '720', label: '720p' }, { id: '1080', label: '1080p' }], String(s.videoHeight), v => { s.videoHeight = Number(v); app.saveSettings(); draw(); })));
        if (s.videoFormat !== 'gif') opts.append(field('FPS', seg([{ id: '30', label: '30' }, { id: '60', label: '60' }], String(s.videoFps), v => { s.videoFps = Number(v); app.saveSettings(); })));
        const actual = s.videoFormat === 'gif' ? 'gif' : videoMime(s.videoFormat).ext;
        opts.append(h('p', { class: 'muted small' }, `${s.videoFormat === 'gif' ? sizeFor(b, aspect, Math.min(540, s.videoHeight)).w + ' × ' + Math.min(540, s.videoHeight) : w + ' × ' + hh} px · ${actual.toUpperCase()} · ≈ ${(0.8 + (stepCount(b) - 1) * s.stepDuration + 1.4).toFixed(1)}s`));
        if (s.videoFormat === 'mp4' && actual !== 'mp4') opts.append(h('p', { class: 'muted small' }, T('Kjo pajisje nuk regjistron MP4 – do të ruhet si WEBM.', 'This device cannot record MP4 – it will be saved as WEBM.')));
        const bar = h('div', { class: 'progress' }, h('i'));
        const sig = { cancel: false };
        const btn = h('button', { class: 'btn primary', html: icon('video', 18) + T(' Krijo videon', ' Create video') }) as HTMLButtonElement;
        btn.onclick = async () => {
          btn.disabled = true; bar.classList.add('show');
          try {
            const r = await exportVideo(app.project, b, s, aspect, s.videoFormat, f => { (bar.firstChild as HTMLElement).style.width = `${Math.round(f * 100)}%`; }, sig);
            if (r) toast(T('Videoja u ruajt.', 'Video saved.'), 'ok');
          } catch (e: any) { toast(String(e?.message || e), 'err'); }
          btn.disabled = false; bar.classList.remove('show');
        };
        opts.append(btn, bar);
      }
      pane.append(h('div', { class: 'share-row' }, h('div', { class: 'prev-wrap' }, prev), opts));
    } else if (tab === 'doc') {
      pane.append(fmtSeg('docFormat', [{ id: 'pdf', label: 'PDF' }, { id: 'docx', label: 'Word (.docx)' }]));
      const tpls: { id: DocTemplate; name: string; desc: string; dis?: boolean }[] = [
        { id: 'exercise', name: T('Fletë ushtrimi', 'Drill sheet'), desc: T('A4 vertikale: skema + përshkrimi, objektivat, pajisjet', 'A4 portrait: board + description, objectives, equipment') },
        { id: 'landscape', name: T('Skemë e madhe', 'Large board'), desc: T('A4 horizontale me skemën në madhësi të plotë', 'A4 landscape with the full-size board') },
        { id: 'steps', name: T('Hap pas hapi', 'Step by step'), desc: T('Çdo hap i animacionit si imazh', 'Every animation step as an image'), dis: b.type !== 'animated' },
        { id: 'all', name: T('Të gjitha skemat', 'All boards'), desc: T('Çdo skemë me shënimet e saj', 'Every board with its notes') },
        { id: 'session', name: T('Plani i seancës', 'Session plan'), desc: T('Tabela e ushtrimeve + skemat', 'Drill table + boards') },
      ];
      pane.append(h('div', { class: 'tpl-grid' }, ...tpls.map(t => h('button', { class: `tpl ${tpl === t.id ? 'on' : ''}`, disabled: t.dis, onclick: () => { tpl = t.id; draw(); } }, h('b', {}, t.name), h('small', {}, t.desc)))));
      pane.append(h('p', { class: 'muted small' }, s.clubCrest || app.project.teams.home.crest ? T('Stema e klubit do të shfaqet në krye.', 'The club crest will appear in the header.') : T('Shto stemën e klubit te Cilësimet ose te Ekipi.', 'Add the club crest in Settings or Team.')));
      pane.append(h('button', { class: 'btn primary', html: icon('pdf', 18) + (s.docFormat === 'docx' ? T(' Krijo dokumentin Word', ' Create Word document') : T(' Krijo PDF', ' Create PDF')), onclick: async () => {
        try { const r = await exportDoc(app.project, b, s, tpl, s.docFormat); if (r) toast(T('Dokumenti u ruajt.', 'Document saved.'), 'ok'); } catch (e: any) { toast(String(e?.message || e), 'err'); }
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
          app.commit(() => { p.boards.forEach(x => { const c = cloneBoard(x); app.project.boards.push(c); app.project.current = c.id; }); });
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
  const chk = (label: string, key: 'showHomePath' | 'showAwayPath' | 'showBallPath' | 'ballPathDashed' | 'possession' | 'nameOnTop' | 'showNames' | 'watermark' | 'penOnly' | 'show3dNumbers' | 'showMoveLines') => {
    const c = h('input', { type: 'checkbox', checked: s[key] }) as HTMLInputElement;
    c.onchange = () => { s[key] = c.checked; app.saveSettings(); app.requestDraw(); };
    return h('label', { class: 'check' }, c, label);
  };
  const club = h('input', { class: 'input', value: s.clubName, placeholder: T('p.sh. Akademia e Futbollit', 'e.g. Football Academy') }) as HTMLInputElement;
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
        field(T('Stema e klubit (për dokumente dhe shenjën në fushë)', 'Club crest (documents and watermark)'), crestWrap),
        field(T('Madhësia e lojtarëve', 'Player size'), ts),
        chk(T('Shfaq emrat e lojtarëve', 'Show player names'), 'showNames'),
        chk(T('Emri sipër lojtarit', 'Name above the player'), 'nameOnTop'),
        chk(T('Shenja "Football Tactics" në fushë', '"Football Tactics" watermark on the pitch'), 'watermark'),
        h('h4', {}, T('Telefon / tablet', 'Phone / tablet')),
        chk(T('Vizato vetëm me laps (gishti vetëm lëviz objektet)', 'Draw with the stylus only (finger only moves objects)'), 'penOnly'),
      ),
      h('div', {},
        h('h4', {}, T('Animacioni', 'Animation')),
        field(T('Kurba e shpejtësisë', 'Speed curve'), seg([{ id: 'smooth', label: T('E butë', 'Smooth') }, { id: 'linear', label: T('Lineare', 'Linear') }], s.easing, v => { s.easing = v; app.saveSettings(); })),
        field(T('Kohëzgjatja e hapit', 'Step duration'), seg([1, 1.5, 2, 3, 4].map(x => ({ id: String(x), label: `${x}s` })), String(s.stepDuration), v => { s.stepDuration = Number(v); app.saveSettings(); app.renderAnimBar(); })),
        chk(T('Gjurma e lojtarëve vendas (Ghost Trail)', 'Home players trail (Ghost Trail)'), 'showHomePath'),
        chk(T('Gjurma e lojtarëve kundërshtarë', 'Away players trail'), 'showAwayPath'),
        chk(T('Gjurma e topit', 'Ball trail'), 'showBallPath'),
        chk(T('Gjurma e topit me vijë të ndërprerë', 'Ball trail dashed'), 'ballPathDashed'),
        chk(T('Shfaq shigjetat e lëvizjes gjatë animacionit dhe në 3D', 'Show movement arrows during playback and in 3D'), 'showMoveLines'),
        chk(T('Shëno posedimin e topit', 'Highlight ball possession'), 'possession'),
        h('h4', {}, '3D'),
        chk(T('Numrat mbi lojtarët në 3D', 'Numbers above players in 3D'), 'show3dNumbers'),
        h('h4', {}, T('Rreth', 'About')),
        h('p', { class: 'muted small' }, `Football Tactics v${__APP_VERSION__} · © Eldjanp`),
      ),
    ),
  );
  modal(T('Cilësimet', 'Settings'), body, [{ label: 'OK', kind: 'primary', onClick: () => app.refreshAll() }], { wide: true });
}

// ======================= TEAM =======================
export const POSITIONS: { id: Position; name: () => string }[] = [
  { id: '', name: () => '—' },
  { id: 'GK', name: () => T('Portier', 'Goalkeeper') },
  { id: 'DEF', name: () => T('Mbrojtës', 'Defender') },
  { id: 'MID', name: () => T('Mesfushor', 'Midfielder') },
  { id: 'FWD', name: () => T('Sulmues', 'Forward') },
];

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
    prev.append(h('div', { class: 'kit-mini' },
      h('i', { style: { background: team.primary } }), h('i', { style: { background: team.shorts } }), h('i', { style: { background: team.socks } })));
  };
  const name = h('input', { class: 'input', value: team.name }) as HTMLInputElement;
  name.oninput = () => { team.name = name.value; };
  const colorField = (label: string, key: 'primary' | 'secondary' | 'shorts' | 'socks' | 'numberColor' | 'gkColor' | 'gkShorts') => field(label, swatches(team[key], c => { team[key] = c; drawPrev(); }, KIT_COLORS));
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
      const pos = h('select', { class: 'input pos' }, ...POSITIONS.map(p => h('option', { value: p.id, selected: (r.pos || '') === p.id ? 'selected' : undefined }, p.name()))) as HTMLSelectElement;
      pos.onchange = () => { r.pos = pos.value as Position; };
      const col = h('input', { type: 'color', class: 'sw-custom', value: r.shirt || team.primary, title: T('Ngjyra e fanellës së lojtarit', 'Player shirt colour') }) as HTMLInputElement;
      col.onchange = () => { r.shirt = col.value; };
      roster.append(h('div', { class: 'roster-row' }, num, nm, pos, col, iconBtn('trash', T('Hiq', 'Remove'), () => { team.roster.splice(i, 1); drawRoster(); })));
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
      colorField(T('Fanella', 'Shirt'), 'primary'),
      field(T('Modeli i fanellës', 'Shirt pattern'), seg<Pattern>([{ id: 'solid', label: T('Njëngjyrëshe', 'Solid') }, { id: 'stripes', label: T('Vija vertikale', 'Stripes') }, { id: 'hoops', label: T('Vija horizontale', 'Hoops') }, { id: 'half', label: T('Gjysmë', 'Halves') }], team.pattern, v => { team.pattern = v; drawPrev(); }, 'wrap')),
      colorField(T('Ngjyra dytësore (vija, kufiri)', 'Secondary colour (stripes, trim)'), 'secondary'),
      colorField(T('Pantallonat', 'Shorts'), 'shorts'),
      colorField(T('Çorapet', 'Socks'), 'socks'),
      colorField(T('Ngjyra e numrit', 'Number colour'), 'numberColor'),
      colorField(T('Portieri – fanella', 'Goalkeeper – shirt'), 'gkColor'),
      colorField(T('Portieri – pantallonat', 'Goalkeeper – shorts'), 'gkShorts'),
    ),
    h('div', {}, h('h4', {}, T('Lista e lojtarëve (numër, emër, pozicion, ngjyrë)', 'Squad (number, name, position, colour)')), roster),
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
  let cat = 'academy';
  let age = 'all';
  let close = () => {};
  const add = (b: Board) => {
    const c = app.addBoardCopy(b);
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
    const right = h('div', { class: 'lib-right' });
    const grid = h('div', { class: 'lib-grid' });
    if (cat === 'academy') {
      right.append(h('div', { class: 'cat-chips' }, ...['all', ...AGES].map(a => h('button', { class: age === a ? 'on' : '', onclick: () => { age = a; draw(); } }, a === 'all' ? T('Të gjitha moshat', 'All ages') : a))));
    }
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
          (() => { const t = thumb(app, e.board, 200, 128, 0, false); t.onclick = () => add(e.board); return t; })(),
          h('b', {}, e.name),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary sm grow', onclick: () => add(e.board) }, T('Përdor', 'Use')),
            iconBtn('trash', T('Fshi', 'Delete'), async () => { if (await confirmDialog(T(`Të fshihet "${e.name}" nga biblioteka?`, `Delete "${e.name}" from library?`), T('Fshi', 'Delete'), true)) { saveLibrary(loadLibrary().filter(x => x.id !== e.id)); draw(); } }),
          )));
      });
    } else {
      const list = TEMPLATES.filter(t => (cat === 'all' || t.category === cat) && (cat !== 'academy' || age === 'all' || t.age === age));
      right.append(h('p', { class: 'muted small' }, `${list.length} ${T('shabllone', 'templates')}`));
      list.forEach(t => {
        const b = t.build();
        grid.append(h('div', { class: 'lib-card' },
          (() => { const th = thumb(app, b, 200, 128, b.type === 'animated' ? stepCount(b) - 1 : 0, false); th.onclick = () => add(t.build()); return th; })(),
          h('b', {}, t.name()),
          h('small', { class: 'muted' }, [b.notes.duration, b.notes.players && `${b.notes.players} ${T('lojtarë', 'players')}`, b.type === 'animated' ? `${T('Animacion', 'Animation')} · ${stepCount(b)} ${T('hapa', 'steps')}` : ''].filter(Boolean).join(' · ')),
          h('button', { class: 'btn primary sm', onclick: () => add(t.build()) }, T('Shto në projekt', 'Add to project'))));
      });
    }
    right.append(grid);
    body.append(side, right);
  };
  draw();
  close = modal(T('Biblioteka & shabllonet', 'Library & templates'), body, [], { wide: true, cls: 'xl' });
}

// ======================= EFFECTS =======================
export function openEffectsDialog(app: App) {
  const b = app.board;
  const fx = (b.effects ||= defaultEffects());
  const s = app.settings;
  const body = h('div', { class: 'fx-dlg' });
  const draw = () => {
    body.innerHTML = '';
    const card = (ic: string, title: string, desc: string, on: boolean, toggle: () => void, extra?: Node) => h('div', { class: `fx-card ${on ? 'on' : ''}` },
      h('button', { class: 'fx-main', onclick: () => { app.commit(toggle); draw(); }, html: icon(ic, 46) + `<b>${title}</b>` }),
      h('small', { class: 'muted' }, desc), extra || null);
    const trailOn = s.showHomePath || s.showAwayPath || s.showBallPath;
    body.append(h('div', { class: 'fx-grid' },
      card('effects', T('Lidhjet', 'Connectors'), T('Vija mes shokëve të skuadrës – tregon formën dhe distancat.', 'Lines between team-mates – shows shape and distances.'), fx.connectors !== 'none',
        () => { fx.connectors = fx.connectors === 'none' ? 'home' : 'none'; },
        seg([{ id: 'home', label: app.project.teams.home.name }, { id: 'away', label: app.project.teams.away.name }, { id: 'both', label: T('Të dy', 'Both') }], (fx.connectors === 'none' ? 'home' : fx.connectors) as any, v => { app.commit(() => { fx.connectors = v as any; }); draw(); }, 'wrap')),
      card('trail', T('Gjurma', 'Trail'), T('Vija e lëvizjes së lojtarëve dhe topit gjatë animacionit.', 'Path of players and ball during the animation.'), trailOn,
        () => { const v = !trailOn; s.showHomePath = s.showAwayPath = s.showBallPath = v; app.saveSettings(); }),
      card('trail', T('Shigjetat e lëvizjes', 'Movement arrows'), T('Shfaq shigjetat e vizatuara edhe gjatë animacionit dhe në 3D. Fikur = lëvizje e pastër si në ndeshje.', 'Show the drawn arrows during playback and in 3D too. Off = clean, match-like movement.'), !!s.showMoveLines,
        () => { s.showMoveLines = !s.showMoveLines; app.saveSettings(); }),
      card('spot', T('Theksimet', 'Highlights'), T('Prozhektor nën lojtarët kyç. Zgjidh lojtarin dhe shtyp "Thekso".', 'Spotlight under key players. Select a player and press "Highlight".'), fx.highlights.length > 0,
        () => { fx.highlights = fx.highlights.length ? [] : b.objects.filter(o => o.kind === 'player' && o.team === 'home' && !o.gk).slice(0, 3).map(o => o.id); },
        h('small', {}, `${fx.highlights.length} ${T('të theksuar', 'highlighted')}`)),
      card('voronoi', 'Voronoi', T('Ndan fushën në zona: çdo hapësirë i takon lojtarit më të afërt.', 'Splits the pitch into zones: each space belongs to the nearest player.'), fx.voronoi,
        () => { fx.voronoi = !fx.voronoi; }),
    ));
  };
  draw();
  modal(T('Efektet', 'Effects'), body, [{ label: 'OK', kind: 'primary', onClick: () => app.refreshAll() }], { wide: true });
}
