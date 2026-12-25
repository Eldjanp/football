import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as BGU from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { App } from './app';
import type { Board, ItemObj, LineObj, MovableObj, PlayerObj, Settings } from './types';
import { fieldDims, viewRect, samplePath, polyLength, voronoiCells, connectorPairs, dist, pointAt } from './geometry';
import type { Pt } from './types';
import { posAt, posBetween, stepCount, defaultEffects, ballOwner, ballPlan, ballPosBetween, kickEase, KICK_T } from './store';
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

/** Lighten (+) / darken (−) a hex colour. */
const shade = (c: string, k: number) => { const col = new THREE.Color(c); return k < 0 ? '#' + col.multiplyScalar(1 + k).getHexString() : '#' + col.lerp(new THREE.Color('#ffffff'), k).getHexString(); };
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
  g: THREE.Group; hips: THREE.Object3D; spine: THREE.Object3D; head: THREE.Object3D;
  thighL: THREE.Object3D; thighR: THREE.Object3D; kneeL: THREE.Object3D; kneeR: THREE.Object3D;
  armL: THREE.Object3D; armR: THREE.Object3D; elbowL: THREE.Object3D; elbowR: THREE.Object3D;
  phase: number; kick: number; gk: boolean; baseY: number; idle: number; footR: number;
}

interface Kit { shirt: string; shorts: string; socks: string; number: string | null; numberColor: string; gloves?: string; bib?: string; secondary?: string; stripes?: boolean; }

function lathe(points: [number, number][], m: THREE.Material, seg = 18) {
  // three.js expects the profile bottom → top for outward-facing surfaces
  if (points[0][1] > points[points.length - 1][1]) points = points.slice().reverse();
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), seg), m);
  mesh.castShadow = true;
  return mesh;
}
const sphere = (r: number, m: THREE.Material, ws = 14, hs = 10) => { const s = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), m); s.castShadow = true; return s; };
/** Tapered limb hanging down (-Y) from its joint. */
function limb(len: number, m: THREE.Material, profile: [number, number][], cap = true) {
  const g = new THREE.Group();
  const pts = profile.map(([r, f]) => [r, -f * len] as [number, number]);
  g.add(lathe([[0, pts[0][1]], ...pts, [0, -len]], m, 16));
  if (cap) g.add(sphere(pts[0][0], m, 16, 12));
  else (g.children[0] as THREE.Mesh).material = m; // open top is tucked inside the previous segment
  return g;
}
const cloth = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0 });

/** Head as one deformed sphere (faces +X): jaw taper, chin, nose, brow, eye sockets, cheekbones. */
function sculptHead(woman: boolean, seed: number) {
  const g = new THREE.SphereGeometry(0.1, 48, 36);
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), n = new THREE.Vector3();
  const bump = (d2: number, w: number) => Math.exp(-d2 / (w * w));
  const jawW = woman ? 0.78 : 0.84 + (seed % 3) * 0.03;
  for (let i = 0; i < p.count; i++) {
    n.fromBufferAttribute(p, i).normalize();
    v.set(n.x * 1.06, n.y * 1.18, n.z * 0.86).multiplyScalar(0.1);
    // lower face narrower and pushed slightly forward (jaw + chin)
    if (n.y < 0.1) {
      const k = Math.min(1, (0.1 - n.y) / 1.0);
      v.z *= 1 - (1 - jawW) * k * 1.6;
      v.x *= 1 - 0.18 * k * Math.max(0, -n.x);
      if (n.x > 0) v.x += 0.012 * k * n.x;
    }
    // flatter face front, back of the skull rounder
    if (n.x > 0.55) v.x -= 0.006 * (n.x - 0.55) / 0.45;
    const fz = n.z, fy = n.y;
    if (n.x > 0.6) {
      v.x += 0.024 * bump(fz * fz + (fy + 0.08) * (fy + 0.08) * 0.35, 0.075) * Math.max(0, n.x - 0.6) / 0.4;         // nose
      v.x += 0.006 * bump((fy - 0.33) * (fy - 0.33), 0.08) * (1 - Math.min(1, Math.abs(fz) * 1.4));                // brow ridge
      v.x -= 0.009 * bump((fy - 0.2) * (fy - 0.2) + (Math.abs(fz) - 0.34) ** 2, 0.1);                              // eye sockets
      v.x += 0.005 * bump((fy - 0.02) * (fy - 0.02) + (Math.abs(fz) - 0.5) ** 2, 0.12);                            // cheekbones
      v.x += 0.006 * bump((fy + 0.62) ** 2 + fz * fz, 0.14);                                                       // chin
      v.x += 0.003 * bump((fy + 0.42) ** 2 + fz * fz * 0.5, 0.06);                                                // lips area
    }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** A skeleton joint with the bone's segment (tip, in local space) and thickness used for skin weights. */
function joint(name: string, tip: [number, number, number], r: number) {
  const b = new THREE.Bone(); b.name = name; b.userData.tip = new THREE.Vector3(...tip); b.userData.r = r; return b;
}
/** Mark meshes to be merged into the continuous skinned body, bound to these candidate bones. */
function skinTo(o: THREE.Object3D, ...bones: THREE.Bone[]) { o.traverse(x => { if ((x as THREE.Mesh).isMesh) x.userData.skin = bones; }); return o; }

/**
 * Bake every tagged mesh into one SkinnedMesh per material, with smooth weights between neighbouring bones
 * (distance to each bone segment, normalised by the bone thickness). Joints bend like real limbs instead of
 * separate rigid parts.
 */
function bakeSkin(g: THREE.Group) {
  g.updateMatrixWorld(true);
  const bones: THREE.Bone[] = [];
  g.traverse(o => { if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone); });
  const segs = new Map<THREE.Bone, { a: THREE.Vector3; b: THREE.Vector3; r: number }>();
  for (const bn of bones) segs.set(bn, { a: bn.getWorldPosition(new THREE.Vector3()), b: bn.localToWorld((bn.userData.tip as THREE.Vector3).clone()), r: bn.userData.r });
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const remove: THREE.Mesh[] = [];
  const v = new THREE.Vector3(), ab = new THREE.Vector3(), av = new THREE.Vector3();
  const segDist = (sg: { a: THREE.Vector3; b: THREE.Vector3 }) => {
    ab.subVectors(sg.b, sg.a); av.subVectors(v, sg.a);
    const t = Math.max(0, Math.min(1, av.dot(ab) / Math.max(1e-6, ab.lengthSq())));
    return av.sub(ab.multiplyScalar(t)).length();
  };
  g.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.userData.skin) return;
    const cand = m.userData.skin as THREE.Bone[];
    let geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
    if (!geo.index) geo = BGU.mergeVertices(geo);
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const si = new Uint16Array(pos.count * 4), sw = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const ws = cand.map(bn => { const sg = segs.get(bn)!; const d = segDist(sg) / sg.r; return { i: bones.indexOf(bn), w: 1 / (Math.pow(d, 6) + 1e-4) }; })
        .sort((x, y) => y.w - x.w).slice(0, 4);
      const tot = ws.reduce((t, x) => t + x.w, 0);
      ws.forEach((x, j) => { si[i * 4 + j] = x.i; sw[i * 4 + j] = x.w / tot; });
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    const mt = m.material as THREE.Material;
    if (!byMat.has(mt)) byMat.set(mt, []);
    byMat.get(mt)!.push(geo);
    remove.push(m);
  });
  remove.forEach(m => m.parent?.remove(m));
  const skeleton = new THREE.Skeleton(bones);
  for (const [mt, list] of byMat) {
    const merged = BGU.mergeGeometries(list, false);
    if (!merged) continue;
    const sm = new THREE.SkinnedMesh(merged, mt);
    sm.castShadow = true; sm.frustumCulled = false;
    g.add(sm);
    sm.bind(skeleton, new THREE.Matrix4());
  }
}

/** Articulated, skinned footballer (faces +X). body: man / woman / kid. */
export function makeHuman(kit: Kit, body: Settings['body3d'], skinIdx: number, scale: number, gk = false): Human {
  const g = new THREE.Group();
  const skin = new THREE.MeshPhysicalMaterial({ color: SKINS[skinIdx % SKINS.length], roughness: 0.55, metalness: 0, sheen: 0.25, sheenRoughness: 0.8, sheenColor: new THREE.Color('#ffb59a') });
  const hairC = HAIRS[(skinIdx * 7 + 3) % HAIRS.length];
  const hairM = mat(hairC, 0.95);
  const shirt = cloth(kit.shirt), shorts = cloth(kit.shorts), socks = cloth(kit.socks);
  const armM = gk ? shirt : skin;
  const bootC = ['#111111', '#f8fafc', '#1d4ed8', '#f97316', '#111111', '#e11d48'][skinIdx % 6];
  const boot = new THREE.MeshStandardMaterial({ color: bootC, roughness: 0.3, metalness: 0.1 });
  const sole = mat(bootC === '#111111' ? '#f8fafc' : '#111111', 0.6);
  const woman = body === 'woman';
  const sh = woman ? 0.17 : 0.195; // shoulder joint distance from the centre (before torso depth scale)

  const hips = joint('hips', [0, 0.08, 0], 0.15); hips.position.y = 0.95; g.add(hips);
  const spine = joint('spine', [0, 0.52, 0], 0.17); spine.position.y = 0.07; hips.add(spine);
  const head = joint('head', [0.02, 0.2, 0], 0.09); head.position.y = 0.66; spine.add(head);

  // ---- pelvis / shorts
  const pelvis = lathe([[0, -0.16], [0.12, -0.16], woman ? [0.158, -0.08] : [0.15, -0.08], [0.148, 0.0], [0.13, 0.09], [0, 0.1]], shorts);
  pelvis.scale.z = 1.3; hips.add(pelvis);

  const legs = [-1, 1].map(side => {
    const thigh = joint(side < 0 ? 'thighL' : 'thighR', [0, -0.44, 0], 0.085); thigh.position.set(0, -0.07, side * 0.093); hips.add(thigh);
    const knee = joint(side < 0 ? 'kneeL' : 'kneeR', [0, -0.43, 0], 0.06); knee.position.y = -0.44; thigh.add(knee);
    const sl = lathe([[0, 0.04], [0.112, 0.04], [0.116, -0.06], [0.112, -0.19], [0, -0.19]], shorts, 18); thigh.add(sl);
    const th = limb(0.5, skin, [[0.094, 0], [0.098, 0.13], [0.087, 0.4], [0.066, 0.72], [0.056, 0.88], [0.05, 1]]); thigh.add(th);
    const shin = limb(0.43, socks, [[0.045, -0.12], [0.06, -0.08], [0.062, -0.04], [0.06, 0.04], [0.071, 0.22], [0.065, 0.42], [0.047, 0.72], [0.039, 1]], false); knee.add(shin);
    const ankle = sphere(0.04, socks); ankle.position.y = -0.43; knee.add(ankle);
    // boot (rigid with the lower leg)
    const bootM = new THREE.Mesh(new THREE.SphereGeometry(0.06, 18, 12), boot);
    bootM.scale.set(2.1, 0.78, 0.95); bootM.position.set(0.055, -0.47, 0); bootM.castShadow = true; knee.add(bootM);
    const heel = sphere(0.045, boot); heel.position.set(-0.02, -0.455, 0); knee.add(heel);
    const so = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.014, 0.09), sole); so.position.set(0.05, -0.508, 0); knee.add(so);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.1), mat(bootC === '#f8fafc' ? '#111111' : '#f8fafc', 0.4)); stripe.position.set(0.02, -0.465, 0); stripe.rotation.z = 0.5; knee.add(stripe);
    skinTo(sl, thigh, hips); skinTo(th, thigh, knee, hips); skinTo(shin, knee, thigh); skinTo(ankle, knee);
    return { thigh, knee };
  });
  skinTo(pelvis, hips, legs[0].thigh, legs[1].thigh, spine);

  // ---- torso
  const torso = lathe(woman
    ? [[0.155, -0.05], [0.158, 0.02], [0.148, 0.1], [0.163, 0.2], [0.178, 0.3], [0.17, 0.4], [0.14, 0.47], [0.08, 0.51], [0, 0.52]]
    : [[0.158, -0.05], [0.16, 0.02], [0.152, 0.1], [0.172, 0.2], [0.2, 0.31], [0.205, 0.39], [0.175, 0.46], [0.1, 0.51], [0, 0.525]], shirt, 28);
  torso.scale.z = 1.3; spine.add(torso);
  const traps = new THREE.Mesh(new THREE.CapsuleGeometry(0.066, sh * 2.6 - 0.16, 6, 14), shirt);
  traps.rotation.x = Math.PI / 2; traps.scale.set(0.95, 1, 0.72); traps.position.y = 0.44; spine.add(traps);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.13, 14), skin); neck.position.y = 0.56; spine.add(neck);
  skinTo(torso, spine, hips); skinTo(traps, spine); skinTo(neck, spine, head);
  if (kit.stripes && kit.secondary) {
    for (const z of [-0.12, 0, 0.12]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.405, 0.44, 0.05), cloth(kit.secondary)); st.position.set(0, 0.22, z * 1.3); st.castShadow = true; spine.add(st); }
  }
  if (kit.bib) { const bib = lathe([[0, 0.04], [0.18, 0.04], [0.205, 0.3], [0.2, 0.42], [0, 0.42]], cloth(kit.bib), 20); bib.scale.z = 1.36; bib.scale.x = 1.04; spine.add(bib); }
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.014, 6, 16), cloth(kit.secondary || kit.shirt)); collar.rotation.x = Math.PI / 2; collar.position.y = 0.515; spine.add(collar);
  if (kit.number) {
    const back = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshBasicMaterial({ map: numberTexture(kit.number, kit.numberColor), transparent: true }));
    back.position.set(-0.203, 0.28, 0); back.rotation.y = -Math.PI / 2; spine.add(back);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.09), new THREE.MeshBasicMaterial({ map: numberTexture(kit.number, kit.numberColor), transparent: true }));
    front.position.set(0.203, 0.35, 0.08); front.rotation.y = Math.PI / 2; spine.add(front);
  }

  // ---- head (rigid)
  // one sculpted surface for the whole face: forehead, eye sockets, nose, cheekbones, jaw and chin
  const skull = new THREE.Mesh(sculptHead(woman, skinIdx), skin); skull.castShadow = true; head.add(skull);
  for (const z of [-1, 1]) {
    const ear = sphere(0.024, skin, 10, 8); ear.scale.set(0.55, 1.25, 0.42); ear.position.set(-0.01, -0.005, z * 0.083); head.add(ear);
    const eye = sphere(0.0105, new THREE.MeshStandardMaterial({ color: '#f4efe9', roughness: 0.25 }), 12, 8); eye.scale.set(0.55, 0.62, 1.15); eye.position.set(0.083, 0.022, z * 0.035); head.add(eye);
    const iris = sphere(0.0062, new THREE.MeshStandardMaterial({ color: '#3b2a1e', roughness: 0.1 }), 10, 8); iris.scale.set(0.5, 1, 1); iris.position.set(0.0885, 0.022, z * 0.034); head.add(iris);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0112, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.42), skin); lid.scale.set(0.62, 0.7, 1.2); lid.position.set(0.083, 0.023, z * 0.035); head.add(lid);
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.004, 0.026, 3, 6), hairM); brow.rotation.x = Math.PI / 2; brow.rotation.y = z * 0.18; brow.position.set(0.09, 0.04, z * 0.035); head.add(brow);
  }
  const lips = sphere(0.016, mat(shade(SKINS[skinIdx % SKINS.length], -0.22), 0.5), 12, 8); lips.scale.set(0.3, 0.24, 1.2); lips.position.set(0.094, -0.05, 0); head.add(lips);
  const style = woman ? 9 : skinIdx % 5;
  if (style === 4) { const cap = new THREE.Mesh(new THREE.SphereGeometry(0.103, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), mat(hairC, 1)); cap.position.set(-0.01, 0.012, 0); cap.scale.set(1.04, 1.12, 0.9); cap.rotation.z = 0.32; head.add(cap); }
  else {
    const vol = style === 2 ? 1.12 : style === 3 ? 1.22 : 1.06;
    const hg = new THREE.SphereGeometry(0.105, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const hp = hg.attributes.position as THREE.BufferAttribute, hv = new THREE.Vector3();
    for (let i = 0; i < hp.count; i++) {
      hv.fromBufferAttribute(hp, i);
      const n = Math.sin(hv.x * 160 + skinIdx) * Math.sin(hv.z * 150) * 0.0035 + Math.sin(hv.y * 210 + hv.z * 90) * 0.002; // strands / texture
      hv.multiplyScalar(1 + n / 0.105); hp.setXYZ(i, hv.x, hv.y, hv.z);
    }
    hg.computeVertexNormals();
    const cap = new THREE.Mesh(hg, hairM);
    cap.position.set(-0.014, 0.02, 0); cap.scale.set(1.06 * vol, 1.1 * (style === 3 ? 1.18 : 1), 0.92 * vol); cap.rotation.z = 0.52; cap.castShadow = true; head.add(cap);
    if (style === 9) { const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), hairM); fringe.scale.set(0.6, 0.45, 1.4); fringe.position.set(0.06, 0.085, 0.01); head.add(fringe); }
  }
  if (woman) { const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.17, 4, 8), hairM); tail.position.set(-0.13, -0.08, 0); tail.rotation.z = -0.3; tail.castShadow = true; head.add(tail); }

  // ---- arms
  const arms = [-1, 1].map(side => {
    const shoulder = joint(side < 0 ? 'armL' : 'armR', [0, -0.28, 0], 0.055); shoulder.position.set(0, 0.44, side * sh * 1.3); spine.add(shoulder);
    const elbow = joint(side < 0 ? 'elbowL' : 'elbowR', [0, -0.26, 0], 0.042); elbow.position.y = -0.28; shoulder.add(elbow);
    const ball = sphere(0.052, shirt, 16, 12); ball.position.y = -0.015; shoulder.add(ball);
    const sleeve = lathe([[0, -0.01], [0.05, -0.01], [0.061, -0.06], [0.062, -0.12], [0.06, -0.17], [0, -0.17]], shirt, 16); shoulder.add(sleeve);
    const upper = limb(0.31, armM, [[0.028, -0.05], [0.05, 0.03], [0.058, 0.27], [0.05, 0.63], [0.043, 0.88], [0.04, 1]], false); shoulder.add(upper);
    const fore = limb(0.25, armM, [[0.03, -0.25], [0.04, -0.1], [0.044, 0.05], [0.048, 0.25], [0.038, 0.75], [0.031, 1]], false); elbow.add(fore);
    const hand = sphere(gk ? 0.06 : 0.043, gk ? mat(kit.gloves || '#f8fafc', 0.6) : skin, 12, 8);
    hand.position.y = -0.29; hand.scale.set(0.85, 1.25, gk ? 0.7 : 0.6); elbow.add(hand);
    skinTo(ball, shoulder, spine); skinTo(sleeve, shoulder, spine); skinTo(upper, shoulder, elbow); skinTo(fore, elbow, shoulder);
    return { shoulder, elbow };
  });

  bakeSkin(g);
  const s = scale * (body === 'kid' ? 0.72 : woman ? 0.93 : 1);
  g.scale.setScalar(s);
  if (body === 'kid') head.scale.setScalar(1.15);
  return { g, hips, spine, head, thighL: legs[0].thigh, thighR: legs[1].thigh, kneeL: legs[0].knee, kneeR: legs[1].knee, armL: arms[0].shoulder, armR: arms[1].shoulder, elbowL: arms[0].elbow, elbowR: arms[1].elbow, phase: Math.random() * Math.PI * 2, kick: -1, gk, baseY: 0.95, idle: Math.random() * 10, footR: 0 };
}

/** Run / jog / idle / goalkeeper / kick pose. speed in m/s (real-world, unscaled). */
export function poseHuman(p: Human, speed: number, dt: number, animateGK: boolean) {
  const run = Math.min(1, speed / 7);
  const moving = run > 0.03;
  // the legs cycle exactly as fast as the body travels (no foot sliding): one cycle = two steps
  const size = p.g.scale.x || 1;
  const strideLen = (1.25 + 1.35 * run) * size; // metres per full cycle at this body size
  p.phase += moving ? (speed * dt / strideLen) * Math.PI * 2 : 0;
  p.idle += dt;
  const ph = p.phase;
  const ready = p.gk && animateGK && !moving;
  // reset side rotations
  p.thighL.rotation.x = p.thighR.rotation.x = 0;
  p.armL.rotation.x = 0.1; p.armR.rotation.x = -0.1;
  p.spine.rotation.y = 0; p.hips.rotation.y = 0; p.head.rotation.y = 0; p.head.rotation.z = 0; p.spine.rotation.x = 0;
  if (moving) {
    const sw = Math.sin(ph);
    const amp = 0.3 + 0.7 * run;
    // legs: forward swing with knee lift, rear leg kicks up behind
    p.thighL.rotation.z = sw * 0.75 * amp + 0.08 * run;
    p.thighR.rotation.z = -sw * 0.75 * amp + 0.08 * run;
    const kneeL = Math.max(0, Math.sin(ph + Math.PI * 0.55)), kneeR = Math.max(0, Math.sin(ph + Math.PI * 1.55));
    p.kneeL.rotation.z = -(0.12 + (0.5 + 1.2 * run) * kneeL * amp);
    p.kneeR.rotation.z = -(0.12 + (0.5 + 1.2 * run) * kneeR * amp);
    // arms swing opposite to the legs, elbows bent ~90°
    p.armL.rotation.z = -sw * 0.7 * amp; p.armR.rotation.z = sw * 0.7 * amp;
    p.armL.rotation.x = 0.16; p.armR.rotation.x = -0.16;
    p.elbowL.rotation.z = 0.9 + 0.5 * run + Math.max(0, -sw) * 0.25;
    p.elbowR.rotation.z = 0.9 + 0.5 * run + Math.max(0, sw) * 0.25;
    // torso: forward lean, counter-rotation of shoulders vs hips, head stays steady
    p.spine.rotation.z = -0.06 - 0.2 * run;
    p.spine.rotation.y = sw * 0.13 * amp;
    p.hips.rotation.y = -sw * 0.1 * amp;
    p.head.rotation.y = -p.spine.rotation.y * 0.8;
    p.head.rotation.z = 0.1 * run;
    // vertical bounce twice per stride, lower centre of gravity at speed
    p.hips.position.y = p.baseY - 0.03 * run + Math.abs(Math.cos(ph)) * 0.045 * amp;
  } else if (ready) {
    const b = Math.sin(p.idle * 4) * 0.012;
    p.thighL.rotation.z = p.thighR.rotation.z = 0.55; p.kneeL.rotation.z = p.kneeR.rotation.z = -0.95;
    p.thighL.rotation.x = 0.22; p.thighR.rotation.x = -0.22;
    p.armL.rotation.z = p.armR.rotation.z = 0.75; p.armL.rotation.x = 0.5; p.armR.rotation.x = -0.5;
    p.elbowL.rotation.z = p.elbowR.rotation.z = 0.55;
    p.spine.rotation.z = -0.38;
    p.head.rotation.z = 0.3;
    p.hips.position.y = p.baseY - 0.17 + b;
  } else {
    // relaxed stance: weight shift and breathing, never frozen
    const br = Math.sin(p.idle * 1.6) * 0.015, sway = Math.sin(p.idle * 0.5) * 0.03;
    p.thighL.rotation.z = 0.05; p.thighR.rotation.z = -0.03; p.thighL.rotation.x = 0.06 + sway; p.thighR.rotation.x = -0.06 + sway;
    p.kneeL.rotation.z = -0.1; p.kneeR.rotation.z = -0.05;
    p.armL.rotation.z = 0.05 + br; p.armR.rotation.z = -0.02 - br; p.armL.rotation.x = 0.14; p.armR.rotation.x = -0.14;
    p.elbowL.rotation.z = p.elbowR.rotation.z = 0.25;
    p.spine.rotation.z = -0.03 + br * 0.3; p.spine.rotation.x = -sway * 0.5;
    p.head.rotation.y = Math.sin(p.idle * 0.37) * 0.25;
    p.hips.position.y = p.baseY - 0.008;
  }
  if (p.kick >= 0) {
    // kicking leg: back-swing, then strike through the ball; arms open for balance
    const k = p.kick;
    const ang = k < 0.45 ? -0.85 * (k / 0.45) : -0.85 + 2.2 * Math.min(1, (k - 0.45) / 0.55);
    p.thighR.rotation.z = ang; p.kneeR.rotation.z = k < 0.55 ? -1.4 : -1.4 + 1.2 * Math.min(1, (k - 0.55) / 0.3);
    p.thighL.rotation.z = 0.1; p.kneeL.rotation.z = -0.25;
    p.armL.rotation.x = 0.7; p.armR.rotation.x = -0.4; p.armL.rotation.z = 0.3;
    p.spine.rotation.z = -0.12; p.spine.rotation.y = 0.15;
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
        const hh = (it.variant === 'small' ? 0.2 : it.variant === 'giant' ? 0.55 : 0.38) * V;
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
      else if (it.variant === 'line') add(new THREE.Mesh(new THREE.BoxGeometry(0.8 * V, 0.012, 0.08 * V), mat(c))).position.y = 0.006;
      else if (it.variant === 'cross') { for (const r of [Math.PI / 4, -Math.PI / 4]) { const m = add(new THREE.Mesh(new THREE.BoxGeometry(0.3 * V, 0.012, 0.08 * V), mat(c))); m.position.y = 0.006; m.rotation.y = r; } }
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
      const hh = ({ low: 0.15, mid: 0.3, high: 0.5, arc: 0.35, mini: 0.15 } as any)[it.variant] * k * (it.variant === 'mini' ? 1 : 1.4);
      const w = (it.variant === 'mini' ? 0.4 : 0.55) * V;
      if (it.variant === 'arc') { add(new THREE.Mesh(new THREE.TorusGeometry(w / 2, 0.02 * V, 8, 24, Math.PI), mat(c))); break; }
      for (const z of [-w / 2, w / 2]) add(new THREE.Mesh(new THREE.BoxGeometry(0.03, hh, 0.03), mat(c))).position.set(0, hh / 2, z);
      const bar = add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, w), mat(c))); bar.position.y = hh;
      for (const z of [-w / 2, w / 2]) add(new THREE.Mesh(new THREE.BoxGeometry(0.25 * k, 0.02, 0.03), mat(c))).position.set(0, 0.01, z);
      g.rotation.y = Math.PI / 2;
      const wrap = new THREE.Group(); wrap.add(g); return wrap;
    }
    case 'goal': {
      const [gw, gh, gd] = ({ full: [7.32, 2.44, 2], mini: [3, 1, 1], popup: [1.8, 1.1, 1.1], target: [7.32, 2.44, 2], medium: [5, 2, 1.5], futsal: [3, 2, 1] } as any)[it.variant] || [3, 1, 1];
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
      if (it.variant === 'wall') {
        const w = 1.6 * k, hh = 0.45 * k;
        const m = add(new THREE.Mesh(new THREE.BoxGeometry(0.12, hh, w), mat(c, 0.6))); m.position.y = hh / 2; m.rotation.z = 0.15;
        add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, w), mat('#1f2937'))).position.set(0.12, 0.02, 0);
        break;
      }
      if (it.variant === 'round') {
        const r = 0.55 * k;
        const ring = add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 8, 32), mat(c))); ring.rotation.y = Math.PI / 2; ring.rotation.z = 0.35; ring.position.y = r + 0.1;
        const net = new THREE.Mesh(new THREE.CircleGeometry(r, 24), new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, side: THREE.DoubleSide, wireframe: true }));
        net.rotation.copy(ring.rotation); net.rotation.y = Math.PI / 2; net.position.copy(ring.position); g.add(net);
        for (const z of [-0.4, 0.4]) add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, r * 1.6, 8), mat('#1f2937'))).position.set(0.25, r * 0.6, z * k);
        break;
      }
      const w = 1.4 * k, hh = 1 * k;
      const frame = new THREE.Group();
      const bar = (len: number, x: number, y: number, rz: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 8), mat(c)); m.position.set(x, y, 0); m.rotation.z = rz; m.castShadow = true; frame.add(m); };
      bar(hh, 0, hh / 2, 0);
      const net = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, side: THREE.DoubleSide, wireframe: true }));
      net.position.y = hh / 2; net.rotation.y = Math.PI / 2; frame.add(net);
      frame.rotation.z = -0.3; frame.position.y = 0.05; g.add(frame);
      break;
    }
    case 'gate': {
      const w = 1.6 * k;
      if (it.variant === 'cones') {
        for (const z of [-w / 2, w / 2]) { const hh = 0.35 * V; add(new THREE.Mesh(new THREE.ConeGeometry(0.1 * V, hh, 20), mat(c, 0.5))).position.set(0, hh / 2, z); }
        break;
      }
      const hh = 1.5 * k;
      for (const z of [-w / 2, w / 2]) {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.1 * k, 0.13 * k, 0.05, 16), mat('#111'))).position.set(0, 0.025, z);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.02 * k, 0.02 * k, hh, 8), mat(c))).position.set(0, hh / 2, z);
      }
      if (it.variant === 'arch') { const a = add(new THREE.Mesh(new THREE.TorusGeometry(w / 2, 0.025 * k, 8, 24, Math.PI), mat(c))); a.rotation.y = Math.PI / 2; a.position.y = hh * 0.6; }
      else { const bar = add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, w, 6), mat('#ffffff'))); bar.rotation.x = Math.PI / 2; bar.position.y = hh * 0.65; }
      break;
    }
    case 'fitness': {
      switch (it.variant) {
        case 'parachute': { const m = add(new THREE.Mesh(new THREE.SphereGeometry(0.6 * k, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.8 }))); m.scale.y = 0.35; m.position.y = 0.05; break; }
        case 'band': { const m = add(new THREE.Mesh(new THREE.TorusGeometry(0.4 * k, 0.025, 8, 28), mat(c))); m.rotation.x = Math.PI / 2; m.scale.y = 0.45; m.position.y = 0.03; break; }
        case 'sled': {
          add(new THREE.Mesh(new THREE.BoxGeometry(0.9 * k, 0.05, 0.6 * k), mat(c, 0.4))).position.y = 0.05;
          const post = add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.4 * k, 8), mat('#9ca3af'))); post.position.set(0, 0.25 * k, 0);
          for (const y of [0.1, 0.16]) add(new THREE.Mesh(new THREE.CylinderGeometry(0.22 * k, 0.22 * k, 0.05, 20), mat('#111827'))).position.y = y * k + 0.05;
          break;
        }
        case 'box': add(new THREE.Mesh(new THREE.BoxGeometry(0.6 * k, 0.45 * k, 0.5 * k), mat(c, 0.7))).position.y = 0.225 * k; break;
        case 'balance': { add(new THREE.Mesh(new THREE.CylinderGeometry(0.3 * k, 0.3 * k, 0.03, 24), mat('#1f2937'))).position.y = 0.015; const m = add(new THREE.Mesh(new THREE.SphereGeometry(0.3 * k, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(c, 0.5))); m.scale.y = 0.5; m.position.y = 0.03; break; }
        default: { const m = add(new THREE.Mesh(new THREE.TorusGeometry(0.45 * k, 0.012, 6, 32, Math.PI * 1.3), mat(c))); m.rotation.x = Math.PI / 2; m.position.y = 0.02; }
      }
      break;
    }
    case 'org': {
      switch (it.variant) {
        case 'bench': {
          add(new THREE.Mesh(new THREE.BoxGeometry(2 * k, 0.05, 0.4), mat(c, 0.6))).position.y = 0.45;
          add(new THREE.Mesh(new THREE.BoxGeometry(2 * k, 0.4, 0.05), mat(c, 0.6))).position.set(0, 0.7, -0.2);
          for (const x of [-0.9, 0.9]) add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.45, 0.4), mat('#4b5563'))).position.set(x * k, 0.225, 0);
          break;
        }
        case 'board': {
          for (const s2 of [-1, 1]) { const l = add(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.4, 6), mat('#4b5563'))); l.position.set(0, 0.68, s2 * 0.25); l.rotation.x = s2 * 0.2; }
          const pnl = add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.7 * k, 0.9 * k), mat(c, 0.3))); pnl.position.y = 1.15; pnl.rotation.z = 0.1;
          break;
        }
        case 'water': {
          add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.35), mat('#374151'))).position.y = 0.06;
          for (let i = 0; i < 6; i++) add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.24, 10), mat(c, 0.2))).position.set(-0.16 + (i % 3) * 0.16, 0.2, i < 3 ? -0.08 : 0.08);
          break;
        }
        case 'tape': {
          for (let i = 0; i < 8; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.25 * k, 0.008, 0.06), mat(i % 2 ? '#ffffff' : c))).position.set(-0.875 * k + i * 0.25 * k, 0.004, 0);
          break;
        }
        case 'bibs': {
          for (let i = 0; i < 4; i++) { const m = add(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.025, 0.35), mat(c, 0.9))); m.position.y = 0.013 + i * 0.025; m.rotation.y = i * 0.3; }
          break;
        }
        default: {
          add(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.25), mat(c, 0.6))).position.y = 0.15;
          for (const [w, h2] of [[0.06, 0.18], [0.18, 0.06]]) add(new THREE.Mesh(new THREE.BoxGeometry(w, h2, 0.01), mat('#ffffff'))).position.set(0, 0.15, 0.13);
        }
      }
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
  renderer.shadowMap.type = THREE.PCFShadowMap;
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
    const hideMoves = board.type === 'animated' && !settings.showMoveLines;
    const bb = { ...fieldBoard, drawings: board.drawings.filter(x => x.kind !== 'line' || (!hideMoves && fade > 0.05) || (x.kind === 'line' && x.step < 0)) };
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
  const objOf = (o: PlayerObj | null): Obj3 | null => (o ? objs.find(x => x.o.id === o.id) || null : null);
  const ownerAt = (ballO: MovableObj, k: number): Obj3 | null => objOf(ballOwner(board, ballO, k));
  interface Plan3 { kicker: Obj3 | null; receiver: Obj3 | null; mode: 'still' | 'carry' | 'kick' | 'free'; line: LineObj | null; from: THREE.Vector3 | null; a: Pt; b: Pt }
  let plans = new Map<string, Plan3>();
  let planK = -1;
  const makePlans = (k: number) => {
    plans = new Map();
    for (const ob of objs) {
      if (!ob.ball) continue;
      const pl = ballPlan(board, ob.o, k);
      plans.set(ob.o.id, { kicker: objOf(pl.kicker), receiver: objOf(pl.receiver), mode: pl.mode, line: pl.line, from: null, a: pl.a, b: pl.b });
    }
  };
  const footPoint = (p: Obj3, out: THREE.Vector3, r: number, extra = 0) => {
    const h = p.human!.g.rotation.y;
    const reach = 0.3 * settings.scale3d * (settings.body3d === 'kid' ? 0.75 : 1) + r + extra;
    out.set(p.node.position.x + Math.cos(h) * reach, 0, p.node.position.z - Math.sin(h) * reach);
    return out;
  };

  const tmpQ = new THREE.Quaternion(), axis = new THREE.Vector3(), tv = new THREE.Vector3(), tv2 = new THREE.Vector3();
  let clock = 0;
  const place = (dt: number) => {
    clock += dt;
    if (anim && anim.k !== planK) { planK = anim.k; makePlans(anim.k); }
    if (!anim) planK = -1;
    const kickerIds = new Map<string, Pt>(); // kicker id -> 2D target (to face it)
    if (anim) for (const pl of plans.values()) if (pl.mode === 'kick' && pl.kicker && anim.t < KICK_T + 0.08) kickerIds.set(pl.kicker.o.id, pl.b);
    const ballObj = objs.find(b => b.ball);

    // ---- people and equipment
    for (const ob of objs) {
      if (ob.ball) continue;
      const p = anim ? posBetween(board, ob.o, anim.k, anim.t, settings.easing) : posAt(board, ob.o, step);
      const x = p.x - L / 2, z = p.y - W / 2;
      const first = isNaN(ob.last.x);
      const dx = first ? 0 : x - ob.last.x, dz = first ? 0 : z - ob.last.z;
      const moved = Math.hypot(dx, dz);
      const speed = dt > 0 ? moved / dt : 0;
      ob.node.position.set(x, 0, z);
      ob.last.set(x, 0, z);
      if (!ob.human) continue;
      const tgt = kickerIds.get(ob.o.id);
      if (tgt) ob.heading = Math.atan2(-(tgt.y - W / 2 - z), tgt.x - L / 2 - x); // line up the pass
      else if (speed > 0.35) ob.heading = Math.atan2(-dz, dx);
      else if (ob.o.kind === 'player' && speed < 0.15 && ballObj) {
        // standing: turn to watch the ball
        ob.heading = Math.atan2(-(ballObj.node.position.z - z), ballObj.node.position.x - x);
      }
      const cur = ob.human.g.rotation.y;
      let diff = ob.heading - cur; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
      ob.human.g.rotation.y = cur + diff * Math.min(1, dt * (tgt ? 12 : 7) || 1);
      // kick: back-swing during the run-up, foot meets the ball at t = KICK_T
      ob.human.kick = tgt && anim ? Math.min(1, (anim.t / KICK_T) * 0.78) : (ob.human.kick >= 0 && ob.human.kick < 1 ? Math.min(1, ob.human.kick + dt * 3) : -1);
      if (ob.human.kick >= 1) ob.human.kick = -1;
      poseHuman(ob.human, speed, dt, settings.animateGK);
    }

    // ---- ball: always at a player's feet, leaves the foot when it is struck
    for (const ob of objs) {
      if (!ob.ball) continue;
      const r = ob.ball.r;
      let y = 0;
      const pos = tv;
      if (anim) {
        const pl = plans.get(ob.o.id)!;
        const t = anim.t;
        if (pl.mode === 'kick') {
          if (t < KICK_T) {
            if (pl.kicker) footPoint(pl.kicker, pos, r); else pos.set(pl.a.x - L / 2, 0, pl.a.y - W / 2);
            pl.from = null;
          } else {
            if (!pl.from) pl.from = (pl.kicker ? footPoint(pl.kicker, new THREE.Vector3(), r) : new THREE.Vector3(pl.a.x - L / 2, 0, pl.a.y - W / 2));
            const sN = (t - KICK_T) / (1 - KICK_T);
            const e = kickEase(sN); // fast off the foot, slows down
            // target: the receiver's feet (he keeps moving), otherwise the planned end point (e.g. into the goal)
            if (pl.receiver) {
              const rp = pl.receiver.node.position;
              const ang = Math.atan2(-(pl.from.z - rp.z), pl.from.x - rp.x); // receiver meets the ball on the side it comes from
              tv2.set(rp.x + Math.cos(ang) * (0.3 * settings.scale3d + r), 0, rp.z - Math.sin(ang) * (0.3 * settings.scale3d + r));
            } else tv2.set(pl.b.x - L / 2, 0, pl.b.y - W / 2);
            pos.lerpVectors(pl.from, tv2, e);
            // follow the shape of a curved pass line
            if (pl.line && pl.line.path !== 'straight') {
              const poly = samplePath(pl.line);
              const pt = pointAt(poly, e), s0 = poly[0], s1 = poly[poly.length - 1];
              pos.x += pt.x - (s0.x + (s1.x - s0.x) * e); pos.z += pt.y - (s0.y + (s1.y - s0.y) * e);
            }
            y = Math.sin(Math.PI * sN) * loft(ob.o, anim.k);
          }
        } else {
          const carrier = pl.mode === 'carry' ? pl.kicker || pl.receiver : null;
          if (carrier) {
            // dribbling: small touches in front of the carrier
            const moving = dist(pl.a, pl.b) > 0.3;
            footPoint(carrier, pos, r, moving ? 0.25 + 0.3 * Math.abs(Math.sin(clock * 4.2)) : 0);
          } else {
            const p = ballPosBetween(board, ob.o, anim.k, t, settings.easing);
            pos.set(p.x - L / 2, 0, p.y - W / 2);
          }
        }
      } else {
        const own = ownerAt(ob.o, step);
        if (own) footPoint(own, pos, r);
        else { const p = posAt(board, ob.o, step); pos.set(p.x - L / 2, 0, p.y - W / 2); }
      }
      const first = isNaN(ob.last.x);
      const dx = first ? 0 : pos.x - ob.last.x, dz = first ? 0 : pos.z - ob.last.z;
      const moved = Math.hypot(dx, dz);
      ob.node.position.set(pos.x, y, pos.z);
      ob.last.set(pos.x, y, pos.z);
      if (moved > 1e-4 && y < 0.05) {
        // roll around its own centre, perpendicular to the direction of travel
        axis.set(dz, 0, -dx).normalize();
        tmpQ.setFromAxisAngle(axis, moved / r);
        ob.ball.mesh.quaternion.premultiply(tmpQ);
      } else if (moved > 1e-4) {
        // in the air: backspin-free slow rotation
        axis.set(dz, 0, -dx).normalize();
        tmpQ.setFromAxisAngle(axis, moved / r * 0.35);
        ob.ball.mesh.quaternion.premultiply(tmpQ);
      }
    }
    updateEffects();
  };

  // ---------- camera ----------
  let camAnim: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; t: number } | null = null;
  const k = L / 105;
  // focus on the part of the pitch the exercise uses (half / third views)
  const bvr = viewRect(board.field);
  const fcx = board.field.view && board.field.view !== 'full' ? Math.max(-L / 2, Math.min(L / 2, bvr.x + bvr.w / 2 - L / 2)) : 0;
  const fz = board.field.view === 'third' ? 0.7 : board.field.view === 'half' ? 0.85 : 1;
  const presetPos = (p: CamId): [THREE.Vector3, THREE.Vector3] => {
    switch (p) {
      case 'tactical': return [new THREE.Vector3(fcx, 62 * k * fz, 52 * k * fz), new THREE.Vector3(fcx, 0, 3 * k)];
      case 'top': return [new THREE.Vector3(0, 118 * k, 0.1), new THREE.Vector3(0, 0, 0)];
      case 'goalL': return [new THREE.Vector3(-L / 2 - (big ? 7 : 10 * k), big ? 7 : 6 * k, 0), new THREE.Vector3(L * 0.08, 0, 0)];
      case 'goalR': return [new THREE.Vector3(L / 2 + (big ? 7 : 10 * k), big ? 7 : 6 * k, 0), new THREE.Vector3(-L * 0.08, 0, 0)];
      case 'nearL': return [new THREE.Vector3(-L / 2 - 4 * k, 24 * k, W / 2 + 20 * k), new THREE.Vector3(-L * 0.1, 0, 0)];
      case 'nearR': return [new THREE.Vector3(L / 2 + 4 * k, 24 * k, W / 2 + 20 * k), new THREE.Vector3(L * 0.1, 0, 0)];
      case 'farL': return [new THREE.Vector3(-L / 2 - 4 * k, 30 * k, -W / 2 - 20 * k), new THREE.Vector3(-L * 0.1, 0, 0)];
      case 'farR': return [new THREE.Vector3(L / 2 + 4 * k, 30 * k, -W / 2 - 20 * k), new THREE.Vector3(L * 0.1, 0, 0)];
      case 'far': return [new THREE.Vector3(0, 30 * k, -W / 2 - 24 * k), new THREE.Vector3(0, 0, -2 * k)];
      default: return big ? [new THREE.Vector3(fcx, 27 * fz, W / 2 + 21 * fz - (1 - fz) * 8), new THREE.Vector3(fcx, 0, 3)] : [new THREE.Vector3(fcx, 30 * k * fz, W / 2 + 40 * k * fz), new THREE.Vector3(fcx, 0, 2 * k)];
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
