import { useCallback, useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import ScrollExpand from "@/components/scroll-expand";
import { profile } from "@/app/content";

const ease = [0.2, 0.8, 0.2, 1] as const;

/**
 * The opening of the page. The first screen is a logo landing: the R·A monogram, set large. As you
 * scroll, the page zooms through the monogram's orange dot (ScrollExpand): the logo flies past and
 * the dot opens into the hero, which then scrolls on like any section. The hero's own intro plays
 * once it is open enough to read (`children(ready)`).
 */
export default function HeroExpand({ still, reduce, children }: { still: boolean; reduce: boolean; children: (ready: boolean, open: boolean) => ReactNode }) {
  const [ready, setReady] = useState(false);
  const reveal = useCallback(() => setReady(true), []);
  const [open, setOpen] = useState(false);

  // The track height depends on `reduce` (and on whether the hero fits one screen);
  // re-measure every ScrollTrigger below this section when it changes.
  const refresh = useCallback(() => { requestAnimationFrame(() => ScrollTrigger.refresh()); }, []);
  useEffect(() => { const id = requestAnimationFrame(() => ScrollTrigger.refresh()); return () => cancelAnimationFrame(id); }, [reduce]);

  const rise = (delay: number) => ({ initial: still ? false : { opacity: 0, y: 24 }, animate: { opacity: 1, y: 0 }, transition: { duration: 1, ease, delay } }) as const;
  const landing = (
    <div className="landing">
      {/* Fades only: the dot cover is drawn at the mark's resting position, so the mark must not move. */}
      <motion.div className="landing-mark" initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.1, ease, delay: 0.1 }}>
        <span className="landing-r">R</span>
        {/* Marks the zoom point; the visible orange dot is ScrollExpand's window cover, drawn exactly over it. */}
        <span className="landing-dot" data-expand-origin />
        <span className="landing-a">A</span>
      </motion.div>
      <motion.p className="landing-caption" {...rise(0.4)}>
        <span>{profile.name}</span><span className="landing-sep" /><span>{profile.role}</span>
      </motion.p>
    </div>
  );

  return (
    <section id="home" className="hero-expand" data-tone="light" aria-label="Introduction">
      <ScrollExpand
        enabled={!reduce} onLayout={refresh} onReveal={reveal} onOpenChange={setOpen} backdrop={landing}
        hint={<><span className="scroll-line" /><span>Scroll to enter</span></>}
        mediaZoom={0.6} scrollDistance={1.3} holdDistance={0.15}
      >
        {children(ready || reduce, open || reduce)}
      </ScrollExpand>
    </section>
  );
}
