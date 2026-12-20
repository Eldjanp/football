import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { App } from './app';
import type { Board, ItemObj, LineObj, MovableObj, PlayerObj, Settings } from './types';
import { fieldDims, viewRect, samplePath, polyLength, voronoiCells, connectorPairs, dist } from './geometry';
import { posAt, posBetween, stepCount, defaultEffects } from './store';
import { render, playerKit } from './render';
import { isPersonItem } from './items';
import { h, iconBtn, toast, modal, seg, field } from './ui';
import { icon } from './icons';
import { T } from './i18n';
import { saveBlob } from './platform';
import { videoMime, fileBase } from './export';

const SKINS = ['#f1c9a5', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#d4a27a'];
const HAIRS = ['#1f1309', '#3b2414', '#6b4423', '#111111', '#a0522d', '#2b1d0e'];
const BALL_K = 2.0; // the ball is drawn twice its real size so it can be followed on screen

const mat = (c: string, rough = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0.02 });

function labelTexture(text: string, bg: string, fg: string, wide = false) {
  const c = document.createElement('canvas'); c.width = wide ? 256 : 128; c.height = wide ? 64 : 128;
  const x = c.getContext('2d')!;
  if (wide) {
    x.fillStyle = 'rgba(8,14,26,0.82)'; x.beginPath(); x.roundRect(2, 6, 252, 52, 14); x.fill();
    x.fillStyle = '#ffffff'; x.font = '700 30px Segoe UI, Roboto, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text.length > 14 ? text.slice(0, 13) + '…' : text, 128, 33);
  } else {
    x.fillStyle = bg; x.beginPath(); x.arc(64, 64, 54, 0, Math.PI * 2); x.fill();
    x.lineWidth = 8; x.strokeStyle = 'rgba(255,255,255,0.9)'; x.stroke();
    x.fillStyle = fg; x.font = `800 ${text.length > 2 ? 44 : 60}px Segoe UI, Roboto, Arial`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, 64, 68);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function numberTexture(num: string, color: string) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = color; x.font = '800 96px Segoe UI, Roboto, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 5; x.strokeStyle = 'rgba(0,0,0,0.3)'; x.strokeText(num, 64, 70); x.fillText(num, 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------- ball
/** Football with real panels (vertex colours from the 12 pentagon centres of a truncated icosahedron). */
function makeBall(variant: string, color: string) {
  const r = 0.11 * BALL_K * (variant === 'small' ? 0.85 : 1);
  const geo = new THREE.SphereGeometry(r, 48, 32);
  const phi = (1 + Math.sqrt(5)) / 2;
  const centers = [[-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0], [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi], [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]]
    .map(v => new THREE.Vector3(...(v as [number, number, number])).normalize());
  const base = new THREE.Color(variant === 'color' || variant === 'training' || variant === 'retro' ? color : '#ffffff');
  const patch = new THREE.Color(variant === 'color' ? '#ffffff' : variant === 'modern' || variant === 'star' ? color : variant === 'retro' ? '#3b2410' : '#111111');
  const seam = new THREE.Color('#9ca3af');
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let best = -1;
    for (const c of centers) best = Math.max(best, v.dot(c));
    const ang = Math.acos(Math.min(1, best));
    let col = base;
    if (variant === 'retro') col = ang < 0.08 || (ang > 0.36 && ang < 0.39) ? patch : base;
    else if (variant === 'modern') col = Math.sin(v.x * 7 + v.y * 4) > 0.55 ? patch : (ang > 0.37 && ang < 0.4 ? seam : base);
    else col = ang < 0.33 ? patch : ang < 0.35 ? seam : base;
    col.toArray(cols, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0 }));
  mesh.castShadow = true;
  mesh.position.y = r;
  const g = new THREE.Group(); g.add(mesh);
  return { g, mesh, r };
}

// ---------------------------------------------------------------- people
export interface Human {
  g: THREE.Group; hips: THREE.Group; spine: THREE.Group;
  thighL: THREE.Group; thighR: THREE.Group; kneeL: THREE.Group; kneeR: THREE.Group;
  armL: THREE.Group; armR: THREE.Group; elbowL: THREE.Group; elbowR: THREE.Group;
  phase: number; kick: number; gk: boolean; baseY: number;
}

interface Kit { shirt: string; shorts: string; socks: string; number: string | null; numberColor: string; gloves?: string; bib?: string; secondary?: string; stripes?: boolean; }

function lathe(points: [number, number][], m: THREE.Material, seg = 18) {
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), seg), m);
  mesh.castShadow = true;
  return mesh;
}
const capsule = (r: number, len: number, m: THREE.Material) => { const c = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), m); c.castShadow = true; return c; };

/** Articulated footballer (faces +X). body: man / woman / kid. */
export function makeHuman(kit: Kit, body: Settings['body3d'], skinIdx: number, scale: number, gk = false): Human {
  const g = new THREE.Group();
  const skin = mat(SKINS[skinIdx % SKINS.length], 0.75);
  const hairM = mat(HAIRS[skinIdx % HAIRS.length], 0.9);
  const shirt = mat(kit.shirt, 0.65), shorts = mat(kit.shorts, 0.7), socks = mat(kit.socks, 0.8), boot = mat(skinIdx % 3 === 0 ? '#111111' : skinIdx % 3 === 1 ? '#f8fafc' : '#1d4ed8', 0.35);
  const woman = body === 'woman';
  const sh = woman ? 0.17 : 0.2; // half shoulder width

  const hips = new THREE.Group(); hips.position.y = 0.93; g.add(hips);
  // shorts (pelvis)
  const pelvis = lathe([[0, -0.16], [0.16, -0.15], woman ? [0.18, -0.02] : [0.17, -0.02], [0.155, 0.08], [0, 0.08]], shorts);
  pelvis.scale.z = 1.25; hips.add(pelvis);

  const leg = (side: number) => {
    const thigh = new THREE.Group(); thigh.position.set(0, -0.08, side * 0.1); hips.add(thigh);
    const shortLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.08, 0.2, 12), shorts); shortLeg.position.y = -0.1; shortLeg.castShadow = true; thigh.add(shortLeg);
    const th = capsule(0.068, 0.26, skin); th.position.y = -0.24; thigh.add(th);
    const knee = new THREE.Group(); knee.position.y = -0.42; thigh.add(knee);
    const shin = capsule(0.055, 0.28, socks); shin.position.y = -0.2; knee.add(shin);
    const calfTop = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), skin); calfTop.position.y = -0.02; knee.add(calfTop);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.075, 0.095), boot); foot.position.set(0.055, -0.4, 0); foot.castShadow = true; knee.add(foot);
    return { thigh, knee };
  };
  const L = leg(-1), R = leg(1);

  const spine = new THREE.Group(); spine.position.y = 0.06; hips.add(spine);
  const torso = lathe(woman
    ? [[0, 0], [0.155, 0], [0.165, 0.12], [0.18, 0.3], [0.17, 0.44], [0.12, 0.52], [0.05, 0.55], [0, 0.55]]
    : [[0, 0], [0.155, 0], [0.165, 0.1], [0.2, 0.3], [0.205, 0.44], [0.14, 0.53], [0.06, 0.56], [0, 0.56]], shirt, 20);
  torso.scale.z = 1.32; spine.add(torso);
  if (kit.stripes && kit.secondary) {
    for (const z of [-0.12, 0, 0.12]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.045), mat(kit.secondary, 0.65)); s.position.set(0, 0.27, z * 1.32); s.scale.x = 0.98; spine.add(s); }
  }
  if (kit.bib) { const bib = lathe([[0, 0.05], [0.18, 0.05], [0.21, 0.3], [0.2, 0.44], [0, 0.44]], mat(kit.bib, 0.9), 20); bib.scale.z = 1.36; bib.scale.x = 1.04; spine.add(bib); }
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 6, 14), mat(kit.secondary || kit.shirt, 0.6)); collar.rotation.x = Math.PI / 2; collar.position.y = 0.55; spine.add(collar);
  if (kit.number) {
    const back = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), new THREE.MeshBasicMaterial({ map: numberTexture(kit.number, kit.numberColor), transparent: true }));
    back.position.set(-0.212, 0.3, 0); back.rotation.y = -Math.PI / 2; spine.add(back);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ map: numberTexture(kit.number, kit.numberColor), transparent: true }));
    front.position.set(0.215, 0.36, 0.08); front.rotation.y = Math.PI / 2; spine.add(front);
  }
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.1, 10), skin); neck.position.y = 0.6; spine.add(neck);
  const head = new THREE.Group(); head.position.y = 0.74; spine.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 18, 14), skin); skull.scale.set(1.02, 1.15, 0.92); skull.castShadow = true; head.add(skull);
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), skin); jaw.position.set(0.035, -0.06, 0); head.add(jaw);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.04, 6), skin); nose.rotation.z = -Math.PI / 2; nose.position.set(0.11, -0.005, 0); head.add(nose);
  for (const z of [-0.1, 0.1]) { const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), skin); ear.position.set(-0.005, 0, z * 0.95); ear.scale.x = 0.5; head.add(ear); }
  for (const z of [-0.035, 0.035]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), mat('#1f2937', 0.3)); eye.position.set(0.094, 0.025, z); head.add(eye); }
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.112, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.1), hairM); hair.position.set(-0.012, 0.02, 0); hair.scale.set(1.04, 1.12, 0.96); hair.rotation.z = 0.3; head.add(hair);
  if (woman) { const tail = capsule(0.035, 0.18, hairM); tail.position.set(-0.13, -0.08, 0); tail.rotation.z = -0.35; head.add(tail); }

  const arm = (side: number) => {
    const shoulder = new THREE.Group(); shoulder.position.set(0, 0.47, side * sh * 1.32); spine.add(shoulder);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), shirt); shoulder.add(ball);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.15, 10), shirt); sleeve.position.y = -0.07; sleeve.castShadow = true; shoulder.add(sleeve);
    const upper = capsule(0.044, 0.17, gk ? shirt : skin); upper.position.y = -0.15; shoulder.add(upper);
    const elbow = new THREE.Group(); elbow.position.y = -0.28; shoulder.add(elbow);
    const fore = capsule(0.038, 0.2, gk ? shirt : skin); fore.position.y = -0.13; elbow.add(fore);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(gk ? 0.06 : 0.042, 10, 8), gk ? mat(kit.gloves || '#f8fafc', 0.6) : skin); hand.position.y = -0.27; hand.scale.set(0.8, 1.15, 0.6); elbow.add(hand);
    shoulder.rotation.x = side * 0.1;
    return { shoulder, elbow };
  };
  const AL = arm(-1), AR = arm(1);

  const s = scale * (body === 'kid' ? 0.72 : woman ? 0.94 : 1);
  g.scale.setScalar(s);
  if (body === 'kid') head.scale.setScalar(1.18);
  return { g, hips, spine, thighL: L.thigh, thighR: R.thigh, kneeL: L.knee, kneeR: R.knee, armL: AL.shoulder, armR: AR.shoulder, elbowL: AL.elbow, elbowR: AR.elbow, phase: Math.random() * Math.PI * 2, kick: -1, gk, baseY: 0.93 };
}

/** Run / walk / idle / kick pose. speed in m/s (real-world, unscaled). */
export function poseHuman(p: Human, speed: number, dt: number, animateGK: boolean) {
  const run = Math.min(1, speed / 6.5);
  const moving = run > 0.04;
  p.phase += dt * (moving ? 3.2 + speed * 1.05 : 1.2);
  const ph = p.phase;
  const ready = p.gk && animateGK && !moving;
  if (moving) {
    const sw = Math.sin(ph);
    const amp = 0.25 + 0.75 * run;
    p.thighL.rotation.z = sw * 0.85 * amp; p.thighR.rotation.z = -sw * 0.85 * amp;
    p.kneeL.rotation.z = -(0.15 + 1.25 * Math.max(0, -Math.cos(ph)) * amp);
    p.kneeR.rotation.z = -(0.15 + 1.25 * Math.max(0, Math.cos(ph)) * amp);
    p.armL.rotation.z = -sw * 0.75 * amp; p.armR.rotation.z = sw * 0.75 * amp;
    p.elbowL.rotation.z = p.elbowR.rotation.z = 0.35 + 0.9 * amp;
    p.spine.rotation.z = -0.07 - 0.16 * run;
    p.hips.position.y = p.baseY + Math.abs(Math.sin(ph)) * 0.05 * amp - 0.025 * run;
  } else if (ready) {
    // goalkeeper ready stance: knees bent, hands up and out
    const b = Math.sin(ph * 2) * 0.02;
    p.thighL.rotation.z = p.thighR.rotation.z = 0.45; p.kneeL.rotation.z = p.kneeR.rotation.z = -0.8;
    p.thighL.rotation.x = -0.18; p.thighR.rotation.x = 0.18;
    p.armL.rotation.z = p.armR.rotation.z = 0.55; p.armL.rotation.x = -0.55; p.armR.rotation.x = 0.55;
    p.elbowL.rotation.z = p.elbowR.rotation.z = 0.7;
    p.spine.rotation.z = -0.32;
    p.hips.position.y = p.baseY - 0.14 + b;
  } else {
    const br = Math.sin(ph) * 0.02;
    p.thighL.rotation.z = 0.04; p.thighR.rotation.z = -0.04; p.thighL.rotation.x = p.thighR.rotation.x = 0;
    p.kneeL.rotation.z = p.kneeR.rotation.z = -0.06;
    p.armL.rotation.z = 0.05 + br; p.armR.rotation.z = -0.05 - br; p.armL.rotation.x = -0.1; p.armR.rotation.x = 0.1;
    p.elbowL.rotation.z = p.elbowR.rotation.z = 0.2;
    p.spine.rotation.z = -0.02;
    p.hips.position.y = p.baseY + br * 0.3;
  }
  if (p.kick >= 0) {
    // kicking leg: back-swing then strike through the ball
    const k = p.kick;
    const ang = k < 0.4 ? -0.9 * (k / 0.4) : -0.9 + 2.3 * Math.min(1, (k - 0.4) / 0.6);
    p.thighR.rotation.z = ang; p.kneeR.rotation.z = k < 0.5 ? -1.3 : -0.2;
    p.armL.rotation.x = -0.6; p.spine.rotation.z = -0.15;
  }
}


function buildItem(it: ItemObj, s: number): THREE.Object3D {
  const g = new THREE.Group();
  const k = it.scale || 1;
  const c = it.color;
  const add = (m: THREE.Mesh) => { m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  const V = 1.6 * k; // small equipment is drawn a bit larger than life
  switch (it.type) {
    case 'ball': { const b = makeBall(it.variant, c); g.add(b.g); break; }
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



type CamId = 'tv' | 'tactical' | 'top' | 'goalL' | 'goalR' | 'nearL' | 'nearR' | 'farL' | 'farR' | 'far';

function crowdTexture(team: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const x = c.getContext('2d')!;
  x.fillStyle = '#334155'; x.fillRect(0, 0, 512, 64);
  const cols = [team, team, '#f8fafc', '#1f2937', '#ef4444', '#facc15', '#0ea5e9', team];
  for (let i = 0; i < 900; i++) {
    x.fillStyle = cols[(Math.random() * cols.length) | 0];
    const px = Math.random() * 512, py = Math.random() * 64;
    x.beginPath(); x.arc(px, py, 2.2 + Math.random() * 1.6, 0, Math.PI * 2); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(4, 1);
  return t;
}

function skyTexture() {
  const c = document.createElement('canvas'); c.width = 16; c.height = 256;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#3b82c4'); g.addColorStop(0.45, '#9cc7ea'); g.addColorStop(0.5, '#dbeaf6'); g.addColorStop(1, '#b7cfe3');
  x.fillStyle = g; x.fillRect(0, 0, 16, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

export function open3D(app: App) {
  const project = app.project;
  const board: Board = app.board;
  const settings = app.settings;
  const d = fieldDims(board.field.size);
  const L = d.L, W = d.W;
  const big = L >= 70;
  const fx = (board.effects ||= defaultEffects());

  // ---------- DOM ----------
  const host = h('div', { class: 'v3d-canvas' });
  const top = h('div', { class: 'v3d-top' });
  const bottom = h('div', { class: 'v3d-bottom' });
  const pop = h('div', { class: 'v3d-pop' });
  const root = h('div', { class: 'v3d' }, host, top, pop, bottom);
  document.body.append(root);

  // ---------- three ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, settings.quality3d === 'low' ? 1 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = skyTexture();
  scene.fog = new THREE.Fog('#c9dced', L * 2.4, L * 6);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.3, 2500);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minDistance = 2.5;
  controls.maxDistance = L * 3;

  scene.add(new THREE.HemisphereLight('#e0ecff', '#4b6b3a', 1.0));
  const sun = new THREE.DirectionalLight('#fff6e8', 2.3);
  sun.position.set(-L * 0.4, L * 0.9, W * 0.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(settings.quality3d === 'low' ? 1024 : 4096, settings.quality3d === 'low' ? 1024 : 4096);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -L * 0.62; sc.right = L * 0.62; sc.top = W * 0.8; sc.bottom = -W * 0.8; sc.near = 1; sc.far = L * 3;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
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


  // crowd on the stands
  if (big) {
    const crowd = new THREE.MeshStandardMaterial({ map: crowdTexture(project.teams.home.primary), roughness: 1 });
    stadium.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry instanceof THREE.BoxGeometry && (m.geometry.parameters as any).height === 1.3) m.material = crowd; });
  }

  // ---------- objects ----------
  type Obj3 = { o: MovableObj; node: THREE.Object3D; human?: Human; ball?: { mesh: THREE.Mesh; r: number }; num?: THREE.Sprite; name?: THREE.Sprite; team?: 'home' | 'away'; heading: number; last: THREE.Vector3; spot?: THREE.Object3D };
  let objs: Obj3[] = [];
  const show = { numHome: settings.show3dNumbers, numAway: settings.show3dNumbers, nameHome: settings.show3dNames, nameAway: settings.show3dNames };
  const objGroup = new THREE.Group(); scene.add(objGroup);

  const buildObjects = () => {
    objGroup.clear();
    objs = [];
    let skin = 0;
    const scale = settings.scale3d;
    for (const o of board.objects) {
      let node: THREE.Object3D; let human: Human | undefined; let ball: Obj3['ball']; let num: THREE.Sprite | undefined; let name: THREE.Sprite | undefined;
      const wrap = new THREE.Group();
      if (o.kind === 'player') {
        const kit = playerKit(project, o as PlayerObj);
        const team = project.teams[o.team];
        const r = team.roster.find(x => x.num === o.num);
        human = makeHuman({ shirt: kit.shirt, shorts: kit.shorts, socks: kit.socks, number: String(o.num), numberColor: kit.custom ? '#ffffff' : team.numberColor, secondary: team.secondary, stripes: kit.pattern === 'stripes', gloves: '#f97316' },
          settings.body3d, settings.skinMix ? skin++ : 0, scale, !!o.gk);
        wrap.add(human.g);
        const hgt = 2.1 * scale * (settings.body3d === 'kid' ? 0.75 : 1);
        num = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(String(o.num), kit.shirt, kit.custom ? '#fff' : team.numberColor), depthTest: false }));
        num.scale.set(0.9 * scale, 0.9 * scale, 1); num.position.y = hgt + 0.5 * scale; num.renderOrder = 10;
        wrap.add(num);
        const nm = o.name || r?.name;
        if (nm) {
          name = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(nm, '', '', true), depthTest: false }));
          name.scale.set(2.2 * scale, 0.55 * scale, 1); name.position.y = hgt + 1.15 * scale; name.renderOrder = 10;
          wrap.add(name);
        }
        node = wrap;
      } else if (isPersonItem(o.type)) {
        const it = o as ItemObj;
        const kit: Kit = o.type === 'referee' ? { shirt: '#111111', shorts: '#111111', socks: '#111111', number: null, numberColor: '#fff', secondary: '#facc15' }
          : o.type === 'coach' ? { shirt: it.color, shorts: '#1f2937', socks: '#1f2937', number: null, numberColor: '#fff' }
            : { shirt: '#e5e7eb', shorts: '#111827', socks: '#e5e7eb', number: null, numberColor: '#fff', bib: it.color };
        human = makeHuman(kit, settings.body3d, skin++, scale);
        wrap.add(human.g); node = wrap;
      } else if (o.type === 'ball') {
        const b = makeBall((o as ItemObj).variant, (o as ItemObj).color);
        ball = { mesh: b.mesh, r: b.r };
        wrap.add(b.g); node = wrap;
      } else {
        node = buildItem(o as ItemObj, 1);
        node.rotation.y = -((o as ItemObj).rot || 0) * Math.PI / 180;
        if ((o as ItemObj).flipX) node.scale.x *= -1;
        if ((o as ItemObj).flipY) node.scale.z *= -1;
      }
      objGroup.add(node);
      const heading = o.kind === 'player' ? (o.team === 'home' ? 0 : Math.PI) : 0;
      if (human) human.g.rotation.y = heading;
      objs.push({ o, node, human, ball, num, name, team: o.kind === 'player' ? o.team : undefined, heading, last: new THREE.Vector3(NaN, 0, 0) });
    }
    applyLabels();
    buildSpots();
  };
  const applyLabels = () => objs.forEach(ob => {
    const me = ob === follow;
    if (ob.num) ob.num.visible = !me && (ob.team === 'home' ? show.numHome : show.numAway);
    if (ob.name) ob.name.visible = !me && (ob.team === 'home' ? show.nameHome : show.nameAway);
  });

  // ---------- effects ----------
  const fxGroup = new THREE.Group(); scene.add(fxGroup);
  const spotMat = new THREE.MeshBasicMaterial({ color: '#fff8d6', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const ringMat = new THREE.MeshBasicMaterial({ color: '#fffbe0', transparent: true, opacity: 0.85, depthWrite: false });
  const buildSpots = () => {
    objs.forEach(ob => {
      if (ob.spot) { ob.node.remove(ob.spot); ob.spot = undefined; }
      if (!fx.highlights.includes(ob.o.id)) return;
      const g = new THREE.Group();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.3, 9, 32, 1, true), spotMat); cone.position.y = 4.5; g.add(cone);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.25, 40), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1.0, 40), new THREE.MeshBasicMaterial({ color: '#fff7c2', transparent: true, opacity: 0.25, depthWrite: false })); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.025; g.add(disc);
      ob.node.add(g); ob.spot = g;
    });
  };
  const connMats = { home: new THREE.MeshBasicMaterial({ color: project.teams.home.primary }), away: new THREE.MeshBasicMaterial({ color: project.teams.away.primary }) };
  const unitBox = new THREE.BoxGeometry(1, 0.04, 0.14);
  let voronoiMesh: THREE.Mesh | null = null;
  const updateEffects = () => {
    fxGroup.children.slice().forEach(c => { if (c !== voronoiMesh) fxGroup.remove(c); });
    const players = objs.filter(ob => ob.o.kind === 'player');
    if (fx.connectors !== 'none') {
      for (const team of ['home', 'away'] as const) {
        if (fx.connectors !== 'both' && fx.connectors !== team) continue;
        const ps = players.filter(p => p.team === team && !(p.o as PlayerObj).gk);
        const pts = ps.map(p => ({ x: p.node.position.x, y: p.node.position.z }));
        for (const [i, j] of connectorPairs(pts)) {
          const a = pts[i], b = pts[j];
          const m = new THREE.Mesh(unitBox, connMats[team]);
          m.position.set((a.x + b.x) / 2, 0.05, (a.y + b.y) / 2);
          m.scale.x = Math.max(0.01, dist(a, b));
          m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
          fxGroup.add(m);
        }
      }
    }
    if (fx.voronoi && players.length > 1) {
      const pts = players.map(p => ({ x: p.node.position.x, y: p.node.position.z }));
      const cells = voronoiCells(pts, { x: -L / 2, y: -W / 2, w: L, h: W });
      const pos: number[] = [], col: number[] = [];
      cells.forEach((cell, i) => {
        if (cell.length < 3) return;
        const c = new THREE.Color(playerKit(project, players[i].o as PlayerObj).shirt);
        for (let k = 1; k < cell.length - 1; k++) for (const p of [cell[0], cell[k], cell[k + 1]]) { pos.push(p.x, 0.02, p.y); col.push(c.r, c.g, c.b); }
      });
      if (!voronoiMesh) {
        voronoiMesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
        fxGroup.add(voronoiMesh);
      }
      voronoiMesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      voronoiMesh.geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      voronoiMesh.geometry.computeBoundingSphere();
      voronoiMesh.visible = true;
    } else if (voronoiMesh) voronoiMesh.visible = false;
  };

  // ---------- state ----------
  const steps = stepCount(board);
  let step = Math.min(app.step, steps - 1);
  let playing = false, t0 = 0;
  let anim: { k: number; t: number } | null = null;
  let recording: { rec: MediaRecorder; chunks: Blob[]; ext: string } | null = null;
  let follow: Obj3 | null = null;

  const passLine = (o: MovableObj, k: number) => {
    const next = board.frames[k + 1]?.[o.id];
    if (!next?.via) return null;
    return (board.drawings.find(x => x.id === next.via) as LineObj | undefined) || null;
  };
  const loft = (o: MovableObj, k: number) => {
    const l = passLine(o, k);
    if (!l) return 0;
    const len = polyLength(samplePath(l));
    if (l.style === 'pass' && (l.path === 'curve' || len > 22)) return Math.min(7, 0.9 + len * 0.13);
    if (l.style === 'double') return Math.min(1.6, len * 0.04);
    return 0;
  };
  /** Players who kick the ball at the start of transition k. */
  const kickers = (k: number) => {
    const set = new Set<string>();
    objs.forEach(b => {
      if (!b.ball) return;
      const l = passLine(b.o, k);
      if (!l || (l.style !== 'pass' && l.style !== 'double')) return;
      const bp = posAt(board, b.o, k);
      let best: Obj3 | null = null, bd = 3;
      objs.forEach(p => { if (!p.human || p.o.kind !== 'player') return; const pp = posAt(board, p.o, k); const dd = dist(bp, pp); if (dd < bd) { bd = dd; best = p; } });
      if (best) set.add((best as Obj3).o.id);
    });
    return set;
  };
  let kickSet = new Set<string>();
  let kickK = -1;

  const tmpQ = new THREE.Quaternion(), axis = new THREE.Vector3();
  const place = (dt: number) => {
    if (anim && anim.k !== kickK) { kickK = anim.k; kickSet = kickers(anim.k); }
    for (const ob of objs) {
      const p = anim ? posBetween(board, ob.o, anim.k, anim.t, settings.easing) : posAt(board, ob.o, step);
      const x = p.x - L / 2, z = p.y - W / 2;
      let y = 0;
      if (ob.ball && anim) y = Math.sin(Math.PI * Math.min(1, Math.max(0, (anim.t - 0.08) / 0.92))) * loft(ob.o, anim.k);
      const first = isNaN(ob.last.x);
      const dx = first ? 0 : x - ob.last.x, dz = first ? 0 : z - ob.last.z;
      const moved = Math.hypot(dx, dz);
      const speed = dt > 0 ? moved / dt : 0;
      ob.node.position.set(x, y, z);
      ob.last.set(x, y, z);
      if (ob.human) {
        if (speed > 0.35) ob.heading = Math.atan2(-dz, dx);
        else if (!playing && ob.o.kind === 'player' && !anim) {
          // at rest: face the ball
          const ball = objs.find(b => b.ball);
          if (ball) ob.heading = Math.atan2(-(ball.node.position.z - z), ball.node.position.x - x);
        }
        const cur = ob.human.g.rotation.y;
        let diff = ob.heading - cur; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
        ob.human.g.rotation.y = cur + diff * Math.min(1, dt * 7 || 1);
        ob.human.kick = anim && kickSet.has(ob.o.id) && anim.t < 0.22 ? anim.t / 0.22 : -1;
        poseHuman(ob.human, speed, dt, settings.animateGK);
      }
      if (ob.ball && moved > 1e-4) {
        // roll around its own centre, perpendicular to the direction of travel
        axis.set(dz, 0, -dx).normalize();
        tmpQ.setFromAxisAngle(axis, moved / ob.ball.r);
        ob.ball.mesh.quaternion.premultiply(tmpQ);
      }
    }
    updateEffects();
  };

  // ---------- camera ----------
  let camAnim: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; t: number } | null = null;
  const k = L / 105;
  const presetPos = (p: CamId): [THREE.Vector3, THREE.Vector3] => {
    switch (p) {
      case 'tactical': return [new THREE.Vector3(0, 62 * k, 52 * k), new THREE.Vector3(0, 0, 3 * k)];
      case 'top': return [new THREE.Vector3(0, 118 * k, 0.1), new THREE.Vector3(0, 0, 0)];
      case 'goalL': return [new THREE.Vector3(-L / 2 - (big ? 7 : 10 * k), big ? 7 : 6 * k, 0), new THREE.Vector3(L * 0.08, 0, 0)];
      case 'goalR': return [new THREE.Vector3(L / 2 + (big ? 7 : 10 * k), big ? 7 : 6 * k, 0), new THREE.Vector3(-L * 0.08, 0, 0)];
      case 'nearL': return [new THREE.Vector3(-L / 2 - 4 * k, 24 * k, W / 2 + 20 * k), new THREE.Vector3(-L * 0.1, 0, 0)];
      case 'nearR': return [new THREE.Vector3(L / 2 + 4 * k, 24 * k, W / 2 + 20 * k), new THREE.Vector3(L * 0.1, 0, 0)];
      case 'farL': return [new THREE.Vector3(-L / 2 - 4 * k, 30 * k, -W / 2 - 20 * k), new THREE.Vector3(-L * 0.1, 0, 0)];
      case 'farR': return [new THREE.Vector3(L / 2 + 4 * k, 30 * k, -W / 2 - 20 * k), new THREE.Vector3(L * 0.1, 0, 0)];
      case 'far': return [new THREE.Vector3(0, 30 * k, -W / 2 - 24 * k), new THREE.Vector3(0, 0, -2 * k)];
      default: return big ? [new THREE.Vector3(0, 27, W / 2 + 21), new THREE.Vector3(0, 0, 3)] : [new THREE.Vector3(0, 30 * k, W / 2 + 40 * k), new THREE.Vector3(0, 0, 2 * k)];
    }
  };
  let preset: CamId = 'tv';
  const setPreset = (p: CamId, instant = false) => {
    preset = p; follow = null; applyLabels();
    const [pos, tgt] = presetPos(p);
    if (instant) { camera.position.copy(pos); controls.target.copy(tgt); controls.update(); }
    else camAnim = { from: camera.position.clone(), to: pos, tFrom: controls.target.clone(), tTo: tgt, t: 0 };
    drawBottom();
  };

  // follow a player: double click / double tap on him
  const ray = new THREE.Raycaster();
  renderer.domElement.addEventListener('dblclick', e => {
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hits = ray.intersectObjects(objs.filter(o => o.human).map(o => o.node), true);
    if (!hits.length) { if (follow) { follow = null; applyLabels(); drawBottom(); } return; }
    let n: THREE.Object3D | null = hits[0].object;
    const found = objs.find(o => { let x: THREE.Object3D | null = n; while (x) { if (x === o.node) return true; x = x.parent; } return false; });
    n = null;
    if (found) { follow = found; camAnim = null; applyLabels(); toast(T('Kamera po ndjek lojtarin. Klik dyfish në fushë për të ndaluar.', 'Camera follows the player. Double-click the pitch to stop.')); drawBottom(); }
  });

  // keyboard navigation
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { if (pop.classList.contains('show')) closePop(); else close(); return; }
    if (e.key === ' ') { e.preventDefault(); playing ? stopPlay() : startPlay(); return; }
    const step3 = e.shiftKey ? 6 : 2.5;
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir); dir.y = 0; dir.normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    let mv: THREE.Vector3 | null = null;
    if (e.key === 'ArrowUp') mv = dir.multiplyScalar(step3);
    else if (e.key === 'ArrowDown') mv = dir.multiplyScalar(-step3);
    else if (e.key === 'ArrowLeft') mv = side.multiplyScalar(-step3);
    else if (e.key === 'ArrowRight') mv = side.multiplyScalar(step3);
    if (mv) { e.preventDefault(); camera.position.add(mv); controls.target.add(mv); }
  };
  window.addEventListener('keydown', onKey);

  // ---------- UI ----------
  const close = () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    window.removeEventListener('keydown', onKey);
    if (recording) recording.rec.stop();
    renderer.dispose();
    scene.traverse(o => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); const mm = (m as any).material; if (mm) (Array.isArray(mm) ? mm : [mm]).forEach((x: THREE.Material) => { (x as any).map?.dispose?.(); x.dispose(); }); });
    root.remove();
    app.requestDraw();
  };
  const closePop = () => { pop.classList.remove('show'); pop.innerHTML = ''; };
  const openPop = (title: string, content: Node, anchor: HTMLElement) => {
    pop.innerHTML = '';
    pop.append(h('div', { class: 'v3d-pop-head' }, h('b', {}, title), iconBtn('close', T('Mbyll', 'Close'), closePop)), content);
    pop.classList.add('show');
    const r = anchor.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, r.left + r.width / 2 - pop.offsetWidth / 2)) + 'px';
  };

  top.append(
    h('div', { class: 'v3d-title', html: icon('cube', 20) + `<b>3D</b><span>${board.name}</span>` }),
    h('div', { class: 'grow' }),
    iconBtn('close', T('Dil (Esc)', 'Exit (Esc)'), close, { cls: 'v3d-close', label: T('Dil', 'Exit') }),
  );

  const teamToggle = (team: 'home' | 'away') => {
    const t = project.teams[team];
    const nKey = team === 'home' ? 'numHome' : 'numAway', mKey = team === 'home' ? 'nameHome' : 'nameAway';
    return h('div', { class: 'v3d-team' },
      t.crest ? h('img', { src: t.crest }) : h('i', { class: 'dot', style: { background: t.primary, borderColor: t.secondary } }),
      h('div', { class: 'v3d-team-tg' },
        h('button', { class: show[nKey] ? 'on' : '', title: T('Numrat', 'Numbers'), onclick: () => { show[nKey] = !show[nKey]; applyLabels(); drawBottom(); } }, '9'),
        h('button', { class: show[mKey] ? 'on' : '', title: T('Emrat', 'Names'), onclick: () => { show[mKey] = !show[mKey]; applyLabels(); drawBottom(); } }, 'N'),
      ));
  };

  const drawBottom = () => {
    bottom.innerHTML = '';
    const anim3 = h('div', { class: 'v3d-grp' });
    if (steps > 1) {
      anim3.append(
        iconBtn('restart', T('Nga fillimi', 'From start'), () => { stopPlay(); step = 0; anim = null; drawBottom(); }),
        iconBtn(playing ? 'pause' : 'play', playing ? T('Pauzë', 'Pause') : T('Luaj (Space)', 'Play (Space)'), () => (playing ? stopPlay() : startPlay()), { cls: 'play' }),
        h('div', { class: 'steps' }, ...Array.from({ length: steps }, (_, i) => h('button', { class: `step-chip ${i === step && !anim ? 'on' : ''}`, onclick: () => { stopPlay(); step = i; anim = null; drawBottom(); } }, String(i + 1)))),
      );
    } else anim3.append(h('span', { class: 'muted small' }, T('Skemë statike', 'Static board')));
    bottom.append(anim3);
    const camBtn: HTMLElement = iconBtn('camera', T('Kamera', 'Camera'), () => openPop(T('Kamera', 'Camera'), cameraGrid(), camBtn), { label: T('Kamera', 'Camera'), active: pop.classList.contains('show') && pop.dataset.kind === 'cam' });
    const fxBtn: HTMLElement = iconBtn('effects', T('Efektet', 'Effects'), () => openPop(T('Efektet', 'Effects'), effectsPanel(), fxBtn), { label: T('Efektet', 'Effects') });
    const scBtn: HTMLElement = iconBtn('person', T('Shkalla e lojtarëve', 'Player scale'), () => openPop(T('Shkalla', 'Scale'), scalePanel(), scBtn), { label: T('Shkalla', 'Scale') });
    bottom.append(
      h('div', { class: 'v3d-grp' },
        iconBtn('image', T('Foto (PNG)', 'Photo (PNG)'), () => snapshot(), { label: T('Foto', 'Photo') }),
        iconBtn('video', T('Regjistro videon 3D', 'Record 3D video'), () => record(), { label: recording ? T('Ndalo', 'Stop') : T('Video', 'Video'), disabled: steps < 2, active: !!recording }),
      ),
      h('div', { class: 'v3d-grp' }, camBtn, follow ? iconBtn('close', T('Ndalo ndjekjen', 'Stop following'), () => { follow = null; applyLabels(); setPreset(preset); }, { label: T('Ndjekja', 'Following'), active: true }) : null),
      h('div', { class: 'v3d-grp' }, teamToggle('home'), scBtn,
        iconBtn('settings', T('Cilësimet 3D', '3D settings'), () => settings3D(), { label: T('Cilësimet', 'Settings') }),
        teamToggle('away')),
      h('div', { class: 'v3d-grp' }, fxBtn,
        iconBtn('help', T('Ndihmë', 'Help'), () => help(), { label: T('Ndihmë', 'Help') }),
        h('label', { class: 'check' }, (() => { const st = h('input', { type: 'checkbox', checked: stadium.visible }) as HTMLInputElement; st.onchange = () => { stadium.visible = st.checked; }; return st; })(), big ? T('Stadiumi', 'Stadium') : T('Ambienti', 'Surroundings'))),
    );
  };

  const cameraGrid = () => {
    pop.dataset.kind = 'cam';
    const cells: [CamId, string, string][] = [
      ['farL', '↘', T('Këndi larg majtas', 'Far left corner')], ['far', '↓', T('Ana tjetër', 'Far side')], ['farR', '↙', T('Këndi larg djathtas', 'Far right corner')],
      ['goalL', '→', T('Pas portës majtas', 'Behind left goal')], ['top', '●', T('Nga lart', 'Top')], ['goalR', '←', T('Pas portës djathtas', 'Behind right goal')],
      ['nearL', '↗', T('Këndi afër majtas', 'Near left corner')], ['tv', '↑', T('TV (transmetim)', 'TV (broadcast)')], ['nearR', '↖', T('Këndi afër djathtas', 'Near right corner')],
    ];
    return h('div', {},
      h('div', { class: 'cam-grid' }, ...cells.map(([id, ar, title]) => h('button', { class: preset === id && !follow ? 'on' : '', title, onclick: () => { setPreset(id); closePop(); } }, ar))),
      h('button', { class: `btn ${preset === 'tactical' ? 'primary' : 'ghost'} sm wide`, onclick: () => { setPreset('tactical'); closePop(); } }, T('Pamja taktike (lart e pjerrët)', 'Tactical view (high angle)')),
      h('p', { class: 'muted small' }, T('Klik dyfish mbi një lojtar që kamera ta ndjekë.', 'Double-click a player to follow him with the camera.')));
  };

  const effectsPanel = () => {
    pop.dataset.kind = 'fx';
    const upd = (fn: () => void) => { app.commit(fn, false); buildSpots(); updateEffects(); closePop(); openPop(T('Efektet', 'Effects'), effectsPanel(), bottom); };
    return h('div', { class: 'fx3d' },
      h('div', { class: 'row wrap' },
        h('button', { class: `btn sm ${fx.connectors !== 'none' ? 'primary' : 'ghost'}`, html: icon('effects', 16) + T(' Lidhjet', ' Connectors'), onclick: () => upd(() => { fx.connectors = fx.connectors === 'none' ? 'both' : 'none'; }) }),
        h('button', { class: `btn sm ${fx.voronoi ? 'primary' : 'ghost'}`, html: icon('voronoi', 16) + ' Voronoi', onclick: () => upd(() => { fx.voronoi = !fx.voronoi; }) }),
        h('button', { class: `btn sm ${fx.highlights.length ? 'primary' : 'ghost'}`, html: icon('spot', 16) + T(' Hiq theksimet', ' Clear highlights'), onclick: () => upd(() => { fx.highlights = []; }) }),
      ),
      h('p', { class: 'muted small' }, T('Theksimet (prozhektori) vendosen te tabela 2D: zgjidh lojtarin → "Thekso".', 'Highlights (spotlight) are set on the 2D board: select a player → "Highlight".')));
  };

  const scalePanel = () => {
    pop.dataset.kind = 'scale';
    const r = h('input', { type: 'range', min: 0.8, max: 2.2, step: 0.05, value: settings.scale3d }) as HTMLInputElement;
    const lbl = h('b', {}, `${Math.round(settings.scale3d * 100)}%`);
    r.oninput = () => { lbl.textContent = `${Math.round(Number(r.value) * 100)}%`; };
    r.onchange = () => { settings.scale3d = Number(r.value); app.saveSettings(); buildObjects(); place(0); };
    return h('div', { class: 'scale3d' }, h('div', { class: 'row' }, h('span', {}, T('Madhësia e lojtarëve', 'Player size')), lbl), r,
      h('p', { class: 'muted small' }, T('100% = madhësia reale. Më i madh = më i lehtë për t\'u parë nga larg.', '100% = real size. Bigger is easier to see from far away.')));
  };

  const settings3D = () => {
    closePop();
    const body = h('div', { class: 's3d' });
    const prevHost = h('div', { class: 's3d-prev' });
    const pr = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    pr.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); pr.setSize(240, 330); pr.outputColorSpace = THREE.SRGBColorSpace;
    prevHost.append(pr.domElement);
    const ps = new THREE.Scene();
    ps.add(new THREE.HemisphereLight('#ffffff', '#445566', 1.6));
    const dl = new THREE.DirectionalLight('#ffffff', 1.8); dl.position.set(3, 4, 4); ps.add(dl);
    const pc = new THREE.PerspectiveCamera(30, 240 / 330, 0.1, 50); pc.position.set(4.6, 1.3, 0); pc.lookAt(0, 1.05, 0);
    const bodies: Settings['body3d'][] = ['man', 'woman', 'kid'];
    let bi = bodies.indexOf(settings.body3d);
    let model: Human | null = null;
    const home = project.teams.home;
    const rebuild = () => {
      if (model) ps.remove(model.g);
      model = makeHuman({ shirt: home.primary, shorts: home.shorts, socks: home.socks, number: '10', numberColor: home.numberColor, secondary: home.secondary, stripes: home.pattern === 'stripes' }, bodies[bi], 0, 1);
      model.g.rotation.y = Math.PI * 0.75;
      ps.add(model.g);
      nameLbl.textContent = [T('Burrë', 'Man'), T('Grua', 'Woman'), T('Fëmijë', 'Child')][bi];
    };
    const nameLbl = h('b', {});
    let praf = 0, pt = performance.now();
    const ploop = () => {
      praf = requestAnimationFrame(ploop);
      const now = performance.now(); const dt = (now - pt) / 1000; pt = now;
      if (model) { model.g.rotation.y += dt * 0.6; poseHuman(model, 0, dt, false); }
      pr.render(ps, pc);
    };
    const chk = (label: string, key: 'animateGK' | 'skinMix') => { const c = h('input', { type: 'checkbox', checked: settings[key] }) as HTMLInputElement; c.onchange = () => { settings[key] = c.checked; }; return h('label', { class: 'check' }, c, label); };
    body.append(
      h('div', { class: 's3d-left' }, h('div', { class: 's3d-nav' },
        iconBtn('prev', T('Para', 'Previous'), () => { bi = (bi + bodies.length - 1) % bodies.length; rebuild(); }), nameLbl,
        iconBtn('next', T('Pas', 'Next'), () => { bi = (bi + 1) % bodies.length; rebuild(); })), prevHost),
      h('div', { class: 's3d-right' },
        field(T('Modeli i lojtarit', 'Player model'), seg(bodies.map((b, i) => ({ id: b, label: [T('Burrë', 'Man'), T('Grua', 'Woman'), T('Fëmijë', 'Child')][i] })), bodies[bi], v => { bi = bodies.indexOf(v); rebuild(); })),
        h('p', { class: 'muted small' }, T('Ngjyrat e uniformave merren nga Ekipet (fanella, pantallonat, çorapet) dhe nga ngjyra e çdo lojtari.', 'Kit colours come from Teams (shirt, shorts, socks) and each player\'s own colour.')),
        chk(T('Ngjyra të ndryshme lëkure dhe flokësh', 'Varied skin and hair colours'), 'skinMix'),
        chk(T('Anima portierin (pozicion gatishmërie)', 'Animate goalkeeper (ready stance)'), 'animateGK'),
        field(T('Cilësia e grafikës', 'Graphics quality'), seg([{ id: 'high', label: T('E lartë', 'High') }, { id: 'low', label: T('E ulët (telefona të vjetër)', 'Low (older phones)') }], settings.quality3d, v => { settings.quality3d = v; })),
      ),
    );
    rebuild(); ploop();
    modal(T('Cilësimet 3D', '3D settings'), body, [
      { label: T('Anulo', 'Cancel') },
      { label: 'OK', kind: 'primary', onClick: () => { settings.body3d = bodies[bi]; app.saveSettings(); buildObjects(); place(0); } },
    ], { wide: true, onClose: () => { cancelAnimationFrame(praf); pr.dispose(); } });
  };

  const help = () => {
    const item = (ic: string, t: string, d2: string) => h('div', { class: 'help-item' }, h('div', { class: 'help-ic', html: icon(ic, 34) }), h('b', {}, t), h('small', { class: 'muted' }, d2));
    modal(T('Si përdoret 3D', 'How to use 3D'), h('div', { class: 'help-grid' },
      item('plus', T('Zmadho', 'Zoom'), T('Rrota e mausit · dy gishta (pinch)', 'Mouse wheel · two-finger pinch')),
      item('rotate', T('Rrotullo', 'Rotate'), T('Klik majtas + tërhiq · një gisht', 'Left click + drag · one finger')),
      item('select', T('Lëviz', 'Pan'), T('Klik djathtas + tërhiq · shigjetat e tastierës · dy gishta', 'Right click + drag · arrow keys · two fingers')),
      item('person', T('Ndiq lojtarin', 'Follow'), T('Klik dyfish mbi lojtar (klik dyfish në fushë për ta ndaluar)', 'Double-click a player (double-click the pitch to stop)')),
      item('play', T('Animacioni', 'Animation'), T('Space ose butoni Luaj', 'Space or the Play button')),
      item('camera', T('Kamera', 'Camera'), T('9 kënde të gatshme + pamja taktike', '9 preset angles + tactical view')),
    ), [{ label: 'OK', kind: 'primary' }], { wide: true });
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
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 10_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      recording = null; root.classList.remove('recording'); drawBottom();
      const blob = new Blob(chunks, { type: mime.split(';')[0] });
      const n = await saveBlob(blob, `${fileBase(board.name)}_3D.${ext}`, 'Video');
      if (n) toast(T('Videoja 3D u ruajt.', '3D video saved.'), 'ok');
    };
    recording = { rec, chunks, ext };
    root.classList.add('recording');
    step = 0; anim = null;
    rec.start(250);
    drawBottom();
    setTimeout(() => startPlay(), 700);
  };

  // ---------- loop ----------
  const ro = new ResizeObserver(() => {
    const r = host.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    renderer.domElement.style.width = r.width + 'px'; renderer.domElement.style.height = r.height + 'px';
    camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix();
  });
  ro.observe(host);
  buildObjects();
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
      const kk = Math.floor(el / dur);
      if (kk >= steps - 1) {
        playing = false; anim = null; step = steps - 1; drawBottom();
        if (recording) endHold = now + 1200;
      } else {
        step = kk; anim = { k: kk, t: (el - kk * dur) / dur };
        bottom.querySelectorAll('.step-chip').forEach((c, i) => c.classList.toggle('on', i === kk));
      }
    }
    if (recording && endHold && now > endHold) { endHold = 0; recording.rec.stop(); }
    const wantTex = anim ? anim.k : step;
    if (wantTex !== texStep) { drawPitchTexture(wantTex); texStep = wantTex; }
    if (camAnim) {
      camAnim.t = Math.min(1, camAnim.t + dt * 1.6);
      const e = camAnim.t < 0.5 ? 4 * camAnim.t ** 3 : 1 - Math.pow(-2 * camAnim.t + 2, 3) / 2;
      camera.position.lerpVectors(camAnim.from, camAnim.to, e);
      controls.target.lerpVectors(camAnim.tFrom, camAnim.tTo, e);
      if (camAnim.t >= 1) camAnim = null;
    }
    place(dt);
    if (follow) {
      const p = follow.node.position;
      const hd = follow.human ? follow.human.g.rotation.y : 0;
      const want = new THREE.Vector3(p.x - Math.cos(hd) * 9, 4.5 * Math.max(1, settings.scale3d * 0.8), p.z + Math.sin(hd) * 9);
      camera.position.lerp(want, Math.min(1, dt * 2.5));
      controls.target.lerp(new THREE.Vector3(p.x + Math.cos(hd) * 6, 1, p.z - Math.sin(hd) * 6), Math.min(1, dt * 3));
    }
    controls.update();
    renderer.render(scene, camera);
  };
  loop();
}
