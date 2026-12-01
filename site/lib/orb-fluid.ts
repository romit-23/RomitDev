import { Mesh, Program, RenderTarget, Triangle, type OGLRenderingContext, type Renderer } from "ogl";

/**
 * A small fluid the pointer stirs (stable fluids: splat, vorticity, pressure, advection), on a coarse
 * grid over the screen. OrbScene's particles read its velocity, so they swirl after the cursor and
 * drift on, instead of jumping away from it. Velocities are in grid cells per second.
 */

const ROWS = 96, PRESSURE_STEPS = 10;

const vertex = /* glsl */ `
attribute vec2 position;
attribute vec2 uv;
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position, 0.0, 1.0); }`;
const head = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec2 uTexel;
uniform sampler2D tVel, tAux;
uniform float uDt;
`;

// Force along the pointer's path this frame, strongest on the line and soft at the edge.
const splat = /* glsl */ `${head}
uniform vec2 uA, uB, uForce;
uniform float uRadius;
void main() {
  vec2 p = vUv / uTexel, pa = p - uA, ba = uB - uA;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
  float d = length(pa - ba * h) / uRadius;
  gl_FragColor = vec4(texture2D(tVel, vUv).xy + uForce * exp(-d * d), 0.0, 1.0);
}`;
const curl = /* glsl */ `${head}
void main() {
  float l = texture2D(tVel, vUv - vec2(uTexel.x, 0.0)).y, r = texture2D(tVel, vUv + vec2(uTexel.x, 0.0)).y;
  float b = texture2D(tVel, vUv - vec2(0.0, uTexel.y)).x, t = texture2D(tVel, vUv + vec2(0.0, uTexel.y)).x;
  gl_FragColor = vec4(0.5 * (r - l - t + b), 0.0, 0.0, 1.0);
}`;
const vorticity = /* glsl */ `${head}
void main() {
  float l = abs(texture2D(tAux, vUv - vec2(uTexel.x, 0.0)).x), r = abs(texture2D(tAux, vUv + vec2(uTexel.x, 0.0)).x);
  float b = abs(texture2D(tAux, vUv - vec2(0.0, uTexel.y)).x), t = abs(texture2D(tAux, vUv + vec2(0.0, uTexel.y)).x);
  vec2 n = vec2(t - b, l - r);
  n /= length(n) + 1e-4;
  vec2 v = texture2D(tVel, vUv).xy + n * texture2D(tAux, vUv).x * 7.0 * uDt;
  gl_FragColor = vec4(clamp(v, -400.0, 400.0), 0.0, 1.0);
}`;
const divergence = /* glsl */ `${head}
void main() {
  float l = texture2D(tVel, vUv - vec2(uTexel.x, 0.0)).x, r = texture2D(tVel, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture2D(tVel, vUv - vec2(0.0, uTexel.y)).y, t = texture2D(tVel, vUv + vec2(0.0, uTexel.y)).y;
  gl_FragColor = vec4(0.5 * (r - l + t - b), 0.0, 0.0, 1.0);
}`;
const pressure = /* glsl */ `${head}
uniform sampler2D tDiv;
void main() {
  float l = texture2D(tAux, vUv - vec2(uTexel.x, 0.0)).x, r = texture2D(tAux, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture2D(tAux, vUv - vec2(0.0, uTexel.y)).x, t = texture2D(tAux, vUv + vec2(0.0, uTexel.y)).x;
  gl_FragColor = vec4((l + r + b + t - texture2D(tDiv, vUv).x) * 0.25, 0.0, 0.0, 1.0);
}`;
const project = /* glsl */ `${head}
void main() {
  float l = texture2D(tAux, vUv - vec2(uTexel.x, 0.0)).x, r = texture2D(tAux, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture2D(tAux, vUv - vec2(0.0, uTexel.y)).x, t = texture2D(tAux, vUv + vec2(0.0, uTexel.y)).x;
  gl_FragColor = vec4(texture2D(tVel, vUv).xy - 0.5 * vec2(r - l, t - b), 0.0, 1.0);
}`;
const advect = /* glsl */ `${head}
void main() {
  vec2 from = vUv - texture2D(tVel, vUv).xy * uDt * uTexel;
  gl_FragColor = vec4(texture2D(tVel, from).xy * exp(-uDt * 8.0), 0.0, 1.0);
}`;

/** Every program the fluid uses, so their compilation can be started ahead of time. */
export const fluidSources = [splat, curl, vorticity, divergence, pressure, project, advect].map(f => [vertex, f] as [string, string]);

export function createFluid(gl: OGLRenderingContext, renderer: Renderer) {
  const g2 = gl as unknown as WebGL2RenderingContext;
  const geometry = new Triangle(gl);
  let cols = ROWS;
  const target = () => new RenderTarget(gl, { width: cols, height: ROWS, depth: false, type: g2.HALF_FLOAT, format: gl.RGBA, internalFormat: g2.RGBA16F, minFilter: gl.LINEAR, magFilter: gl.LINEAR, wrapS: gl.CLAMP_TO_EDGE, wrapT: gl.CLAMP_TO_EDGE });
  let vel = [target(), target()], aux = [target(), target()], swirl = target(), div = target();
  const uniforms = {
    uTexel: { value: [1, 1] }, tVel: { value: vel[0].texture }, tAux: { value: aux[0].texture }, tDiv: { value: div.texture }, uDt: { value: 0 },
    uA: { value: [0, 0] }, uB: { value: [0, 0] }, uForce: { value: [0, 0] }, uRadius: { value: 7 },
  };
  const pass = (fragment: string) => new Mesh(gl, { geometry, program: new Program(gl, { vertex, fragment, uniforms, depthTest: false, depthWrite: false }) });
  const p = { splat: pass(splat), curl: pass(curl), vorticity: pass(vorticity), divergence: pass(divergence), pressure: pass(pressure), project: pass(project), advect: pass(advect) };
  const run = (scene: Mesh, to: RenderTarget) => renderer.render({ scene, target: to });
  const toVel = (scene: Mesh) => { uniforms.tVel.value = vel[0].texture; run(scene, vel[1]); vel.reverse(); uniforms.tVel.value = vel[0].texture; };
  const free = (t: RenderTarget) => { gl.deleteFramebuffer(t.buffer); gl.deleteTexture(t.texture.texture); };
  let w = 1, h = 1, idle = 99;

  return {
    get texture() { return vel[0].texture; },
    /** Cells per second → CSS pixels per second. */
    get scale() { return h / ROWS; },
    get active() { return idle < 6; },
    resize(width: number, height: number) {
      w = width; h = height;
      const next = Math.max(24, Math.round((ROWS * w) / h));
      uniforms.uTexel.value = [1 / next, 1 / ROWS];
      if (next === cols) return;
      [...vel, ...aux, swirl, div].forEach(free);
      cols = next;
      vel = [target(), target()]; aux = [target(), target()]; swirl = target(); div = target();
      uniforms.tDiv.value = div.texture;
    },
    /** One step. The pointer moved from (ax, ay) to (bx, by), in CSS pixels with y up. */
    step(dt: number, ax: number, ay: number, bx: number, by: number) {
      const dx = bx - ax, dy = by - ay, cell = h / ROWS;
      idle = Math.hypot(dx, dy) > 0.2 ? 0 : idle + dt;
      if (idle >= 6 || dt <= 0) return;
      uniforms.uDt.value = dt;
      if (idle === 0) {
        uniforms.uA.value = [ax / cell, ay / cell]; uniforms.uB.value = [bx / cell, by / cell];
        // A share of the pointer's speed each frame, so a steady sweep builds up a current.
        const k = 1 - Math.exp(-dt * 16), vx = dx / cell / dt, vy = dy / cell / dt, speed = Math.hypot(vx, vy), cap = Math.min(1, 170 / (speed || 1));
        uniforms.uForce.value = [vx * k * cap, vy * k * cap];
        toVel(p.splat);
      }
      run(p.curl, swirl); uniforms.tAux.value = swirl.texture; toVel(p.vorticity);
      run(p.divergence, div);
      // Last frame's pressure is the first guess; a few steps settle it.
      uniforms.tAux.value = aux[0].texture;
      for (let i = 0; i < PRESSURE_STEPS; i++) { run(p.pressure, aux[1]); aux.reverse(); uniforms.tAux.value = aux[0].texture; }
      toVel(p.project);
      toVel(p.advect);
    },
  };
}
