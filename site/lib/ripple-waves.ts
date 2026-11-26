import { Geometry, Mesh, Program, RenderTarget, type OGLRenderingContext, type Renderer } from "ogl";

/**
 * The wave field shared by RippleDistortion (bends a texture) and RippleField (the page-wide layer),
 * adapted from React Bits (reactbits.dev/animations/ripple-distortion).
 *
 * Each pointer step drops an expanding ring into a low-resolution displacement texture; a composite
 * pass then reads that texture. Frames are drawn on demand: the loop runs only while rings are alive.
 */

const MAX_WAVES = 100;
const START_SCALE = 1.5;
const LIFE_CONSTANT = Math.log(500);
export const QUALITY_SCALE = { low: 0.4, medium: 0.7, high: 1 } as const;
export type Quality = keyof typeof QUALITY_SCALE;

const waveVertex = /* glsl */ `
precision highp float;
attribute vec2 position;
attribute vec2 uv;
attribute vec2 iOffset;
attribute vec2 iScale;
attribute float iOpacity;
varying vec2 vUv;
varying float vOpacity;
void main() {
  vUv = uv;
  vOpacity = iOpacity;
  gl_Position = vec4(iOffset + position * iScale, 0.0, 1.0);
}`;

const waveFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying float vOpacity;
uniform float uRings;
const float PI = 3.141592653589793;
const float EDGE = 0.006737947;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0) discard;
  float brush = (exp(-r * 5.0) - EDGE) / (1.0 - EDGE);
  brush *= 0.55 + 0.45 * cos(sqrt(r) * PI * 2.0 * uRings);
  gl_FragColor = vec4(vec3(brush * vOpacity * vOpacity), 1.0);
}`;

/** Full-screen pass vertex shader for the composite programs. */
export const screenVertex = /* glsl */ `
precision highp float;
attribute vec2 position;
attribute vec2 uv;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

export const hexToRGB = (hex: string): [number, number, number] => {
  const clean = hex.trim().replace("#", "");
  const full = clean.length === 3 ? clean.split("").map(c => c + c).join("") : clean.slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [1, 1, 1];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export type WaveConfig = { brushSize: number; spread: number; fade: number; spacing: number; clickStrength: number };

export function createWaveField(gl: OGLRenderingContext, rings: number) {
  const offsets = new Float32Array(MAX_WAVES * 2);
  const scales = new Float32Array(MAX_WAVES * 2);
  const opacities = new Float32Array(MAX_WAVES);
  const waves = Array.from({ length: MAX_WAVES }, () => ({ x: 0, y: 0, scale: START_SCALE, target: START_SCALE, size: 1, opacity: 0 }));
  let current = 0, width = 1, height = 1;

  const geometry = new Geometry(gl, {
    position: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]) },
    uv: { size: 2, data: new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]) },
    iOffset: { instanced: 1, size: 2, data: offsets },
    iScale: { instanced: 1, size: 2, data: scales },
    iOpacity: { instanced: 1, size: 1, data: opacities },
  });
  const program = new Program(gl, {
    vertex: waveVertex, fragment: waveFragment, uniforms: { uRings: { value: rings } },
    transparent: true, depthTest: false, depthWrite: false, cullFace: false,
  });
  program.setBlendFunc(gl.ONE, gl.ONE);
  const mesh = new Mesh(gl, { geometry, program, frustumCulled: false });
  const displacement = new RenderTarget(gl, { width: 2, height: 2, depth: false, minFilter: gl.LINEAR, magFilter: gl.LINEAR, wrapS: gl.CLAMP_TO_EDGE, wrapT: gl.CLAMP_TO_EDGE });

  return {
    displacement,
    /** Size in CSS pixels; returns the texel size of the displacement field. */
    resize(w: number, h: number, quality: Quality): [number, number] {
      width = w; height = h;
      const scale = QUALITY_SCALE[quality] ?? 1;
      const fw = Math.max(2, Math.round(w * scale)), fh = Math.max(2, Math.round(h * scale));
      displacement.setSize(fw, fh);
      return [1 / fw, 1 / fh];
    },
    /** A ring at (x, y) in CSS pixels, y up. */
    spawn(x: number, y: number, power: number, c: WaveConfig) {
      const wave = waves[current];
      current = (current + 1) % MAX_WAVES;
      wave.x = x; wave.y = y;
      wave.scale = START_SCALE * power;
      wave.target = START_SCALE * Math.max(1, c.spread) * power;
      wave.size = Math.max(1, c.brushSize);
      wave.opacity = 1;
    },
    /** Advance by `delta` seconds; returns whether any ring is still alive. */
    step(delta: number, fade: number) {
      const growth = 1 - Math.exp(-delta * 1.09);
      const decay = Math.exp((-delta * LIFE_CONSTANT) / Math.max(0.15, fade));
      let alive = false;
      for (let i = 0; i < MAX_WAVES; i += 1) {
        const wave = waves[i];
        if (wave.opacity <= 0) { opacities[i] = 0; continue; }
        wave.opacity *= decay;
        wave.scale += (wave.target - wave.scale) * growth;
        if (wave.opacity < 0.002) { wave.opacity = 0; opacities[i] = 0; continue; }
        alive = true;
        const half = (wave.scale * wave.size) / 2;
        offsets[i * 2] = (wave.x / width) * 2 - 1;
        offsets[i * 2 + 1] = (wave.y / height) * 2 - 1;
        scales[i * 2] = (half / width) * 2;
        scales[i * 2 + 1] = (half / height) * 2;
        opacities[i] = wave.opacity;
      }
      geometry.attributes.iOffset.needsUpdate = true;
      geometry.attributes.iScale.needsUpdate = true;
      geometry.attributes.iOpacity.needsUpdate = true;
      return alive;
    },
    draw(renderer: Renderer) { renderer.render({ scene: mesh, target: displacement, clear: true }); },
  };
}

/**
 * An on-demand animation loop: `frame(delta)` draws one frame and returns whether to keep going.
 * It also stops while `visible()` is false or the tab is hidden; `kick()` restarts it.
 */
export function onDemandLoop(frame: (delta: number) => boolean, visible: () => boolean, onState?: (running: boolean) => void) {
  let raf = 0, previous = 0;
  const loop = (now: number) => {
    const delta = previous ? Math.min(0.05, (now - previous) / 1000) : 0;
    previous = now;
    const more = frame(delta);
    raf = more && visible() && !document.hidden ? requestAnimationFrame(loop) : 0;
    if (!raf) previous = 0;
    onState?.(!!raf);
  };
  return {
    kick() { if (!raf && visible() && !document.hidden) raf = requestAnimationFrame(loop); },
    stop() { cancelAnimationFrame(raf); raf = 0; previous = 0; },
  };
}
