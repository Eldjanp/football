import type { App } from '../app';
import type { Report } from '../report';
import { saveReport } from '../export';
import { h, seg, toast } from '../ui';
import { icon } from '../icons';
import { T } from '../i18n';

/** PDF / Word export buttons used by the planning pages. */
export function docExport(app: App, label: string, make: () => Report | Promise<Report>, name: () => string) {
  const wrap = h('div', { class: 'doc-export' });
  const draw = () => {
    wrap.innerHTML = '';
    wrap.append(
      seg([{ id: 'pdf', label: 'PDF' }, { id: 'docx', label: 'Word' }], app.settings.docFormat, v => { app.settings.docFormat = v; app.saveSettings(); }),
      h('button', { class: 'btn primary sm', html: icon('download', 16) + ' ' + label, onclick: async () => {
        try {
          const r = await saveReport(await make(), app.project, app.settings, app.settings.docFormat, name());
          if (r) toast(T('Dokumenti u ruajt.', 'Document saved.'), 'ok');
        } catch (e: any) { toast(String(e?.message || e), 'err'); }
      } }),
    );
  };
  draw();
  return wrap;
}

export function pageHead(title: string, subtitle: string, ...right: Node[]) {
  return h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, title), h('p', { class: 'muted' }, subtitle)), h('div', { class: 'page-actions' }, ...right));
}

export function intensityChips(value: number, onPick: (v: number) => void) {
  const wrap = h('div', { class: 'intensity' });
  const draw = (v: number) => {
    wrap.innerHTML = '';
    for (let i = 1; i <= 5; i++) wrap.append(h('button', { class: `int-${i} ${i <= v ? 'on' : ''}`, title: `${i}/5`, onclick: () => { const nv = i === v ? 0 : i; draw(nv); onPick(nv); } }, String(i)));
  };
  draw(value);
  return wrap;
}
