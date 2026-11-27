import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/**
 * Scroll Expand, adapted from React Bits (reactbits.dev/animations/scroll-expand), run in reverse
 * as a "zoom through the logo" opening.
 *
 * The first screen is a landing (`backdrop`, here the logo). One element inside it is marked
 * `data-expand-origin` (the logo's dot): scrolling zooms into that point. The landing scales up
 * around it and fades, while a circular window cut at the dot grows until the content (`children`,
 * here the hero) fills the screen. After a short hold the sticky stage lets go and the content
 * scrolls on with the page. Changes from the original, for this site:
 * - Window scroll only, so it rides the page's Lenis smooth scroll (progress is applied directly, once per frame).
 * - The track height lives in CSS (`--se-length`), so the layout is final on first paint and
 *   GSAP ScrollTrigger measures the sections below it correctly.
 * - The zoom is exponential (constant perceived speed), and ends exactly when the window covers the
 *   farthest corner of the screen.
 * - `onReveal` fires once the window is wide enough to read the content (so it can play its intro),
 *   and `onOpenChange` reports when the window is (nearly) fully open, so costly content can idle during the zoom.
 * - On touch screens, where scrolling is native rather than Lenis-smoothed, the zoom glides toward
 *   the scroll position instead of jumping to it, so a flick reads as a zoom, not a few big steps.
 * - Content up to a quarter-screen taller than the window gets a taller stage instead of losing the zoom.
 * - `enabled={false}` (reduced motion), or content much taller than one screen (short landscape phones),
 *   skips the landing and renders the content as a normal section.
 */

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smoothstep = (e0: number, e1: number, x: number) => { const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1); return t * t * (3 - 2 * t); };

type Props = {
  /** The content the zoom opens into. */
  children: ReactNode;
  /** The landing; an element inside marked `data-expand-origin` is the point the zoom goes through. */
  backdrop: ReactNode;
  /** Shown at the bottom of the landing; fades as soon as scrolling starts. */
  hint?: ReactNode;
  /** Called once, when the content is open enough to read (immediately when static). */
  onReveal?: () => void;
  /** Called when the window crosses (nearly) fully open, in either direction. */
  onOpenChange?: (open: boolean) => void;
  /** Called after the layout switches between the sticky track and the static fallback. */
  onLayout?: (active: boolean) => void;
  /** Content scale at the start of the zoom (it grows to 1 as the window opens). */
  mediaZoom?: number;
  scrollDistance?: number; // in viewport heights, to open fully
  holdDistance?: number;   // in viewport heights, held open
  enabled?: boolean;
  className?: string;
};

export default function ScrollExpand({
  children, backdrop, hint, onReveal, onOpenChange, onLayout,
  mediaZoom = 0.55, scrollDistance = 1.3, holdDistance = 0.15, enabled = true, className = "",
}: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const mediaRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);
  const opts = useRef({ mediaZoom, scrollDistance });
  opts.current = { mediaZoom, scrollDistance };
  const onLayoutRef = useRef(onLayout);
  onLayoutRef.current = onLayout;
  const onRevealRef = useRef(onReveal);
  onRevealRef.current = onReveal;
  const onOpenRef = useRef(onOpenChange);
  onOpenRef.current = onOpenChange;

  // Content a little taller than the screen (a laptop browser window with toolbars) keeps the zoom:
  // the stage grows by the overflow (`extra`), the landing stays one screen tall, and the rest of the
  // content scrolls into view once the stage lets go. Much taller content (short landscape phones)
  // can't be pinned usefully, so it falls back to a normal section.
  const [fit, setFit] = useState({ tooTall: false, extra: 0 });
  const { tooTall, extra } = fit;
  const active = enabled && !tooTall;
  useLayoutEffect(() => {
    const el = mediaRef.current?.firstElementChild as HTMLElement | null, probe = probeRef.current;
    if (!el || !probe) return;
    const measure = () => {
      const screen = probe.offsetHeight, over = el.scrollHeight - screen;
      const next = over > screen * 0.25 ? { tooTall: true, extra: 0 } : { tooTall: false, extra: over > 1 ? Math.ceil(over) : 0 };
      setFit(prev => (prev.tooTall === next.tooTall && prev.extra === next.extra ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el); ro.observe(probe);
    return () => ro.disconnect();
  }, []);

  const firstLayout = useRef(true);
  useEffect(() => {
    if (firstLayout.current) { firstLayout.current = false; return; }
    onLayoutRef.current?.(active);
  }, [active]);

  useEffect(() => {
    const track = trackRef.current, stage = stageRef.current, frame = frameRef.current, mediaEl = mediaRef.current, back = backdropRef.current;
    if (!track || !stage || !frame || !mediaEl || !back) return;
    let revealed = false;
    const reveal = () => { if (!revealed) { revealed = true; onRevealRef.current?.(); } };
    let open: boolean | null = null;
    const setOpen = (next: boolean) => { if (next !== open) { open = next; onOpenRef.current?.(next); } };

    const clear = () => {
      frame.style.clipPath = ""; mediaEl.style.transform = ""; mediaEl.style.transformOrigin = "";
      back.style.transform = ""; back.style.opacity = ""; back.style.transformOrigin = "";
      if (coverRef.current) coverRef.current.style.opacity = "";
      delete frame.dataset.open;
    };
    if (!active) { clear(); stage.dataset.progress = "1"; frame.dataset.open = "true"; reveal(); setOpen(true); return; }

    // The zoom point (the dot), measured untransformed, relative to the stage.
    let ox = 0, oy = 0, r0 = 12, zoom = 40;
    const measure = () => {
      const dot = back.querySelector<HTMLElement>("[data-expand-origin]");
      const W = stage.clientWidth, H = stage.clientHeight;
      if (dot) {
        // offset* ignores the zoom transform on the backdrop, so this is the resting position.
        let x = 0, y = 0;
        for (let n: HTMLElement | null = dot; n && n !== stage; n = n.offsetParent as HTMLElement | null) { x += n.offsetLeft; y += n.offsetTop; }
        r0 = Math.max(2, dot.offsetWidth / 2); ox = x + dot.offsetWidth / 2; oy = y + dot.offsetHeight / 2;
      } else { ox = W / 2; oy = H / 2; }
      // Radius that covers the farthest corner: the zoom ends exactly there.
      const far = Math.max(Math.hypot(ox, oy), Math.hypot(W - ox, oy), Math.hypot(ox, H - oy), Math.hypot(W - ox, H - oy));
      zoom = Math.max(1.01, far / r0);
      back.style.transformOrigin = `${ox}px ${oy}px`;
      mediaEl.style.transformOrigin = `${ox}px ${oy}px`;
    };

    const apply = (p: number) => {
      if (p >= 1) {
        frame.style.clipPath = "none"; mediaEl.style.transform = "";
        back.style.opacity = "0"; back.style.transform = `scale(${zoom})`;
        if (coverRef.current) coverRef.current.style.opacity = "0";
      } else {
        // Exponential zoom: the same scroll distance always zooms by the same factor.
        const s = Math.exp(Math.log(zoom) * p);
        frame.style.clipPath = `circle(${(r0 * s).toFixed(2)}px at ${ox.toFixed(1)}px ${oy.toFixed(1)}px)`;
        back.style.transform = `scale(${s})`;
        back.style.opacity = `${1 - smoothstep(0.35, 0.75, p)}`;
        const m = opts.current.mediaZoom + (1 - opts.current.mediaZoom) * smoothstep(0, 1, p);
        mediaEl.style.transform = `scale(${m})`;
        // The window starts as the logo's orange dot and clears as it opens.
        if (coverRef.current) coverRef.current.style.opacity = `${1 - smoothstep(0.04, 0.4, p)}`;
      }
      if (hintRef.current) {
        const gone = smoothstep(0, 0.1, p);
        hintRef.current.style.opacity = `${1 - gone}`;
        hintRef.current.style.transform = `translate3d(0, ${8 * gone}px, 0)`;
      }
      stage.dataset.progress = p.toFixed(3);
      frame.dataset.open = p >= 1 ? "true" : "false";
      back.dataset.gone = p > 0.6 ? "true" : "false";
      if (p >= 0.4) reveal();
      setOpen(p >= 0.9);
    };

    // Scroll distances are in screen heights; the stage itself can be taller (see `extra`).
    const screenH = () => probeRef.current?.offsetHeight || stage.clientHeight;
    // Touch scrolling is native (Lenis only smooths wheel and keys), so ease the zoom there instead.
    const glide = window.matchMedia("(pointer: coarse)").matches;
    const GLIDE_TIME = 0.11; // seconds to cover ~63% of the remaining distance
    let raf = 0, shown = -1, lastT = 0;
    const read = (now: number) => {
      raf = 0;
      const span = screenH() * Math.max(0.01, opts.current.scrollDistance);
      const target = clamp(-track.getBoundingClientRect().top / span, 0, 1);
      if (!glide || shown < 0) { shown = target; apply(target); return; }
      const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 1 / 60;
      shown += (target - shown) * (1 - Math.exp(-dt / GLIDE_TIME));
      if (Math.abs(target - shown) < 0.0008) shown = target;
      apply(shown);
      if (shown !== target) { lastT = now; raf = requestAnimationFrame(read); } else lastT = 0;
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(read); };
    let dead = false;
    const remeasure = () => { if (!dead) { measure(); schedule(); } };
    // Keyboard focus landing in the content while the window is still small: jump to where it is fully open.
    const onFocus = () => {
      if (Number(stage.dataset.progress) < 1) {
        const end = track.getBoundingClientRect().top + window.scrollY + screenH() * opts.current.scrollDistance;
        window.scrollTo(0, Math.ceil(end));
      }
    };
    measure();
    read(performance.now());
    const ro = new ResizeObserver(remeasure);
    ro.observe(stage); ro.observe(back);
    document.fonts?.ready.then(remeasure);
    frame.addEventListener("focusin", onFocus);
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      dead = true;
      cancelAnimationFrame(raf); ro.disconnect();
      frame.removeEventListener("focusin", onFocus);
      window.removeEventListener("scroll", schedule);
      clear();
    };
  }, [active]);

  const style = { "--se-length": 1 + Math.max(0, scrollDistance) + Math.max(0, holdDistance), "--se-extra": `${active ? extra : 0}px` } as CSSProperties;
  return (
    <div className={`scroll-expand ${active ? "" : "is-static"} ${className}`.replace(/\s+/g, " ").trim()} style={style}>
      <div ref={trackRef} className="scroll-expand-track">
        <span ref={probeRef} className="scroll-expand-probe" aria-hidden="true" />
        <div ref={stageRef} className="scroll-expand-stage">
          <div ref={backdropRef} className="scroll-expand-backdrop" aria-hidden="true">{backdrop}</div>
          <div ref={frameRef} className="scroll-expand-frame">
            <div ref={mediaRef} className="scroll-expand-media">{children}</div>
            <div ref={coverRef} className="scroll-expand-cover" aria-hidden="true" />
          </div>
          {hint && active && <div ref={hintRef} className="scroll-expand-hint" aria-hidden="true">{hint}</div>}
        </div>
      </div>
    </div>
  );
}
