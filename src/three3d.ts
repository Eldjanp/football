import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { App } from './app';
import type { Board, ItemObj, LineObj, MovableObj, PlayerObj } from './types';
import { fieldDims, viewRect, samplePath, polyLength } from './geometry';
import { ease, posAt, posBetween, stepCount } from './store';
import { render, playerKit } from './render';
import { isPersonItem } from './items';
import { h, iconBtn, toast } from './ui';
import { icon } from './icons';
import { T } from './i18n';
import { saveBlob } from './platform';
import { videoMime, fileBase } from './export';

const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'];
const BODY = 1.55; // exaggerate people a little so they read well from TV cameras

type CamPreset = 'tv' | 'tactical' | 'top' | 'goalL' | 'goalR' | 'corner';

const mat = (c: string, rough = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0.02 });

function labelTexture(text: string, bg: string, fg: string) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = bg; x.beginPath(); x.arc(64, 64, 54, 0, Math.PI * 2); x.fill();
  x.lineWidth = 8; x.strokeStyle = 'rgba(255,255,255,0.9)'; x.stroke();
  x.fillStyle = fg; x.font = `800 ${text.length > 2 ? 44 : 60}px Segoe UI, Roboto, Arial`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 64, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function numberTexture(num: string, color: string) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = color; x.font = '800 92px Segoe UI, Roboto, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 6; x.strokeStyle = 'rgba(0,0,0,0.35)'; x.strokeText(num, 64, 70); x.fillText(num, 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function ballTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#111';
  for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) {
    const cx = i * 32 + (j % 2 ? 16 : 0), cy = 20 + j * 44;
    x.beginPath();
    for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k * Math.PI * 2 / 5; const px = cx + Math.cos(a) * 10, py = cy + Math.sin(a) * 10; k ? x.lineTo(px, py) : x.moveTo(px, py); }
    x.closePath(); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

interface Person { g: THREE.Group; legL: THREE.Object3D; legR: THREE.Object3D; armL: THREE.Object3D; armR: THREE.Object3D; phase: number; }

function makeHuman(shirt: string, shorts: string, socks: string, num: string | null, numColor: string, skinIdx: number, bib?: string): Person {
  const g = new THREE.Group();
  const skin = mat(SKIN[skinIdx % SKIN.length], 0.8);
  const sh = mat(shirt, 0.65), so = mat(shorts, 0.7), sk = mat(socks, 0.8), boot = mat('#111111', 0.4);
  const limb = (r: number, len: number, m: THREE.Material) => { const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.85, len, 8), m); mesh.castShadow = true; return mesh; };
  const leg = (side: number) => {
    const pivot = new THREE.Group(); pivot.position.set(0, 0.92, side * 0.11);
    const thigh = limb(0.085, 0.46, skin); thigh.position.y = -0.23; pivot.add(thigh);
    const sock = limb(0.07, 0.42, sk); sock.position.y = -0.66; pivot.add(sock);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.1), boot); shoe.position.set(0.06, -0.88, 0); shoe.castShadow = true; pivot.add(shoe);
    g.add(pivot); return pivot;
  };
  const legL = leg(-1), legR = leg(1);
  const shortsM = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.3, 12), so); shortsM.position.y = 0.98; shortsM.castShadow = true; g.add(shortsM);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.2, 0.58, 12), sh); torso.position.y = 1.4; torso.castShadow = true; g.add(torso);
  if (bib) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.215, 0.4, 12), mat(bib, 0.9)); b.position.y = 1.38; g.add(b); }
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.235, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), sh); shoulders.position.y = 1.68; shoulders.scale.y = 0.45; g.add(shoulders);
  const arm = (side: number) => {
    const pivot = new THREE.Group(); pivot.position.set(0, 1.64, side * 0.29);
    const sleeve = limb(0.075, 0.24, sh); sleeve.position.y = -0.12; pivot.add(sleeve);
    const fore = limb(0.06, 0.38, skin); fore.position.y = -0.43; pivot.add(fore);
    g.add(pivot); return pivot;
  };
  const armL = arm(-1), armR = arm(1);
  const neck = limb(0.06, 0.1, skin); neck.position.y = 1.78; g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), skin); head.position.y = 1.92; head.castShadow = true; g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), mat(['#1f1309', '#3b2414', '#7a5230', '#111'][skinIdx % 4], 0.9)); hair.position.y = 1.94; hair.rotation.z = 0.25; g.add(hair);
  if (num) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ map: numberTexture(num, numColor), transparent: true }));
    plane.position.set(-0.235, 1.45, 0); plane.rotation.y = -Math.PI / 2; g.add(plane);
  }
  g.scale.setScalar(BODY);
  return { g, legL, legR, armL, armR, phase: Math.random() * Math.PI * 2 };
}

function buildItem(it: ItemObj, s: number): THREE.Object3D {
  const g = new THREE.Group();
  const k = it.scale || 1;
  const c = it.color;
  const add = (m: THREE.Mesh) => { m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  const V = 1.6 * k; // small equipment is drawn a bit larger than life
  switch (it.type) {
    case 'ball': {
      const r = 0.11 * ({ classic: 1, color: 1, small: 0.8, futsal: 0.9, medicine: 1.3, tennis: 0.32 } as any)[it.variant] * 2 * k;
      const m = it.variant === 'classic' || it.variant === 'small' ? new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.5 }) : mat(c, 0.5);
      add(new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), m)).position.y = r;
      break;
    }
    case 'cone': {
      if (it.variant === 'hat') { const m = add(new THREE.Mesh(new THREE.SphereGeometry(0.16 * V, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(c))); m.scale.y = 0.9; }
      else {
        const hh = (it.variant === 'small' ? 0.2 : 0.38) * V;
        add(new THREE.Mesh(new THREE.ConeGeometry(0.1 * V, hh, 20), mat(c, 0.5))).position.y = hh / 2;
        add(new THREE.Mesh(new THREE.BoxGeometry(0.24 * V, 0.02, 0.24 * V), mat(c, 0.5))).position.y = 0.01;
        const band = add(new THREE.Mesh(new THREE.CylinderGeometry(0.045 * V, 0.06 * V, hh * 0.15, 20, 1, true), mat('#ffffff')));
        band.position.y = hh * 0.55;
      }
      break;
    }
    case 'marker': {
      if (it.variant === 'pyramid') add(new THREE.Mesh(new THREE.ConeGeometry(0.11 * V, 0.16 * V, 4), mat(c))).position.y = 0.08 * V;
      else if (it.variant === 'dome') { const m = add(new THREE.Mesh(new THREE.SphereGeometry(0.12 * V, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(c))); m.scale.y = 0.6; }
      else add(new THREE.Mesh(new THREE.CylinderGeometry(0.11 * V, 0.13 * V, it.variant === 'disc' ? 0.04 : 0.01, 20), mat(c))).position.y = 0.02;
      break;
    }
    case 'pole': {
      const hh = it.variant === 'corner' ? 1.5 * k : 1.7 * k;
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.1 * k, 0.13 * k, 0.05, 16), mat('#111'))).position.y = 0.025;
      const pole = add(new THREE.Mesh(new THREE.CylinderGeometry(0.02 * k, 0.02 * k, hh, 8), mat(it.variant === 'slalom' ? c : '#1f2937')));
      pole.position.y = hh / 2;
      if (it.variant !== 'slalom') {
        const shape = new THREE.Shape();
        if (it.variant === 'corner') { shape.moveTo(0, 0); shape.lineTo(0.45, 0); shape.lineTo(0.45, 0.32); shape.lineTo(0, 0.32); }
        else { shape.moveTo(0, 0); shape.lineTo(0.5, 0.17); shape.lineTo(0, 0.34); }
        const fl = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.8 }));
        fl.scale.setScalar(k); fl.position.set(0.02, hh - 0.36 * k, 0); fl.castShadow = true; g.add(fl);
      } else {
        for (let i = 1; i < 6; i += 2) { const b = add(new THREE.Mesh(new THREE.CylinderGeometry(0.022 * k, 0.022 * k, hh / 6, 8), mat('#ffffff'))); b.position.y = hh * (i + 0.5) / 6; }
      }
      break;
    }
    case 'hurdle': {
      const hh = ({ low: 0.15, mid: 0.3, high: 0.5, arc: 0.35 } as any)[it.variant] * k * 1.4;
      const w = 0.55 * V;
      if (it.variant === 'arc') { add(new THREE.Mesh(new THREE.TorusGeometry(w / 2, 0.02 * V, 8, 24, Math.PI), mat(c))); break; }
      for (const z of [-w / 2, w / 2]) add(new THREE.Mesh(new THREE.BoxGeometry(0.03, hh, 0.03), mat(c))).position.set(0, hh / 2, z);
      const bar = add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, w), mat(c))); bar.position.y = hh;
      for (const z of [-w / 2, w / 2]) add(new THREE.Mesh(new THREE.BoxGeometry(0.25 * k, 0.02, 0.03), mat(c))).position.set(0, 0.01, z);
      g.rotation.y = Math.PI / 2;
      const wrap = new THREE.Group(); wrap.add(g); return wrap;
    }
    case 'goal': {
      const [gw, gh, gd] = ({ full: [7.32, 2.44, 2], mini: [3, 1, 1], popup: [1.8, 1.1, 1.1], target: [7.32, 2.44, 2] } as any)[it.variant] || [3, 1, 1];
      buildGoal(g, gw * k, gh * k, gd * k, c);
      g.children.forEach(ch => { ch.position.x -= (gd * k) / 2; });
      if (it.variant === 'target') for (const z of [-0.4, 0.4]) { const t = add(new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.04, 8, 20), mat('#facc15'))); t.position.set(0, gh * k - 0.45, z * gw * k); t.rotation.y = Math.PI / 2; }
      break;
    }
    case 'ladder': {
      const len = (it.variant === 'short' ? 2 : 4) * k, w = 0.6 * k;
      for (const z of [-w / 2, w / 2]) add(new THREE.Mesh(new THREE.BoxGeometry(len, 0.015, 0.03), mat(c))).position.set(0, 0.01, z);
      const n = it.variant === 'short' ? 4 : 8;
      for (let i = 0; i <= n; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.015, w), mat(c))).position.set(-len / 2 + (len * i) / n, 0.01, 0);
      break;
    }
    case 'ring': {
      const t = add(new THREE.Mesh(new THREE.TorusGeometry(0.35 * k, it.variant === 'flat' ? 0.05 * k : 0.02 * k, 8, 28), mat(c)));
      t.rotation.x = Math.PI / 2; t.position.y = 0.03;
      break;
    }
    case 'mannequin': {
      const n = it.variant === 'wall5' ? 5 : it.variant === 'wall3' ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const z = (i - (n - 1) / 2) * 0.55 * k;
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5 * k, 8), mat('#1f2937'))).position.set(0, 0.25 * k, z);
        const body = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.2 * k, 0.8 * k, 4, 10), mat(c))); body.position.set(0, 1.05 * k, z); body.scale.x = 0.55;
        add(new THREE.Mesh(new THREE.SphereGeometry(0.13 * k, 12, 10), mat(c))).position.set(0, 1.78 * k, z);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.22 * k, 0.25 * k, 0.04, 16), mat('#111'))).position.set(0, 0.02, z);
      }
      g.rotation.y = Math.PI / 2;
      const wrap = new THREE.Group(); wrap.add(g); return wrap;
    }
    case 'stick': add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2 * k, 8), mat(c))).rotation.z = Math.PI / 2; g.children[0].position.y = 0.03; break;
    case 'rebounder': {
      const w = 1.4 * k, hh = 1 * k;
      const frame = new THREE.Group();
      const bar = (len: number, x: number, y: number, rz: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 8), mat(c)); m.position.set(x, y, 0); m.rotation.z = rz; m.castShadow = true; frame.add(m); };
      bar(hh, 0, hh / 2, 0);
      const net = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, side: THREE.DoubleSide, wireframe: true }));
      net.position.y = hh / 2; net.rotation.y = Math.PI / 2; frame.add(net);
      frame.rotation.z = -0.3; frame.position.y = 0.05; g.add(frame);
      break;
    }
    case 'ballbag': {
      const m = mat('#ffffff', 0.5);
      for (let i = 0; i < 6; i++) add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), m)).position.set(Math.cos(i) * 0.15, 0.11 + (i > 3 ? 0.18 : 0), Math.sin(i) * 0.15);
      const net = add(new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), new THREE.MeshStandardMaterial({ color: '#334155', wireframe: true })));
      net.position.y = 0.25;
      break;
    }
  }
  void s;
  return g;
}

function buildGoal(g: THREE.Group, gw: number, gh: number, gd: number, color = '#ffffff') {
  const post = mat(color, 0.3);
  const r = Math.max(0.04, gw * 0.008);
  const cyl = (len: number) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), post);
  for (const z of [-gw / 2, gw / 2]) { const p = cyl(gh); p.position.set(0, gh / 2, z); p.castShadow = true; g.add(p); }
  const bar = cyl(gw); bar.rotation.x = Math.PI / 2; bar.position.set(0, gh, 0); bar.castShadow = true; g.add(bar);
  const netMat = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, side: THREE.DoubleSide, wireframe: true });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh, Math.round(gw * 5), Math.round(gh * 5)), netMat);
  back.rotation.y = Math.PI / 2; back.position.set(gd, gh / 2, 0); g.add(back);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(gd, gw, Math.round(gd * 5), Math.round(gw * 5)), netMat);
  top.rotation.x = Math.PI / 2; top.position.set(gd / 2, gh, 0); g.add(top);
  for (const z of [-gw / 2, gw / 2]) { const side = new THREE.Mesh(new THREE.PlaneGeometry(gd, gh, Math.round(gd * 5), Math.round(gh * 5)), netMat); side.position.set(gd / 2, gh / 2, z); g.add(side); }
}

export function open3D(app: App) {
  const project = app.project;
  const board: Board = app.board;
  const settings = app.settings;
  const d = fieldDims(board.field.size);
  const L = d.L, W = d.W;
  const big = L >= 70;

  // ---------- DOM ----------
  const host = h('div', { class: 'v3d-canvas' });
  const top = h('div', { class: 'v3d-top' });
  const bottom = h('div', { class: 'v3d-bottom' });
  const root = h('div', { class: 'v3d' }, host, top, bottom);
  document.body.append(root);

  // ---------- three ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#8fb8de');
  scene.fog = new THREE.Fog('#8fb8de', L * 2.2, L * 5);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 2000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 4;
  controls.maxDistance = L * 3;

  scene.add(new THREE.HemisphereLight('#dbeafe', '#3f6b3a', 0.9));
  const sun = new THREE.DirectionalLight('#ffffff', 2.2);
  sun.position.set(-L * 0.4, L * 0.9, W * 0.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -L * 0.65; sc.right = L * 0.65; sc.top = W * 0.85; sc.bottom = -W * 0.85; sc.near = 1; sc.far = L * 3;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // ground + pitch texture
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(L * 6, W * 8), mat(board.field.color2, 1));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; scene.add(ground);
  const fieldBoard: Board = { ...board, field: { ...board.field, view: 'full', vertical: false, autoOrient: false }, objects: [] };
  const vr = viewRect(fieldBoard.field);
  const texCanvas = document.createElement('canvas');
  const TW = 2048, TH = Math.round(2048 * vr.h / vr.w);
  const pitchTex = new THREE.CanvasTexture(texCanvas);
  pitchTex.colorSpace = THREE.SRGBColorSpace;
  pitchTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  let texStep = -1;
  const drawPitchTexture = (step: number, fade = 1) => {
    texCanvas.width = TW; texCanvas.height = TH;
    const ctx = texCanvas.getContext('2d')!;
    const bb = { ...fieldBoard, drawings: board.drawings.filter(x => fade > 0.05 || x.kind !== 'line') };
    render(ctx, TW, TH, 1, { project, board: bb, settings: { ...settings, watermark: false }, step, mode: 'export', anim: fade < 1 ? { k: step, t: 1 - fade } : null });
    pitchTex.needsUpdate = true;
  };
  drawPitchTexture(0); texStep = 0;
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(vr.w, vr.h), new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.95 }));
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.set(vr.x + vr.w / 2 - L / 2, 0, vr.y + vr.h / 2 - W / 2);
  pitch.receiveShadow = true;
  scene.add(pitch);

  // goals on the pitch
  if (board.field.goals) {
    for (const side of [0, 1]) {
      const g = new THREE.Group();
      buildGoal(g, d.goal, d.goal >= 7 ? 2.44 : d.goal * 0.36, Math.max(1, d.goal * 0.27));
      g.position.set(side ? L / 2 : -L / 2, 0, 0);
      if (!side) g.rotation.y = Math.PI;
      scene.add(g);
    }
  }

  // stadium
  const stadium = new THREE.Group();
  if (big) {
    const standMat = mat('#334155', 0.9), seatA = mat(project.teams.home.primary, 0.8), seatB = mat('#94a3b8', 0.9), roofMat = mat('#e2e8f0', 0.5);
    const mk = (len: number, depth: number, x: number, z: number, ry: number) => {
      const g = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const tier = new THREE.Mesh(new THREE.BoxGeometry(len, 1.3, 2.2), i % 2 ? seatA : seatB);
        tier.position.set(0, 0.65 + i * 1.3, i * 2.2); tier.receiveShadow = true; g.add(tier);
      }
      const back = new THREE.Mesh(new THREE.BoxGeometry(len, 10, 0.6), standMat); back.position.set(0, 5, 6 * 2.2); g.add(back);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(len, 0.3, depth), roofMat); roof.position.set(0, 10.5, 6 * 2.2 - depth / 2 + 0.3); g.add(roof);
      g.position.set(x, 0, z); g.rotation.y = ry; stadium.add(g);
    };
    mk(L + 10, 9, 0, W / 2 + 9, 0);
    mk(L + 10, 9, 0, -W / 2 - 9, Math.PI);
    mk(W + 8, 7, L / 2 + 11, 0, Math.PI / 2);
    mk(W + 8, 7, -L / 2 - 11, 0, -Math.PI / 2);
    const adMat = new THREE.MeshStandardMaterial({ color: '#0b1220', emissive: '#b8f53b', emissiveIntensity: 0.25 });
    for (const z of [W / 2 + 4, -W / 2 - 4]) { const ad = new THREE.Mesh(new THREE.BoxGeometry(L, 0.9, 0.1), adMat); ad.position.set(0, 0.45, z); stadium.add(ad); }
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 30, 8), standMat); tower.position.set(x * (L / 2 + 16), 15, z * (W / 2 + 16)); stadium.add(tower);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(4, 2.5, 0.6), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fffbe6', emissiveIntensity: 1 }));
      lamp.position.set(x * (L / 2 + 15.5), 30, z * (W / 2 + 15.5)); lamp.lookAt(0, 0, 0); stadium.add(lamp);
    }
  } else {
    // training ground: fence + a few trees
    const fenceMat = mat('#1f2937', 0.6);
    const fx = L / 2 + 5, fz = W / 2 + 5;
    for (const [x1, z1, x2, z2] of [[-fx, -fz, fx, -fz], [fx, -fz, fx, fz], [fx, fz, -fx, fz], [-fx, fz, -fx, -fz]]) {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const f = new THREE.Mesh(new THREE.BoxGeometry(len, 2, 0.05), new THREE.MeshStandardMaterial({ color: '#1f2937', transparent: true, opacity: 0.35 }));
      f.position.set((x1 + x2) / 2, 1, (z1 + z2) / 2); f.rotation.y = -Math.atan2(z2 - z1, x2 - x1); stadium.add(f);
      for (let i = 0; i <= len; i += 4) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.1, 6), fenceMat); p.position.set(x1 + (x2 - x1) * i / len, 1.05, z1 + (z2 - z1) * i / len); stadium.add(p); }
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const tr = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 3, 6), mat('#5b3a1e')); trunk.position.y = 1.5; tr.add(trunk);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2.2, 0), mat('#2f6b2f', 0.9)); crown.position.y = 4.2; crown.castShadow = true; tr.add(crown);
      tr.position.set(Math.cos(a) * (L / 2 + 14), 0, Math.sin(a) * (W / 2 + 12)); stadium.add(tr);
    }
  }
  scene.add(stadium);

  // ---------- objects ----------
  type Obj3 = { o: MovableObj; node: THREE.Object3D; person?: Person; label?: THREE.Sprite; last: THREE.Vector3; heading: number };
  const objs: Obj3[] = [];
  let skinIdx = 0;
  for (const o of board.objects) {
    let node: THREE.Object3D; let person: Person | undefined; let label: THREE.Sprite | undefined;
    if (o.kind === 'player') {
      const kit = playerKit(project, o as PlayerObj);
      const team = project.teams[o.team];
      person = makeHuman(kit.shirt, kit.shorts, kit.socks, String(o.num), kit.custom ? '#ffffff' : team.numberColor, skinIdx++);
      node = person.g;
      label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(String(o.num), kit.shirt, kit.custom ? '#fff' : team.numberColor), depthTest: false }));
      label.scale.set(1.1, 1.1, 1); label.position.y = 2.25 * BODY + 0.6; label.renderOrder = 10;
      label.visible = settings.show3dNumbers;
      const wrap = new THREE.Group(); wrap.add(node); wrap.add(label); node = wrap;
    } else if (isPersonItem(o.type)) {
      const it = o as ItemObj;
      if (o.type === 'referee') person = makeHuman('#111111', '#111111', '#111111', null, '#fff', skinIdx++, undefined);
      else if (o.type === 'coach') person = makeHuman(it.color, '#1f2937', '#1f2937', null, '#fff', skinIdx++);
      else person = makeHuman('#e5e7eb', '#111827', '#e5e7eb', null, '#fff', skinIdx++, it.color);
      node = person.g;
    } else {
      node = buildItem(o as ItemObj, 1);
      node.rotation.y = -((o as ItemObj).rot || 0) * Math.PI / 180;
      if ((o as ItemObj).flipX) node.scale.x *= -1;
    }
    scene.add(node);
    objs.push({ o, node, person, label, last: new THREE.Vector3(), heading: o.kind === 'player' ? (o.team === 'home' ? 0 : Math.PI) : 0 });
  }

  // ---------- state ----------
  const steps = stepCount(board);
  let step = Math.min(app.step, steps - 1);
  let playing = false, t0 = 0;
  let anim: { k: number; t: number } | null = null;
  let recording: { rec: MediaRecorder; chunks: Blob[]; ext: string } | null = null;

  const lofted = (o: MovableObj, k: number) => {
    const next = board.frames[k + 1]?.[o.id];
    if (!next?.via) return 0;
    const l = board.drawings.find(x => x.id === next.via) as LineObj | undefined;
    if (!l) return 0;
    const len = polyLength(samplePath(l));
    if (l.style === 'pass' && (l.path === 'curve' || len > 25)) return Math.min(6, len * 0.12);
    if (l.style === 'double') return Math.min(1.5, len * 0.04);
    return 0;
  };

  const place = (dt: number) => {
    for (const ob of objs) {
      const p = anim ? posBetween(board, ob.o, anim.k, anim.t) : posAt(board, ob.o, step);
      const x = p.x - L / 2, z = p.y - W / 2;
      let y = 0;
      if (anim && ob.o.kind === 'item' && ob.o.type === 'ball') y = Math.sin(Math.PI * anim.t) * lofted(ob.o, anim.k);
      const dx = x - ob.node.position.x, dz = z - ob.node.position.z;
      const speed = Math.hypot(dx, dz) / Math.max(dt, 1e-3);
      ob.node.position.set(x, y, z);
      if (ob.person) {
        if (speed > 0.4 && dt > 0) ob.heading = Math.atan2(-dz, dx);
        const cur = ob.person.g.rotation.y;
        let diff = ob.heading - cur; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
        ob.person.g.rotation.y = cur + diff * Math.min(1, dt * 8 || 1);
        const run = Math.min(1, speed / 6);
        ob.person.phase += dt * (4 + speed * 1.2);
        const sw = Math.sin(ob.person.phase) * 0.7 * run;
        ob.person.legL.rotation.z = sw; ob.person.legR.rotation.z = -sw;
        ob.person.armL.rotation.z = -sw * 0.8; ob.person.armR.rotation.z = sw * 0.8;
      }
      if (ob.o.kind === 'item' && ob.o.type === 'ball' && anim) ob.node.rotation.z -= speed * dt * 4;
    }
  };

  // ---------- camera ----------
  let camAnim: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; t: number } | null = null;
  const presetPos = (p: CamPreset): [THREE.Vector3, THREE.Vector3] => {
    const k = L / 105;
    switch (p) {
      case 'tactical': return [new THREE.Vector3(0, 62 * k, 52 * k), new THREE.Vector3(0, 0, 3 * k)];
      case 'top': return [new THREE.Vector3(0, 115 * k, 0.1), new THREE.Vector3(0, 0, 0)];
      case 'goalL': return [new THREE.Vector3(-L / 2 - (big ? 7 : 10 * k), big ? 6.5 : 6 * k, 0), new THREE.Vector3(L * 0.05, 0, 0)];
      case 'goalR': return [new THREE.Vector3(L / 2 + (big ? 7 : 10 * k), big ? 6.5 : 6 * k, 0), new THREE.Vector3(-L * 0.05, 0, 0)];
      case 'corner': return [new THREE.Vector3(-L / 2 - 8 * k, 22 * k, W / 2 + 22 * k), new THREE.Vector3(-8 * k, 0, 0)];
      default: return big ? [new THREE.Vector3(0, 27, W / 2 + 21), new THREE.Vector3(0, 0, 3)] : [new THREE.Vector3(0, 30 * k, W / 2 + 40 * k), new THREE.Vector3(0, 0, 2 * k)];
    }
  };
  let preset: CamPreset = 'tv';
  const setPreset = (p: CamPreset, instant = false) => {
    preset = p;
    const [pos, tgt] = presetPos(p);
    if (instant) { camera.position.copy(pos); controls.target.copy(tgt); controls.update(); }
    else camAnim = { from: camera.position.clone(), to: pos, tFrom: controls.target.clone(), tTo: tgt, t: 0 };
    drawBottom();
  };

  // ---------- UI ----------
  const close = () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    window.removeEventListener('keydown', onKey);
    if (recording) recording.rec.stop();
    renderer.dispose();
    scene.traverse(o => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); const mm = (m as any).material; if (mm) (Array.isArray(mm) ? mm : [mm]).forEach((x: THREE.Material) => { (x as any).map?.dispose?.(); x.dispose(); }); });
    root.remove();
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); if (e.key === ' ') { e.preventDefault(); playing ? stopPlay() : startPlay(); } };
  window.addEventListener('keydown', onKey);

  top.append(
    h('div', { class: 'v3d-title', html: icon('cube', 20) + `<b>3D</b><span>${board.name}</span>` }),
    h('div', { class: 'grow' }),
    iconBtn('image', T('Foto (PNG)', 'Photo (PNG)'), () => snapshot(), { label: T('Foto', 'Photo') }),
    iconBtn('video', T('Regjistro videon 3D', 'Record 3D video'), () => record(), { label: T('Video', 'Video'), disabled: steps < 2 }),
    iconBtn('close', T('Mbyll (Esc)', 'Close (Esc)'), close, { cls: 'v3d-close' }),
  );

  const drawBottom = () => {
    bottom.innerHTML = '';
    if (steps > 1) {
      bottom.append(
        iconBtn('restart', T('Nga fillimi', 'From start'), () => { stopPlay(); step = 0; anim = null; }),
        iconBtn(playing ? 'pause' : 'play', playing ? T('Pauzë', 'Pause') : T('Luaj', 'Play'), () => (playing ? stopPlay() : startPlay()), { cls: 'play' }),
        h('div', { class: 'steps' }, ...Array.from({ length: steps }, (_, i) => h('button', { class: `step-chip ${i === step && !anim ? 'on' : ''}`, onclick: () => { stopPlay(); step = i; anim = null; drawBottom(); } }, String(i + 1)))),
      );
    }
    const cams: { id: CamPreset; label: string }[] = [
      { id: 'tv', label: T('TV', 'TV') }, { id: 'tactical', label: T('Taktike', 'Tactical') }, { id: 'top', label: T('Nga lart', 'Top') },
      { id: 'goalL', label: T('Pas portës', 'Behind goal') }, { id: 'goalR', label: T('Porta tjetër', 'Other goal') }, { id: 'corner', label: T('Këndi', 'Corner') },
    ];
    bottom.append(h('div', { class: 'cams' }, ...cams.map(c => h('button', { class: preset === c.id ? 'on' : '', onclick: () => setPreset(c.id) }, c.label))));
    const lbl = h('input', { type: 'checkbox', checked: settings.show3dNumbers }) as HTMLInputElement;
    lbl.onchange = () => { settings.show3dNumbers = lbl.checked; app.saveSettings(); objs.forEach(o => { if (o.label) o.label.visible = lbl.checked; }); };
    const st = h('input', { type: 'checkbox', checked: stadium.visible }) as HTMLInputElement;
    st.onchange = () => { stadium.visible = st.checked; };
    bottom.append(h('label', { class: 'check' }, lbl, T('Numrat', 'Numbers')), h('label', { class: 'check' }, st, big ? T('Stadiumi', 'Stadium') : T('Ambienti', 'Surroundings')));
  };

  const startPlay = () => {
    if (steps < 2) return;
    if (step >= steps - 1) step = 0;
    playing = true; t0 = performance.now() - step * settings.stepDuration * 1000;
    drawBottom();
  };
  const stopPlay = () => { playing = false; anim = null; drawBottom(); };

  const snapshot = async () => {
    renderer.render(scene, camera);
    const blob: Blob = await new Promise(r => renderer.domElement.toBlob(b => r(b!), 'image/png'));
    const n = await saveBlob(blob, `${fileBase(board.name)}_3D.png`, 'PNG');
    if (n) toast(T('Foto u ruajt.', 'Photo saved.'), 'ok');
  };

  const record = () => {
    if (recording) { recording.rec.stop(); return; }
    const { mime, ext } = videoMime(settings.videoFormat === 'webm' ? 'webm' : 'mp4');
    if (!mime) { toast(T('Kjo pajisje nuk regjistron video.', 'This device cannot record video.'), 'err'); return; }
    const stream = (renderer.domElement as any).captureStream(30) as MediaStream;
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      recording = null; root.classList.remove('recording');
      const blob = new Blob(chunks, { type: mime.split(';')[0] });
      const n = await saveBlob(blob, `${fileBase(board.name)}_3D.${ext}`, 'Video');
      if (n) toast(T('Videoja 3D u ruajt.', '3D video saved.'), 'ok');
    };
    recording = { rec, chunks, ext };
    root.classList.add('recording');
    step = 0; anim = null;
    rec.start(250);
    setTimeout(() => startPlay(), 600);
  };

  // ---------- loop ----------
  const ro = new ResizeObserver(() => {
    const r = host.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    renderer.domElement.style.width = r.width + 'px'; renderer.domElement.style.height = r.height + 'px';
    camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix();
  });
  ro.observe(host);
  setPreset('tv', true);
  place(0);
  drawBottom();

  let last = performance.now();
  let raf = 0;
  let endHold = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing) {
      const el = (now - t0) / 1000, dur = settings.stepDuration;
      const k = Math.floor(el / dur);
      if (k >= steps - 1) {
        playing = false; anim = null; step = steps - 1; drawBottom();
        if (recording) endHold = now + 1200;
      } else {
        step = k; anim = { k, t: ease(settings.easing, (el - k * dur) / dur) };
        const chips = bottom.querySelectorAll('.step-chip');
        chips.forEach((c, i) => c.classList.toggle('on', i === k));
      }
    }
    if (recording && endHold && now > endHold) { endHold = 0; recording.rec.stop(); }
    const wantTex = anim ? anim.k : step;
    if (wantTex !== texStep) { drawPitchTexture(wantTex); texStep = wantTex; }
    if (camAnim) {
      camAnim.t = Math.min(1, camAnim.t + dt * 1.6);
      const e = ease('smooth', camAnim.t);
      camera.position.lerpVectors(camAnim.from, camAnim.to, e);
      controls.target.lerpVectors(camAnim.tFrom, camAnim.tTo, e);
      if (camAnim.t >= 1) camAnim = null;
    }
    place(dt);
    controls.update();
    renderer.render(scene, camera);
  };
  loop();
}
