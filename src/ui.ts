import { icon } from './icons';
import { T } from './i18n';

type Child = Node | string | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') (el as any)[k.toLowerCase()] = v;
    else if (k === 'value') (el as any).value = v;
    else if (k === 'checked') (el as any).checked = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

export function iconBtn(name: string, title: string, onclick: (e: MouseEvent) => void, opts: { label?: string; active?: boolean; cls?: string; disabled?: boolean } = {}) {
  const b = h('button', {
    class: `btn-icon ${opts.active ? 'active' : ''} ${opts.cls || ''}`, title, 'aria-label': title, onclick,
    disabled: opts.disabled,
    html: icon(name) + (opts.label ? `<span class="lbl">${opts.label}</span>` : ''),
  });
  return b;
}

let toastTimer = 0;
export function toast(msg: string, kind: 'ok' | 'err' | 'info' = 'info') {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast' }); document.body.append(t); }
  t.className = `show ${kind}`;
  t.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { t!.className = ''; }, 2800);
}

export interface ModalBtn { label: string; kind?: 'primary' | 'ghost' | 'danger'; onClick?: () => void | boolean | Promise<void | boolean>; }

export function modal(title: string, body: Node, buttons: ModalBtn[] = [], opts: { wide?: boolean; cls?: string; onClose?: () => void } = {}) {
  const back = h('div', { class: 'modal-back' });
  const close = () => { back.classList.add('closing'); setTimeout(() => back.remove(), 140); document.removeEventListener('keydown', onKey); opts.onClose?.(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey);
  const foot = buttons.length ? h('div', { class: 'modal-foot' }, buttons.map(b => h('button', {
    class: `btn ${b.kind || 'ghost'}`,
    onclick: async () => { const r = await b.onClick?.(); if (r !== false) close(); },
  }, b.label))) : null;
  const box = h('div', { class: `modal ${opts.wide ? 'wide' : ''} ${opts.cls || ''}`, role: 'dialog', 'aria-label': title },
    h('div', { class: 'modal-head' }, h('h2', {}, title), iconBtn('close', T('Mbyll', 'Close'), close)),
    h('div', { class: 'modal-body' }, body),
    foot,
  );
  back.append(box);
  back.addEventListener('pointerdown', e => { if (e.target === back) close(); });
  document.body.append(back);
  return close;
}

export function promptDialog(title: string, value = '', multiline = false, placeholder = ''): Promise<string | null> {
  return new Promise(res => {
    let done = false;
    const inp = multiline
      ? h('textarea', { class: 'input', rows: 4, placeholder, value })
      : h('input', { class: 'input', type: 'text', placeholder, value });
    const finish = (v: string | null) => { if (!done) { done = true; res(v); } };
    const close = modal(title, inp, [
      { label: T('Anulo', 'Cancel'), onClick: () => finish(null) },
      { label: 'OK', kind: 'primary', onClick: () => finish((inp as HTMLInputElement).value) },
    ], { onClose: () => finish(null) });
    inp.addEventListener('keydown', (e: Event) => {
      const ke = e as KeyboardEvent;
      if (ke.key === 'Enter' && (!multiline || ke.ctrlKey)) { finish((inp as HTMLInputElement).value); close(); }
    });
    setTimeout(() => { inp.focus(); (inp as HTMLInputElement).select?.(); }, 30);
  });
}

export function confirmDialog(text: string, ok = 'OK', danger = false): Promise<boolean> {
  return new Promise(res => {
    let done = false;
    const finish = (v: boolean) => { if (!done) { done = true; res(v); } };
    modal(T('Konfirmo', 'Confirm'), h('p', { class: 'muted' }, text), [
      { label: T('Anulo', 'Cancel'), onClick: () => finish(false) },
      { label: ok, kind: danger ? 'danger' : 'primary', onClick: () => finish(true) },
    ], { onClose: () => finish(false) });
  });
}

export function choiceDialog(title: string, text: string, choices: { id: string; label: string; kind?: 'primary' | 'ghost' | 'danger' }[]): Promise<string | null> {
  return new Promise(res => {
    let done = false;
    const finish = (v: string | null) => { if (!done) { done = true; res(v); } };
    modal(title, h('p', { class: 'muted' }, text), choices.map(c => ({ label: c.label, kind: c.kind, onClick: () => finish(c.id) })), { onClose: () => finish(null) });
  });
}

export function seg<T extends string>(options: { id: T; label: string; icon?: string }[], value: T, onChange: (v: T) => void, cls = '') {
  const wrap = h('div', { class: `seg ${cls}` });
  const draw = (val: T) => {
    wrap.innerHTML = '';
    options.forEach(o => wrap.append(h('button', {
      class: o.id === val ? 'on' : '', type: 'button',
      onclick: () => { draw(o.id); onChange(o.id); },
      html: (o.icon || '') + `<span>${o.label}</span>`,
    })));
  };
  draw(value);
  return wrap;
}

export function field(label: string, control: Node, hint?: string) {
  return h('label', { class: 'field' }, h('span', { class: 'field-lbl' }, label), control, hint ? h('small', { class: 'muted' }, hint) : null);
}

export const SWATCHES = ['#ffffff', '#facc15', '#b8f53b', '#22d3ee', '#3b82f6', '#a855f7', '#ef4444', '#f97316', '#111827'];

export function swatches(value: string, onPick: (c: string) => void, list = SWATCHES) {
  const wrap = h('div', { class: 'swatches' });
  const draw = (v: string) => {
    wrap.innerHTML = '';
    list.forEach(c => wrap.append(h('button', { class: `sw ${c.toLowerCase() === v.toLowerCase() ? 'on' : ''}`, style: { background: c }, title: c, onclick: () => { draw(c); onPick(c); } })));
    const custom = h('input', { type: 'color', class: 'sw-custom', value: v, title: T('Ngjyrë tjetër', 'Custom colour') }) as HTMLInputElement;
    custom.oninput = () => { onPick(custom.value); };
    custom.onchange = () => draw(custom.value);
    wrap.append(custom);
  };
  draw(value);
  return wrap;
}
