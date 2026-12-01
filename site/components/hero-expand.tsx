import { useCallback, useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import ScrollExpand from "@/components/scroll-expand";
import { profile } from "@/app/content";
import { useBooted } from "@/lib/boot";
import { opening } from "@/lib/orb-chapters";

const ease = [0.2, 0.8, 0.2, 1] as const;

/**
 * The opening of the page. The first screen is the R·A monogram, whose dot is a glowing body in the
 * scene behind the page (OrbScene) with tokens streaming into it. Scrolling zooms through it
 * (ScrollExpand): the letters fly past, the particles unfold into the first form, and the hero comes up.
 */
export default function HeroExpand({ still, reduce, children }: { still: boolean; reduce: boolean; children: (ready: boolean) => ReactNode }) {
  const booted = useBooted();
  const [ready, setReady] = useState(false);
  const reveal = useCallback(() => setReady(true), []);

  const follow = useCallback((p: number, dot: { x: number; y: number; r: number } | null) => {
    opening.p = p;
    if (dot) Object.assign(opening, dot);
  }, []);

  // The track height depends on `reduce` (and on whether the hero fits one screen);
  // re-measure every ScrollTrigger below this section when it changes.
  const refresh = useCallback(() => { requestAnimationFrame(() => ScrollTrigger.refresh()); }, []);
  useEffect(() => { const id = requestAnimationFrame(() => ScrollTrigger.refresh()); return () => cancelAnimationFrame(id); }, [reduce]);

  const rise = (delay: number) => ({ initial: still ? false : { opacity: 0, y: 24 }, animate: booted ? { opacity: 1, y: 0 } : { opacity: 0, y: 24 }, transition: { duration: 1, ease, delay } }) as const;
  const landing = (
    <div className="landing">
      <div className="landing-stack">
      {/* The same mark as the loader in index.html, which it replaces in place (so it must not move or fade). */}
      <div className="landing-mark">
        <svg className="mark-r" viewBox="0 0 506.3 660"><use href="#glyph-r" /></svg>
        {/* Marks where the scene's glowing dot sits and the point the zoom goes through (a plain dot without WebGL). */}
        <span className="landing-dot" data-expand-origin />
        <svg className="mark-a" viewBox="0 0 492 730"><use href="#glyph-a" /></svg>
      </div>
      <motion.p className="landing-caption" {...rise(0.15)}>
        <span>{profile.name}</span><span>{profile.role}</span>
      </motion.p>
      </div>
    </div>
  );

  return (
    <section id="home" className="hero-expand" data-tone="light" aria-label="Introduction">
      <ScrollExpand
        enabled={!reduce} onLayout={refresh} onReveal={reveal} onFrame={follow} backdrop={landing}
        hint={<><span className="scroll-line" /><span>Scroll to enter</span></>}
        mediaZoom={0.94} scrollDistance={1.3} holdDistance={0.15}
      >
        {children(ready || reduce)}
      </ScrollExpand>
    </section>
  );
}
