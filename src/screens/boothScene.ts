import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BOOK, CABINET, GROW, SHELF_Y, SIDES, TABLE, WALL3D, add, cabinetX, mul, place, wallShelf, type Placement, type V3 } from '../lib/booth3d';
import { coverCors, coverUrl, type CoverSize } from '../lib/cover';
import { drawLogo } from '../lib/logo';
import { isDark, onTheme } from '../lib/theme';
import { WALL, onShelf, parseSlot, type Slot, type Zone } from '../lib/slot';
import type { Book } from '../types';

export type View = 'all' | 'N' | 'F' | 'R' | 'W' | 'top';

/** The places the 3D booth shows: every zone but the stock boxes. */
type Shelf = Exclude<Zone, 'S'>;
const ZONE: Record<Shelf, string> = { N: '#0f7a70', F: '#2f5f9e', R: '#98641a', W: '#76558f' };
const FONT = "'Readex Pro Variable', sans-serif";
const CELL = { w: 128, h: 186 }, COLS = 12, ROWS = 8, PER = COLS * ROWS;
const vec = (v: V3) => new THREE.Vector3(...v);

interface Item { book: Book; zone: Shelf; at: Placement; page: number; i: number }
interface Page { ctx: CanvasRenderingContext2D; texture: THREE.CanvasTexture; bodies: THREE.InstancedMesh; first: number; dirty: boolean }

/** The cover as the atlas shows it: the picture with the title number under it, in the zone's colour. */
function paint(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, { book, zone }: Item, img?: HTMLImageElement) {
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  const strip = h * 0.17, art = h - strip;
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'rtl';
  if (img) {
    const k = Math.max(w / img.naturalWidth, art / img.naturalHeight);
    const iw = img.naturalWidth * k, ih = img.naturalHeight * k;
    c.fillStyle = '#fff'; c.fillRect(x, y, w, art);
    c.drawImage(img, x + (w - iw) / 2, y + (art - ih) / 2, iw, ih);
  } else {
    c.fillStyle = '#e4efed'; c.fillRect(x, y, w, art);
    c.fillStyle = '#16343a';
    const size = w * 0.15;
    c.font = `600 ${size}px ${FONT}`;
    const lines: string[] = [''];
    for (const word of book.title.split(/\s+/)) {
      const next = `${lines[lines.length - 1]} ${word}`.trim();
      if (c.measureText(next).width > w * 0.88 && lines[lines.length - 1]) lines.push(word); else lines[lines.length - 1] = next;
    }
    const shown = lines.slice(0, 5);
    shown.forEach((l, i) => c.fillText(l, x + w / 2, y + art / 2 + (i - (shown.length - 1) / 2) * size * 1.35, w * 0.94));
  }
  if (!book.available) {
    c.fillStyle = 'rgb(255 255 255 / .6)'; c.fillRect(x, y, w, art);
    c.fillStyle = '#a93226'; c.fillRect(x, y + art * 0.38, w, art * 0.24);
    c.fillStyle = '#fff'; c.font = `700 ${w * 0.2}px ${FONT}`; c.fillText('نفد', x + w / 2, y + art / 2);
  } else if (book.finished) {
    // The place on the table is empty: a red circle, seen from across the booth.
    c.fillStyle = 'rgb(255 255 255 / .5)'; c.fillRect(x, y, w, art);
    c.fillStyle = '#a93226'; c.beginPath(); c.arc(x + w / 2, y + art / 2, w * 0.36, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = w * 0.035; c.beginPath(); c.arc(x + w / 2, y + art / 2, w * 0.3, 0, Math.PI * 2); c.stroke();
    c.fillStyle = '#fff'; c.font = `700 ${w * 0.15}px ${FONT}`; c.fillText('منتهي', x + w / 2, y + art / 2);
  }
  c.fillStyle = ZONE[zone]; c.fillRect(x, y + art, w, strip);
  c.fillStyle = '#fff'; c.font = `700 ${strip * 0.82}px ${FONT}`; c.fillText(String(book.no), x + w / 2, y + art + strip * 0.54);
  c.restore();
}

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  // Kept in ordinary memory: a canvas held by the graphics chip can come back empty (black) when many are in use.
  const c = el.getContext('2d', { willReadFrequently: true })!;
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'rtl';
  draw(c);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

async function loadImage(url: string, width: CoverSize): Promise<HTMLImageElement> {
  for (let i = 0; ; i++) {
    try { return await loadOnce(url, width); } catch (e) { if (i === 2) throw e; await new Promise((r) => setTimeout(r, 900 * (i + 1))); }
  }
}

function loadOnce(url: string, width: CoverSize): Promise<HTMLImageElement> {
  return new Promise((ok, no) => {
    const img = new Image();
    img.crossOrigin = coverCors(url) ?? 'anonymous'; // a picture from a host that refuses this falls back to the title
    img.onload = () => ok(img); img.onerror = no;
    img.src = coverUrl(url, width);
  });
}

export class BoothScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.03, 80);
  private controls: OrbitControls;
  private items: Item[] = [];
  private byNo = new Map<number, Item>();
  private pages: Page[] = [];
  private booksGroup = new THREE.Group();
  private pillar = new THREE.Group();
  private ring: THREE.Mesh;
  private sharp = new Map<number, { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; used: number }>();
  private loadingSharp = new Set<number>();
  private generation = 0;
  private frame = 0;
  private idle = 0;
  private tween: { t0: number; ms: number; p0: THREE.Vector3; p1: THREE.Vector3; q0: THREE.Vector3; q1: THREE.Vector3 } | null = null;
  private down: { x: number; y: number; t: number } | null = null;
  private fingers = 0;
  private sized = false;
  private view: View = 'all';
  private watcher: ResizeObserver;
  /** null until first shown; then true inside a book's page, false in the 3D tab. */
  private mini: boolean | null = null;
  private kept: { p: THREE.Vector3; q: THREE.Vector3; view: View; no: number | null; sliding: boolean } | null = null;
  private marked: Item | null = null;
  private sliding = false;
  private pin = new THREE.Group();
  private bounce = 0;
  private timers: number[] = [];
  private host: HTMLElement = document.createElement('div');
  private onPick: (no: number | null) => void = () => {};
  private onProgress: (done: number, total: number) => void = () => {};
  private progress: [number, number] = [0, 1];
  private sky = new THREE.HemisphereLight('#ffffff', '#b7aa97', 2.4);
  private sun = new THREE.DirectionalLight('#fff3df', 1.5);
  private ground = new THREE.MeshLambertMaterial();
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene.add(this.sky, this.booksGroup, this.pillar);
    this.sun.position.set(3, 8, 7);
    this.scene.add(this.sun);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: !this.calm, dampingFactor: 0.12, minDistance: 0.3, maxDistance: 24, maxPolarAngle: 1.54, zoomToCursor: true, rotateSpeed: 0.7, zoomSpeed: 1.3 });
    this.controls.addEventListener('change', this.ask);
    this.controls.addEventListener('start', () => { this.tween = null; });

    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(BOOK.w + 0.016, BOOK.h + 0.016), new THREE.MeshBasicMaterial({ color: '#ffb52e', side: THREE.DoubleSide }));
    this.ring.matrixAutoUpdate = false;
    this.ring.visible = false;
    this.scene.add(this.ring);
    this.buildPin();
    this.build();
    this.light();
    onTheme(this.light);

    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.press);
    el.addEventListener('pointerup', this.release);
    el.addEventListener('pointercancel', this.cancel);
    el.addEventListener('webglcontextrestored', this.ask); // phones drop the 3D picture while another app is open
    this.watcher = new ResizeObserver(this.resize);
  }

  /** Moves the booth into a page. The 3D tab gets back the view it was left with. */
  attach(host: HTMLElement, mini: boolean, onPick: typeof this.onPick = () => {}, onProgress: typeof this.onProgress = () => {}) {
    this.stopTour();
    if (mini && this.mini === false) {
      this.kept = { p: this.camera.position.clone(), q: this.controls.target.clone(), view: this.view, no: this.marked?.book.no ?? null, sliding: this.sliding };
    }
    const back = !mini && this.mini !== false;
    this.mini = mini;
    this.host = host;
    this.onPick = onPick;
    this.onProgress = onProgress;
    this.tween = null;
    this.fingers = 0;
    // Inside a page the picture must not catch the finger that scrolls it.
    this.controls.enabled = !mini;
    this.renderer.domElement.style.pointerEvents = mini ? 'none' : '';
    this.watcher.disconnect();
    host.append(this.renderer.domElement);
    this.watcher.observe(host);
    this.resize();
    if (back) {
      if (this.kept) {
        const k = this.kept;
        this.camera.position.copy(k.p); this.controls.target.copy(k.q);
        this.view = k.view; this.slide(k.sliding);
        this.mark((k.no && this.byNo.get(k.no)) || null);
      } else this.go('all', true);
    }
    onProgress(...this.progress);
  }

  // ------------------------------------------------------------ books

  setBooks(books: Book[]) {
    this.clearBooks();
    const gen = ++this.generation;
    this.items = books.flatMap((book) => { const slot = parseSlot(book.slot); return onShelf(slot) ? [{ book, slot }] : [] as { book: Book; slot: Slot }[]; })
      .sort((a, b) => a.slot.code.localeCompare(b.slot.code))
      .map(({ book, slot }, n) => ({ book, zone: slot.zone as Shelf, at: place(slot), page: Math.floor(n / PER), i: n % PER }));
    this.byNo = new Map(this.items.map((it) => [it.book.no, it]));

    const box = new THREE.BoxGeometry(BOOK.w, BOOK.h, 1);
    const paper = canvasTexture(8, 64, (c) => {
      c.fillStyle = '#f4efe4'; c.fillRect(0, 0, 8, 64);
      c.fillStyle = '#b9ac95'; for (let i = 0; i < 5; i++) c.fillRect(0, i * 12.8, 8, 2);
    });
    const m = new THREE.Matrix4(), s = new THREE.Matrix4();
    for (let first = 0; first < this.items.length; first += PER) {
      const part = this.items.slice(first, first + PER);
      const bodies = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({ map: paper }), part.length);
      const pos: number[] = [], uv: number[] = [], index: number[] = [];
      let ctx!: CanvasRenderingContext2D;
      const texture = canvasTexture(COLS * CELL.w, ROWS * CELL.h, (c) => { ctx = c; });
      part.forEach((it, i) => {
        this.matrix(it.at, -it.at.thick / 2, m);
        bodies.setMatrixAt(i, m.multiply(s.makeScale(1, 1, it.at.thick)));
        const u0 = (i % COLS) / COLS, v1 = 1 - Math.floor(i / COLS) / ROWS;
        const c = add(it.at.centre, mul(it.at.normal, 0.0015));
        for (const [a, b, u, v] of [[-1, -1, 0, 1], [1, -1, 1, 1], [1, 1, 1, 0], [-1, 1, 0, 0]]) {
          pos.push(...add(c, mul(it.at.right, a * BOOK.w / 2), mul(it.at.up, b * BOOK.h / 2)));
          uv.push(u0 + u / COLS, v1 - v / ROWS);
        }
        index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
        paint(ctx, (i % COLS) * CELL.w, Math.floor(i / COLS) * CELL.h, CELL.w, CELL.h, it);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(index);
      this.booksGroup.add(bodies, new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: texture })));
      this.pages.push({ ctx, texture, bodies, first, dirty: false });
    }
    this.ask();
    void this.loadCovers(gen);
  }

  private clearBooks() {
    for (const o of [...this.booksGroup.children] as THREE.Mesh[]) {
      o.geometry.dispose();
      const mat = o.material as THREE.MeshBasicMaterial;
      mat.map?.dispose(); mat.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    }
    this.booksGroup.clear();
    this.pages = [];
    this.sharp.clear();
    this.loadingSharp.clear();
  }

  private async loadCovers(gen: number) {
    // The tables come before the wall: they are closest to the first view.
    const queue = this.items.filter((it) => it.book.cover_url);
    const total = queue.length;
    let done = 0, last = 0;
    const tell = (d: number) => { this.progress = [d, total]; this.onProgress(d, total); };
    const flush = () => { for (const p of this.pages) if (p.dirty) { p.texture.needsUpdate = true; p.dirty = false; } this.ask(); };
    const worker = async () => {
      for (let it = queue.shift(); it; it = queue.shift()) {
        const img = await loadImage(it.book.cover_url!, 128).catch(() => undefined);
        if (gen !== this.generation) return;
        if (img) {
          const p = this.pages[it.page];
          paint(p.ctx, (it.i % COLS) * CELL.w, Math.floor(it.i / COLS) * CELL.h, CELL.w, CELL.h, it, img);
          p.dirty = true;
        }
        done++;
        if (performance.now() - last > 350) { last = performance.now(); flush(); tell(done); }
      }
    };
    await Promise.all(Array.from({ length: 10 }, worker));
    if (gen === this.generation) { flush(); tell(total); }
  }

  /** Once the camera rests, the covers that fill the screen are swapped for readable ones. */
  private sharpen = () => {
    const gen = this.generation;
    const h = this.renderer.domElement.height;
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    const k = h / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    const near = this.items.map((it) => {
      const c = vec(it.at.centre), to = this.camera.position.clone().sub(c), d = to.length();
      return { it, px: to.dot(vec(it.at.normal)) > 0 && frustum.containsPoint(c) ? (BOOK.h * k) / d : 0 };
    }).filter((x) => x.px > 190).sort((a, b) => b.px - a.px).slice(0, 30);
    const now = performance.now();
    for (const { it } of near) {
      const no = it.book.no, have = this.sharp.get(no);
      if (have) { have.used = now; continue; }
      if (this.loadingSharp.has(no)) continue;
      this.loadingSharp.add(no);
      const img = it.book.cover_url ? loadImage(it.book.cover_url, 480).catch(() => undefined) : Promise.resolve(undefined);
      void img.then((pic) => {
        if (gen !== this.generation) return;
        this.loadingSharp.delete(no);
        if (it.book.cover_url && !pic) return;
        const map = canvasTexture(384, 558, (c) => paint(c, 0, 0, 384, 558, it, pic));
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(BOOK.w, BOOK.h), new THREE.MeshBasicMaterial({ map }));
        mesh.matrixAutoUpdate = false;
        this.matrix(it.at, 0.0025, mesh.matrix);
        this.booksGroup.add(mesh);
        this.sharp.set(no, { mesh, used: performance.now() });
        for (const [old, s] of [...this.sharp].sort((a, b) => a[1].used - b[1].used).slice(0, Math.max(0, this.sharp.size - 60))) {
          this.booksGroup.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.map?.dispose(); s.mesh.material.dispose(); this.sharp.delete(old);
        }
        this.ask();
      });
    }
  };

  private matrix(p: Placement, lift: number, m = new THREE.Matrix4()) {
    return m.makeBasis(vec(p.right), vec(p.up), vec(p.normal)).setPosition(vec(add(p.centre, mul(p.normal, lift))));
  }

  // ------------------------------------------------------------ camera

  private resize = () => {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return; // hidden behind a book's page
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (!this.sized) { this.sized = true; this.go('all', true); }
    this.ask();
  };

  go(view: View, now = false, from?: V3) {
    this.view = view;
    const tall = this.camera.aspect < 0.9;
    this.slide(view !== 'all' && view !== 'top');
    const V: Record<View, { at: V3; from: V3; w: number; h: number; along?: V3 }> = {
      all: { at: [0, 1.15, GROW / 2], from: [0.3, 0.55, 1], w: tall ? 8.2 + GROW : 6.9 + GROW, h: 5 + GROW / 2 },
      N: { at: [-2.65, 0.45, -0.5 + GROW / 2], from: [-1, 1, 0], w: 4.4 + GROW, h: 1.9, along: SIDES.N.right },
      F: { at: [0, 0.45, 2.65 + GROW], from: [0, 1, 1], w: 4.9, h: 1.9, along: SIDES.F.right },
      R: { at: [2.65, 0.45, 0.5 + GROW / 2], from: [1, 1, 0], w: 3.8 + GROW, h: 1.9, along: SIDES.R.right },
      W: { at: [0, 1.55, -2.8], from: [0, 0.12, 1], w: 6.3, h: 3.1, along: [1, 0, 0] },
      top: { at: [0, 0, GROW / 2], from: [0, 1, 0.001], w: 6.3, h: 6.3 + GROW },
    };
    const v = from ? { ...V[view], from } : V[view], tan = Math.tan((this.camera.fov * Math.PI) / 360);
    const high = v.h / 2 / tan, wide = v.w / 2 / (tan * this.camera.aspect);
    const at = vec(v.at);
    // A phone cannot show a whole shelf at a readable size: it opens at column 01 and slides along from there.
    const close = tall && v.along;
    const d = (close ? high : Math.max(high, wide)) + (view === 'all' ? (tall ? 1.2 : 3.4) : 0.35);
    if (close) at.addScaledVector(vec(v.along!), -Math.max(0, v.w / 2 - d * tan * this.camera.aspect * 0.9));
    this.fly(at.clone().addScaledVector(vec(v.from).normalize(), d), at, now ? 0 : 700);
    this.mark(null);
  }

  /** Along a shelf one finger slides and two turn; around the booth it is the other way round. */
  private slide(on: boolean) {
    this.sliding = on;
    this.controls.touches = { ONE: on ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE, TWO: on ? THREE.TOUCH.DOLLY_ROTATE : THREE.TOUCH.DOLLY_PAN };
    this.controls.mouseButtons = { LEFT: on ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: on ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN };
  }

  /** Flies to one book. Returns false when it has no place in the booth. */
  focus(no: number): boolean {
    const it = this.byNo.get(no);
    if (!it || !this.sized) return false;
    this.slide(true);
    const flat = it.at.normal[1] > 0.9;
    const dir = flat ? vec(add(mul(it.at.normal, 1), mul(it.at.up, -0.55))).normalize() : vec(it.at.normal);
    // Aim a little below the book so the card at the bottom of the screen does not cover it.
    const at = vec(add(it.at.centre, mul(it.at.up, -0.07)));
    this.fly(at.clone().addScaledVector(dir, this.camera.aspect < 0.9 ? 0.95 : 0.8), at, 800);
    this.mark(it);
    return true;
  }

  /** 1: the whole booth. 2: its part of the shelf. 3: the book itself. */
  level(no: number, step: 1 | 2 | 3, ms: number) {
    const it = this.byNo.get(no);
    if (!it) return;
    const from: Record<Shelf, V3> = { N: [-0.9, 0.75, 0.5], F: [0.2, 0.62, 1], R: [0.9, 0.75, 0.5], W: [0.22, 0.4, 1] };
    if (step === 1) this.go('all', ms === 0, from[it.zone]);
    else {
      const flat = it.at.normal[1] > 0.9;
      const out = it.zone === 'W' ? [0, 0, 1] as V3 : mul(SIDES[it.zone].inward, -1);
      const dir = step === 2 ? add(out, [0, it.zone === 'W' ? 0.16 : 0.8, 0]) : flat ? add(it.at.normal, mul(it.at.up, -0.7)) : add(it.at.normal, [0, 0.12, 0]);
      const at = vec(it.at.centre);
      this.view = it.zone === 'W' ? 'W' : 'all';
      this.fly(at.clone().addScaledVector(vec(dir).normalize(), step === 2 ? 2.3 : 0.78), at, ms);
    }
    this.mark(it);
  }

  /** Walks the camera to a book the way a person would look for it. */
  tour(no: number, onStep: (s: 1 | 2 | 3) => void) {
    this.stopTour();
    if (!this.byNo.has(no)) return;
    const run = (s: 1 | 2 | 3, ms: number) => { this.level(no, s, ms); onStep(s); };
    if (this.calm) { run(3, 0); return; }
    this.bounce = performance.now() + 5200;
    run(1, 0);
    this.timers = [window.setTimeout(() => run(2, 1300), 1300), window.setTimeout(() => run(3, 1200), 3300)];
  }

  stopTour() { this.timers.forEach(clearTimeout); this.timers = []; this.bounce = 0; }

  zoom(factor: number) {
    const from = this.tween ? this.tween.p1 : this.camera.position, at = this.tween ? this.tween.q1 : this.controls.target;
    const off = from.clone().sub(at);
    off.setLength(THREE.MathUtils.clamp(off.length() * factor, this.controls.minDistance, this.controls.maxDistance));
    this.fly(at.clone().add(off), at.clone(), 280);
  }

  private mark(it: Item | null) {
    this.marked = it;
    this.ring.visible = !!it;
    if (it) this.matrix(it.at, 0.0007, this.ring.matrix);
    this.ask();
  }

  private fly(p1: THREE.Vector3, q1: THREE.Vector3, ms: number) {
    if (this.calm) ms = 0;
    this.tween = { t0: performance.now(), ms, p0: this.camera.position.clone(), p1, q0: this.controls.target.clone(), q1 };
    this.ask();
  }

  private ask = () => { if (!this.frame) this.frame = requestAnimationFrame(this.draw); };

  private draw = () => {
    this.frame = 0;
    if (!this.host.clientWidth) return;
    if (this.tween) {
      const { t0, ms, p0, p1, q0, q1 } = this.tween;
      const t = ms ? Math.min(1, (performance.now() - t0) / ms) : 1;
      const e = this.mini ? (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2) : 1 - (1 - t) ** 3;
      this.camera.position.lerpVectors(p0, p1, e);
      this.controls.target.lerpVectors(q0, q1, e);
      if (t === 1) this.tween = null;
    }
    const q = this.controls.target;
    const was = q.clone();
    q.set(THREE.MathUtils.clamp(q.x, -3.4, 3.4), THREE.MathUtils.clamp(q.y, 0, 3.4), THREE.MathUtils.clamp(q.z, -3.2, 3.4 + GROW));
    this.camera.position.add(q).sub(was); // stopping at the booth's edge must not turn the view
    this.controls.update();
    // The screen pillar would hide the wall's first columns when looking straight in.
    const c = this.camera.position;
    this.pillar.visible = !(this.view === 'W' && c.z > 2 + GROW && Math.abs(c.x) < 2.5);
    this.placePin();
    this.renderer.render(this.scene, this.camera);
    if (this.tween || performance.now() < this.bounce) this.ask();
    clearTimeout(this.idle);
    this.idle = window.setTimeout(this.sharpen, 250);
  };

  // ------------------------------------------------------------ taps

  private press = (e: PointerEvent) => {
    this.fingers++;
    this.down = this.fingers === 1 ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
  };
  private cancel = () => { this.fingers = Math.max(0, this.fingers - 1); this.down = null; };
  private release = (e: PointerEvent) => {
    const d = this.down;
    this.cancel();
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || e.timeStamp - d.t > 450) return;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera);
    const hit = ray.intersectObjects(this.pages.map((p) => p.bodies), false)[0];
    const page = hit && this.pages.find((p) => p.bodies === hit.object);
    const it = (page && this.items[page.first + hit.instanceId!]) ?? this.nearest(e.clientX - r.left, e.clientY - r.top, r);
    if (!it) this.mark(null);
    this.onPick(it ? it.book.no : null);
  };

  /** Books are small from afar, so a tap that just misses takes the closest one facing the camera. */
  private nearest(x: number, y: number, r: DOMRect): Item | undefined {
    let best: Item | undefined, far = 24;
    for (const it of this.items) {
      const c = vec(it.at.centre);
      if (this.camera.position.clone().sub(c).dot(vec(it.at.normal)) <= 0) continue;
      c.project(this.camera);
      if (c.z > 1) continue;
      const d = Math.hypot(((c.x + 1) / 2) * r.width - x, ((1 - c.y) / 2) * r.height - y);
      if (d < far) { far = d; best = it; }
    }
    return best;
  }

  // ------------------------------------------------------------ the booth itself

  private buildPin() {
    const m = new THREE.MeshBasicMaterial({ color: '#f2a413', depthTest: false, transparent: true });
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.5, 24), m);
    tip.rotation.x = Math.PI; tip.position.y = 0.75;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.78, 24, 16), m);
    head.position.y = 1.75;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), new THREE.MeshBasicMaterial({ color: '#16343a', depthTest: false, transparent: true }));
    dot.position.y = 1.75;
    tip.renderOrder = head.renderOrder = 10; dot.renderOrder = 11;
    this.pin.add(tip, head, dot);
    this.scene.add(this.pin);
  }

  /** A pin over the marked book that stays the same size on screen, and leaves once the book itself is clear. */
  private placePin() {
    const it = this.marked;
    const d = it ? this.camera.position.distanceTo(vec(it.at.centre)) : 0;
    this.pin.visible = !!it && d > 1.15;
    if (!it || !this.pin.visible) return;
    const hop = performance.now() < this.bounce ? Math.abs(Math.sin(performance.now() / 260)) * 0.9 : 0;
    const size = d * 0.026 * Math.min(1, (d - 1.15) / 0.5);
    this.pin.scale.setScalar(size);
    this.pin.position.copy(vec(add(it.at.centre, mul(it.at.normal, 0.02)))).add(new THREE.Vector3(0, hop * size, 0));
  }

  /** In the dark theme the hall goes dark around the booth; the books stay lit so covers remain readable. */
  private light = () => {
    const dark = isDark();
    this.scene.background = new THREE.Color(dark ? '#101b1c' : '#dfe7e5');
    this.ground.color.set(dark ? '#26383a' : '#cdd6d3');
    this.sky.intensity = dark ? 1.7 : 2.4;
    this.sun.intensity = dark ? 1.25 : 1.5;
    this.ask();
  };

  private build() {
    const mat = (color: string) => new THREE.MeshLambertMaterial({ color });
    const wood = mat('#b98a54'), dark = mat('#2c3231'), teal = mat('#3d9c8f'), base = mat('#6d6668'), white = mat('#f3f1ec');
    const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: THREE.Material, to: THREE.Object3D = this.scene) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m);
      b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      to.add(b);
    };
    const sign = (w: number, h: number, px: number, draw: (c: CanvasRenderingContext2D, W: number, H: number) => void, at: V3, turn: V3, to: THREE.Object3D = this.scene, clear = true) => {
      const W = Math.round(w * px), H = Math.round(h * px);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: canvasTexture(W, H, (c) => draw(c, W, H)), transparent: clear }));
      m.position.set(...at); m.rotation.set(...turn);
      to.add(m);
    };
    const label = (text: string, color: string, size = 0.62) => (c: CanvasRenderingContext2D, W: number, H: number) => {
      c.fillStyle = color; c.font = `700 ${H * size}px ${FONT}`; c.fillText(text, W / 2, H * 0.52, W * 0.96);
    };

    // Floor, plinth, carpet
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), this.ground);
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.06;
    this.scene.add(ground);
    box(-3.06, 3.06, -0.05, 0, -3.06, 3.06 + GROW, base);
    box(-2.3, 2.3, 0, 0.012, -2.65, 2.3 + GROW, mat('#c49d6d'));
    const mid = new THREE.Group(); mid.position.z = GROW / 2; this.scene.add(mid); // the seats stay in the middle
    box(-1.3, 1.4, 0.012, 0.022, -1, 1.25, mat('#cfc9bd'), mid);
    box(-0.8, 0.95, 0.02, 0.4, -0.85, -0.25, white, mid); box(-0.8, 0.95, 0.4, 0.72, -0.85, -0.68, white, mid);
    box(-1.1, -0.5, 0.02, 0.42, 0.2, 0.95, white, mid); box(0.65, 1.25, 0.02, 0.42, 0.2, 0.95, white, mid);
    box(-0.25, 0.37, 0.02, 0.3, 0.3, 0.8, mat('#b8c4c2'), mid);

    // Back wall as built: four cabinets between thick end posts, a double board with a thin gap between two cabinets,
    // five book rows. The big top shelf carries each cabinet's subject instead of books; the floor row stays empty.
    const wl = WALL3D, inside = mat('#a37848');
    box(wl.x0, wl.x1, 0, 2.92, -3.06, wl.back, inside);
    box(wl.x0, wl.x0 + wl.post, 0, 2.95, wl.back, wl.front, wood); box(wl.x1 - wl.post, wl.x1, 0, 2.95, wl.back, wl.front, wood);
    const top = new THREE.Shape();
    top.moveTo(-3, 2.9); top.lineTo(3, 2.9); top.lineTo(3, 3.5); top.quadraticCurveTo(3, 3.9, 2.6, 3.9); top.lineTo(-2.6, 3.9); top.quadraticCurveTo(-3, 3.9, -3, 3.5);
    const head = new THREE.Mesh(new THREE.ExtrudeGeometry(top, { depth: 0.44, bevelEnabled: false }), [teal, wood]);
    head.position.z = -3.06;
    this.scene.add(head);
    sign(5.6, 0.9, 200, (c, W, H) => {
      drawLogo(c, 'full', W * 0.83, H * 0.5, W * 0.32);
      c.fillStyle = '#fff';
      c.font = `600 ${H * 0.26}px ${FONT}`; c.fillText('نؤمن بالكلمة', W * 0.17, H * 0.5);
    }, [0, 3.38, -2.612], [0, 0, 0]);
    for (let n = 1; n <= WALL.cabinets; n++) {
      const x0 = cabinetX(n), x1 = x0 + CABINET;
      if (n > 1) { box(x0 - wl.joint, x0 - wl.joint + 0.025, 0, wl.top, wl.back, wl.front, wood); box(x0 - 0.025, x0, 0, wl.top, wl.back, wl.front, wood); }
      for (const y of [...wl.boards, wl.top]) box(x0, x1, y - 0.022, y, wl.back, wl.front - 0.012, wood);
      box(x0, x1, wl.top, 2.92, wl.back, wl.front, wood);
      box(x0, x1, 0, wl.boards[0] - 0.022, wl.front - 0.03, wl.front, wood);
      // The subject sign on the big top shelf, its number in a disc on the right where an Arabic reader starts.
      sign(CABINET * 0.88, 0.34, 400, (c, w, h) => {
        c.fillStyle = '#0b5f57'; c.beginPath(); c.roundRect(0, 0, w, h, h * 0.14); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(w - h * 0.52, h / 2, h * 0.32, 0, Math.PI * 2); c.fill();
        c.font = `700 ${h * 0.4}px ${FONT}`; c.fillText(WALL.names[n - 1], (w - h) / 2, h * 0.54, w - h * 1.25);
        c.fillStyle = '#0b5f57'; c.fillText(String(n), w - h * 0.52, h * 0.55);
      }, [(x0 + x1) / 2, wl.boards[6] + 0.03 + 0.17, wl.front - 0.05], [0, 0, 0]);
    }
    // Row numbers on both end posts: the left counter hides the left post's lowest number.
    for (let r = 1; r <= WALL.rows; r++) {
      for (const x of [wl.x0 + wl.post / 2, wl.x1 - wl.post / 2]) {
        sign(0.07, 0.1, 600, (c, w, h) => {
          c.fillStyle = '#2c3231'; c.beginPath(); c.roundRect(0, 0, w, h, w * 0.18); c.fill();
          c.fillStyle = '#fff'; c.font = `700 ${h * 0.62}px ${FONT}`; c.fillText(String(r), w / 2, h * 0.54);
        }, [x, wallShelf(r) + 0.12, wl.front + 0.002], [0, 0, 0]);
      }
    }

    // The three counters, each drawn in its visitor's own frame
    for (const z of ['N', 'F', 'R'] as const) {
      const s = SIDES[z];
      const g = new THREE.Group();
      g.applyMatrix4(new THREE.Matrix4().makeBasis(vec(s.right), new THREE.Vector3(0, 1, 0), vec(mul(s.inward, -1))).setPosition(vec(s.edge)));
      const L = s.length;
      box(0, L, 0, TABLE.top - 0.03, -TABLE.depth, -0.12, dark, g);
      box(0, L, TABLE.top - 0.03, TABLE.top, -TABLE.depth, 0.01, wood, g);
      for (const y of SHELF_Y.L) box(0, L, y - 0.018, y, -0.12, 0, dark, g);
      const name = { N: 'اليسار · الإصدارات الجديدة', F: 'الأمام · الأكثر طلباً', R: 'اليمين · الهيئات والأكثر طلباً' }[z];
      sign(3, 0.3, 200, label(`${z} · ${name}`, ZONE[z]), [L / 2, -0.045, 0.45], [-Math.PI / 2, 0, 0], g);
      if (z === 'F') sign(0.78, 0.66, 250, (c, W, H) => {
        c.fillStyle = '#fbe3b4'; c.fillRect(0, 0, W, H); c.fillStyle = '#7a4d0c'; c.font = `700 ${H * 0.26}px ${FONT}`; c.fillText('توقيع', W / 2, H / 2);
      }, [2.3, TABLE.top + 0.003, -0.35], [-Math.PI / 2, 0, 0], g, false);
    }
    // Corner, service counter, screen pillar
    box(2.3, 3, 0, TABLE.top, 2.3 + GROW, 3 + GROW, dark);
    sign(0.6, 0.42, 300, (c, W, H) => { c.fillStyle = '#fff'; c.font = `700 ${H * 0.3}px ${FONT}`; c.fillText('نؤمن', W / 2, H * 0.3); c.fillText('بالكلمة', W / 2, H * 0.7); }, [2.65, 0.38, 3.002 + GROW], [0, 0, 0]);
    box(2.3, 3, 0, 0.95, -2, -1.4, dark);
    sign(0.6, 0.2, 300, label('خدمة', '#fff'), [2.65, 0.953, -1.7], [-Math.PI / 2, 0, 0]);
    box(-3, -2.3, 0, 2.9, 2.02 + GROW, 3 + GROW, teal, this.pillar);
    box(-3, -2.3, 0, TABLE.top, 1.6 + GROW, 2.02 + GROW, dark);
    for (const [at, turn, w] of [[[-2.65, 1.85, 3.004 + GROW], [0, 0, 0], 0.6], [[-3.004, 1.85, 2.51 + GROW], [0, -Math.PI / 2, 0], 0.8]] as [V3, V3, number][]) {
      sign(w, 1.7, 250, (c, W, H) => {
        c.fillStyle = '#10282c'; c.fillRect(0, H * 0.22, W, H * 0.78);
        drawLogo(c, 'full', W / 2, H * 0.1, W * 0.8);
        c.fillStyle = '#fff';
        c.font = `700 ${W * 0.36}px ${FONT}`; c.fillText('A60', W / 2, H * 0.6);
      }, at, turn, this.pillar);
    }
  }
}
