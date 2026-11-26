import { useEffect, useRef } from "react";
import { Mesh, Program, Renderer, Texture, Triangle } from "ogl";
import { createWaveField, hexToRGB, onDemandLoop, screenVertex, type Quality } from "@/lib/ripple-waves";

/**
 * Ripple Distortion, adapted from React Bits (reactbits.dev/animations/ripple-distortion).
 *
 * The pointer drops expanding rings into a displacement field that bends a texture.
 * Changes from the original, for this site:
 * - The texture is a canvas the caller paints (`paint`), redrawn on resize and when `paintKey`
 *   changes (the theme), so the effect distorts the site's own typography instead of a photo.
 * - Pointer coordinates are mapped through the element's transform, so it stays exact while
 *   ScrollExpand scales the media.
 * - Frames are drawn on demand: the loop runs only while ripples are alive, so an idle
 *   section costs nothing. `still` (reduced motion / motion toggle) ignores the pointer.
 * - Without WebGL it falls back to showing the painted canvas as-is.
 */

const compositeFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTexture;
uniform sampler2D uDisplacement;
uniform vec2 uResolution;
uniform vec2 uTextureSize;
uniform vec2 uTexel;
uniform vec3 uTint;
uniform vec3 uHighlight;
uniform float uStrength;
uniform float uSwirl;
uniform float uDispersion;
uniform float uGlint;
uniform float uTintAmount;
const float TAU = 6.283185307179586;

vec2 coverUV(vec2 uv) {
  vec2 safe = max(uTextureSize, vec2(1.0));
  vec2 s = uResolution / safe;
  vec2 scaledSize = safe * max(s.x, s.y);
  vec2 offset = (uResolution - scaledSize) * 0.5;
  return (uv * uResolution - offset) / scaledSize;
}

void main() {
  float amount = texture2D(uDisplacement, vUv).r;
  vec2 base = coverUV(vUv);
  float theta = amount * uSwirl * TAU;
  vec2 push = vec2(sin(theta), cos(theta)) * amount * uStrength;

  vec3 color;
  if (uDispersion > 0.001) {
    float split = uDispersion * 0.25;
    color.r = texture2D(uTexture, base + push * (1.0 + split)).r;
    color.g = texture2D(uTexture, base + push).g;
    color.b = texture2D(uTexture, base + push * (1.0 - split)).b;
  } else {
    color = texture2D(uTexture, base + push).rgb;
  }

  // Signal-orange glow where the field is disturbed.
  color = mix(color, uTint, clamp(amount * 1.6, 0.0, 1.0) * uTintAmount);

  if (uGlint > 0.001) {
    float ex = texture2D(uDisplacement, vUv + vec2(uTexel.x, 0.0)).r - texture2D(uDisplacement, vUv - vec2(uTexel.x, 0.0)).r;
    float ey = texture2D(uDisplacement, vUv + vec2(0.0, uTexel.y)).r - texture2D(uDisplacement, vUv - vec2(0.0, uTexel.y)).r;
    vec3 normal = normalize(vec3(-ex * 26.0, -ey * 26.0, 1.0));
    vec3 light = normalize(vec3(-0.35, 0.55, 1.0));
    float raw = pow(max(dot(normal, light), 0.0), 22.0);
    float flatSpec = pow(max(light.z, 0.0), 22.0);
    color += uHighlight * clamp((raw - flatSpec) / max(1.0 - flatSpec, 0.0001), 0.0, 1.0) * uGlint;
  }
  gl_FragColor = vec4(color, 1.0);
}`;

export type RipplePaint = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

type Props = {
  /** Paints the texture in CSS pixels; the context is already scaled for the device pixel ratio. */
  paint: RipplePaint;
  /** Repaint when this changes (e.g. the theme). */
  paintKey?: string;
  /** Freeze: no new ripples (reduced motion or the motion toggle). */
  still?: boolean;
  brushSize?: number;
  strength?: number;
  swirl?: number;
  rings?: number;
  spread?: number;
  fade?: number;
  spacing?: number;
  dispersion?: number;
  glint?: number;
  tint?: string;
  tintAmount?: number;
  highlightColor?: string;
  clickStrength?: number;
  quality?: Quality;
  className?: string;
  label?: string;
};

export default function RippleDistortion({
  paint, paintKey = "", still = false,
  brushSize = 150, strength = 0.2, swirl = 1, rings = 4, spread = 5, fade = 3, spacing = 15,
  dispersion = 0, glint = 0, tint = "#ff4d12", tintAmount = 0.1, highlightColor = "#ffffff",
  clickStrength = 2, quality = "low", className = "", label,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const paintRef = useRef(paint);
  paintRef.current = paint;
  const stillRef = useRef(still);
  stillRef.current = still;
  const repaintRef = useRef<() => void>(() => {});
  const config = useRef({ brushSize, spread, fade, spacing, clickStrength });
  config.current = { brushSize, spread, fade, spacing, clickStrength };

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const poster = document.createElement("canvas");
    const posterCtx = poster.getContext("2d");
    if (!posterCtx) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 1, height = 1;

    const paintPoster = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      poster.width = Math.max(2, Math.round(width * dpr));
      poster.height = Math.max(2, Math.round(height * dpr));
      posterCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintRef.current(posterCtx, width, height);
    };

    let renderer: Renderer;
    try {
      renderer = new Renderer({ alpha: false, antialias: false, dpr: Math.min(window.devicePixelRatio || 1, 2) });
      if (!renderer.gl) throw new Error("no WebGL");
    } catch {
      // No WebGL: show the painted canvas itself.
      poster.className = "ripple-canvas";
      mount.appendChild(poster);
      const fallback = () => { width = Math.max(1, mount.clientWidth); height = Math.max(1, mount.clientHeight); paintPoster(); };
      repaintRef.current = fallback;
      const ro = new ResizeObserver(fallback);
      ro.observe(mount);
      fallback();
      mount.dataset.ripple = "fallback";
      return () => { ro.disconnect(); poster.remove(); repaintRef.current = () => {}; };
    }

    const gl = renderer.gl;
    gl.clearColor(0, 0, 0, 1);
    const canvas = gl.canvas as HTMLCanvasElement;
    canvas.className = "ripple-canvas";
    mount.appendChild(canvas);

    const texture = new Texture(gl, { generateMipmaps: false, minFilter: gl.LINEAR, magFilter: gl.LINEAR, wrapS: gl.CLAMP_TO_EDGE, wrapT: gl.CLAMP_TO_EDGE });

    const field = createWaveField(gl, rings);

    const uniforms = {
      uTexture: { value: texture },
      uDisplacement: { value: field.displacement.texture },
      uResolution: { value: [1, 1] },
      uTextureSize: { value: [1, 1] },
      uTexel: { value: [1, 1] },
      uTint: { value: hexToRGB(tint) },
      uHighlight: { value: hexToRGB(highlightColor) },
      uStrength: { value: strength },
      uSwirl: { value: swirl },
      uDispersion: { value: dispersion },
      uGlint: { value: glint },
      uTintAmount: { value: tintAmount },
    };
    const composite = new Mesh(gl, { geometry: new Triangle(gl), program: new Program(gl, { vertex: screenVertex, fragment: compositeFragment, uniforms, depthTest: false, depthWrite: false }) });

    let visible = true;
    const render = () => { field.draw(renderer); renderer.render({ scene: composite }); };
    // Keep going only while ripples are alive; the last frame drawn already shows a calm field.
    const loop = onDemandLoop(
      delta => { const alive = field.step(delta, config.current.fade); render(); return alive; },
      () => visible,
      running => { mount.dataset.rippleActive = running ? "true" : "false"; },
    );

    const updateTexture = () => {
      paintPoster();
      texture.image = poster;
      texture.needsUpdate = true;
      uniforms.uTextureSize.value = [poster.width, poster.height];
    };
    const resize = () => {
      width = Math.max(1, mount.clientWidth);
      height = Math.max(1, mount.clientHeight);
      renderer.setSize(width, height);
      uniforms.uResolution.value = [width, height];
      uniforms.uTexel.value = field.resize(width, height, quality);
      updateTexture();
      render();
    };
    repaintRef.current = () => { updateTexture(); render(); };

    // Map a client point into the element's own (untransformed) pixel space, y up.
    const localPoint = (clientX: number, clientY: number): [number, number] | null => {
      const rect = mount.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
      return [((clientX - rect.left) / rect.width) * width, (1 - (clientY - rect.top) / rect.height) * height];
    };

    // The element listens on window (so it works under transformed/overlaid layers), but pointers on
    // UI that sits above it (the fixed header, dialogs) are not meant for it.
    const covered = (e: PointerEvent) => !!(e.target as Element | null)?.closest?.(".site-header, [role=dialog]");
    let previousX = -1e4, previousY = -1e4;
    const onMove = (e: PointerEvent) => {
      if (!visible || stillRef.current || reduceMotion || covered(e)) return;
      const point = localPoint(e.clientX, e.clientY);
      if (!point) return;
      const step = Math.max(1, config.current.spacing);
      if (Math.abs(point[0] - previousX) > step || Math.abs(point[1] - previousY) > step) {
        field.spawn(point[0], point[1], 1, config.current);
        loop.kick();
        previousX = point[0]; previousY = point[1];
      }
    };
    const onDown = (e: PointerEvent) => {
      if (!visible || stillRef.current || reduceMotion || covered(e)) return;
      const point = localPoint(e.clientX, e.clientY);
      if (point) { field.spawn(point[0], point[1], Math.max(1, config.current.clickStrength), config.current); loop.kick(); }
    };

    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) loop.kick(); });
    io.observe(mount);
    const onVis = () => { if (!document.hidden) loop.kick(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    resize();
    mount.dataset.ripple = "webgl";

    return () => {
      loop.stop();
      ro.disconnect(); io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      repaintRef.current = () => {};
      canvas.remove();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
    // Shader settings are fixed for the lifetime of the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality]);

  // Theme or content changed: repaint the texture.
  useEffect(() => {
    let cancelled = false;
    repaintRef.current();
    // Canvas text needs the web fonts; repaint once they are in.
    document.fonts?.ready.then(() => { if (!cancelled) repaintRef.current(); });
    return () => { cancelled = true; };
  }, [paintKey]);

  return <div ref={mountRef} className={`ripple-distortion ${className}`.trim()} role={label ? "img" : undefined} aria-label={label} />;
}
