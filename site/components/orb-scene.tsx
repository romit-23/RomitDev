import { useEffect, useRef } from "react";
import { Geometry, Mesh, Program, RenderTarget, Renderer, Texture, Triangle } from "ogl";
import { chapters, opening, type Palette, type RGB } from "@/lib/orb-chapters";
import { bootStep, isBooted } from "@/lib/boot";
import { createFluid, fluidSources } from "@/lib/orb-fluid";
import { SHAPE, shapes } from "@/lib/orb-shapes";

/**
 * The world behind the whole page: a full-screen gradient, and one system of particles that takes the
 * form of what each section is about: attention, a network, agents, a loss landscape (lib/orb-shapes.ts).
 * It moves, re-forms and changes colour from chapter to chapter (lib/orb-chapters.ts) as you scroll.
 *
 * - On the logo screen the particles are tokens streaming into the logo's dot, a small glowing body.
 *   The zoom passes through it and they unfold into the first form.
 * - Each particle's place is computed in the shader. On top of it sits a displacement with momentum,
 *   simulated on the GPU (one texel per particle): the pointer or a finger stirs a small fluid
 *   (lib/orb-fluid.ts), particles are carried by its currents and ease back when it calms. Particles
 *   near the pointer light up, and the form leans a little toward it.
 * - Resolution and particle count step down by themselves if frames run slow.
 * - `still` freezes time (the form still follows the scroll). `reduce` also keeps it in one place.
 *   Without WebGL the CSS gradient on the layer remains.
 */

const screenVertex = /* glsl */ `
attribute vec2 position;
attribute vec2 uv;
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position, 0.0, 1.0); }`;

const worldFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec2 uRes;
uniform vec3 uOrb; // x, y (up), radius in CSS pixels
uniform float uTime;
uniform float uDark, uBody, uGlow;
uniform vec3 uBg0, uBg1, uBg2, uCore, uEdge, uRim;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  vec2 px = vUv * uRes;
  vec2 a = px / min(uRes.x, uRes.y);
  float drift = noise(a * 0.9 + vec2(uTime * 0.02, -uTime * 0.015)) - 0.5;
  float t = (1.0 - vUv.y) + drift * 0.45 + (vUv.x - 0.5) * 0.16;
  vec3 col = mix(uBg0, uBg1, smoothstep(0.02, 0.6, t));
  col = mix(col, uBg2, smoothstep(0.52, 1.12, t));

  vec2 q = (px - uOrb.xy) / uOrb.z;
  float d = length(q);
  // A glow behind the form; around the logo's dot, a tighter one.
  col = mix(col, uCore, exp(-d * d * 1.1) * mix(0.6, 0.8, uDark) * uGlow);
  col = mix(col, mix(uCore, uRim, 0.25), exp(-max(d - 1.0, 0.0)) * mix(0.6, 0.5, uDark) * uBody);

  if (uBody > 0.0 && d < 1.03) {
    float z = sqrt(max(0.0, 1.0 - d * d));
    vec2 s = q / (0.55 + z * 0.6); // wrap the pattern around the ball
    float f1 = noise(s * 1.15 + vec2(uTime * 0.04, -uTime * 0.025));
    float f2 = noise(s * 1.5 + f1 * 0.9 - vec2(uTime * 0.03, 4.0));
    vec3 body = mix(uCore, uEdge, smoothstep(0.1, 1.15, f2 * 0.7 + d * d * 0.42 + q.x * 0.14));
    body = mix(body, mix(uCore, uRim, 0.5), smoothstep(0.35, 1.0, f1) * 0.65 * (1.0 - d * d));
    float fresnel = pow(1.0 - z, 1.9);
    body = mix(body, mix(uEdge, uRim, 0.45), smoothstep(0.08, 0.6, fresnel) * 0.65);
    body = mix(body, uRim, smoothstep(0.4, 1.0, fresnel) * 0.55);
    float soft = 0.9 / uOrb.z;
    col = mix(col, body, (1.0 - smoothstep(1.0 - soft, 1.0 + soft, d)) * uBody);
  }
  // Just enough dither, one device pixel fine and steady, to keep the gradient from banding.
  col += (hash(gl_FragCoord.xy) - 0.5) * 0.012;
  gl_FragColor = vec4(col, 1.0);
}`;

// One texel per particle: displacement (xy) and its velocity (zw), in sphere radii.
const simFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tState, tSeed, tDir, tFluid;
uniform vec2 uRes, uTilt;
uniform vec3 uOrb, uForm;
uniform float uTime, uFlare, uDt, uFluidScale;
${shapes}
void main() {
  vec4 state = texture2D(tState, vUv), seed = texture2D(tSeed, vUv), dir = texture2D(tDir, vUv);
  float alpha, size, pulse;
  vec3 p = homeOf(dir.xyz, seed, dir.w, uTime, uForm, uTilt, uFlare, alpha, size, pulse);
  vec2 at = (uOrb.xy + (p.xy / (1.0 - p.z * 0.16) + state.xy) * uOrb.z) / uRes;
  vec2 current = texture2D(tFluid, at).xy * uFluidScale / uOrb.z;
  // Carried along by the current, pulled gently home; a little different for each, so they spread out.
  state.zw += (current * 2.3 - state.zw) * (1.0 - exp(-uDt * mix(4.0, 9.0, seed.z) * smoothstep(0.0, 120.0, length(current) * uOrb.z)));
  state.zw -= state.xy * mix(22.0, 30.0, seed.w) * uDt; // home about a second after the pointer stops
  state.zw *= exp(-uDt * 7.2);
  state.xy += state.zw * uDt;
  gl_FragColor = state;
}`;

const swarmVertex = /* glsl */ `
precision highp float;
attribute vec3 position; // unit direction
attribute vec4 seed;
attribute float kind;    // 1: a spark leaving the form
attribute vec2 cell;     // this particle's texel in the simulation
uniform sampler2D tState;
uniform vec2 uRes, uTilt, uPointer;
uniform vec3 uOrb, uForm;
uniform float uTime, uDpr, uFlare, uCalm, uPush, uScale;
varying float vAlpha;
varying float vSpark;
varying float vPx;
${shapes}
void main() {
  float alpha, size, pulse;
  vec3 p = homeOf(position, seed, kind, uTime, uForm, uTilt, uFlare, alpha, size, pulse);
  vec4 state = texture2D(tState, cell);
  float persp = 1.0 / (1.0 - p.z * 0.16);
  vec2 at = uOrb.xy + (p.xy * persp + state.xy) * uOrb.z;
  float stirred = min(1.0, length(state.zw) * uOrb.z / 420.0);
  vec2 off = at - uPointer;
  float near = exp(-dot(off, off) / 9000.0) * uPush; // the pointer attends to what is near it
  size *= uScale * mix(0.8, 1.25, clamp(p.z * 0.5 + 0.5, 0.0, 1.0)) * (1.0 + 0.9 * pulse + 0.5 * near + 0.2 * stirred);
  vSpark = clamp(max(pulse, max(near * 0.85, stirred * 0.5 * step(0.5, seed.x))), 0.0, 1.0);
  vAlpha = uCalm * clamp(alpha * mix(0.65, 1.1, clamp(p.z * 0.5 + 0.5, 0.0, 1.0)) + pulse * 0.75 + near * 0.35, 0.0, 1.0);
  gl_Position = vec4(at / uRes * 2.0 - 1.0, 0.0, 1.0);
  vPx = (size + 0.55) * uDpr;
  gl_PointSize = vPx;
}`;

const swarmFragment = /* glsl */ `
precision highp float;
uniform vec3 uFleck, uSpark;
varying float vAlpha, vSpark, vPx;
void main() {
  // A crisp disc with a one-pixel edge, whatever its size.
  float a = clamp((0.5 - length(gl_PointCoord - 0.5)) * vPx + 0.35, 0.0, 1.0) * vAlpha;
  vec3 col = mix(uFleck, uSpark, vSpark);
  gl_FragColor = vec4(col * a, a * mix(1.0, 0.85, vSpark));
}`;

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const KEYS = ["bg0", "bg1", "bg2", "core", "edge", "rim", "fleck", "spark"] as const;

/**
 * Start compiling every program at once and wait without blocking the page (the browser does it on
 * another thread); building the real programs afterwards then finds them in the driver's cache.
 */
async function warm(gl: WebGL2RenderingContext, sources: [string, string][]) {
  const ext = gl.getExtension("KHR_parallel_shader_compile");
  if (!ext) return;
  const shader = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const programs = sources.map(([v, f]) => { const p = gl.createProgram()!, vs = shader(gl.VERTEX_SHADER, v), fs = shader(gl.FRAGMENT_SHADER, f); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p); return { p, vs, fs }; });
  const limit = performance.now() + 3000;
  while (performance.now() < limit && !gl.isContextLost() && !programs.every(x => gl.getProgramParameter(x.p, ext.COMPLETION_STATUS_KHR))) await new Promise(r => setTimeout(r, 16));
  for (const { p, vs, fs } of programs) { gl.deleteProgram(p); gl.deleteShader(vs); gl.deleteShader(fs); }
}

export default function OrbScene({ still = false, reduce = false }: { still?: boolean; reduce?: boolean }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const flags = useRef({ still, reduce });
  flags.current = { still, reduce };

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    // Drawn at twice the screen's resolution and smoothed down (an ordinary display gets its edges clean),
    // within a pixel budget for very large windows. `level` steps down on slow machines, see below.
    const LEVELS = [{ sharp: 1, share: 1 }, { sharp: 0.75, share: 1 }, { sharp: 0.62, share: 0.75 }, { sharp: 0.5, share: 0.5 }];
    const BUDGET = coarse ? 3.2e6 : 7.5e6;
    let level = 0, dpr = 1;
    let renderer: Renderer;
    try {
      renderer = new Renderer({ alpha: false, antialias: false, depth: false, dpr: 1 });
      if (!renderer.gl) throw new Error("no WebGL");
    } catch {
      mount.dataset.orb = "off";
      bootStep("scene");
      return;
    }
    const gl = renderer.gl;
    const canvas = gl.canvas as HTMLCanvasElement;
    canvas.className = "orb-canvas";
    canvas.style.visibility = "hidden"; // until its first frame
    mount.appendChild(canvas);

    let dead = false, stop = () => {};
    const start = () => {

    // About 102,000 particles (32,000 on touch screens), one simulation texel each. Their seeds come from an
    // evenly spread (low-discrepancy) sequence rather than at random, so lines read as lines, without clumps
    // and gaps, and any part of the buffer is itself evenly spread.
    const G = 1.1673039782614187, spread = [1 / G, 1 / G ** 2, 1 / G ** 3, 1 / G ** 4];
    const side = coarse ? 180 : 320, count = side * side, sparks = 0.03;
    const dir = new Float32Array(count * 3), dirK = new Float32Array(count * 4), seed = new Float32Array(count * 4), kind = new Float32Array(count), cell = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const z = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - z * z);
      // Mixed at random, so drawing only part of the buffer keeps the same share of swarm and corona.
      kind[i] = Math.random() < sparks ? 1 : 0;
      dir.set([Math.cos(a) * s, Math.sin(a) * s, z], i * 3);
      dirK.set([Math.cos(a) * s, Math.sin(a) * s, z, kind[i]], i * 4);
      seed.set(spread.map(k => (0.5 + (i + 1) * k) % 1), i * 4);
      cell.set([((i % side) + 0.5) / side, (Math.floor(i / side) + 0.5) / side], i * 2);
    }
    const g2 = gl as unknown as WebGL2RenderingContext;
    const data = (image: Float32Array) => new Texture(gl, { image, width: side, height: side, type: gl.FLOAT, format: gl.RGBA, internalFormat: g2.RGBA32F, minFilter: gl.NEAREST, magFilter: gl.NEAREST, generateMipmaps: false, flipY: false, premultiplyAlpha: false });
    const stateTarget = () => new RenderTarget(gl, { width: side, height: side, depth: false, type: g2.HALF_FLOAT, format: gl.RGBA, internalFormat: g2.RGBA16F, minFilter: gl.NEAREST, magFilter: gl.NEAREST });
    // Without float render targets (very old GPUs) the particles simply follow their own paths.
    const canStir = renderer.isWebgl2 && !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    const fluid = canStir ? createFluid(gl, renderer) : null;
    const states = canStir ? [stateTarget(), stateTarget()] : [];
    const noState = new Texture(gl, { image: new Uint8Array(4), width: 1, height: 1, generateMipmaps: false, flipY: false });

    const uniforms = {
      uRes: { value: [1, 1] }, uOrb: { value: [0, 0, 1] }, uTime: { value: 0 }, uDark: { value: 0 },
      uDpr: { value: dpr }, uFlare: { value: 0 }, uCalm: { value: 1 }, uBody: { value: 1 }, uGlow: { value: 0 }, uForm: { value: [0, 1, 0] }, uTilt: { value: [0, 0] }, uPointer: { value: [-9999, -9999] }, uPush: { value: 0 }, uScale: { value: 1 }, 
      tState: { value: states[0]?.texture ?? noState }, tSeed: { value: noState }, tDir: { value: noState }, tFluid: { value: fluid?.texture ?? noState }, uDt: { value: 0 }, uFluidScale: { value: 1 },
      uBg0: { value: [1, 1, 1] }, uBg1: { value: [1, 1, 1] }, uBg2: { value: [1, 1, 1] }, uCore: { value: [1, 1, 1] },
      uEdge: { value: [1, 1, 1] }, uRim: { value: [1, 1, 1] }, uFleck: { value: [1, 1, 1] }, uSpark: { value: [1, 1, 1] },
    };
    const world = new Mesh(gl, {
      geometry: new Triangle(gl),
      program: new Program(gl, { vertex: screenVertex, fragment: worldFragment, uniforms, depthTest: false, depthWrite: false }),
    });
    const points = new Geometry(gl, { position: { size: 3, data: dir }, seed: { size: 4, data: seed }, kind: { size: 1, data: kind }, cell: { size: 2, data: cell } });
    const program = new Program(gl, { vertex: swarmVertex, fragment: swarmFragment, uniforms, transparent: true, depthTest: false, depthWrite: false });
    program.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const swarm = new Mesh(gl, { geometry: points, program, mode: gl.POINTS, frustumCulled: false });
    let sim: Mesh | null = null;
    if (fluid) {
      uniforms.tSeed.value = data(seed); uniforms.tDir.value = data(dirK);
      sim = new Mesh(gl, { geometry: new Triangle(gl), program: new Program(gl, { vertex: screenVertex, fragment: simFragment, uniforms, depthTest: false, depthWrite: false }) });
    }

    let w = 1, h = 1;
    const resize = () => {
      w = Math.max(1, mount.clientWidth); h = Math.max(1, mount.clientHeight);
      const native = window.devicePixelRatio || 1;
      const best = Math.min(Math.max(2, native), coarse ? 2 : 2.5, Math.sqrt(BUDGET / (w * h)));
      dpr = Math.max(Math.min(1, native), best * LEVELS[level].sharp);
      points.setDrawRange(0, Math.round(count * LEVELS[level].share));
      renderer.dpr = dpr;
      renderer.setSize(w, h);
      uniforms.uRes.value = [w, h];
      uniforms.uDpr.value = dpr;
      fluid?.resize(w, h);
    };

    const isDark = () => document.documentElement.dataset.theme === "dark";
    const els = chapters.map(c => document.querySelector<HTMLElement>(c.selector));
    /** How far through the chapters the scroll is: 2.4 is 40% of the way from the third to the fourth. */
    const target = () => {
      let at = 0;
      for (let i = 1; i < chapters.length; i++) {
        const el = els[i];
        if (!el) continue;
        const t = smooth(h * 0.98, h * 0.28, el.getBoundingClientRect().top);
        if (t <= 0) break;
        at = i - 1 + t;
      }
      return at;
    };

    let at = -1, time = 20, born = 0, flare = 0, push = 0, lastY = window.scrollY, lastSig = "";
    const tilt = { x: 0, y: 0 };
    const pointer = { x: 0, y: 0, tx: 0, ty: 0, on: false };

    const draw = (dt: number, snap = false) => {
      const goal = target(), f = flags.current;
      at = snap || at < 0 || f.still ? goal : lerp(at, goal, 1 - Math.exp(-dt * 6));
      if (Math.abs(goal - at) < 0.0005) at = goal;
      const i = Math.min(chapters.length - 1, Math.floor(at)), n = Math.min(chapters.length - 1, i + 1), mixed = at - i;
      const A = chapters[i], B = chapters[n], pa = A.pose(w, h), pb = B.pose(w, h), ca = isDark() ? A.dark : A.light, cb = isDark() ? B.dark : B.light;
      const still0 = f.reduce ? chapters[0].pose(w, h) : null;
      const pose = still0 ?? { x: lerp(pa.x, pb.x, mixed), y: lerp(pa.y, pb.y, mixed), r: lerp(pa.r, pb.r, mixed), a: 0 };
      const calm = lerp(pa.a, pb.a, mixed);
      const c = Object.fromEntries(KEYS.map(k => [k, ca[k].map((v, q) => lerp(v, cb[k][q], mixed))])) as unknown as Palette;

      // The opening: the body is the logo's dot, grows with the zoom, and gives way to the first form.
      let { x, y, r } = pose;
      let form: RGB = [A.shape, B.shape, A.shape === B.shape ? 0 : mixed];
      if (f.still) born = 2; else if (isBooted()) born += dt; // the dot ignites as the loader hands over
      if (opening.p < 1) {
        const settle = smooth(0.35, 1, opening.p);
        x = lerp(opening.x, x, settle); y = lerp(opening.y, y, settle);
        r = lerp(Math.min(opening.r, pose.r), pose.r, smooth(0.6, 1, opening.p)) * lerp(0.86, 1, smooth(0, 0.9, born));
        form = [SHAPE.inflow, chapters[0].shape, smooth(0.3, 0.92, opening.p)];
        mount.dataset.sphere = `${x.toFixed(1)},${y.toFixed(1)},${r.toFixed(1)}`;
      }
      // Before sunrise: the world is still close to paper until the zoom has opened.
      const dim = 1 - smooth(0.05, 0.85, opening.p), spent = smooth(0.3, 0.72, opening.p), body = (1 - spent) * smooth(0, 0.45, born);
      const y0 = window.scrollY, speed = dt > 0 ? Math.abs(y0 - lastY) / dt / h : 0;
      lastY = y0;
      flare = f.still ? 0 : lerp(flare, Math.min(1, speed * 0.35), 1 - Math.exp(-dt * 3));
      const fromX = pointer.x, fromY = pointer.y;
      pointer.x = lerp(pointer.x, pointer.tx, 1 - Math.exp(-dt * 13)); pointer.y = lerp(pointer.y, pointer.ty, 1 - Math.exp(-dt * 13));
      push = lerp(push, pointer.on && !f.still ? 1 : 0, 1 - Math.exp(-dt * 5));
      const lean = 1 - Math.exp(-dt * 3);
      tilt.x = lerp(tilt.x, pointer.on && !f.still ? (pointer.x / w - 0.5) * 0.35 : 0, lean); tilt.y = lerp(tilt.y, pointer.on && !f.still ? (pointer.y / h - 0.5) * 0.2 : 0, lean);
      if (!f.still) time += dt * (1 + flare * 0.8);

      // For tests: the settled form's number, or "2>3" while moving between two.
      const label = opening.p < 1 ? "opening" : form[2] < 0.01 ? `${form[0]}` : form[2] > 0.99 ? `${form[1]}` : `${form[0]}>${form[1]}`;
      if (mount.dataset.form !== label) mount.dataset.form = label;

      if (f.still) {
        const sig = [x, y, r, w, h, dim, at, isDark()].join();
        if (sig === lastSig) return false;
        lastSig = sig;
      }
      uniforms.uTime.value = time; uniforms.uFlare.value = flare; uniforms.uCalm.value = calm * smooth(0.2, 1.4, born) * (isDark() ? 1 - 0.4 * dim : 1); uniforms.uBody.value = body; uniforms.uGlow.value = spent; uniforms.uForm.value = form; uniforms.uTilt.value = [tilt.x, tilt.y]; uniforms.uPush.value = push; uniforms.uScale.value = Math.min(1.35, Math.max(0.8, Math.min(w, h) / 820)); uniforms.uDark.value = isDark() ? 1 : 0;
      uniforms.uOrb.value = [x, h - y, Math.max(1, r)];
      uniforms.uPointer.value = [pointer.x, h - pointer.y];
      if (fluid && sim && !f.still && dt > 0) {
        fluid.step(dt, fromX, h - fromY, pointer.x, h - pointer.y);
        if (fluid.active) {
          uniforms.uDt.value = dt; uniforms.uFluidScale.value = fluid.scale; uniforms.tFluid.value = fluid.texture;
          uniforms.tState.value = states[0].texture;
          renderer.render({ scene: sim, target: states[1] });
          states.reverse();
          uniforms.tState.value = states[0].texture;
        }
      }
      const to = (a: RGB, b: RGB, t: number) => a.map((v, i) => lerp(v, b[i], t));
      uniforms.uBg0.value = c.bg0; uniforms.uBg1.value = to(c.bg1, c.bg0, dim * 0.65); uniforms.uBg2.value = to(c.bg2, c.bg1, dim * 0.8); 
      // As the logo's dot it has no text over it, so at night it can burn as bright as by day.
      const lit = isDark() ? body * dim : 0, day = chapters[0].light;
      uniforms.uCore.value = to(c.core, day.core, lit); uniforms.uEdge.value = to(c.edge, day.edge, lit); uniforms.uRim.value = to(c.rim, day.edge, lit); uniforms.uFleck.value = c.fleck; uniforms.uSpark.value = c.spark;
      renderer.render({ scene: world });
      renderer.render({ scene: swarm, clear: false });
      return true;
    };

    // Quality follows the machine: several slow seconds step it down, several smooth ones back up (twice at
    // most, so it settles). Start-up, when the page itself is busy, does not count.
    let slow = 0, seen = 0, smoothRuns = 0, ups = 0;
    const watch = (ms: number) => {
      if (ms > 250 || born < 3) return;
      seen++; if (ms > 24) slow++;
      if (seen < 120) return;
      if (slow > 70 && level < LEVELS.length - 1) { level++; smoothRuns = 0; resize(); }
      else if (slow < 6 && level > 0 && ups < 2 && ++smoothRuns >= 4) { level--; ups++; smoothRuns = 0; resize(); }
      seen = slow = 0;
    };

    let raf = 0, last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const ms = last ? now - last : 16;
      last = now;
      if (draw(Math.min(0.05, ms / 1000))) watch(ms);
    };
    const onVis = () => { cancelAnimationFrame(raf); last = 0; if (!document.hidden) raf = requestAnimationFrame(tick); };
    const move = (x: number, y: number) => { if (!pointer.on) { pointer.x = x; pointer.y = y; } pointer.tx = x; pointer.ty = y; pointer.on = true; };
    const onMove = (e: PointerEvent) => { if (e.pointerType !== "touch") move(e.clientX, e.clientY); };
    const onTouch = (e: TouchEvent) => { const p = e.touches[0]; if (p) move(p.clientX, p.clientY); };
    const onLeave = () => { pointer.on = false; };

    const ro = new ResizeObserver(() => { resize(); lastSig = ""; draw(0, true); });
    ro.observe(mount);
    // Redraw in the new colours at once, so the theme reveal's snapshot already shows them.
    const theme = new MutationObserver(() => { lastSig = ""; draw(0, true); });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("touchstart", onTouch, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    window.addEventListener("touchend", onLeave);
    resize(); draw(0, true);
    canvas.style.visibility = ""; canvas.classList.add("is-live");
    bootStep("scene");
    raf = requestAnimationFrame(tick);
    mount.dataset.orb = "webgl";
    mount.dataset.particles = `${count}`;
    mount.dataset.fluid = fluid ? "on" : "off";

    stop = () => {
      cancelAnimationFrame(raf); ro.disconnect(); theme.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("touchstart", onTouch);
      window.removeEventListener("touchmove", onTouch);
      window.removeEventListener("touchend", onLeave);
    };
    };

    // The letters paint first; then the shaders compile off the main thread, and the scene starts.
    const timer = setTimeout(() => warm(gl as unknown as WebGL2RenderingContext, [[screenVertex, worldFragment], [swarmVertex, swarmFragment], [screenVertex, simFragment], ...fluidSources]).then(() => { if (!dead) start(); }), 0);

    return () => {
      dead = true;
      clearTimeout(timer);
      stop();
      canvas.remove();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, []);

  return <div ref={mountRef} className="orb-scene" aria-hidden="true" />;
}
