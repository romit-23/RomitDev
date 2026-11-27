import { useEffect, useRef } from "react";
import { Mesh, Program, Renderer, Triangle } from "ogl";
import { createWaveField, hexToRGB, onDemandLoop, screenVertex, type Quality } from "@/lib/ripple-waves";

/**
 * Page-wide ripples: the React Bits Ripple Distortion wave field drawn as a transparent,
 * click-through layer that runs the whole page, from the opening logo to the footer. It sits
 * between each section's background and its content (see globals.css), so text and controls
 * always render above it. A browser can't push live HTML through WebGL, so instead of bending a
 * texture this layer shades the rings themselves: a signal-orange tint, a light sheen on the side
 * facing the light and a soft shadow on the other, which reads on the paper, night and signal bands.
 *
 * Frames are drawn on demand (nothing runs while the pointer is idle), `still` ignores the
 * pointer, and `skip(x, y)` lets the caller leave out areas that ripple on their own.
 *
 * `zone` gives one element (e.g. the landing section) its own ring size and strength: rings
 * started over it use its brush size, and pixels over it use its tint, sheen and shadow, with a
 * short feather at the edge so a ring crossing the boundary doesn't show a seam.
 */

const overlayFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uDisplacement;
uniform vec2 uTexel;
uniform vec3 uTint;
uniform vec3 uHighlight;
uniform vec3 uShade;
uniform float uTintAmount;
uniform float uGlint;
uniform float uShadow;
uniform vec2 uSize;
uniform vec4 uZone; // left, bottom, right, top in CSS pixels, y up
uniform vec3 uZoneLook; // tint amount, glint, shadow inside the zone

void main() {
  vec2 p = vUv * uSize;
  float f = 24.0;
  float inZone = smoothstep(uZone.x - f, uZone.x + f, p.x) * (1.0 - smoothstep(uZone.z - f, uZone.z + f, p.x))
               * smoothstep(uZone.y - f, uZone.y + f, p.y) * (1.0 - smoothstep(uZone.w - f, uZone.w + f, p.y));
  float tintAmount = mix(uTintAmount, uZoneLook.x, inZone);
  float glint = mix(uGlint, uZoneLook.y, inZone);
  float shadow = mix(uShadow, uZoneLook.z, inZone);

  float amount = texture2D(uDisplacement, vUv).r;
  float ex = texture2D(uDisplacement, vUv + vec2(uTexel.x, 0.0)).r - texture2D(uDisplacement, vUv - vec2(uTexel.x, 0.0)).r;
  float ey = texture2D(uDisplacement, vUv + vec2(0.0, uTexel.y)).r - texture2D(uDisplacement, vUv - vec2(0.0, uTexel.y)).r;
  vec3 normal = normalize(vec3(-ex * 26.0, -ey * 26.0, 1.0));
  vec3 light = normalize(vec3(-0.35, 0.55, 1.0));
  float facing = dot(normal, light);
  float flatSpec = pow(light.z, 22.0);
  float spec = clamp((pow(max(facing, 0.0), 22.0) - flatSpec) / (1.0 - flatSpec), 0.0, 1.0) * glint;
  float shade = clamp((light.z - facing) * 3.0, 0.0, 1.0) * shadow;
  float tint = clamp(amount * 1.6, 0.0, 1.0) * tintAmount;

  // Premultiplied "over": tint, then shadow, then sheen.
  vec3 color = uTint * tint;
  float alpha = tint;
  color = uShade * shade + color * (1.0 - shade);
  alpha = shade + alpha * (1.0 - shade);
  color = uHighlight * spec + color * (1.0 - spec);
  alpha = spec + alpha * (1.0 - spec);
  gl_FragColor = vec4(color, alpha);
}`;

type Props = {
  still?: boolean;
  /** Client point the layer should leave alone (e.g. an element with its own ripple). */
  skip?: (clientX: number, clientY: number) => boolean;
  brushSize?: number;
  rings?: number;
  spread?: number;
  fade?: number;
  spacing?: number;
  clickStrength?: number;
  tint?: string;
  tintAmount?: number;
  highlightColor?: string;
  glint?: number;
  shadeColor?: string;
  shadow?: number;
  quality?: Quality;
  /** An element whose area gets its own ring size and strength. */
  zone?: { selector: string; brushSize: number | (() => number); tintAmount: number; glint: number; shadow: number };
};

export default function RippleField({
  still = false, skip,
  brushSize = 105, rings = 4, spread = 5, fade = 2.2, spacing = 18, clickStrength = 2.2,
  tint = "#ff4d12", tintAmount = 0.375, highlightColor = "#ffffff", glint = 0.6875, shadeColor = "#0e0e0d", shadow = 0.125,
  quality = "low", zone,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const stillRef = useRef(still);
  stillRef.current = still;
  const skipRef = useRef(skip);
  skipRef.current = skip;
  const config = useRef({ brushSize, spread, fade, spacing, clickStrength });
  config.current = { brushSize, spread, fade, spacing, clickStrength };
  const zoneRef = useRef(zone);
  zoneRef.current = zone;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let renderer: Renderer;
    try {
      // The rings are soft, so 1 device pixel per CSS pixel is plenty and keeps a full-screen pass cheap.
      renderer = new Renderer({ alpha: true, premultipliedAlpha: true, antialias: false, dpr: 1 });
      if (!renderer.gl) throw new Error("no WebGL");
    } catch {
      mount.dataset.ripple = "off"; // no WebGL: the page simply has no ripple layer
      return;
    }

    const gl = renderer.gl;
    gl.clearColor(0, 0, 0, 0);
    const canvas = gl.canvas as HTMLCanvasElement;
    canvas.className = "ripple-field-canvas";
    mount.appendChild(canvas);

    const field = createWaveField(gl, rings);
    const uniforms = {
      uDisplacement: { value: field.displacement.texture },
      uTexel: { value: [1, 1] },
      uTint: { value: hexToRGB(tint) },
      uHighlight: { value: hexToRGB(highlightColor) },
      uShade: { value: hexToRGB(shadeColor) },
      uTintAmount: { value: tintAmount },
      uGlint: { value: glint },
      uShadow: { value: shadow },
      uSize: { value: [1, 1] },
      uZone: { value: [-1e5, -1e5, -1e5, -1e5] },
      uZoneLook: { value: [tintAmount, glint, shadow] },
    };
    const composite = new Mesh(gl, {
      geometry: new Triangle(gl),
      program: new Program(gl, { vertex: screenVertex, fragment: overlayFragment, uniforms, transparent: true, depthTest: false, depthWrite: false }),
    });

    let width = 1, height = 1;
    const zoneRect = () => {
      const z = zoneRef.current, el = z && document.querySelector(z.selector);
      return el ? el.getBoundingClientRect() : null;
    };
    const inZone = (x: number, y: number) => {
      const r = zoneRect();
      return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    };
    const render = () => {
      const z = zoneRef.current, r = zoneRect();
      uniforms.uZone.value = r ? [r.left, height - r.bottom, r.right, height - r.top] : [-1e5, -1e5, -1e5, -1e5];
      if (z) uniforms.uZoneLook.value = [z.tintAmount, z.glint, z.shadow];
      field.draw(renderer);
      renderer.render({ scene: composite });
    };
    // Rings started over the zone take its brush size.
    const brushAt = (x: number, y: number) => {
      const z = zoneRef.current;
      if (!z || !inZone(x, y)) return config.current;
      return { ...config.current, brushSize: typeof z.brushSize === "function" ? z.brushSize() : z.brushSize };
    };
    const loop = onDemandLoop(
      delta => { const alive = field.step(delta, config.current.fade); render(); return alive; },
      () => true,
      running => { mount.dataset.rippleActive = running ? "true" : "false"; },
    );
    const resize = () => {
      width = Math.max(1, mount.clientWidth);
      height = Math.max(1, mount.clientHeight);
      renderer.setSize(width, height);
      uniforms.uSize.value = [width, height];
      uniforms.uTexel.value = field.resize(width, height, quality);
      render();
    };

    const accept = (e: PointerEvent) => !stillRef.current && !skipRef.current?.(e.clientX, e.clientY);
    let previousX = -1e4, previousY = -1e4;
    const onMove = (e: PointerEvent) => {
      if (!accept(e)) return;
      const x = e.clientX, y = height - e.clientY, step = Math.max(1, config.current.spacing);
      if (Math.abs(x - previousX) > step || Math.abs(y - previousY) > step) {
        field.spawn(x, y, 1, brushAt(e.clientX, e.clientY));
        loop.kick();
        previousX = x; previousY = y;
      }
    };
    const onDown = (e: PointerEvent) => {
      if (!accept(e)) return;
      field.spawn(e.clientX, height - e.clientY, Math.max(1, config.current.clickStrength), brushAt(e.clientX, e.clientY));
      loop.kick();
    };
    const onVis = () => { if (!document.hidden) loop.kick(); };

    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    resize();
    mount.dataset.ripple = "webgl";

    return () => {
      loop.stop();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      canvas.remove();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
    // Shader settings are fixed for the lifetime of the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality]);

  return <div ref={mountRef} className="ripple-field" aria-hidden="true" />;
}
