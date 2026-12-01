/* StudySpace 3D mascots on the page.
   Renders StudyBuddy and LifeBuddy into small canvas hosts for Home cards,
   buddy chat headers, the Study Games lobby and the Accessories fitting room.
   The mascots are deliberately non-interactive outside the fitting room: no tap
   reactions, no speech bubbles, no orbit controls. They breathe, blink and sway
   on their own, and sleep on the Life Tracker schedule with a locked sleeping
   state that never briefly wakes when views or tabs change. */
import * as THREE from './vendor/three.module.js';
import { createStudyBuddy, createLifeBuddy, animateMascot } from './mascotmodels.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function sleepNow() {
  try { if (typeof window.sleepTime === 'function') return !!window.sleepTime(); } catch (e) {}
  const h = new Date().getHours();
  return h >= 22 || h < 5;
}

/* Soft "z z" glyph for the sleeping state: two rounded strokes with a faint
   offset shadow, drawn once and reused by every sleeping mascot. */
let zTex = null;
function zTexture() {
  if (zTex) return zTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.lineCap = g.lineJoin = 'round';
  const zed = (off, col, lw) => {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(34 + off, 38 + off);
    g.lineTo(92 + off, 38 + off);
    g.lineTo(36 + off, 92 + off);
    g.lineTo(94 + off, 92 + off);
    g.stroke();
  };
  zed(4, 'rgba(60,80,84,.22)', 20);
  zed(0, '#7a9094', 16);
  zTex = new THREE.CanvasTexture(c);
  zTex.colorSpace = THREE.SRGBColorSpace;
  return zTex;
}

/* Peaceful closed eyes: one soft arc per eye (a calm ⌒ lid) instead of a
   squashed eyeball, with a tiny outer lash flick. The group sits just in front
   of the face and behind StudyBuddy's glasses, so both buddies read the same. */
function makeClosedEyes(face) {
  const mat = new THREE.MeshBasicMaterial({ color: 0x463a3e });
  const geo = new THREE.TorusGeometry(0.118, 0.021, 8, 24, Math.PI);
  const lashGeo = new THREE.SphereGeometry(0.017, 8, 8);
  const g = new THREE.Group();
  [-1, 1].forEach((side) => {
    const arc = new THREE.Mesh(geo, mat);
    arc.position.set(side * 0.25, 0.055, 0.935);
    arc.scale.set(1, 0.8, 0.7);
    arc.rotation.x = -0.05;
    g.add(arc);
    const lash = new THREE.Mesh(lashGeo, mat);
    lash.position.set(side * 0.362, 0.078, 0.928);
    lash.scale.set(1.5, 0.7, 0.6);
    g.add(lash);
  });
  g.name = 'closedEyes';
  g.visible = false;
  face.add(g);
  return g;
}

/* =====================================================================
   Sleeping hammock (from the supplied hammock-buddy asset)
   A boat-shaped woven cloth with piping, twisted ropes, wrapped bands and
   cream knobs. Everything is built once per view in plain asset units, then
   scaled into mascot space; per frame only one group rotation changes, so the
   compositor/GPU re-composes a matrix and nothing is rebuilt or repainted.
   ===================================================================== */
const HMK = { L: 1.25, W: 1.18, D: 0.62, H: 0.33, NU: 56, NV: 22, SCALE: 0.9 };
/* the asset puts the buddy's centre at y=.15 and rocks it about y=0 */
HMK.PIVOT = -0.15 * HMK.SCALE;
/* The buddy is lifted by this much so its belly rests just above the cloth:
   the pocket is deeper than the body, so nothing can poke through the fabric. */
HMK.SEAT = 0.11;
/* one full swing every 3.4 s, exactly like the asset */
const HMK_W = TAU / 3.4;

function buildHammock() {
  const phys = (o) => new THREE.MeshPhysicalMaterial(Object.assign({
    roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.9
  }, o));
  const { L, W, D, H, NU, NV } = HMK;

  const root = new THREE.Group();
  root.position.y = HMK.PIVOT;
  root.rotation.order = 'XYZ';
  const art = new THREE.Group();
  art.scale.setScalar(HMK.SCALE);
  root.add(art);

  const wAt = (u) => W * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), 2.4))) + 0.05;
  const cloth = (u, v) => new THREE.Vector3(
    u * L,
    -D * (1 - u * u) + H * v * v * Math.sqrt(Math.max(0, 1 - u * u)) +
      0.018 * Math.sin(7 * u + 3 * v) * (1 - Math.abs(u)),
    v * wAt(u)
  );

  const P = [], Ix = [];
  for (let i = 0; i <= NU; i++) {
    for (let j = 0; j <= NV; j++) {
      const p = cloth(-1 + 2 * i / NU, -1 + 2 * j / NV);
      P.push(p.x, p.y, p.z);
    }
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j, b = a + 1, c = a + NV + 1, d = c + 1;
      Ix.push(a, c, b, b, c, d);
    }
  }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  cg.setIndex(Ix);
  cg.computeVertexNormals();
  art.add(new THREE.Mesh(cg, phys({
    color: 0xf7ead3, roughness: 0.6, clearcoat: 0.15, sheen: 0.8,
    sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.6,
    side: THREE.DoubleSide, envMapIntensity: 0.55
  })));

  const pipeMat = phys({ color: 0xead6b4, roughness: 0.55, clearcoat: 0.2 });
  for (const v of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 48; i++) pts.push(cloth(-0.985 + 1.97 * i / 48, v));
    art.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, 0.038, 8), pipeMat));
  }

  const ropeMat = phys({ color: 0xc9a074, roughness: 0.6, clearcoat: 0.1 });
  const bandMat = phys({ color: 0x9a6b3c, roughness: 0.6, clearcoat: 0.1 });
  const knobMat = phys({ color: 0xf6ecd8 });
  const UP = new THREE.Vector3(0, 1, 0);
  for (const s of [-1, 1]) {
    /* Short ropes keep the hammock close to the buddy's hips, so the frame can
       stay tight instead of pulling the camera back for empty rope. */
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * L, 0, 0),
      new THREE.Vector3(s * (L + 0.06), 0.11, 0),
      new THREE.Vector3(s * (L + 0.13), 0.22, 0),
      new THREE.Vector3(s * (L + 0.17), 0.3, 0)
    ]);
    art.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.03, 8), ropeMat));
    for (const t of [0.55, 0.72, 0.88]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.032, 12), bandMat);
      band.position.copy(curve.getPoint(t));
      band.quaternion.setFromUnitVectors(UP, curve.getTangent(t));
      art.add(band);
    }
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 18), knobMat);
    knob.position.set(s * (L + 0.2), 0.35, 0);
    art.add(knob);
  }

  root.userData.swing = true;
  return root;
}

/* Free the GPU buffers of a mascot or hammock tree. */
function disposeTree(root) {
  if (!root) return;
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      if (Array.isArray(o.material)) o.material.forEach((x) => x.dispose());
      else o.material.dispose();
    }
  });
}

const CALM = (() => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
})();

class MascotView {
  constructor(host, opts) {
    this.host = host;
    this.opts = opts || {};
    this.kind = this.opts.kind === 'life' ? 'life' : 'study';
    this.mode = this.opts.mode || 'idle';
    this.free = !!this.opts.free;
    this.view = this.opts.view || this.kind;
    this.t = 0;
    this.animT = 0;
    this.last = 0;
    this.yaw = this.free ? 0.18 : (this.opts.yaw != null ? this.opts.yaw : 0.16);
    this.yawTarget = this.yaw;
    this.pitch = 0;
    this.pitchTarget = 0;
    this.drag = null;
    this.auto = 0;
    this.visible = true;
    this.sleeping = this.mode === 'sleep' && sleepNow();
    this.models = {};
    this.zzz = [];
    this.alive = true;
    this.frames = 0;
    this.hmk = null;
    this.swingX = 0;
    this.swingZ = 0;
    this.swingOn = false;
    this.slow = 0;
    this.lowRate = false;

    this.build();
    this.resize();
    this.bind();

    this.io = null;
    try {
      this.io = new IntersectionObserver((entries) => {
        for (const e of entries) this.visible = e.isIntersecting;
      }, { rootMargin: '60px' });
      this.io.observe(host);
    } catch (e) { this.visible = true; }

    this.ro = null;
    try {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(host);
    } catch (e) {}

    this.loop = (now) => this.frame(now);
    this.raf = requestAnimationFrame(this.loop);
  }

  build() {
    const host = this.host;
    /* The little idle cards are decorative: skip MSAA and cap the backing store
       so two mascots on Home cost a fraction of a full-quality canvas. The
       interactive fitting room and portraits keep full quality. */
    const light = this.mode === 'idle' || this.mode === 'sleep';
    const renderer = new THREE.WebGLRenderer({ antialias: !light, alpha: true, powerPreference: 'low-power' });
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.domElement.className = 'b3d-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    this.scene = scene;
    scene.add(new THREE.HemisphereLight(0xffffff, 0xe7d3d8, 1.35));
    const key = new THREE.DirectionalLight(0xfff4e4, 2.1); key.position.set(2.4, 4.2, 5.2); scene.add(key);
    const rim = new THREE.DirectionalLight(0xffc2dd, 0.9); rim.position.set(-3.2, 2.4, -3.4); scene.add(rim);

    this.camera = new THREE.PerspectiveCamera(31, 1, 0.1, 40);
    if (this.mode === 'fitting') {
      /* a little further back so the whole buddy sits inside the stage */
      this.camera.position.set(0, 0.34, 6.6);
    } else {
      this.camera.position.set(0, 0.28, 5.2);
    }
    this.camera.lookAt(0, -0.02, 0);

    this.pivot = new THREE.Group();
    scene.add(this.pivot);

    /* Models are built on demand by ensureModel(), so a Home card showing one
       buddy pays for one mascot instead of building both and hiding one. */

    /* floating zZz — only visible while asleep */
    const tex = zTexture();
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      sp.scale.setScalar(0.3 + i * 0.06);
      sp.visible = false;
      this.pivot.add(sp);
      this.zzz.push(sp);
    }

    this.applyView(true);
    if (this.mode === 'sleep' && this.sleeping) this.setSleepVisual(true);
  }

  applyView(instant) {
    const duo = this.view === 'duo';
    const s = duo ? 0.66 : 0.82;
    if (!this.layout) this.layout = {};
    ['study', 'life'].forEach((k) => {
      const show = k === 'study' ? this.view !== 'life' : this.view !== 'study';
      /* target pose for this view; the render loop eases the rig towards it so
         StudyBuddy / LifeBuddy / Duo swap in place without rebuilding models */
      const L = this.layout[k] = {
        x: duo ? (k === 'study' ? -0.82 : 0.82) : 0,
        y: duo ? -0.12 : 0,
        z: duo ? 0.15 : 0,
        s,
        ry: duo ? (k === 'study' ? 0.2 : -0.2) : 0
      };
      const m = this.models[k];
      if (!show) { if (m) m.visible = false; return; }
      const model = m || this.ensureModel(k);
      if (instant) {
        model.visible = true;
        model.position.set(L.x, L.y, L.z);
        model.rotation.y = L.ry;
        model.scale.setScalar(L.s);
      } else if (!model.visible) {
        /* a newly shown buddy grows into place instead of popping */
        model.visible = true;
        model.position.set(L.x, L.y, L.z);
        model.rotation.y = L.ry;
        model.scale.setScalar(L.s * 0.6);
      }
    });
    if (this.pivot) this.pivot.rotation.y = this.yaw;
    this.resize();
  }

  /* Ease the rigs towards the current view's target pose. */
  tweenLayout(dt) {
    if (!this.layout) return;
    const k = Math.min(1, dt * 9);
    Object.keys(this.models).forEach((key) => {
      const m = this.models[key], L = this.layout[key];
      if (!L || !m.visible) return;
      m.position.x += (L.x - m.position.x) * k;
      m.position.y += (L.y - m.position.y) * k;
      m.position.z += (L.z - m.position.z) * k;
      m.rotation.y += (L.ry - m.rotation.y) * k;
      m.scale.setScalar(m.scale.x + (L.s - m.scale.x) * k);
    });
  }

  setView(v) {
    this.view = v === 'life' || v === 'duo' ? v : 'study';
    /* face the room again after a spin; otherwise the duo lines up edge-on */
    this.yawTarget = 0.2;
    this.yaw = 0.2;
    this.pitchTarget = 0;
    this.pitch = 0;
    this.auto = 0;
    this.applyView(true);
  }

  setMode(mode) {
    this.mode = mode || 'idle';
    if (this.mode === 'sleep') {
      this.sleeping = true;
      this.setSleepVisual(true);
    } else {
      this.sleeping = false;
      this.setSleepVisual(false);
    }
  }

  setSleepVisual(on) {
    /* The hammock lives in the same 3D scene as the buddy, so both rock from
       one shared rotation: the cloth, ropes and buddy can never drift apart. */
    if (this.host) this.host.classList.toggle('asleep', !!on);
    const hmk = on ? this.ensureHammock() : this.hmk;
    if (hmk) hmk.visible = !!on;
    this.swingOn = !!on;
    if (!on) {
      this.swingX = 0;
      this.swingZ = 0;
      this.slow = 0;
      this.lowRate = false;
      if (this.hmk) this.hmk.rotation.set(0, 0, 0);
    }
    Object.keys(this.models).forEach((k) => this.paintSleep(this.models[k], on));
    if (!on) this.zzz.forEach((sp) => { sp.visible = false; sp.material.opacity = 0; });
    /* sleeping needs a wider frame so the whole hammock fits the card */
    if (!this.free) this.resize();
  }

  ensureHammock() {
    if (this.hmk) return this.hmk;
    const hmk = buildHammock();
    hmk.visible = false;
    this.pivot.add(hmk);
    this.hmk = hmk;
    return hmk;
  }

  /* Build a mascot the first time a view asks for it. Geometry and materials
     are created once per view and reused for every render. */
  ensureModel(kind) {
    if (this.models[kind]) return this.models[kind];
    const m = kind === 'life' ? createLifeBuddy() : createStudyBuddy();
    const u = m.userData;
    u.kind = kind;
    u.anim = 'idle';
    u.w = { idle: 1, run: 0, celebrate: 0 };
    u.spin = 0;
    u.hb0 = [u.leftHand.position.clone(), u.rightHand.position.clone()];
    u.eyes = [u.face.getObjectByName('leftEye'), u.face.getObjectByName('rightEye')].filter(Boolean);
    u.smile = u.face.getObjectByName('smile');
    u.closed = makeClosedEyes(u.face);
    u.sleepEyes = false;
    m.visible = false;
    this.pivot.add(m);
    this.models[kind] = m;
    if (this.sleeping) this.paintSleep(m, true);
    return m;
  }

  paintSleep(m, on) {
    const u = m.userData;
    if (u.eyes) u.eyes.forEach((e) => { e.visible = !on; });
    if (u.closed) {
      u.closed.visible = !!on;
      if (!on) u.closed.scale.set(1, 1, 1);
    }
    u.sleepEyes = !!on;
    /* a hammock hangs: no contact shadow underneath it */
    if (u.shadow) u.shadow.visible = !on;
    if (!on) {
      u.bodyGroup.position.y = 0;
      u.bodyGroup.rotation.set(0, 0, 0);
      u.bodyGroup.scale.set(1, 1, 1);
      /* drop any leftover rock so the awake pose starts dead level */
      m.rotation.x = 0;
      m.rotation.z = 0;
    }
  }

  bind() {
    if (!this.free) return;
    const el = this.host;
    el.classList.add('b3d-drag');
    const down = (e) => {
      this.drag = { x: e.clientX, y: e.clientY, yaw: this.yawTarget, pitch: this.pitchTarget };
      this.auto = 0;
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    };
    const move = (e) => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      this.yawTarget = this.drag.yaw + dx * 0.011;
      this.pitchTarget = clamp(this.drag.pitch + dy * 0.004, -0.3, 0.3);
      this.auto = 0;
    };
    const up = () => { this.drag = null; this.auto = performance.now(); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', (e) => { if (this.drag && e.buttons === 0) up(); });
    this.cleanupDrag = () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }

  resize() {
    if (!this.renderer || !this.host) return;
    const w = Math.max(24, this.host.clientWidth || 80);
    const h = Math.max(24, this.host.clientHeight || 80);
    const dpr = Math.min(this.mode === 'fitting' || this.mode === 'portrait' ? 2 : 1.6, window.devicePixelRatio || 1);
    /* only touch the drawing buffer when something actually changed — calling
       setSize every switch reallocates the canvas and stutters the room */
    if (this._dpr !== dpr) { this.renderer.setPixelRatio(dpr); this._dpr = dpr; }
    if (this._w !== w || this._h !== h) {
      this.renderer.setSize(w, h, false);
      this._w = w; this._h = h;
    }
    const aspect = w / h;
    this.camera.aspect = aspect;
    const duo = this.view === 'duo';
    /* the hammock is wider than a standing buddy, so sleeping cards pull back
       just enough to hold the ropes and knobs without shrinking the buddy */
    const tan = Math.tan((this.camera.fov * Math.PI / 180) / 2);
    /* The sleeping hammock needs a little more room than a standing buddy, but
       only a little: the ropes are short, so it fills the card at nearly the
       same scale as waking up instead of looking shrunk. */
    const needW = duo ? 3.4 : this.swingOn ? 2.95 : 2.45;
    const needH = this.swingOn ? 2.42 : 2.55;
    const dist = Math.max(
      4.7,
      (needW / 2) / (tan * aspect) * 1.04,
      (needH / 2) / tan * 1.04
    );
    /* Sleeping looks in from above, like the hammock asset: a level camera
       would see the buddy spilling over the near rim instead of tucked in. */
    const tilt = this.swingOn ? 0.26 : 0;
    this.camera.position.set(0, 0.26 + dist * tilt, dist);
    this.camera.lookAt(0, this.swingOn ? -0.18 : -0.04, 0);
    this.camera.updateProjectionMatrix();
  }

  frame(now) {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0, (now - (this.last || now)) / 1000));
    this.last = now;

    /* Idle mascots breathe slowly, so 20fps looks identical to 60 and leaves
       the main thread free. Sleeping ones move even less and run at ~15fps.
       Nothing runs off-screen, in a hidden tab, or while a fitting room is
       open. */
    if (!this.free) {
      if (fittingViews > 0) return;
      this.frames++;
      /* A sleeping buddy rides a hammock, and a 3.4 s rock needs every frame it
         can get; the scene is tiny and only one matrix changes. If this device
         cannot draw it in half a frame, halve the rate instead of dragging the
         whole app to 30fps: the rock still reads smooth, nothing judders. */
      if (this.mode === 'idle' && !this.swingOn && this.frames % 3) return;
      /* Watch the real frame interval: if this GPU is missing 60fps with the
         hammock on screen, halve this canvas's rate instead of letting every
         frame overrun. The latch resets on wake, so a better device never
         inherits it. */
      if (this.swingOn) {
        this.slow = dt > 0.024 ? this.slow + 1 : Math.max(0, this.slow - 0.25);
        if (this.slow > 12) { this.lowRate = true; this.slow = 0; }
        if (this.lowRate && this.frames % 2) return;
      }
    }
    if (!this.visible || document.hidden) return;
    this.t += dt;
    this.render(dt);
  }

  render(dt) {
    const duo = this.view === 'duo';
    const list = Object.keys(this.models).map((k) => this.models[k]).filter((m) => m.visible);

    if (this.free) {
      if (!this.drag) {
        const idleFor = performance.now() - (this.auto || 0);
        if (idleFor > 2600) this.yawTarget += dt * 0.22;
      }
      /* damped inertia: 0.12 per 60Hz frame, frame-rate independent */
      const damp = 1 - Math.pow(1 - 0.12, dt * 60);
      this.yaw += (this.yawTarget - this.yaw) * damp;
      this.pitch += (this.pitchTarget - this.pitch) * damp;
      this.pivot.rotation.y = this.yaw;
      this.pivot.rotation.x = this.pitch * 0.45;
      this.pitch = clamp(this.pitch, -0.3, 0.3);
    }

    this.tweenLayout(dt);

    if (this.sleeping) {
      this.animT += dt;
      /* Time-based sines: no loop seam, no velocity snap, and the phase is
         frozen (not reset) whenever the host pauses, so waking never jumps. */
      const amp = CALM ? 0.45 : 1;
      const w = HMK_W, t = this.animT;
      this.swingX = amp * (0.2 * Math.sin(w * t) + 0.02 * Math.sin(2 * w * t + 0.6));
      this.swingZ = amp * 0.022 * Math.sin(w * t * 0.5);
      if (this.hmk) this.hmk.rotation.set(this.swingX, 0, this.swingZ);
      list.forEach((m) => this.applySleep(m, this.animT, dt));
      this.floatZ(dt);
    } else {
      const speed = this.mode === 'portrait' ? 1.35 : 1;
      this.animT += dt * speed;
      if (this.mode === 'portrait') {
        /* happy bounce facing the player, never spinning the face away */
        this.pivot.rotation.y = 0.26 + Math.sin(this.t * 0.85) * 0.34;
      }
      list.forEach((m) => {
        if (m.userData.anim !== 'idle') m.userData.anim = 'idle';
        animateMascot(m, this.animT, duo ? (m === this.models.study ? 0 : 1.7) : 0, dt);
        m.userData.sleepEyes = false;
        if (m.userData.closed && m.userData.closed.visible) this.paintSleep(m, false);
      });
      this.zzz.forEach((sp) => { sp.visible = false; });
    }

    this.renderer.render(this.scene, this.camera);
  }

  applySleep(m, t, dt) {
    const u = m.userData;
    if (!u.hb0) u.hb0 = [u.leftHand.position.clone(), u.rightHand.position.clone()];
    /* Rock the buddy on the same arc as the hammock: rotate its root about the
       suspension point instead of nudging it, so cloth and character stay
       locked together through the whole swing. */
    const a = this.swingX, zr = this.swingZ;
    const cy = HMK.PIVOT;
    const L = (this.layout && this.layout[u.kind]) || { y: 0, z: 0 };
    const dy = L.y - cy;
    m.position.y = cy + dy * Math.cos(a) - L.z * Math.sin(a) + HMK.SEAT;
    m.position.z = L.z * Math.cos(a) + dy * Math.sin(a);
    m.rotation.x = a;
    m.rotation.z = zr;
    const sy = 1 + 0.026 * Math.sin(t * 1.15);
    const sx = 1 / Math.sqrt(sy);
    u.bodyGroup.position.y = -0.08 + Math.sin(t * 1.05) * 0.022;
    /* a light lean back keeps the sleeping face clear of the near rim */
    u.bodyGroup.rotation.x = lerp(u.bodyGroup.rotation.x, 0.08, Math.min(1, dt * 5));
    u.bodyGroup.rotation.z = Math.sin(t * 0.48) * 0.022;
    u.bodyGroup.scale.set(sx, sy, sx);

    u.ears.forEach((e, i) => {
      const s = i ? 1 : -1;
      e.rotation.z = lerp(e.rotation.z, s * 0.34, Math.min(1, dt * 4));
    });
    /* the closed lids settle into a relaxed, slightly flatter arc */
    if (u.closed) {
      const k = Math.min(1, dt * 6);
      u.closed.scale.y += (0.94 + Math.sin(t * 0.9) * 0.02 - u.closed.scale.y) * k;
    }
    if (u.smile) u.smile.scale.set(1, 0.3, 1);
    /* Hands come off the sides and fold onto the belly, staying behind the
       hammock cloth so they never poke through it while it rocks. */
    [u.leftHand, u.rightHand].forEach((h, i) => {
      const b = u.hb0[i];
      h.position.x += (b.x * 0.30 - h.position.x) * Math.min(1, dt * 4);
      h.position.y += ((b.y - 0.16) - h.position.y) * Math.min(1, dt * 4);
      h.position.z += ((b.z + 0.16) - h.position.z) * Math.min(1, dt * 4);
    });
    if (u.sprout) {
      u.sprout.rotation.x = lerp(u.sprout.rotation.x, 0.36, Math.min(1, dt * 4));
      u.sprout.rotation.z = Math.sin(t * 0.9) * 0.05;
    }
    u.tails.forEach((tl) => { tl.rotation.z = tl.userData.rz + Math.sin(t * 1.2) * 0.06; });
    u.shadow.scale.setScalar(1); u.shadow.material.opacity = 0.22;
  }

  floatZ(dt) {
    const base = this.view === 'duo' ? 0.95 : 0.78;
    this.zzz.forEach((sp, i) => {
      sp.visible = true;
      const phase = (this.t * 0.4 + i * 0.32) % 1;
      sp.position.set((this.kind === 'life' ? 0.66 : 0.6) + phase * 0.2, base + phase * 0.62, 1.25);
      sp.scale.setScalar((0.3 + i * 0.05) * (0.85 + phase * 0.45));
      sp.material.opacity = Math.sin(phase * Math.PI) * 0.85;
    });
  }

  updateSleep() {
    if (this.mode !== 'idle' && this.mode !== 'sleep') return;
    const nowSleep = sleepNow();
    if (nowSleep && !this.sleeping) {
      this.mode = 'sleep';
      this.sleeping = true;
      this.setSleepVisual(true);
    } else if (!nowSleep && this.sleeping) {
      this.mode = 'idle';
      this.sleeping = false;
      this.setSleepVisual(false);
    }
  }

  dispose() {
    this.alive = false;
    if (this.mode === 'fitting' && !this._fitCounted) { this._fitCounted = true; fittingViews = Math.max(0, fittingViews - 1); }
    cancelAnimationFrame(this.raf);
    try { this.io && this.io.disconnect(); } catch (e) {}
    try { this.ro && this.ro.disconnect(); } catch (e) {}
    try { this.cleanupDrag && this.cleanupDrag(); } catch (e) {}
    this.models && Object.keys(this.models).forEach((k) => disposeTree(this.models[k]));
    disposeTree(this.hmk);
    this.hmk = null;
    if (this.renderer) {
      try { this.renderer.dispose(); this.renderer.forceContextLoss(); } catch (e) {}
      if (this.renderer.domElement && this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
      this.renderer = null;
    }
    this.host = null;
  }
}

/* ============ manager ============ */
const live = new Set();
const explicit = new WeakMap();
/* How many fitting rooms are currently mounted. Idle mascots stand down while
   one is open so the room renders at a steady frame rate. */
let fittingViews = 0;

function makeIdle(el) {
  if (el.__b3d) return el.__b3d;
  const kind = el.getAttribute('data-buddy3d') === 'life' ? 'life' : 'study';
  try {
    const iv = new MascotView(el, { kind: kind, mode: sleepNow() ? 'sleep' : 'idle' });
    el.__b3d = iv;
    live.add(iv);
    return iv;
  } catch (e) {
    /* no WebGL on this device: the soft placeholder stays */
    el.classList.add('b3d-flat');
    return null;
  }
}

function scan() {
  document.querySelectorAll('[data-buddy3d]:not([data-b3d-manual])').forEach((el) => {
    if (!el.__b3d) makeIdle(el);
  });
  for (const iv of Array.from(live)) {
    if (!iv.host || !document.contains(iv.host)) {
      live.delete(iv);
      iv.dispose();
    }
  }
}

function fitting(el, view) {
  if (!el) return null;
  let iv = explicit.get(el);
  if (!iv) {
    try {
      iv = new MascotView(el, { kind: 'study', free: true, mode: 'fitting', view: view || 'study', yaw: 0.2 });
      explicit.set(el, iv);
      el.__b3dView = iv;
      live.add(iv);
      fittingViews++;
      el.classList.add('is-3d');
    } catch (e) { el.classList.add('b3d-flat'); return null; }
  }
  iv.setView(view || 'study');
  return iv;
}

function portrait(el, kind, anim) {
  if (!el) return null;
  try {
    const iv = new MascotView(el, { kind: kind === 'life' ? 'life' : 'study', mode: anim === 'celebrate' ? 'portrait' : 'idle', yaw: 0.25 });
    el.__b3dPortrait = iv;
    live.add(iv);
    return iv;
  } catch (e) { return null; }
}

function disposeAll() {
  for (const iv of Array.from(live)) {
    live.delete(iv);
    try { iv.dispose(); } catch (e) {}
  }
}

function disposeEl(el) {
  if (!el) return;
  const iv = explicit.get(el) || el.__b3dPortrait || el.__b3d;
  if (iv) {
    live.delete(iv);
    try { iv.dispose(); } catch (e) {}
    if (el.__b3dView === iv) el.__b3dView = null;
    if (el.__b3dPortrait === iv) el.__b3dPortrait = null;
    if (el.__b3d === iv) el.__b3d = null;
  }
}

/* Keep the sleeping state authoritative across tabs and view switches. */
setInterval(() => { for (const iv of live) iv.updateSleep(); }, 12000);
document.addEventListener('visibilitychange', () => {
  for (const iv of live) iv.updateSleep();
});

let queued = false;
function refresh() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    scan();
  });
}

try {
  const view = document.getElementById('view');
  if (view) new MutationObserver(refresh).observe(view, { childList: true, subtree: true });
  new MutationObserver(refresh).observe(document.body, { childList: true });
} catch (e) {}

try {
  const oldRender = window.render;
  if (typeof oldRender === 'function') {
    window.render = function () {
      const out = oldRender.apply(this, arguments);
      refresh();
      return out;
    };
  }
} catch (e) {}

window.ssMascot = {
  refresh: refresh,
  fitting: fitting,
  portrait: portrait,
  disposeEl: disposeEl,
  disposeAll: disposeAll,
  state: function () {
    return Array.from(live).map((iv) => ({ kind: iv.kind, mode: iv.sleeping ? 'sleep' : iv.mode, view: iv.view, alive: iv.alive }));
  }
};

/* First paint: placeholders show immediately, models arrive with the module. */
refresh();
setTimeout(refresh, 400);

/* Buddy Run imports this to show the played buddy on the game-over card. */
export { portrait as mountPortrait };
