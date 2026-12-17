import { Capacitor } from '@capacitor/core';

export const isNative = () => Capacitor.isNativePlatform();
export const isElectron = () => /Electron/i.test(navigator.userAgent);

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = rej;
    r.readAsDataURL(b);
  });
}

/** Save a file. Desktop: native save dialog. Android: writes to Documents/FootballTactics and opens the share sheet. */
export async function saveBlob(blob: Blob, filename: string, description = 'File'): Promise<string | null> {
  if (isNative()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const data = await blobToBase64(blob);
    const path = `FootballTactics/${filename}`;
    let uri = '';
    try {
      const r = await Filesystem.writeFile({ path, data, directory: Directory.Documents, recursive: true });
      uri = r.uri;
    } catch {
      const r = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache, recursive: true });
      uri = r.uri;
    }
    try {
      const { Share } = await import('@capacitor/share');
      await Share.share({ title: filename, files: [uri] });
    } catch { /* user closed the share sheet */ }
    return uri;
  }
  const w = window as any;
  if (typeof w.showSaveFilePicker === 'function') {
    try {
      const ext = filename.slice(filename.lastIndexOf('.'));
      const handle = await w.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description, accept: { [blob.type || 'application/octet-stream']: [ext] } }],
      });
      const ws = await handle.createWritable();
      await ws.write(blob); await ws.close();
      return handle.name;
    } catch (e: any) {
      if (e?.name === 'AbortError') return null;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return filename;
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise(res => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept;
    inp.onchange = () => res(inp.files?.[0] || null);
    inp.addEventListener('cancel', () => res(null));
    inp.click();
  });
}

export function readAsDataURL(f: Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
}

/** Downscale an image file to a square-ish PNG data URL (for crests). */
export async function imageToDataURL(f: File, max = 256): Promise<string> {
  const url = await readAsDataURL(f);
  const img = new Image();
  await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = url; });
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

// ---- share code (gzip + base64url) ----
export async function encodeShare(obj: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let out: Uint8Array = bytes;
  if (typeof CompressionStream !== 'undefined') {
    const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    out = new Uint8Array(await new Response(cs).arrayBuffer());
  }
  let s = '';
  out.forEach(b => { s += String.fromCharCode(b); });
  return 'FT1.' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function decodeShare(code: string): Promise<any> {
  const c = code.trim().replace(/^FT1\./, '').replace(/\s+/g, '');
  const b64 = c.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
  const bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0));
  if (bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(ds).text());
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}
